# AGENTS.md — 코딩 에이전트 작업 규칙

## 작업 전

- [PRD](prd.md)(무엇을·왜), [명세](SPECIFICATION.md)(어떻게·구현 상태), [변경 요청](new_requests.md)을 읽는다. 이미지 작업이면 [에셋 가이드](docs/ASSETS.md)도 읽는다.

## 저장소 구조와 에셋

- **코드 배치와 마이그레이션.** 현재 저장소 구조를 따르고, 구조 변경은 작업에 필요한 범위로 제한한다. DB 스키마 변경은 새 마이그레이션으로 추가하고, 이미 적용된 마이그레이션은 고치지 않는다.
- **이미지 참조.** 이미지는 기존 에셋 관리 방식을 따라 참조한다. 에셋 키를 추가하거나 변경하면 같은 변경에서 [에셋 가이드](docs/ASSETS.md)도 갱신한다.

## 보안과 권한

- 비밀 키(service role, secret)를 브라우저 코드·저장소에 넣지 않는다. `.env.local`은 커밋하지 않는다.
- 권한은 화면이 아니라 RLS·DB 함수로 강제한다. 사용자 콘텐츠 테이블을 추가하면 RLS와 `GRANT`를 함께 설정한다.

## 사용자 화면 문구

- 한국어로, 짧고 다정하게 쓴다. 성별·정체성을 추정하거나 기본값으로 두지 않는다.

## 코드 작성 원칙

Optimize for local reasoning: a reader should be able to understand the code from the contracts of its immediate dependencies. Prefer fewer moving parts, not fewer keystrokes.

- **Write the direct version first.** Use the project's domain terms and familiar names. Reuse an appropriate platform or project API before building a primitive. Keep one-off operations inline unless extracting them names a real concept, protects an invariant, or clarifies a boundary. Don't add an interface for a hypothetical second implementation or extract code solely to unit-test it.
- **Remove obsolete layers when changing a flow.** If only a wrapper or its tests still use a helper, check whether the wrapper is still needed. Keep adapters that serve a real compatibility or dependency boundary; leave unrelated cleanup out of the change.
- **Parse at the boundary; preserve invariants at the owner.** Use standard parsers and encoders for structured data, not regex extraction or chains of replacements. Turn untrusted input into a value whose type or constructor carries the guarantees callers need; a type assertion isn't validation. Don't recheck a guarantee the producer already enforces.
- **Make contracts and effects explicit.** Use named, typed fields for data callers depend on, not an unstructured `extras` bag. Pass relevant inputs explicitly and separate decisions from I/O or UI updates when it improves clarity. Comment on non-obvious constraints, guarantees, failures, or side effects, not what the code already says.

### 테스트와 검증

- **Verify every change; don't add a permanent test for every change.** Run relevant existing checks first. Add or extend an automated test when it protects a meaningful gap: a contract users or callers depend on, a plausible costly failure (such as permissions or data loss), or a regression worth catching again. A small visual or copy change may only need a targeted manual check.
- **Test outcomes at the layer that owns the guarantee.** Prefer extending an existing case to adding a parallel one. Test invalid input where it can actually enter the system. Don't assert internal call order, exact logs, or incidental metrics unless they're part of the contract. Add a cross-layer test only when it catches an integration failure the narrower test cannot.
- **Maintain tests with the code.** Update, consolidate, or remove tests made redundant or obsolete by the change. Preserve distinct guarantees; don't keep a wrapper or fixture just because a test references it. Record directly verified behavior even when no new test is committed.

## 작업 마무리

- 바뀐 파일과 실행·검증 방법을 설명한다.
- [명세](SPECIFICATION.md)에서 **직접 확인한 항목만** `- [x]`로 표시하고 「검증 기록」을 채운다. 0장 구현 상태 표도 갱신한다.
