# 유T버스

트랜스젠더·젠더퀴어와 성별을 탐색하는 사람이 별(짧은 글)을 남기고 서로의 별자리를 읽는 공간입니다. [제품 원칙](docs/PRODUCT.md)

## 개발 시작

Docker를 실행하고 [.nvmrc](.nvmrc)의 Node.js 버전을 사용합니다. 저장소 루트에서 시작합니다.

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
- [DB 계약 테스트](.github/workflows/supabase.yml)는 별도의 로컬 DB에서 실행합니다. 캘린더 테스트와 선택 진단은 [캘린더 안내](docs/CALENDAR_DISCOVERY.md)를 따릅니다.
- `main`에 반영하면 [CI](.github/workflows/ci.yml)가 검사·빌드 → 호스팅 DB 마이그레이션 → Cloudflare 배포 순서로 실행됩니다. 환경 설정과 롤백은 [운영 안내](docs/OPERATIONS.md)를 따릅니다.

## 작업별 안내

- [작업 규칙](AGENTS.md) · [디자인](docs/DESIGN.md) · [에셋 교체](docs/ASSETS.md)
- [캘린더 자동 게시](docs/CALENDAR_DISCOVERY.md) · [Web Push 운영](docs/WEB_PUSH.md) · [독립 Web Push 기기 시험](docs/WEB_PUSH_DEVICE_CHECK.md)
- 새 요청·버그는 [GitHub Issues](https://github.com/team-teum/UTiverse/issues)에 남깁니다.
