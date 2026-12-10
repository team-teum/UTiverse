# 유T버스

우리가 우리일 수 있는 곳
[제품 원칙](docs/PRODUCT.md)

## 개발 시작

Docker를 실행하고 최신 **Node.js 26.x**를 사용합니다. 저장소 루트에서 시작합니다.

```sh
npx --yes supabase@3.5.0 start
cd web
npm ci
npm run dev
```

개발 서버는 로컬 Supabase에 연결합니다. 예시 이웃·리허설 일정은 로컬 시드에 포함됩니다. 로컬 DB를 다시 만들려면 저장소 루트에서 `npx --yes supabase@3.5.0 db reset`을 실행하세요. **로컬 테스트 데이터가 지워집니다.**

## 확인과 배포

- `web/`에서 `npm run check`로 린트·포맷·타입을 확인하고 `npm test`로 웹 단위 테스트를 실행합니다.
- `npm run build`의 공개 환경 변수는 [`web/.env.example`](web/.env.example)을 참고하세요.
- [Checks](.github/workflows/checks.yml)는 운영 자격 증명 없이 웹·캘린더와 [로컬 DB 계약](.github/workflows/supabase.yml)을 검사합니다. 캘린더 선택 진단은 [캘린더 안내](docs/CALENDAR_DISCOVERY.md)를 따릅니다.
- `team-teum/UTiverse`의 `main`에서만 검사 후 호스팅 DB를 마이그레이션하고 Cloudflare에 [배포](.github/workflows/ci.yml)합니다. 설정과 롤백은 [운영 안내](docs/OPERATIONS.md)를 따릅니다.

## 작업별 안내

- [작업 규칙](AGENTS.md) · [디자인](docs/DESIGN.md) · [에셋 교체](docs/ASSETS.md)
- [캘린더 행사 후보 수집](docs/CALENDAR_DISCOVERY.md) · [Web Push 운영](docs/WEB_PUSH.md) · [독립 Web Push 기기 시험](docs/WEB_PUSH_DEVICE_CHECK.md)
- 새 요청·버그는 [GitHub Issues](https://github.com/team-teum/UTiverse/issues)에 남깁니다.
