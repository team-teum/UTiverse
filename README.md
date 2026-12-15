<h1 align="center">
  <img src="web/public/assets/brand/wordmark.webp" alt="유T버스" width="300">
</h1>

유T버스는 트랜스젠더와 젠더퀴어가 겪는 고립과 외로움을 덜고, 젠더노소 누구나 ‘내가 나’로 있을 수 있도록 만든 온라인 커뮤니티입니다.

**[유T버스 둘러보기](https://utiverse.11-5e0.workers.dev)** · [데모 및 자료](#데모-및-자료-링크)

## 프로젝트 개요

> 젠더노소 그 누구도 외롭지 않은 세상을 위한 우리의 작은 우주

- **문제** — 트랜스젠더와 젠더퀴어는 사회적 차별과 고립 속에서 당사자끼리도 서로의 존재를 확인하기 어렵습니다. 오프라인 모임은 신원이 드러날 걱정이나 이동·시간의 제약으로 나서기 어려울 수 있습니다. 온라인에서도 실명 확인, 다른 계정과의 연결, 게시물의 캡처·공유로 신원이 드러날 부담이 있으며, 기존 커뮤니티는 진입 장벽이 높거나 트랜스젠더·젠더퀴어의 맥락을 충분히 고려하지 못할 수 있습니다.
- **해결 아이디어** — 더 많은 사람이 자주 환대를 경험할 수 있도록 하는 데 집중했습니다. 캐릭터와 우주선으로 자신을 자유롭게 표현하고, 글과 댓글로 서로의 존재를 확인할 수 있도록 했습니다. 이야기는 별이 되고, 이웃의 답글은 그 별에 이어져 별자리를 그리게 됩니다.
- **기대 효과** — 서로의 성별정체성을 존중하는 공간에서 편한 만큼 자신을 드러내고, 나와 비슷한 고민을 나누는 이웃을 만날 수 있습니다. 온라인에서 시작한 연결이 현장에서 만났을 때의 유대감과 온기로 이어지도록 돕습니다.
- **핵심 가치** — 연결감, 소속감, 높은 접근성, 안전성, 자기 표현.

## 주요 기능 및 사용 흐름

1. **우주 둘러보기** — 가입하지 않아도 이웃의 우주선을 방문하고 별을 눌러 글을 읽을 수 있습니다.
2. **첫 별 만들기** — 로그인한 뒤 내 우주선에서 연필을 눌러 이야기를 남깁니다. 무엇을 쓸지 망설여진다면 추천 글감으로 시작해 보세요.
3. **별자리로 이어지기** — 이웃의 글에 공감을 남기거나 댓글을 답니다. 분홍 별은 글을, 그 옆에 이어지는 파란 별은 이웃의 댓글을 나타냅니다.
4. **나를 소개하고 공간 꾸미기** — 내 우주선의 프로필에 나를 소개하는 태그를 더하고, 드레스룸에서 머리 모양과 옷을 고르고, 인테리어에서 우주선의 벽지와 조명을 바꿔 저장할 수 있습니다.
5. **모임 찾아보기** — 행사 캘린더에서 날짜를 선택해 행사 정보를 확인합니다. 관심 있는 행사는 책갈피를 꽂아 두고 ‘내 책갈피’에서 다시 볼 수 있습니다.

![왼쪽부터 내 우주선의 별자리, 캐릭터를 꾸미는 드레스룸, 날짜별 행사 캘린더](docs/demo/screens.jpg)

## 데모 및 자료 링크

- **[유T버스 열기](https://utiverse.11-5e0.workers.dev)**
- **[YouTube에서 시연 영상 보기](https://youtu.be/tiFi-pQfank)**

[![유T버스 시연 영상 재생](docs/demo/youtube-thumbnail.png)](https://youtu.be/tiFi-pQfank)

스크린샷과 시연 영상에 등장하는 이웃, 글, 행사는 모두 가상의 예시입니다.

### 발표 자료

## 기술 스택

| 영역 | 기술 | 사용처 |
| --- | --- | --- |
| 프론트엔드 | React 19, TypeScript, React Router, Vite, CSS Modules | 웹 화면, 페이지 이동, 반응형 레이아웃 |
| 백엔드 | Supabase Auth, Supabase Storage, Cloudflare Workers | 계정 인증, 글 사진 저장, 콘텐츠 검토 요청 처리, 댓글 웹 푸시 알림 |
| 데이터베이스 | PostgreSQL (Supabase), RLS, DB 함수 | 글·댓글·행사 등 데이터 저장과 접근 권한 관리 |
| AI 및 자동화 | OpenAI API, Python | 사용자 작성 텍스트 분류, 단체 공지에서 행사 후보 추출. 행사 후보는 관리자가 검토한 뒤 게시합니다. |
| 인프라 및 배포 | Docker, GitHub Actions, Cloudflare Workers, Wrangler | 로컬 개발 환경, 자동 검사, DB 마이그레이션, 웹 배포 |
| 품질 관리 | Biome, TypeScript, Node.js 테스트 러너 | 린트, 포맷, 타입 검사, 단위 테스트 |

## 코드 설치 및 실행 방법

Git, Docker, **Node.js 26 이상**, **npm 11 이상**이 필요합니다. 먼저 Docker를 실행하세요.

### 1. 저장소 복제

```sh
git clone https://github.com/team-teum/UTiverse.git
cd UTiverse
```

### 2. 로컬 Supabase 시작

저장소 루트에서 실행합니다.

```sh
npx --yes supabase@3.5.0 start
```

### 3. 웹 의존성 설치 및 개발 서버 실행

```sh
cd web
npm ci
npm run dev
```

터미널에 표시된 로컬 주소를 브라우저에서 엽니다.

### 4. 검사 및 테스트

새 터미널에서 `web/` 디렉터리로 이동한 뒤 실행합니다.

```sh
npm run check
npm test
```

### 로컬 DB 초기화 및 배포

- **초기화하면 로컬 테스트 데이터가 지워집니다.** 초기 상태로 되돌리려면 저장소 루트에서 `npx --yes supabase@3.5.0 db reset`을 실행하세요.
- `npm run build`에 필요한 공개 환경 변수는 [`web/.env.example`](web/.env.example)을 참고하세요.
- [Checks](.github/workflows/checks.yml)는 웹·캘린더와 [로컬 DB 계약](.github/workflows/supabase.yml)을 검사합니다.
- `team-teum/UTiverse`의 `main`에서만 검사 후 호스팅 DB를 마이그레이션하고 Cloudflare에 [배포](.github/workflows/ci.yml)합니다.

## 틔움 팀 소개

- 김기연
- 서지희
- 조경민
- 최현준
- 한정혁

## 협력기관 및 참여 펠로우·멘토

### 협력기관

트랜스젠더 커뮤니티 허브 **커뮤니T**

### 펠로우

커뮤니T 박에디 대표님

### 멘토

카카오 양진영 멘토님
카카오 오세민 멘토님

## 확장 방향

## 저작권 및 라이선스

© 2026 team-teum. 코드는 [MIT 라이선스](LICENSE)를 따릅니다.

[Pretendard](web/public/fonts/Pretendard-OFL.txt), [Galmuri](web/public/fonts/Galmuri-OFL.md) 글꼴은 SIL Open Font License 1.1을 따릅니다.
