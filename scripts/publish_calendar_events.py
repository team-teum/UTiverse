#!/usr/bin/env python3
"""Prepare calendar updates from the three official listings and tracked events."""

import argparse
import csv
import hashlib
import json
import re
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from time import sleep
from urllib.error import HTTPError
from urllib.parse import urlsplit
from xml.etree import ElementTree

from calendar_sources import SOURCES, USER_AGENT, announcements, fetch, read_robots

ORGANIZERS = {
    "한국레즈비언상담소": "https://lsangdam.org/",
    "친구사이": "https://chingusai.net/xe/",
    "제주퀴어프라이드": "https://www.jejuqueerpride.org/",
}
KST = timezone(timedelta(hours=9))
MAX_TRACKED_PER_SOURCE = 3
MAX_NEW_PER_SOURCE = 2
MIN_REQUEST_GAP = 2
CANCELLED = "https://schema.org/EventCancelled"


class StructuredData(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_json = False
        self.documents = []

    def handle_starttag(self, tag, attrs):
        if tag == "script":
            self.in_json = dict(attrs).get("type") == "application/ld+json"

    def handle_data(self, data):
        if self.in_json:
            try:
                self.documents.append(json.loads(data))
            except (ValueError, RecursionError):
                pass  # Broken metadata does not qualify a notice for publication.

    def handle_endtag(self, tag):
        if tag == "script":
            self.in_json = False


def event_date(value):
    if not isinstance(value, str) or not re.match(r"^[0-9]{4}-[0-9]{2}-[0-9]{2}(?:T[0-9]{2}:[0-9]{2}|$)", value):
        return None
    try:
        if len(value) == 10:
            return date.fromisoformat(value)
        start = datetime.fromisoformat(value.removesuffix("Z") + ("+00:00" if value.endswith("Z") else ""))
        return start.astimezone(KST).date() if start.tzinfo else start.date()
    except (ValueError, OverflowError):
        return None


def event_change(host, url, body, today, *, tracked=False):
    parsed = StructuredData()
    parsed.feed(body)
    parsed.close()
    organizer_url = ORGANIZERS[host]
    matches = set()
    statuses = set()
    event_id = "calendar-feed-" + hashlib.sha256(url.encode()).hexdigest()
    for document in parsed.documents:
        nodes = document if isinstance(document, list) else [document]
        for node in nodes:
            if not isinstance(node, dict):
                continue
            graph = node.get("@graph", [])
            for event in [node, *(graph if isinstance(graph, list) else [])]:
                if not isinstance(event, dict) or event.get("@type") not in ("Event", "https://schema.org/Event"):
                    continue
                organizer = event.get("organizer")
                if not isinstance(organizer, dict) or organizer.get("name") != host:
                    continue
                # The official notice must be public; attendance does not have to be.
                status = event.get("eventStatus", "https://schema.org/EventScheduled")
                statuses.add(status if isinstance(status, str) else "")
                if status not in ("https://schema.org/EventScheduled", "https://schema.org/EventRescheduled"):
                    continue
                title = event.get("name")
                day = event_date(event.get("startDate"))
                if (not isinstance(title, str) or not title.strip() or not title.isprintable()
                        or len(title) > 200 or day is None or day < today):
                    continue
                matches.add((title.strip(), day))
    if CANCELLED in statuses:
        if tracked and statuses == {CANCELLED}:
            return event_id, None, None, host, url, organizer_url, True
        return None  # Mixed current and cancelled metadata cannot safely change the calendar.
    if len(matches) != 1:
        return None
    title, day = matches.pop()
    return event_id, title, day.isoformat(), host, url, organizer_url, False


def write_batch(path, events):
    # COPY treats feed fields as data; no feed text is interpolated into SQL.
    with path.open("x", encoding="utf-8", newline="") as stream:
        stream.write("""begin;
create temp table calendar_batch (
  id text, title text, date date, host text, url text, organizer_url text, cancelled boolean
) on commit drop;
\\copy calendar_batch from stdin with (format csv)
""")
        csv.writer(stream, lineterminator="\n").writerows(events)
        stream.write("""\\.
with removed as (
  delete from public.events as event using calendar_batch as batch
  where batch.cancelled and event.id = batch.id and event.host = batch.host
    and event.link ->> 'url' = batch.url
  returning 1
), saved as (
  insert into public.events as existing (id, title, date, host, place, description, link)
  select batch.id, batch.title, batch.date, batch.host, '', '',
    jsonb_build_object('label', '행사 공지 보기', 'url', batch.url, 'organizerUrl', batch.organizer_url)
  from calendar_batch as batch
  where not batch.cancelled and not exists (
    select 1 from public.events as event
    where event.link ->> 'url' = batch.url and event.id <> batch.id
  )
  on conflict (id) do update set title = excluded.title, date = excluded.date
    where (existing.title, existing.date) is distinct from (excluded.title, excluded.date)
  returning 1
) select (select count(*) from saved) + (select count(*) from removed);
commit;
""")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("batch", type=Path)
    cli.add_argument("--tracked", type=Path, help="CSV with host and URL for upcoming auto-published events")
    args = cli.parse_args()
    tracked_by_host = {host: [] for host in SOURCES}
    if args.tracked:
        with args.tracked.open(encoding="utf-8", newline="") as stream:
            for host, url in csv.reader(stream):
                if host not in tracked_by_host:
                    continue
                target = urlsplit(url)
                if target.scheme == "https" and target.netloc == urlsplit(SOURCES[host]).netloc:
                    tracked_by_host[host].append(url)
    today = datetime.now(KST).date()
    events = []
    for host, listing in SOURCES.items():
        try:
            robots = read_robots(listing)
            gap = MIN_REQUEST_GAP
            if robots is not None:
                if not robots.can_fetch(USER_AGENT, listing):
                    print(f"{host}: listing disallowed by robots.txt; skipped")
                    continue
                rate = robots.request_rate(USER_AGENT)
                # Space requests across the entire robots rate window rather than bursting.
                gap = max(gap, robots.crawl_delay(USER_AGENT) or 0, rate.seconds if rate else 0)
                if gap > 20:
                    print(f"{host}: requested crawl interval exceeds job budget; skipped")
                    continue
            sleep(gap)
            posts = announcements(listing, fetch(listing))
            tracked = list(dict.fromkeys(tracked_by_host[host]))[:MAX_TRACKED_PER_SOURCE]
            fresh = [url for url in posts if url not in tracked_by_host[host]][:MAX_NEW_PER_SOURCE]
            count = 0
            for url in tracked + fresh:
                if robots is not None and not robots.can_fetch(USER_AGENT, url):
                    continue
                sleep(gap)
                try:
                    body = fetch(url)
                except HTTPError as error:
                    if error.code in (404, 410):
                        continue  # A missing page does not establish cancellation.
                    raise
                change = event_change(host, url, body, today, tracked=url in tracked)
                if change:
                    events.append(change)
                    count += 1
            print(f"{host}: {count} confirmed event updates")
        except (OSError, ValueError, ElementTree.ParseError) as error:
            cli.exit(1, f"{host}: source unavailable ({type(error).__name__}); nothing published.\n")
    if events:
        write_batch(args.batch, events)
    else:
        print("No eligible events or confirmed cancellations found.")


if __name__ == "__main__":
    main()
