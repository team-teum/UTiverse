#!/usr/bin/env python3
"""Fetch and parse the fixed official announcement listings."""

import re
from datetime import date
from html.parser import HTMLParser
from urllib.error import HTTPError
from urllib.parse import parse_qs, urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from urllib.robotparser import RobotFileParser
from xml.etree import ElementTree

USER_AGENT = "UTiverseCalendarPilot/0.1"
MAX_RESPONSE = 2 * 1024 * 1024
COMMUNITY_NEWSLETTER = "https://communit.stibee.com/"
SOURCES = {
    "한국레즈비언상담소": "https://lsangdam.org/notice/feed/",
    "친구사이": "https://chingusai.net/xe/subscription",
    "제주퀴어프라이드": "https://www.jejuqueerpride.org/",
    "띵동": "https://ddingdong.kr/rss",
    "커뮤니T": COMMUNITY_NEWSLETTER,
}


class NoRedirect(HTTPRedirectHandler):
    # A source move needs operator review rather than automatically expanding the crawl.
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def open_public(url):
    request = Request(url, headers={"User-Agent": USER_AGENT})
    return build_opener(NoRedirect()).open(request, timeout=10)


def fetch(url, *, include_headers=False):
    with open_public(url) as response:
        body = response.read(MAX_RESPONSE + 1)
        if len(body) > MAX_RESPONSE:
            raise ValueError("응답 크기 제한을 넘었어요.")
        text = body.decode(response.headers.get_content_charset() or "utf-8-sig")
        if include_headers:
            return text, ",".join(response.headers.get_all("X-Robots-Tag", []))
        return text


def read_robots(url):
    robots = RobotFileParser()
    try:
        rules = fetch(urljoin(url, "/robots.txt"))
    except HTTPError as error:
        if error.code in (404, 410):
            return None
        raise
    robots.parse(rules.splitlines())
    return robots


class ListingLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.href = None
        self.parts = []
        self.links = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.href = dict(attrs).get("href")
            self.parts = []

    def handle_data(self, data):
        if self.href is not None:
            self.parts.append(data)

    def handle_endtag(self, tag):
        if tag == "a" and self.href is not None:
            self.links.append((self.href, " ".join(self.parts)))
            self.href = None


def announcements(listing, body):
    source = urlsplit(listing)
    if source.path in ("/notice/feed/", "/rss"):
        rss = ElementTree.fromstring(body)
        channel = rss.find("channel") if rss.tag == "rss" else None
        if channel is None:
            raise ValueError("RSS 채널을 찾지 못했어요.")
        entries = [(item.findtext("link"), item.findtext("title")) for item in channel.findall("item")]
    else:
        parser = ListingLinks()
        parser.feed(body)
        parser.close()
        entries = parser.links

    posts = {}
    for link, title in entries:
        if not link or not title:
            continue
        title = " ".join("".join(c for c in title if c.isprintable() or c.isspace()).split())
        if not title or title.casefold() in {"read more", "더 보기", "더보기"}:
            continue
        try:
            post = urlsplit(urljoin(listing, link))
        except ValueError:
            continue
        if (post.scheme, post.netloc) != (source.scheme, source.netloc):
            continue
        if source.path == "/xe/subscription":
            path = post.path.rstrip("/")
            prefix, _, post_id = path.rpartition("/")
            if prefix != source.path or not (post_id.isascii() and post_id.isdecimal()):
                continue
            canonical = post._replace(path=path, query="", fragment="").geturl()
        elif listing == COMMUNITY_NEWSLETTER:
            path = post.path.rstrip("/")
            if re.fullmatch(r"/p/[0-9]+", path) is None:
                continue
            canonical = post._replace(path=path + "/", query="", fragment="").geturl()
        elif source.path in ("/", "/rss"):
            board_path = "/notice/" if source.path == "/rss" else "/"
            query = parse_qs(post.query)
            ids = query.get("idx", [])
            if post.path != board_path or query.get("bmode") != ["view"] or len(ids) != 1:
                continue
            if not (ids[0].isascii() and ids[0].isdecimal()):
                continue
            canonical = post._replace(query=f"bmode=view&idx={ids[0]}", fragment="").geturl()
        else:
            if post.path in ("/", source.path):
                continue
            canonical = post._replace(query="", fragment="").geturl()
        posts.setdefault(canonical, title)
    # 띵동's site-wide RSS may have no recent posts from its notice board.
    if not posts and source.path != "/rss":
        raise ValueError("공지 링크를 찾지 못했어요. 원본이나 페이지 형식이 바뀌었는지 확인하세요.")
    return posts


class NewsletterLines(HTMLParser):
    """Read text lines in the Stibee issue, not the page UI or the signup form."""

    BREAKS = {"div", "p", "br", "td", "h1", "h2", "h3", "li"}

    def __init__(self):
        super().__init__()
        self.depth = 0
        self.hidden = False
        self.parts = []
        self.lines = []

    def handle_starttag(self, tag, attrs):
        if tag == "div":
            if self.depth:
                self.depth += 1
            elif "stb-container-full" in (dict(attrs).get("class") or "").split():
                self.depth = 1
        if self.depth:
            if tag in self.BREAKS:
                self.end_line()
            if tag in {"script", "style"}:
                self.hidden = True

    def handle_endtag(self, tag):
        if self.depth:
            if tag in self.BREAKS:
                self.end_line()
            if tag == "div":
                self.depth -= 1
            if tag in {"script", "style"}:
                self.hidden = False

    def handle_data(self, data):
        if self.depth and not self.hidden:
            self.parts.append(data)

    def end_line(self):
        line = " ".join("".join(self.parts).split())
        if line:
            self.lines.append(line)
        self.parts.clear()


def newsletter_event(body, issue_title):
    # A named single-event issue plus one labeled date adjacent to that same event.
    # Never use the mailing date, application deadlines, or unrelated dates in prose.
    headline = re.fullmatch(r"T나는 뉴스레터 #[0-9]+ [^<>]*커뮤니T\s*<([^<>]{1,200})>", issue_title or "")
    if not headline:
        return None
    title = headline[1].strip()
    if not title or not title.isprintable():
        return None
    parser = NewsletterLines()
    parser.feed(body)
    parser.close()
    dates = [(i, line) for i, line in enumerate(parser.lines) if re.match(r"일시\s*:", line)]
    if len(dates) != 1:
        return None
    i, line = dates[0]
    if i == 0 or f"<{title}>" not in parser.lines[i - 1]:
        return None
    day = re.fullmatch(
        r"일시\s*:\s*([0-9]{4})년\s*([0-9]{1,2})월\s*([0-9]{1,2})일"
        r"(?:\s*([월화수목금토일])요일)?(?:\s*(?:오전|오후)?\s*[0-9]{1,2}시(?:\s*[0-9]{1,2}분)?)?",
        line,
    )
    if not day:
        return None
    try:
        start = date(int(day[1]), int(day[2]), int(day[3]))
    except ValueError:
        return None
    if day[4] and day[4] != "월화수목금토일"[start.weekday()]:
        return None
    return title, start
