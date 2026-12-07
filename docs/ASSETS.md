# 에셋 교체

에셋 키와 파일 경로는 [manifest.ts](../web/src/assets/manifest.ts)가 관리한다. 디자인 의도와 표시는 [시각 가이드](DESIGN.md)를 참고한다.

1. 개발 서버의 화면 주소에 `?assets=debug`를 붙이면 `AssetImage`가 표시하는 에셋의 키를 확인할 수 있다.
2. [manifest.ts](../web/src/assets/manifest.ts)에서 해당 키의 파일을 찾아 `web/public/assets/` 아래에서 교체한다. 경로나 확장자가 바뀔 때만 매핑도 수정한다. 키가 저장 데이터에서 쓰인다면 이름은 유지한다.
3. 브라우저에서 잘림·흐림·깨진 이미지를 확인한다. 장식 이미지는 투명 배경과 기존 비율을 유지한다. 파일 이름에는 영문 소문자·숫자·하이픈을 쓴다.

- 픽셀 아트 스크립트는 [캐릭터 생성 안내](../art/gen/README.md)를 참고한다. 스프라이트 시트를 교체할 때는 칸 크기·순서와 레이어를 유지한다.
- 공식 공지 썸네일은 [캘린더 발행 작업](CALENDAR_DISCOVERY.md)이 만들며, 정적 에셋 키를 따로 두지 않는다.
- 배포 글꼴과 라이선스는 [web/public/fonts](../web/public/fonts/)에 둔다. 글꼴을 교체할 때는 `global.css`의 `@font-face`와 `tokens.css`의 연결을 확인한다. 글꼴의 역할과 토큰은 [디자인 안내](DESIGN.md#글꼴)를 따른다.
