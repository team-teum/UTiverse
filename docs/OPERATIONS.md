# 운영·인수인계

## 소유권

GitHub, Cloudflare, Supabase, 지원 메일과 결제·도메인 갱신은 팀이 관리한다. 현재 Cloudflare Worker는 초기 운영자의 계정에 있다. 인수인계 시 새 담당자가 각 서비스와 지원 메일함에 접근해 배포 기록을 읽고 앱을 확인한 뒤, 이전 담당자 권한을 회수하고 그 사람에게 묶인 자격 증명을 교체한다. 개인 계정을 공유하지 않는다. 가능하면 관리자 두 명을 둔다.

## 배포와 롤백

- [CI / Deploy](../.github/workflows/ci.yml)가 유일한 운영 배포 경로다. `main` push에서 로컬 DB 계약 테스트와 웹 검사·빌드 후 **호스팅 DB 마이그레이션 → Cloudflare Worker 배포**를 실행한다. 실패하면 다음 단계로 진행하지 않는다. Actions에서 `main`의 **Run workflow**는 DB 계약·웹 검사와 마이그레이션 드라이런만 수행한다(운영 쓰기나 Worker 배포 없음). Supabase의 별도 GitHub 배포는 켜지 않는다.
- 장애 때는 Actions 로그와 서비스 상태부터 확인한다. 웹을 롤백하기 전에 현재 DB/API와 이전 웹의 호환성을 확인한다. 예를 들어 댓글 알림의 `star_owner_id`를 제거한 DB에서는 해당 컬럼을 읽던 웹으로 되돌리지 않는다. 운영 DB 초기화는 롤백이 아니다. 앱은 로컬·운영 모두 Supabase만 사용하며 연결 실패 시 다른 저장소로 전환하지 않는다.
- 배포는 로컬 리허설 데이터를 복사하지 않는다. 예시 이웃 재등록이 필요하면 DB 담당자가 내용을 확인한 [`sandbox-neighbors.sql`](../supabase/fixtures/sandbox-neighbors.sql)만 운영 SQL Editor에서 실행한다. 이 시드는 Auth 계정을 만들지 않는다.

## 설정과 비밀

| 위치 | 설정 |
|---|---|
| GitHub Actions Secrets | `SUPABASE_SESSION_DB_URL`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` |
| GitHub Actions Variables | `VITE_SUPABASE_URL`(Project URL), `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPPORT_EMAIL` |
| Cloudflare 운영 Worker Secrets | `WEB_PUSH_SUPABASE_KEY`는 알림 배달과 삭제된 별 사진 정리에 사용한다. [Web Push 설정](WEB_PUSH.md)의 VAPID 값은 선택이다. 운영 DB 접속 URI는 Worker에 전달하지 않는다. |

- Supabase Dashboard **Connect → Session pooler → URI**에서 운영 프로젝트의 IPv4 세션 풀러(`*.pooler.supabase.com:5432`, `postgres.<project-ref>`, `/postgres`)를 선택한다. DB 비밀번호를 URL 인코딩이 필요한 경우에만 인코딩해 넣고 별도 쿼리 매개변수는 붙이지 않는다. Dashboard에서 SSL을 강제한다. IPv6 직접 연결이나 Transaction pooler로 자동 전환하지 않는다.
- 브라우저에는 `sb_publishable_…` 공개 키만 전달한다. 비밀 값(DB URI, 서비스 키 등)은 Git·브라우저 환경 변수·로그·채팅에 넣지 않는다. 운영자 복구 자료는 팀 비밀번호 관리자에 둔다.

## Supabase 설정과 배포 후 확인

- **Data API:** 노출 스키마는 `public`만 둔다. 브라우저 역할에 `private` 스키마 `USAGE`를 부여하지 않는다. 공개 RPC는 호출자 권한을 쓰고 RLS 우회 구현은 `private`에 둔다. 보안 변경 후 [Security Advisor](https://supabase.com/dashboard/project/_/advisors/security)의 0028·0029 및 공개 API를 확인한다. `rls_auto_enable()`의 DDL 트리거는 유지하되 브라우저 실행은 막는다.
- **Authentication:** 이메일·비밀번호 로그인만 지원한다. 익명 Auth 가입·이메일 확인은 끄고 비밀번호 최소 길이는 8자 이상으로 둔다. Email 제공자의 **Require current password when changing password**를 켠다. **URL Configuration**의 Site URL은 운영 앱 HTTPS 주소로 설정하고 불필요한 localhost·와일드카드 리디렉션을 제거한다. 이메일 주소만으로 소유권을 판단하지 않는다.
- **배포 확인:** 비로그인 창에서 우주와 공개 글을 연다. Auth·권한 변경 시 서로 다른 테스트 계정으로 가입·로그인, 글 작성·두 번째 계정의 댓글, 수신자만 보는 알림과 올바른 댓글 링크, 새로고침·로그아웃을 확인한다. 테스트 데이터는 확인 후 정리한다.
- **비밀번호 확인:** 운영 테스트 계정으로 틀린 현재 비밀번호가 거절되는지, 정상 변경 후 이전 암호로는 로그인할 수 없는지 확인한다. 잊어버린 비밀번호 재설정은 별개이며 [운영 SMTP](https://supabase.com/docs/guides/auth/auth-smtp)와 이메일 링크 흐름을 확인하기 전에는 재설정·이메일 확인을 확대하지 않는다. 기본 메일 발송은 프로젝트 팀 주소로 제한된다.
- **DB 점검:** 자주 읽지 않는 인덱스라도 삭제 연쇄 처리에 필요할 수 있으므로 사용 횟수 0만으로 삭제하지 않는다. `comment_notifications`의 `(star_id, comment_id)` FK는 `comment_id`로 시작하는 기본 키로 후보를 찾을 수 있다. 실제 지연이 있으면 실행 계획을 먼저 확인한다.

## 관리자 페이지

- 앱 주소 뒤에 `/admin`을 붙여 연다. PC용이다. 행사 올리기·내리기와 신고 확인을 여기서 한다.
- 아이디 `admin`은 Auth 계정 `admin@utiverse.local`이다. 비밀번호는 저장소·채팅에 두지 않고 팀 비밀번호 관리자에 둔다. 처음 한 번 Dashboard **Authentication → Users → Add user**에서 이 이메일로 계정을 만들고(**Auto Confirm User** 켜기), SQL Editor에서 권한을 준다: `insert into private.admins (user_id) select id from auth.users where email = 'admin@utiverse.local';`
- 비밀번호를 바꿀 때는 Dashboard에서 그 계정의 비밀번호를 바꾼다. 관리자를 빼려면 `private.admins`에서 지운다.

## 신고 검토

- `/admin`의 **신고 확인**에서 글·댓글별로 사유, 메모, 원문을 함께 본다. 「글 지우기」는 글을 지우고 `private.moderation_removals`에 근거를 남기며, 「문제없음」은 신고만 닫는다. 이전 신고 기록은 Supabase Dashboard의 `public.reports`에서 사유(`reason`), 선택 메모(`details`), 신고 당시 본문(`reported_body`)을 함께 확인한다. 메모와 스냅샷은 필요한 운영자만 읽는다. 다른 사람과 공유할 때 실명·연락처·타인의 정체성을 그대로 옮기지 않는다.
- 별을 지우면 새 사진 링크 발급이 중단되고 Worker가 다음 예약 실행에서 Storage API로 객체를 지운다. 실패하면 다음 실행에 다시 시도하므로, 정리가 밀리면 Worker 로그와 `private.star_photo_removals`를 확인한다.
- 글·댓글·프로필의 AI 검사는 계정당 최근 1분에 12회, 최근 1시간에 120회까지 요청할 수 있다. AI를 부르지 않는 연락처 검사는 이 한도에 포함하지 않는다.
- 신고 사유는 출발점이다. ‘그루밍’, ‘차별’, ‘아웃팅’ 같은 단어만으로 위반을 판단하지 않는다. 정체성 표현·성교육·피해 경험 공유 자체는 위반이 아니다. 계정 삭제 요청은 앱에 안내한 지원 메일에서 처리한다.

## 예약 작업

- [캘린더 행사 후보 수집](CALENDAR_DISCOVERY.md): 최근 Actions 실행, AI 키, 단체 출처, 제외 요청 처리.
- [Web Push 운영](WEB_PUSH.md): Worker 설정, 실제 iPhone에서의 연동 확인, 긴급 중지.
