#!/usr/bin/env python3
"""Suggest calendar events from official listings for admin review.

An AI model reads each new notice (text and up to two images) and says whether it
announces an upcoming event. Events go to private.event_candidates as 'pending';
nothing is published to public.events from here. Every notice the model read is
recorded in private.calendar_checked_posts so it is never read or suggested again.
"""

from __future__ import annotations

import argparse
import base64
import csv
import io
import json
import os
import re
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from http.client import HTTPException
from pathlib import Path
from time import sleep
from typing import NamedTuple
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree

from calendar_previews import MAX_IMAGE_BYTES, excerpt, raster_thumbnail
from calendar_sources import COMMUNITY_NEWSLETTER, SOURCES, USER_AGENT, announcements, fetch, open_public, read_robots

ORGANIZERS = {
    "한국레즈비언상담소": "https://lsangdam.org/",
    "친구사이": "https://chingusai.net/xe/",
    "제주퀴어프라이드": "https://www.jejuqueerpride.org/",
    "띵동": "https://ddingdong.kr/",
    "커뮤니T": COMMUNITY_NEWSLETTER,
}
KST = timezone(timedelta(hours=9))
MAX_POSTS_PER_SOURCE = 8
MAX_IMAGES_PER_POST = 2
MAX_POST_TEXT = 6000
MIN_REQUEST_GAP = 2
OPENAI_URL = "https://api.openai.com/v1/chat/completions"
DEFAULT_MODEL = "gpt-6-luna"


class Candidate(NamedTuple):
    source_url: str
    title: str
    date: str
    end_date: str | None
    time: str | None
    place: str
    host: str
    description: str
    organizer_url: str
    thumbnail_webp: str | None


class PostPage(HTMLParser):
    """Visible text lines and image addresses of a notice page."""

    SKIP = {"script", "style", "noscript", "nav", "header", "footer", "form", "svg", "template"}
    BREAKS = {"p", "div", "br", "li", "tr", "td", "h1", "h2", "h3", "h4", "section", "article"}

    def __init__(self):
        super().__init__()
        self.skipping = 0
        self.parts = []
        self.lines = []
        self.images = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in self.SKIP:
            self.skipping += 1
        elif tag in self.BREAKS:
            self.end_line()
        if tag == "meta" and (attrs.get("property") or "").lower() == "og:image" and attrs.get("content"):
            self.images.append(attrs["content"])
        elif tag == "img" and not self.skipping:
            self.images.append(attrs.get("data-src") or attrs.get("src") or "")

    def handle_endtag(self, tag):
        if tag in self.SKIP and self.skipping:
            self.skipping -= 1
        elif tag in self.BREAKS:
            self.end_line()

    def handle_data(self, data):
        if not self.skipping:
            self.parts.append(data)

    def end_line(self):
        line = " ".join("".join(self.parts).split())
        if line:
            self.lines.append(line)
        self.parts.clear()

    def close(self):
        super().close()
        self.end_line()


def read_post(url, body):
    """Return the notice's text (bounded) and the HTTPS raster images it shows."""
    page = PostPage()
    page.feed(body)
    page.close()
    text = "\n".join(page.lines)[:MAX_POST_TEXT]
    images = []
    for value in page.images:
        if not value or value.startswith("data:"):
            continue
        try:
            target = urlsplit(urljoin(url, value.strip()))
        except ValueError:
            continue
        if target.scheme == "https" and re.search(r"\.(?:jpe?g|png|webp)$", target.path, re.I):
            address = target._replace(fragment="").geturl()
            if address not in images:
                images.append(address)
    return text, images


def fetch_image(url):
    with open_public(url) as response:
        if response.headers.get_content_type() not in {"image/jpeg", "image/png", "image/webp"}:
            return None
        data = response.read(MAX_IMAGE_BYTES + 1)
    return data if len(data) <= MAX_IMAGE_BYTES else None


def model_image(data):
    """Downscale a poster so the model can read it without paying for full resolution."""
    from PIL import Image, ImageOps

    try:
        with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as src:
            if src.width * src.height > 24_000_000:
                return None
            img = ImageOps.exif_transpose(src).convert("RGB")
            img.thumbnail((1536, 1536))
            out = io.BytesIO()
            img.save(out, "JPEG", quality=85)
    except (OSError, ValueError, Image.DecompressionBombError):
        return None
    return "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode("ascii")


EVENT_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["title", "start_date", "end_date", "time", "place", "summary"],
    "properties": {
        "title": {"type": ["string", "null"]},
        "start_date": {"type": ["string", "null"], "description": "YYYY-MM-DD"},
        "end_date": {"type": ["string", "null"], "description": "YYYY-MM-DD, only for multi-day events"},
        "time": {"type": ["string", "null"], "description": "e.g. 오후 7시 or 19:00-21:00"},
        "place": {"type": ["string", "null"]},
        "summary": {"type": ["string", "null"], "description": "1-2 Korean sentences, at most 150 characters"},
    },
}
SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["events"],
    "properties": {"events": {"type": "array", "items": EVENT_SCHEMA}},
}

INSTRUCTIONS = """너는 한국 퀴어 단체의 공지 글을 읽고 캘린더에 올릴 행사를 찾는 도우미야.
오늘은 {today}이고, 글을 올린 단체는 「{host}」야.

- 글이 알리는 행사(모임, 상영회, 낭독회, 강연, 교육, 집회, 축제, 전시, 온라인 행사 등 사람들이 특정 날짜에 모이거나 참여하는 일)를 events에 하나씩 넣어.
- 월간 일정표처럼 행사가 여러 개면 오늘 이후 열리는 행사를 모두 따로 넣어(최대 30개). 이미 끝난 행사는 빼.
- 외부 사람이나 회원이 참여할 수 있는 행사만 넣어. 사무국·상담팀·운영위원회 회의, 내부 워크숍처럼 활동가끼리 하는 일정은 빼.
- 활동 보고, 후기, 성명, 채용, 후원 요청처럼 행사를 알리는 글이 아니면 events는 빈 배열이야.
- 날짜는 글이나 이미지에 적힌 개최일만 써. 신청 마감일, 글 작성일은 개최일이 아니야. 연도가 빠졌으면 오늘 이후 가장 가까운 날짜로 해석해. 개최일을 알 수 없으면 start_date=null.
- 제목은 글에 적힌 행사 이름을 그대로 짧게 써. 장소는 글에 적힌 대로(온라인이면 "온라인"). 없는 정보는 지어내지 말고 null.
- summary는 행사 내용을 150자 이내 한두 문장으로. 주소는 place에만 쓰고, 연락처, 계좌, 링크, 참가자 개인정보는 넣지 마."""


def ask_model(host, listing_title, url, text, images, today, *, api_key, model):
    content = [{"type": "text", "text": f"글 제목: {listing_title}\n글 주소: {url}\n\n본문:\n{text or '(본문 텍스트 없음)'}"}]
    content += [{"type": "image_url", "image_url": {"url": image}} for image in images]
    payload = {
        "model": model,
        "reasoning_effort": "low",
        "messages": [
            {"role": "developer", "content": INSTRUCTIONS.format(today=today.isoformat(), host=host)},
            {"role": "user", "content": content},
        ],
        "response_format": {"type": "json_schema", "json_schema": {"name": "event", "strict": True, "schema": SCHEMA}},
    }
    request = Request(OPENAI_URL, data=json.dumps(payload).encode(), method="POST", headers={
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    })
    with urlopen(request, timeout=90) as response:
        reply = json.load(response)
    return json.loads(reply["choices"][0]["message"]["content"])


def clean_text(value, limit):
    if not isinstance(value, str):
        return None
    text = " ".join(value.split())
    if not text or not text.isprintable() or len(text) > limit:
        return None
    return text


def parse_day(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def summary_text(value):
    # Event names are often written as <이름>; keep them instead of dropping the summary.
    if not isinstance(value, str):
        return ""
    return excerpt(value.replace("<", "〈").replace(">", "〉")) or ""


def candidate_from(answer, host, url, today, thumbnail):
    """Keep only a well-formed event that has not happened yet."""
    if not isinstance(answer, dict):
        return None
    title = clean_text(answer.get("title"), 120)
    start = parse_day(answer.get("start_date"))
    end = parse_day(answer.get("end_date"))
    if title is None or start is None:
        return None
    if end is not None and (end <= start or end - start > timedelta(days=60)):
        end = None
    if (end or start) < today or start > today + timedelta(days=400):
        return None
    return Candidate(
        source_url=url,
        title=title,
        date=start.isoformat(),
        end_date=end.isoformat() if end else None,
        time=clean_text(answer.get("time"), 40),
        place=clean_text(answer.get("place"), 120) or "",
        host=host,
        description=summary_text(answer.get("summary")),
        organizer_url=ORGANIZERS[host],
        thumbnail_webp=thumbnail,
    )


def candidates_from(answer, host, url, today, thumbnail):
    """All upcoming events of one notice. A monthly schedule lists several, and the
    notice is read only once, so each gets its own source_url: the notice URL plus
    a fragment (the link still opens the notice)."""
    events = answer.get("events") if isinstance(answer, dict) else None
    if not isinstance(events, list):
        return []
    found = []
    seen = set()
    for event in events[:30]:
        candidate = candidate_from(event, host, url, today, thumbnail)
        if candidate and (candidate.title, candidate.date) not in seen:
            seen.add((candidate.title, candidate.date))
            found.append(candidate)
    if len(found) == 1:
        return found
    return [c._replace(source_url=f"{url}#event-{i + 1}") for i, c in enumerate(found)]


def without_schedule_duplicates(posts):
    """Drop schedule entries that an organizer's own notice for the event already covers.

    A monthly schedule repeats events that also have their own, more detailed notice,
    under a shorter name. Same organizer and same day is the signal; the dedicated
    notice (a post with one event) wins.
    """
    dedicated = {c.date for post in posts if len(post) == 1 for c in post}
    return [post if len(post) == 1 else [c for c in post if c.date not in dedicated] for post in posts]


def write_batch(path, candidates, checked):
    # COPY treats crawled fields as data; no crawled text is interpolated into SQL.
    with path.open("x", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        stream.write("""begin;
create temp table candidate_batch (
  source_url text, title text, date date, end_date date, time text, place text, host text,
  description text, organizer_url text, thumbnail_webp text
) on commit drop;
create temp table checked_batch (url text) on commit drop;
\\copy candidate_batch from stdin with (format csv)
""")
        writer.writerows(candidates)
        stream.write("\\.\n\\copy checked_batch from stdin with (format csv)\n")
        writer.writerows([url] for url in checked)
        stream.write("""\\.
with checked as (
  insert into private.calendar_checked_posts (url)
  select url from checked_batch
  on conflict (url) do nothing
  returning 1
), suggested as (
  insert into private.event_candidates (source, source_url, title, date, end_date, time, place, host,
    description, organizer_url, thumbnail_webp)
  select 'crawler', source_url, title, date, end_date, time, coalesce(place, ''), host,
    coalesce(description, ''), organizer_url, thumbnail_webp
  from candidate_batch as batch
  where not exists (
    select 1 from public.events as event where event.link ->> 'url' = batch.source_url
  ) and not (
    -- A schedule entry whose day already has a candidate or event from another notice.
    batch.source_url like '%#event-%' and (exists (
      select 1 from private.event_candidates as other
      where other.host = batch.host and other.date = batch.date
        and split_part(other.source_url, '#', 1) <> split_part(batch.source_url, '#', 1)
    ) or exists (
      select 1 from public.events as event
      where event.host = batch.host and event.date = batch.date
        and split_part(event.link ->> 'url', '#', 1) <> split_part(batch.source_url, '#', 1)
    ))
  ) and not exists (
    select 1 from private.removed_events as removed where removed.source_url = batch.source_url
  )
  on conflict (source_url) do nothing
  returning 1
) select (select count(*) from suggested);
commit;
""")


def read_known(path):
    if path is None:
        return set()
    with path.open(encoding="utf-8", newline="") as stream:
        return {row[0] for row in csv.reader(stream) if row}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("batch", type=Path)
    cli.add_argument("--known", type=Path, help="CSV of notice URLs already read or suggested; never read again")
    args = cli.parse_args()
    api_key = os.getenv("OPENAI_API_KEY", "")
    if not api_key:
        cli.exit(1, "OPENAI_API_KEY is not set; nothing suggested.\n")
    model = os.getenv("CALENDAR_MODEL") or DEFAULT_MODEL
    known = read_known(args.known)
    today = datetime.now(KST).date()
    candidates = []
    checked = []
    for host, listing in SOURCES.items():
        try:
            robots = read_robots(listing)
            gap = MIN_REQUEST_GAP
            if robots is not None:
                if not robots.can_fetch(USER_AGENT, listing):
                    print(f"{host}: listing disallowed by robots.txt; skipped")
                    continue
                rate = robots.request_rate(USER_AGENT)
                gap = max(gap, robots.crawl_delay(USER_AGENT) or 0, rate.seconds if rate else 0)
                if gap > 20:
                    print(f"{host}: requested crawl interval exceeds job budget; skipped")
                    continue
            sleep(gap)
            posts = announcements(listing, fetch(listing))
        except (OSError, ValueError, ElementTree.ParseError) as error:
            # One unreachable organizer should not hold back the others' suggestions.
            print(f"{host}: source unavailable ({type(error).__name__}); skipped")
            continue
        fresh = [(url, title) for url, title in posts.items() if url not in known][:MAX_POSTS_PER_SOURCE]
        found = read = 0
        host_candidates = []
        for url, listing_title in fresh:
            if robots is not None and not robots.can_fetch(USER_AGENT, url):
                continue
            sleep(gap)
            try:
                body = fetch(url)
            except (OSError, ValueError, HTTPException):
                print(f"{host}: a notice could not be read; will retry next run")
                continue
            text, image_urls = read_post(url, body)
            images = []
            thumbnail = None
            for image_url in image_urls[:MAX_IMAGES_PER_POST]:
                if robots is not None and urlsplit(image_url).netloc == urlsplit(url).netloc \
                        and not robots.can_fetch(USER_AGENT, image_url):
                    continue
                sleep(gap)
                try:
                    data = fetch_image(image_url)
                except (OSError, ValueError, HTTPException):
                    continue
                if data is None:
                    continue
                encoded = model_image(data)
                if encoded:
                    images.append(encoded)
                    thumbnail = thumbnail or raster_thumbnail(data)
            try:
                answer = ask_model(host, listing_title, url, text, images, today, api_key=api_key, model=model)
            except HTTPError as error:
                if error.code in (401, 403):
                    cli.exit(1, f"AI request refused ({error.code}); check OPENAI_API_KEY. Nothing suggested.\n")
                print(f"{host}: AI request failed ({error.code}); will retry next run")
                continue
            except (URLError, OSError, ValueError, KeyError, IndexError, TypeError, HTTPException) as error:
                print(f"{host}: AI answer unusable ({type(error).__name__}); will retry next run")
                continue
            read += 1
            checked.append(url)
            from_post = candidates_from(answer, host, url, today, thumbnail)
            host_candidates.append(from_post)
        host_candidates = without_schedule_duplicates(host_candidates)
        candidates += [candidate for post in host_candidates for candidate in post]
        found = sum(map(len, host_candidates))
        print(f"{host}: {read} new notices read; {found} upcoming events suggested")
    if checked:
        write_batch(args.batch, candidates, checked)
    else:
        print("No new notices to read.")


if __name__ == "__main__":
    main()
