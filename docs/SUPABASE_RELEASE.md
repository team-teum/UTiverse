# Supabase 공개 전환 체크리스트

배포 워크플로와 비밀 관리는 [운영·인수인계 원칙](./OPERATIONS.md)을 따른다. 현재 Cloudflare는 초기 운영자 계정에 있다. 이 전환에서 계정을 옮기거나 새 배포 토큰을 만들지는 않는다.

**DB 먼저, 웹 나중.** `PROJECT_REF`는 Supabase 프로젝트 ID, `APP_URL`은 공개 앱 HTTPS 주소다. Dashboard 링크는 로그인 후 운영 프로젝트를 선택해 연다. 댓글·답글 알림은 앱의 알림함에서만 제공한다.

## 1. Supabase Dashboard 설정

- [ ] 사이드바 **Settings → General**의 [Project Settings](https://supabase.com/dashboard/project/_/settings/general)에서 **Project ID**를 복사한다. 프로젝트 상단의 **Connect**를 열어 **Project URL**을 복사한다(`https://<PROJECT_REF>.supabase.co`). [**Settings → API Keys**](https://supabase.com/dashboard/project/_/settings/api-keys)에서 **Publishable key**(`sb_publishable_…`)만 복사한다. **Secret keys**, `service_role`, DB 비밀번호는 웹 변수에 넣지 않는다.
- [ ] 사이드바 **Integrations → Data API → Settings**([Data API Settings](https://supabase.com/dashboard/project/_/integrations/data_api/settings))를 연다. Data API를 켜고 **Exposed schemas**에는 `public`만 남긴 뒤 저장한다. `private`와 `auth`는 노출하지 않는다.
- [ ] **Authentication → Sign In / Providers**([Sign In / Providers](https://supabase.com/dashboard/project/_/auth/providers))에서 **Allow new users to sign up**은 DB 준비까지 끄고, **Allow anonymous sign-ins**와 **Confirm email**은 끈다. **Save changes**를 누른다. 같은 페이지에서 **Email**을 열어 제공자를 켜고 최소 비밀번호 길이를 `8` 이상으로 설정한 뒤 저장한다. 이 앱은 이메일 확인 없이 바로 로그인하며 이메일 주소를 검증된 신원으로 사용하지 않는다.
- [ ] **Authentication → URL Configuration**([URL Configuration](https://supabase.com/dashboard/project/_/auth/url-configuration))에서 **Site URL**에 `APP_URL`을 넣고 저장한다. **Redirect URLs**에 불필요한 localhost 주소나 와일드카드가 남아 있으면 제거한다.

## 2. GitHub 설정과 드라이런

- [ ] Supabase Dashboard의 **Connect → Session pooler → URI**(포트 `5432`; Transaction pooler는 사용하지 않는다)에서 운영 프로젝트의 URI를 복사한다. **Database Settings → SSL Configuration → Enforce SSL on incoming connections**를 켜서 DB가 암호화되지 않은 접속을 거부하게 한다. URI에는 DB 비밀번호(필요하면 URL 인코딩)만 채우고, 별도 `sslmode` 매개변수는 추가하지 않는다. GitHub 저장소 **Settings → Secrets and variables → Actions → Repository secrets**에 **`SUPABASE_SESSION_DB_URL`**로 등록한다. 기존 `SUPABASE_DIRECT_DB_URL`은 삭제한다. 별도 GitHub 환경은 쓰지 않는다. Cloudflare 앱에는 DB 접속 정보를 전달하지 않는다.
- [ ] 기존 `CLOUDFLARE_API_TOKEN`과 `CLOUDFLARE_ACCOUNT_ID`는 같은 저장소 Secrets에 그대로 둔다.
- [ ] **Settings → Secrets and variables → Actions → Variables**에 공개 설정을 등록한다. 운영은 Supabase만 지원한다. 이전 버전의 저장소 변수 `UTIVERSE_BACKEND`는 더 이상 읽지 않으며, 이 변경 배포 후 삭제해도 된다.

  | Name | Value |
  | --- | --- |
  | `VITE_SUPABASE_URL` | Supabase **Project URL** |
  | `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase **Publishable key** (`sb_publishable_…`) |
  | `VITE_SUPPORT_EMAIL` | 운영 문의·계정 삭제 요청을 받을 메일 주소 |

- [ ] 워크플로가 `main`에 합쳐지면 **Actions → CI / Deploy → Run workflow → main**에서 실행한다. 수동 실행은 DB 계약 테스트와 마이그레이션 드라이런만 확인하며 DB를 바꾸거나 Worker를 배포하지 않는다. 마이그레이션 단계의 예상 대상과 파일 목록을 확인한다. 실패하면 로그 원인을 고치고 다시 수동 실행한다. 직접 IPv6 연결이 CI에서 실패해 IPv4 세션 풀러만 사용한다. 다른 연결 방식으로 자동 전환하지 않는다.

## 3. 전환 및 확인

- [ ] 드라이런을 확인한 뒤 `main`에 반영한다. CI가 테스트·웹 빌드 → 호스팅 DB 마이그레이션 → Cloudflare 배포 순으로 실행된다. DB 단계가 실패하면 Worker는 배포하지 않는다. 배포는 로컬 시드와 리허설 데이터를 가져오지 않는다. 운영 예시 이웃이 필요하면 DB 운영자가 승인된 `supabase/fixtures/sandbox-neighbors.sql`만 SQL Editor에서 실행한다. Auth 계정은 만들지 않는다.
- [ ] 운영자는 Supabase Dashboard의 `public.reports`에서 신고 사유(`reason`), 선택 메모(`details`), 신고 당시 본문(`reported_body`)을 확인한다. 상세 메모와 본문은 앱에 공개하지 않는다. 앱의 「성적 괴롭힘·착취」는 기존 DB 사유 `성적 괴롭힘·그루밍`으로, 「아웃팅·개인정보 노출」은 `개인정보 노출`로 저장한다. [신고 검토 원칙](./OPERATIONS.md#신고-검토)을 따른다.
- [ ] Supabase Dashboard의 [**Security Advisor**](https://supabase.com/dashboard/project/_/advisors/security)에서 새 오류가 없는지 확인한다. 가입 테스트를 시작할 때 **Authentication → Sign In / Providers → Allow new users to sign up**을 켠다.

- [ ] 공개 주소에서 비로그인으로 우주 홈과 공개 글을 연다. 일반 창과 시크릿 창에서 서로 다른 테스트 계정으로 가입·로그인한다. A가 별을 만들고 B가 댓글을 남긴 뒤, A의 **메뉴 → 알림**에서 해당 댓글을 열고, B의 알림함에는 A가 받은 알림이 나타나지 않는지 확인한다. 새로고침 후 글이 남고 로그아웃 후 내 계정 화면이 닫히는지 확인한다.

## 계정 관리 후속

- 비밀번호 변경을 제공하는 프로젝트에서는 Dashboard의 Email 제공자에서 **Require current password when changing password**를 켜 둔다. 양식은 현재 비밀번호를 보내고 Supabase Auth가 확인한다.
- [ ] 배포 후 운영 테스트 계정에서 **설정 → 계정 · 안내 → 비밀번호 변경**을 연다. 틀린 현재 비밀번호가 거절되는지 확인한 뒤 올바른 비밀번호로 변경한다. 로그아웃 후 기존 비밀번호는 실패하고 새 비밀번호로 같은 프로필이 열리는지 확인한다.
- 이메일 확인은 보류할 수 있다. 잊어버린 비밀번호의 재설정은 설정에서의 비밀번호 변경과 별개다. 이메일 복구 링크로 인증한 세션은 현재 비밀번호 확인이 면제된다. 재설정 화면을 제공하기 전에 [운영 SMTP](https://supabase.com/docs/guides/auth/auth-smtp)와 링크 흐름을 검증한다. 기본 발송은 프로젝트 팀 주소로 제한된다.

**롤백:** 배포 직후 문제가 생기면 DB 호환성을 확인하고 Cloudflare에서 마지막으로 정상 동작한 **Supabase 연결 배포본**으로 되돌린다. 웹 롤백은 DB/API를 막거나 기존 탭을 강제로 갱신하지 않는다. 운영 DB를 초기화하거나 샌드박스로 전환하지 않는다.
