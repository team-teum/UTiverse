import io
import json
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from datetime import date
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.error import HTTPError

from publish_calendar_events import CANCELLED, event_change, main

HOST = "친구사이"
LISTING = "https://chingusai.net/xe/subscription"
URL = f"{LISTING}/123"
TODAY = date(2026, 12, 6)
EVENT = {
    "@type": "Event",
    "name": '공개 행사, "상영"',
    "startDate": "2030-04-01T15:00:00Z",
    "organizer": {"name": HOST},
    "location": {"name": "not imported"},
}


def page(*events):
    return f'<script type="application/ld+json">{json.dumps({"@graph": events})}</script>'


class CalendarPublicationTest(unittest.TestCase):
    def test_uses_only_public_fields_and_keeps_id_when_date_changes(self):
        first = event_change(HOST, URL, page(EVENT), TODAY)
        updated = event_change(HOST, URL, page({**EVENT, "startDate": "2030-04-03"}), TODAY)
        self.assertEqual(first[0], updated[0])
        self.assertEqual(first[1:], (EVENT["name"], "2030-04-02", HOST, URL, "https://chingusai.net/xe/", False))

    def test_can_list_a_public_notice_for_a_members_only_event(self):
        notice = page({**EVENT, "audience": {"audienceType": "회원만"}})
        self.assertEqual(event_change(HOST, URL, notice, TODAY), event_change(HOST, URL, page(EVENT), TODAY))
        self.assertIsNotNone(event_change(HOST, URL, notice, TODAY))

    def test_skips_notices_with_no_unambiguous_event_date(self):
        for body in (
            '<p>신청 마감: 2030년 4월 1일</p>',
            page({**EVENT, "@type": "Article"}),
            page({**EVENT, "organizer": {"name": "another organization"}}),
            page({**EVENT, "eventStatus": "https://schema.org/EventCancelled"}),
            page({**EVENT, "startDate": "2030-04"}),
            page({**EVENT, "startDate": "2030-02-30"}),
            page({**EVENT, "startDate": "2026-12-05"}),
            page(EVENT, {**EVENT, "startDate": "2030-04-03"}),
        ):
            with self.subTest(body=body):
                self.assertIsNone(event_change(HOST, URL, body, TODAY))

    def test_requires_explicit_unambiguous_cancellation_of_a_tracked_event(self):
        cancelled = {**EVENT, "eventStatus": CANCELLED}
        self.assertIsNone(event_change(HOST, URL, page(cancelled), TODAY))
        self.assertIsNone(event_change(HOST, URL, page(cancelled, EVENT), TODAY, tracked=True))
        self.assertIsNone(event_change(HOST, URL, page({**cancelled, "organizer": {"name": "another organization"}}), TODAY, tracked=True))
        change = event_change(HOST, URL, page(cancelled), TODAY, tracked=True)
        self.assertEqual(change[0], event_change(HOST, URL, page(EVENT), TODAY)[0])
        self.assertTrue(change[-1])

    def test_processes_the_official_listing_without_an_approval_step(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "batch.sql"
            with (
                patch("sys.argv", ["publish", str(path)]),
                patch("publish_calendar_events.SOURCES", {HOST: LISTING}),
                patch("publish_calendar_events.read_robots", return_value=None),
                patch("publish_calendar_events.sleep"),
                patch("publish_calendar_events.fetch", side_effect=[f'<a href="{URL}">공지</a>', page(EVENT)]),
                redirect_stdout(io.StringIO()),
            ):
                main()
            self.assertIn('"공개 행사, ""상영"""', path.read_text())
            self.assertNotIn("not imported", path.read_text())

    def test_notice_requiring_login_is_not_published(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "batch.sql"
            with (
                patch("sys.argv", ["publish", str(path)]),
                patch("publish_calendar_events.SOURCES", {HOST: LISTING}),
                patch("publish_calendar_events.read_robots", return_value=None),
                patch("publish_calendar_events.sleep"),
                patch("publish_calendar_events.fetch", side_effect=[
                    f'<a href="{URL}">공지</a>', HTTPError(URL, 401, "login required", None, None),
                ]),
                redirect_stderr(io.StringIO()),
                self.assertRaises(SystemExit),
            ):
                main()
            self.assertFalse(path.exists())

    def test_limits_requests_and_rechecks_tracked_urls_off_the_listing(self):
        links = [f"{LISTING}/{number}" for number in range(1, 5)]
        tracked_links = [f"{LISTING}/{number}" for number in range(10, 14)]
        listing = "".join(f'<a href="{url}">공지</a>' for url in links)
        cancelled = page({**EVENT, "eventStatus": CANCELLED})
        robots = Mock()
        robots.can_fetch.side_effect = lambda _agent, url: url != links[1]
        robots.crawl_delay.return_value = 5
        robots.request_rate.return_value = None
        missing = HTTPError(tracked_links[1], 404, "missing", None, None)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "batch.sql"
            tracked = Path(directory) / "tracked.csv"
            tracked.write_text("".join(f"{HOST},{url}\n" for url in tracked_links))
            with (
                patch("sys.argv", ["publish", str(path), "--tracked", str(tracked)]),
                patch("publish_calendar_events.SOURCES", {HOST: LISTING}),
                patch("publish_calendar_events.read_robots", return_value=robots),
                patch("publish_calendar_events.sleep") as sleep,
                patch("publish_calendar_events.fetch", side_effect=[listing, cancelled, missing, "", page(EVENT)]) as fetch,
                redirect_stdout(io.StringIO()),
            ):
                main()
            self.assertEqual([call.args[0] for call in fetch.call_args_list], [LISTING, *tracked_links[:3], links[0]])
            self.assertEqual([call.args[0] for call in sleep.call_args_list], [5] * 5)
            self.assertIn(f"{tracked_links[0]},", path.read_text())
            self.assertNotIn(tracked_links[1], path.read_text())
