import unittest

from calendar_sources import SOURCES, announcements


class CalendarSourcesTest(unittest.TestCase):
    def test_extracts_rss_titles_and_same_site_links_only(self):
        feed = """<rss><channel>
          <item><title>행사 &amp; 상영</title><link>https://lsangdam.org/event/</link></item>
          <item><title>외부 사이트</title><link>https://elsewhere.invalid/event/</link></item>
        </channel></rss>"""
        self.assertEqual(announcements(SOURCES["한국레즈비언상담소"], feed), {
            "https://lsangdam.org/event/": "행사 & 상영",
        })

    def test_accepts_only_fixed_post_routes_and_deduplicates_listing_links(self):
        friends = """<a href="/xe/subscription">목록</a>
          <a href="/xe/notice/123">다른 게시판</a>
          <a href="/xe/subscription/123?source=list"><em>친구사이</em> 상영회</a>"""
        self.assertEqual(announcements(SOURCES["친구사이"], friends), {
            "https://chingusai.net/xe/subscription/123": "친구사이 상영회",
        })
        jeju = """<a href="/?q=tracking&amp;bmode=view&amp;idx=123&amp;t=board">안내</a>
          <a href="/?idx=123&amp;bmode=view">중복</a>
          <a href="/elsewhere?bmode=view&amp;idx=124">다른 게시판</a>"""
        self.assertEqual(announcements(SOURCES["제주퀴어프라이드"], jeju), {
            "https://www.jejuqueerpride.org/?bmode=view&idx=123": "안내",
        })
        with self.assertRaises(ValueError):
            announcements(SOURCES["제주퀴어프라이드"], "<p>게시판을 불러오지 못했어요.</p>")
