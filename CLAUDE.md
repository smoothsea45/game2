# 한성가록

1600년 한성 배경 실시간 3D 가문 경영 웹게임. 빌드 없는 정적 웹 + Three.js.

## 세션 시작
1. `docs/PROGRESS.md`만 먼저 읽는다. "다음 작업"이 이번 세션의 일이다.
   - 작업을 시작하기 전 첫 답변에 "권장 설정"(대화 모델·수준)을 한 줄로 알리고 바로 진행한다(설정이 달라도 멈추지 않는다).
2. `docs/PLAN.md`는 해당 단계 행만 필요할 때 읽는다.
3. 코드는 아래 지도로 필요한 파일만 연다. 저장소 전체를 훑지 않는다.

## 코드 지도
- `simulation.mjs` 조립: `fresh(시나리오)`, `tick`, `command`/`options`, `loadGame`(v5), 읽기 함수(`personView`, `held`)
- `engine/steps.mjs` 단계·계획 실행기 · `engine/actions.mjs` 행동 등록부 · `engine/manager.mjs` 공방 위임 · `engine/ai.mjs` 경쟁 상인 · `engine/ledger.mjs` 재고 장부
- `data/*.mjs` 물품·건물·생산법·시장·시나리오 · `world.mjs` 장소·도로·길찾기(`useScenario`) · `estate.mjs` 토지
- `opportunity.mjs` 빈터·면담 약속 사건 · `persistence.mjs` 브라우저 저장
- `app.js` UI 진입점 · `*-panel.js` 패널 · `scene.js` 3D 장면 · `architecture.js` 한옥 · `landscape.js` 지형 · `characters.js` 인물 모델
- `tests/*.test.mjs` 규칙 테스트

## 규칙
- 테스트 `node --test`. 실행 `python3 -m http.server`.
- 모델 배분: 설계·구조 변경은 메인 세션, 구현은 `implementer`(Sonnet), 문서는 `doc-writer`(Haiku).
- 작업 묶음 하나를 끝내면 `docs/PROGRESS.md`의 "다음 작업"을 다음 세션이 바로 시작할 수 있게 구체적으로 고쳐 쓰고(권장 설정 줄 포함, 기준은 `docs/GUIDE.md` 5절), 커밋·푸시하고 `main` 대상 풀 리퀘스트를 만들어 병합까지 한 뒤(사용자 상시 허락) 새 대화를 열라고 알린다.
- 자동 이어 달리기: 병합까지 끝나면 `create_session`으로 이 저장소의 새 세션을 열어 "계속 진행"을 보내고 이 세션은 끝낸다(사용자 상시 허락). 다음 경우에는 새 세션을 열지 않고 멈춘 뒤 이유를 `PushNotification`(없으면 답변)으로 알린다: 다음 작업의 완료 기준이 사람의 직접 확인(브라우저·폰 플레이 등)을 요구함, 테스트가 끝내 통과하지 않음, 사용자 판단이 필요한 설계 선택, 새 세션 열기 실패.
- 답변은 결론 먼저, 짧게, 한국어.
