#!/usr/bin/env python3
"""Prepare calendar updates from official listings and tracked events."""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from http.client import HTTPException
from pathlib import Path
from time import sleep
from typing import NamedTuple
from urllib.error import HTTPError
from urllib.parse import urlsplit
from xml.etree import ElementTree

from calendar_previews import excerpt, fetch_thumbnail, image_url
from calendar_sources import COMMUNITY_NEWSLETTER, SOURCES, USER_AGENT, announcements, fetch, newsletter_event, read_robots

ORGANIZERS = {
    "한국레즈비언상담소": "https://lsangdam.org/",
    "친구사이": "https://chingusai.net/xe/",
    "제주퀴어프라이드": "https://www.jejuqueerpride.org/",
    "띵동": "https://ddingdong.kr/",
    "커뮤니T": COMMUNITY_NEWSLETTER,
}
KST = timezone(timedelta(hours=9))
MAX_TRACKED_PER_SOURCE = 3
MAX_NEW_PER_SOURCE = 2
MIN_REQUEST_GAP = 2
CANCELLED = "https://schema.org/EventCancelled"
# Existing manually dated rows: refresh previews only, never their dates or status.
LEGACY = {
    "https://chingusai.net/xe/subscription/677012": "chingusai-677012",
    "https://chingusai.net/xe/subscription/676954": "chingusai-676954",
}


class EventChange(NamedTuple):
    id: str
    title: str | None
    day: str | None
    host: str
    url: str
    organizer_url: str
    cancelled: bool
    description: str | None = None
    image: str | None = None  # Official image URL until encoded for SQL COPY.


class StructuredData(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_json = False
        self.documents = []
        self.in_head = False
        self.metadata = {}
        self.robots = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script":
            self.in_json = attrs.get("type") == "application/ld+json"
        elif tag == "head":
            self.in_head = True
        elif tag == "body":
            self.in_head = False
        elif tag == "meta" and self.in_head and attrs.get("content"):
            if (attrs.get("name") or "").lower() in ("robots", USER_AGENT.lower().split("/")[0]):
                self.robots.update(re.findall(r"[a-z-]+", attrs["content"].lower()))
            key = (attrs.get("property") or "").lower()
            if key in {"og:url", "og:title", "og:description", "og:image"}:
                self.metadata.setdefault(key, set()).add(attrs["content"])

    def single_metadata(self, key):
        values = self.metadata.get(key, ())
        return next(iter(values)) if len(values) == 1 else None

    def handle_data(self, data):
        if self.in_json:
            try:
                self.documents.append(json.loads(data))
            except (ValueError, RecursionError):
                pass  # Broken metadata does not qualify a notice for publication.

    def handle_endtag(self, tag):
        if tag == "script":
            self.in_json = False
        elif tag == "head":
            self.in_head = False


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


def event_id_for(url):
    return "calendar-feed-" + hashlib.sha256(url.encode()).hexdigest()


def clear_preview(host, url):
    return EventChange(LEGACY.get(url, event_id_for(url)), None, None, host, url, ORGANIZERS[host], False)


def event_change(host, url, body, today, *, tracked=False, robots_header=""):
    parsed = StructuredData()
    parsed.feed(body)
    parsed.close()
    organizer_url = ORGANIZERS[host]
    matches = set()
    descriptions = set()
    images = set()
    statuses = set()
    event_id = event_id_for(url)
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
                if "description" in event:
                    descriptions.add(excerpt(event["description"]))
                if "image" in event:
                    images.add(image_url(url, event["image"]))
    canonical = parsed.single_metadata("og:url") == url
    robots = parsed.robots | set(re.findall(r"[a-z-]+", robots_header.lower()))
    if tracked and host == "친구사이" and url in LEGACY:
        # Do not treat a page without its expected canonical URL as the old notice.
        if not canonical or CANCELLED in statuses:
            return clear_preview(host, url)
        event_id = LEGACY[url]
        title = day = None
        descriptions.clear()
        images.clear()
    elif CANCELLED in statuses:
        if tracked and statuses == {CANCELLED}:
            return EventChange(event_id, None, None, host, url, organizer_url, True)
        return None  # Mixed current and cancelled metadata cannot safely change the calendar.
    elif host == "커뮤니T" and not statuses:
        if not canonical or robots & {"noindex", "none"}:
            return None
        event = newsletter_event(body, parsed.single_metadata("og:title"))
        if event is None or event[1] < today:
            return None
        title, start = event
        # Issue-level previews can refer to other material, not to the event itself.
        return EventChange(event_id, title, start.isoformat(), host, url, organizer_url, False)
    elif len(matches) != 1:
        return None
    else:
        title, day = matches.pop()
        day = day.isoformat()

    if canonical and not descriptions:
        descriptions.add(excerpt(parsed.single_metadata("og:description")))
    if canonical and not images:
        images.add(image_url(url, parsed.single_metadata("og:image")))
    suppress = bool(robots & {"noindex", "noarchive", "none"})
    description = next(iter(descriptions)) if len(descriptions) == 1 and not suppress and not robots & {"nosnippet", "max-snippet"} else None
    image = next(iter(images)) if len(images) == 1 and not suppress and "noimageindex" not in robots else None
    return EventChange(event_id, title, day, host, url, organizer_url, False, description, image)


def write_batch(path, events):
    # COPY treats feed fields as data; no feed text is interpolated into SQL.
    with path.open("x", encoding="utf-8", newline="") as stream:
        stream.write("""begin;
create temp table calendar_batch (
  id text, title text, date date, host text, url text, organizer_url text, cancelled boolean,
  description text, image text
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
), refreshed as (
  update public.events as event
  set description = coalesce(batch.description, ''),
      link = (event.link - 'thumbnailJpeg' - 'thumbnailWebp') || jsonb_strip_nulls(jsonb_build_object('thumbnailWebp', batch.image))
  from calendar_batch as batch
  where not batch.cancelled and batch.title is null and event.id = batch.id
    and event.host = batch.host and event.link ->> 'url' = batch.url
    and (event.link ? 'thumbnailJpeg' or
      (event.description, event.link ->> 'thumbnailWebp') is distinct from
      (coalesce(batch.description, ''), batch.image))
  returning 1
), saved as (
  insert into public.events as existing (id, title, date, host, place, description, link)
  select batch.id, batch.title, batch.date, batch.host, '', coalesce(batch.description, ''),
    jsonb_strip_nulls(jsonb_build_object('label', '행사 공지 보기', 'url', batch.url,
      'organizerUrl', batch.organizer_url, 'thumbnailWebp', batch.image))
  from calendar_batch as batch
  where not batch.cancelled and batch.title is not null and not exists (
    select 1 from public.events as event
    where event.link ->> 'url' = batch.url and event.id <> batch.id
  )
  on conflict (id) do update set title = excluded.title, date = excluded.date,
    description = excluded.description, link = excluded.link
    where existing.host = excluded.host and existing.link ->> 'url' = excluded.link ->> 'url'
      and (existing.title, existing.date, existing.description, existing.link) is distinct from
          (excluded.title, excluded.date, excluded.description, excluded.link)
  returning 1
) select (select count(*) from saved) + (select count(*) from removed) + (select count(*) from refreshed);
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
                    print(f"{host}: listing disallowed by robots.txt; clearing existing previews")
                    events.extend(clear_preview(host, url) for url in dict.fromkeys(tracked_by_host[host]))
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
            count = excerpts = thumbnails = 0
            for url in tracked + fresh:
                if robots is not None and not robots.can_fetch(USER_AGENT, url):
                    if url in tracked:
                        events.append(clear_preview(host, url))
                    continue
                sleep(gap)
                try:
                    body, robots_header = fetch(url, include_headers=True)
                except HTTPError as error:
                    if error.code in (404, 410):
                        if url in tracked:
                            events.append(clear_preview(host, url))
                        continue  # A missing page does not establish cancellation.
                    raise
                change = event_change(host, url, body, today, tracked=url in tracked, robots_header=robots_header)
                if change:
                    thumbnail = None
                    if change.image and (robots is None or robots.can_fetch(USER_AGENT, change.image)):
                        sleep(gap)
                        try:
                            thumbnail = fetch_thumbnail(change.image)
                        except (OSError, ValueError, HTTPException):
                            print(f"{host}: optional thumbnail unavailable")
                    events.append(change._replace(image=thumbnail))
                    count += 1
                    excerpts += change.description is not None
                    thumbnails += thumbnail is not None
            print(f"{host}: {count} confirmed updates; {excerpts} excerpts, {thumbnails} thumbnails")
        except (OSError, ValueError, ElementTree.ParseError) as error:
            cli.exit(1, f"{host}: source unavailable ({type(error).__name__}); nothing published.\n")
    if events:
        write_batch(args.batch, events)
    else:
        print("No eligible events or confirmed cancellations found.")


if __name__ == "__main__":
    main()
