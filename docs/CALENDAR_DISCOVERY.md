# 캘린더 행사 후보 수집

운영 **Calendar publication**이 매주 **월요일 08:00 KST** (일요일 `23:00 UTC`)에 실행된다. Actions에서 수동 실행(Run workflow)도 할 수 있다. 공식 공지를 AI가 읽고 행사로 보이는 글을 관리자 페이지의 **올라가기 기다리는 행사**(`private.event_candidates`, `status = 'pending'`)에 넣는다. 캘린더(`public.events`)에는 직접 쓰지 않으며, 관리자가 올려야 공개된다. GitHub 예약 실행은 지연될 수 있다.

필요한 설정: 저장소 Actions 비밀값 `OPENAI_API_KEY`(필수), 변수 `CALENDAR_MODEL`(선택, 기본 `gpt-6-luna`). 키가 없으면 작업이 실패하고 아무것도 넣지 않는다.

| 단체 | 공식 조회 주소 |
|---|---|
| 한국레즈비언상담소 | [공지사항 RSS](https://lsangdam.org/notice/feed/) |
| 친구사이 | [행사신청](https://chingusai.net/xe/subscription) |
| 제주퀴어프라이드 | [공식 홈페이지](https://www.jejuqueerpride.org/) |
| 띵동 | [공식 RSS](https://ddingdong.kr/rss)에서 [공지사항](https://ddingdong.kr/notice/) 글만 확인 |
| 커뮤니T | [T나는 뉴스레터 공개 아카이브](https://communit.stibee.com/)의 개별 호 |

띵동 RSS는 사이트 전체 피드라 공지사항 글이 없는 날도 있다. 후원 보고·상담 관련 게시판 등 다른 경로는 조회하지 않는다. 커뮤니T는 뉴스레터 공개 호만 읽고, 구독·로그인하지 않는다. 주 공지 채널인 [인스타그램](https://www.instagram.com/communit0910/)과 [네이버 블로그](https://blog.naver.com/communit0910)의 목록·RSS는 로봇 규칙에 따라 수집하지 않는다.

캘린더의 인스타그램·X(트위터) 링크는 세 단체의 공식 홈페이지에서 확인한 프로필만 [UI 목록](../web/src/features/calendar/OrganizerSocialLinks.tsx)에 둔다. 행사 주최 이름이 정확히 일치할 때만 아이콘을 표시한다. 발행 작업은 SNS를 읽지 않으며 브라우저도 링크를 열기 전에는 SNS에 요청하지 않는다. 계정 주소가 바뀌면 공식 홈페이지에서 확인해 UI 목록을 갱신한다.

## 무엇을 제안하나요?

- `scripts/publish_calendar_events.py`는 단체마다 공식 목록에서 **아직 읽지 않은 최신 공지 최대 8건**을 읽는다. 공지마다 본문 글자(최대 6,000자)와 본문 이미지·`og:image` 최대 2장을 받아, 이미지를 긴 변 1,536px JPEG로 줄여 OpenAI에 보낸다. 요청은 최소 2초 간격으로 순차 실행하며 `robots.txt`의 제한이 더 엄격하면 그 간격을 적용한다. 요구 간격이 20초를 넘거나 목록을 읽지 못한 단체는 건너뛰고 나머지 단체는 계속한다.
- AI는 공지가 알리는 행사마다 제목, 개최일(끝나는 날), 시간, 장소, 150자 이내 소개를 정해진 JSON 형식으로 답한다. 사무국·상담팀 회의 같은 내부 일정은 빼도록 지시한다. 월간 일정표처럼 한 공지에 행사가 여러 개면 다가오는 행사를 최대 30개까지 각각 후보로 넣고, 원문 주소 뒤에 `#event-1` 같은 표시를 붙여 구분한다. 같은 단체의 같은 날 행사라도 공지가 다르면 별개 후보로 둔다. 실제 중복은 관리자가 확인한다. 신청 마감일·작성일은 개최일로 쓰지 않고, 모르는 칸은 비운다. 개최일이 없거나 이미 지난 행사, 400일보다 먼 날짜는 제안하지 않는다. 소개는 최대 360자이고 연락처로 보이는 패턴이 있으면 비운다. AI가 틀릴 수 있으므로 관리자가 원문 링크로 확인한 뒤 올리거나 고쳐서 올린다.
- 썸네일은 AI에게 보낸 첫 이미지를 긴 변 320px 이하·8KB 이하 WebP(base64)로 다시 인코딩해 후보의 `thumbnail_webp`에 저장한다. 올릴 때 `link.thumbnailWebp`로 그대로 쓴다.
- **신규 후보만 AI로 읽기:** AI가 읽은 공지는 행사 여부와 상관없이 `private.calendar_checked_posts`에 남는다. 이 표, 크롤러 후보(없앤 후보 포함), `private.removed_events`, 이미 공개된 행사의 주소는 새 후보로 다시 제안하지 않는다. 회원이 보낸 미검토 제안만으로는 공식 공지 수집을 건너뛰지 않는다. 공지를 받지 못했거나 AI 요청이 실패한 글은 다음 실행에서 다시 읽는다.
- **공개 후 변경:** 이미 공개된 행사의 원문은 다시 조회하지 않는다. 취소나 일정 변경은 관리자가 `/admin`에서 직접 반영한다.

## 운영

- 단체가 제외를 요청하면 `scripts/calendar_sources.py`의 `SOURCES`에서 해당 주소를 제거하고, 남은 후보와 행사는 관리자 페이지에서 없앤다.
- Actions 로그에 단체별로 읽은 공지 수와 제안한 행사 수가 남는다. 새 공지가 없거나 행사가 아니면 0건이 정상이다. AI 키 오류(401/403)면 작업이 실패하고 아무것도 저장하지 않는다.
- 비용은 공지 한 건에 대략 입력 수천 토큰이라 주 1회 수십 건이어도 월 0.2달러 안팎이다(`gpt-6-luna` 기준 100만 토큰당 입력 $0.10, 출력 $0.50, 2026-12 확인).

선택 진단: Python 3.11 이상과 `Pillow==13.0.0`을 설치한 가상환경에서 `OPENAI_API_KEY`를 넣고 `python -B scripts/publish_calendar_events.py /tmp/utiverse-calendar-batch.sql`로 로컬 SQL 배치를 만들 수 있다(DB에 연결하지 않으며, `--known` 없이 돌리면 최신 공지를 모두 다시 읽는다). 같은 환경에서 `python -B -m unittest discover -s scripts -p 'test_*.py'`를 실행한다. 생성된 SQL에는 소개와 썸네일이 들어 있으므로 공유·커밋하지 않는다.
