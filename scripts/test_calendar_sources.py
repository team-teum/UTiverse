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

    def test_communit_archive_discovers_only_canonical_issue_links(self):
        archive = """<a href="/subscribe">구독하기</a>
          <a href="/login">로그인</a>
          <a href="/p/8">행사 안내</a>
          <a href="/p/8/?from=listing">같은 호</a>
          <a href="/p/issue">다른 페이지</a>
          <a href="https://other.invalid/p/9/">외부 링크</a>"""
        self.assertEqual(announcements(SOURCES["커뮤니T"], archive), {
            "https://communit.stibee.com/p/8/": "행사 안내",
        })

    def test_ddingdong_rss_only_discovers_public_notice_board_routes(self):
        listing = SOURCES["띵동"]
        other_board = """<item><title>후원 보고</title>
          <link>https://ddingdong.kr/finance/?idx=456&amp;bmode=view</link></item>"""
        feed = f"""<rss><channel>{other_board}
          <item><title>공개 행사</title><link>https://ddingdong.kr/notice/?idx=123&amp;bmode=view</link></item>
          <item><title>같은 공지</title><link>https://ddingdong.kr/notice/?bmode=view&amp;idx=123&amp;t=board</link></item>
          <item><title>목록</title><link>https://ddingdong.kr/notice/</link></item>
          <item><title>모호한 주소</title><link>https://ddingdong.kr/notice/?bmode=view&amp;idx=1&amp;idx=2</link></item>
          <item><title>외부 게시판</title><link>https://elsewhere.invalid/notice/?idx=123&amp;bmode=view</link></item>
        </channel></rss>"""
        self.assertEqual(announcements(listing, feed), {
            "https://ddingdong.kr/notice/?bmode=view&idx=123": "공개 행사",
        })
        self.assertEqual(announcements(listing, f"<rss><channel>{other_board}</channel></rss>"), {})
        with self.assertRaises(ValueError):
            announcements(listing, "<html></html>")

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
