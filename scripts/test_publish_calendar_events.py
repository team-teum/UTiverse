import io
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from datetime import date
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

from publish_calendar_events import candidate_from, candidates_from, main, read_post, without_schedule_duplicates

HOST = "한국레즈비언상담소"
LISTING = "https://lsangdam.org/notice/feed/"
URL = "https://lsangdam.org/notice/reading/"
TODAY = date(2026, 12, 9)
ANSWER = {
    "title": "연말 낭독회",
    "start_date": "2026-12-20",
    "end_date": None,
    "time": "오후 7시",
    "place": "상담소 교육장",
    "summary": "올해를 함께 돌아보는 낭독회예요.",
}


def feed(*items):
    entries = "".join(f"<item><title>{title}</title><link>{link}</link></item>" for link, title in items)
    return f"<rss><channel>{entries}</channel></rss>"


class CandidateTest(unittest.TestCase):
    def test_keeps_an_upcoming_event_read_from_the_notice_body(self):
        candidate = candidate_from(ANSWER, HOST, URL, TODAY, "thumb")
        self.assertEqual(candidate, (URL, "연말 낭독회", "2026-12-20", None, "오후 7시", "상담소 교육장", HOST,
                                     "올해를 함께 돌아보는 낭독회예요.", "https://lsangdam.org/", "thumb"))

    def test_rejects_non_events_and_answers_without_a_usable_upcoming_date(self):
        for answer in (
            {**ANSWER, "start_date": None},
            {**ANSWER, "start_date": "2026-12-08"},
            {**ANSWER, "start_date": "2026-02-30"},
            {**ANSWER, "start_date": "12월 20일"},
            {**ANSWER, "start_date": "2028-12-20"},
            {**ANSWER, "title": None},
            {**ANSWER, "title": "  "},
            {**ANSWER, "title": "낭독회" * 50},
            "not an object",
        ):
            with self.subTest(answer=answer):
                self.assertIsNone(candidate_from(answer, HOST, URL, TODAY, None))

    def test_keeps_a_running_multi_day_event_and_drops_implausible_end_dates(self):
        running = candidate_from({**ANSWER, "start_date": "2026-12-01", "end_date": "2026-12-31"}, HOST, URL, TODAY, None)
        self.assertEqual((running.date, running.end_date), ("2026-12-01", "2026-12-31"))
        backwards = candidate_from({**ANSWER, "end_date": "2026-12-19"}, HOST, URL, TODAY, None)
        self.assertIsNone(backwards.end_date)

    def test_a_monthly_schedule_yields_each_upcoming_event_once(self):
        answer = {"events": [
            {**ANSWER, "title": "풋살 소모임", "start_date": "2026-12-12"},
            {**ANSWER, "start_date": "2026-12-01"},
            ANSWER,
            ANSWER,
        ]}
        found = candidates_from(answer, HOST, URL, TODAY, None)
        self.assertEqual([(c.source_url, c.title) for c in found],
                         [(URL + "#event-1", "풋살 소모임"), (URL + "#event-2", "연말 낭독회")])
        self.assertEqual(candidates_from({"events": []}, HOST, URL, TODAY, None), [])
        self.assertEqual(candidates_from({"events": [ANSWER]}, HOST, URL, TODAY, None)[0].source_url, URL)

    def test_a_dedicated_notice_wins_over_the_same_day_schedule_entry(self):
        schedule = candidates_from({"events": [
            {**ANSWER, "title": "[우물가] 낭독회"},
            {**ANSWER, "title": "풋살 소모임", "start_date": "2026-12-19"},
        ]}, HOST, URL, TODAY, None)
        dedicated = candidates_from({"events": [ANSWER]}, HOST, URL + "reading/", TODAY, None)
        kept = without_schedule_duplicates([schedule, dedicated])
        self.assertEqual([[c.title for c in post] for post in kept], [["풋살 소모임"], ["연말 낭독회"]])

    def test_omits_contact_details_and_unbounded_fields(self):
        candidate = candidate_from({**ANSWER, "summary": "문의: 010-1234-5678", "place": None, "time": "x" * 41},
                                   HOST, URL, TODAY, None)
        self.assertEqual((candidate.description, candidate.place, candidate.time), ("", "", None))
        named = candidate_from({**ANSWER, "summary": "<무지개돌봄> 4차 교육이에요."}, HOST, URL, TODAY, None)
        self.assertEqual(named.description, "〈무지개돌봄〉 4차 교육이에요.")


class PostPageTest(unittest.TestCase):
    def test_reads_visible_text_and_poster_images_only(self):
        body = """<head><meta property="og:image" content="/poster.jpg"><script>var x = 1;</script></head>
          <body><nav>메뉴</nav><h1>연말 낭독회</h1><p>일시: 12월 20일<br>장소: 교육장</p>
          <img src="https://cdn.example.org/a/info.PNG"><img src="/icon.svg"><img src="data:image/png;base64,AA">
          <img data-src="/poster.jpg#top"><footer>주소</footer></body>"""
        text, images = read_post(URL, body)
        self.assertEqual(text, "연말 낭독회\n일시: 12월 20일\n장소: 교육장")
        self.assertEqual(images, ["https://lsangdam.org/poster.jpg", "https://cdn.example.org/a/info.PNG"])


class SuggestionRunTest(unittest.TestCase):
    def run_main(self, listing, pages, answers, *, known=()):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        batch = Path(directory.name) / "batch.sql"
        known_path = Path(directory.name) / "known.csv"
        known_path.write_text("".join(f"{url}\n" for url in known))
        with (
            patch("sys.argv", ["suggest", str(batch), "--known", str(known_path)]),
            patch.dict("os.environ", {"OPENAI_API_KEY": "test-key"}),
            patch("publish_calendar_events.SOURCES", {HOST: LISTING}),
            patch("publish_calendar_events.read_robots", return_value=None),
            patch("publish_calendar_events.sleep"),
            patch("publish_calendar_events.fetch", side_effect=[listing, *pages]) as fetch,
            patch("publish_calendar_events.fetch_image", return_value=None),
            patch("publish_calendar_events.ask_model", side_effect=answers) as ask,
            redirect_stdout(io.StringIO()) as out,
        ):
            main()
        return (batch.read_text() if batch.exists() else None), fetch, ask, out.getvalue()

    def test_suggests_events_records_read_notices_and_skips_known_ones(self):
        other = "https://lsangdam.org/notice/report/"
        listing = feed((URL, "낭독회 안내"), (other, "활동 보고"), ("https://lsangdam.org/notice/old/", "이미 읽은 글"))
        sql, fetch, ask, _ = self.run_main(listing, ["<p>낭독회</p>", "<p>보고</p>"],
                                           [{"events": [ANSWER]}, {"events": []}],
                                           known=["https://lsangdam.org/notice/old/"])
        self.assertEqual(fetch.call_count, 3)
        self.assertEqual(ask.call_count, 2)
        candidates, checked = sql.split("\\copy checked_batch")
        self.assertIn(f"{URL},연말 낭독회,2026-12-20", candidates)
        self.assertNotIn(other + ",", candidates)
        self.assertIn(URL, checked)
        self.assertIn(other, checked)
        self.assertIn("on conflict (source_url) do nothing", sql)

    def test_a_failed_ai_request_leaves_the_notice_for_the_next_run(self):
        error = HTTPError(URL, 500, "server error", {}, None)
        sql, _, _, out = self.run_main(feed((URL, "낭독회 안내")), ["<p>낭독회</p>"], [error])
        self.assertIsNone(sql)
        self.assertIn("will retry next run", out)

    def test_requires_an_api_key(self):
        with (
            patch("sys.argv", ["suggest", "/nonexistent/batch.sql"]),
            patch.dict("os.environ", {"OPENAI_API_KEY": ""}),
            redirect_stderr(io.StringIO()),
            self.assertRaises(SystemExit),
        ):
            main()


class ThumbnailTest(unittest.TestCase):
    def test_thumbnail_reencodes_only_a_valid_static_raster(self):
        try:
            from PIL import Image
        except ImportError:
            self.skipTest("Thumbnail decoder not installed")
        import base64
        from calendar_previews import raster_thumbnail

        original = io.BytesIO()
        Image.new("RGBA", (640, 480), (255, 0, 0, 120)).save(original, "PNG", exif=b"Exif\x00\x00")
        thumbnail = raster_thumbnail(original.getvalue())
        self.assertIsNotNone(thumbnail)
        encoded = base64.b64decode(thumbnail)
        self.assertLessEqual(len(encoded), 8_000)
        with Image.open(io.BytesIO(encoded)) as image:
            self.assertEqual(image.format, "WEBP")
            self.assertEqual(image.size, (320, 240))
            self.assertNotIn("exif", image.info)
        self.assertIsNone(raster_thumbnail(b"<svg xmlns='http://www.w3.org/2000/svg'/>"))


if __name__ == "__main__":
    unittest.main()
