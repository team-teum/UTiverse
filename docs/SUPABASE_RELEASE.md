# Supabase 공개 전환 체크리스트

**DB 먼저, 웹 나중.** `PROJECT_REF`는 Supabase 프로젝트 ID, `APP_URL`은 공개 앱 HTTPS 주소다. Dashboard 링크는 로그인 후 운영 프로젝트를 선택해 연다. 댓글·답글 알림은 앱의 알림함에서만 제공한다.

## 1. Supabase Dashboard 설정

- [ ] 사이드바 **Settings → General**의 [Project Settings](https://supabase.com/dashboard/project/_/settings/general)에서 **Project ID**를 복사한다. 프로젝트 상단의 **Connect**를 열어 **Project URL**을 복사한다(`https://<PROJECT_REF>.supabase.co`). [**Settings → API Keys**](https://supabase.com/dashboard/project/_/settings/api-keys)에서 **Publishable key**(`sb_publishable_…`)만 복사한다. **Secret keys**, `service_role`, DB 비밀번호는 웹 변수에 넣지 않는다.
- [ ] 사이드바 **Integrations → Data API → Settings**([Data API Settings](https://supabase.com/dashboard/project/_/integrations/data_api/settings))를 연다. Data API를 켜고 **Exposed schemas**에는 `public`만 남긴 뒤 저장한다. `private`와 `auth`는 노출하지 않는다.
- [ ] **Authentication → Sign In / Providers**([Sign In / Providers](https://supabase.com/dashboard/project/_/auth/providers))에서 **Allow new users to sign up**은 DB 준비까지 끄고, **Allow anonymous sign-ins**와 **Confirm email**은 끈다. **Save changes**를 누른다. 같은 페이지에서 **Email**을 열어 제공자를 켜고 최소 비밀번호 길이를 `8` 이상으로 설정한 뒤 저장한다. 이 앱은 이메일 확인 없이 바로 로그인하며 이메일 주소를 검증된 신원으로 사용하지 않는다.
- [ ] **Authentication → URL Configuration**([URL Configuration](https://supabase.com/dashboard/project/_/auth/url-configuration))에서 **Site URL**에 `APP_URL`을 넣고 저장한다. **Redirect URLs**에 불필요한 localhost 주소나 와일드카드가 남아 있으면 제거한다.

## 2. 마이그레이션과 첫 로그인 준비

- [ ] 저장소 루트에서 CLI로 로그인한 뒤, Dashboard의 **Project ID**를 넣어 `--dry-run`을 먼저 실행한다. 예상한 마이그레이션과 프로젝트가 맞을 때만 두 번째 `db push`를 실행한다. 로컬 시드나 리허설 데이터를 옮기지 않는다(`--include-seed` 사용 금지).

  ```bash
  PROJECT_REF='<Project ID>'
  npx --yes supabase@3.5.0 login
  npx --yes supabase@3.5.0 db push --remote="$PROJECT_REF" --dry-run --skip-vault
  npx --yes supabase@3.5.0 db push --remote="$PROJECT_REF" --skip-vault
  ```

- [ ] Supabase Dashboard의 [**Security Advisor**](https://supabase.com/dashboard/project/_/advisors/security)에서 새 오류가 없는지 확인한다. 마이그레이션이나 권한 검사에 실패하면 웹은 샌드박스로 둔다.
- [ ] **Authentication → Users**([Users](https://supabase.com/dashboard/project/_/auth/users))에서 `test@example.com`을 검색한다. 없다면 **Add user → Create new user**에서 해당 이메일과 별도 비밀번호를 입력하고 **Auto confirm user?**를 켠 뒤 **Create user**를 누른다. 이미 있으면 기존 계정의 비밀번호나 권한을 덮어쓰지 않는다. 이어서 **Authentication → Sign In / Providers → Allow new users to sign up**을 켜고 **Save changes**를 누른다.

## 3. GitHub에서 웹 전환 및 확인

- [ ] GitHub 저장소의 **Settings → Secrets and variables → Actions → Variables → New repository variable**에서 아래 네 값을 설정한다. 이미 배포된 웹은 바뀌지 않는다. 다음 `main` push의 **CI / Deploy**가 로컬 DB 계약 테스트와 웹 검사·테스트를 통과하면 Cloudflare에 배포한다.

  | Name | Value |
  | --- | --- |
  | `VITE_SUPABASE_URL` | Supabase **Project URL** |
  | `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase **Publishable key** (`sb_publishable_…`) |
  | `VITE_SUPPORT_EMAIL` | 운영 문의·계정 삭제 요청을 받을 메일 주소 |
  | `UTIVERSE_BACKEND` | `supabase` |

- [ ] 공개 주소에서 비로그인으로 우주 홈과 공개 글을 연다. 일반 창과 시크릿 창에서 서로 다른 테스트 계정으로 가입·로그인한다. A가 별을 만들고 B가 댓글을 남긴 뒤, A의 **메뉴 → 알림**에서 해당 댓글을 열고, B의 알림함에는 A가 받은 알림이 나타나지 않는지 확인한다. 새로고침 후 글이 남고 로그아웃 후 내 계정 화면이 닫히는지 확인한다.

**롤백:** 배포 직후 문제가 생기면 Cloudflare에서 직전 샌드박스 배포로 되돌리고, GitHub Repository variable `UTIVERSE_BACKEND`를 `sandbox`로 돌린다. 웹 롤백은 DB/API를 막거나 기존 탭을 강제로 갱신하지 않는다. 롤백 목적으로 운영 DB를 초기화하지 않는다.
