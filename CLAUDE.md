# 한성가록

1600년 한성 배경 실시간 3D 가문 경영 웹게임. 빌드 없는 정적 웹 + Three.js.

## 세션 시작
1. `docs/PROGRESS.md`만 먼저 읽는다. "다음 작업"이 이번 세션의 일이다.
   - 작업을 시작하기 전 첫 답변에 "권장 설정"(대화 모델·수준)을 한 줄로 알리고 바로 진행한다(설정이 달라도 멈추지 않는다).
2. `docs/PLAN.md`는 해당 단계 행만 필요할 때 읽는다.
3. 코드는 아래 지도로 필요한 파일만 연다. 저장소 전체를 훑지 않는다.

## 코드 지도
- `simulation.mjs` 조립: `fresh(시나리오)`, `tick`, `command`/`options`, `loadGame`(v5), 읽기 함수(`personView`, `held`)
- `engine/steps.mjs` 단계·계획 실행기 · `engine/actions.mjs` 행동 등록부 · `engine/manager.mjs` 공방 위임 · `engine/ai.mjs` 경쟁 상인 · `engine/ledger.mjs` 재고 장부 · `engine/crew.mjs` 공방 공동 작업(core) · `engine/npc.mjs` 새벽 농가 수레·NPC 가게·처음 나온 물건(core, E-2)
- `data/*.mjs` 물품·건물·생산법·시장·시나리오 · `data/core-economy.mjs` core 경제(푼 값·철·장날·띠·연쇄 업종, E-1) · `data/core-origins.mjs` 출신 4개 = 파생 시나리오(E-6) · `data/core-upgrades.mjs` 유형별 개선 나무 · `world.mjs` 장소·도로·길찾기(`useScenario`) · `estate.mjs` 토지
- `engine/time.mjs` 시각(core 1초 = 1분·하루 1440초, 철·오일장·시전 시간) · `engine/money.mjs` 냥·푼 표기(`coinText`) · `engine/market.mjs` `ruleOf`(모드별 시장 규칙)·core 하루 값 띠 `s.quotes`
- `opportunity.mjs` 빈터·면담 약속 사건 · `persistence.mjs` 브라우저 저장
- `app.js` UI 진입점 · `action-bar.js` 인물 행동 바 · `*-panel.js`·`market-sheet.js` 패널·시트 · `scene.js` 3D 장면 · `interior.js`·`interior-view.mjs` 건물 내부 단면(C-7) · `core-goal.mjs` 지금 할 일 · `counter-visitors.mjs` 판매 칸 손님 걸음(순수) · `origin-view.mjs`·`origin-sheet.js` 출신 화면 · `staff-view.mjs`·`staff-panel.js` 고용인 메뉴 · `architecture.js` 한옥 · `landscape.js` 지형 · `characters.js` 인물 모델
- `tests/*.test.mjs` 규칙 테스트

## 규칙
- 테스트 `node --test`. 실행 `python3 -m http.server`.
- 모델 배분: 설계·구조 변경은 메인 세션, 구현은 `implementer`(Sonnet), 문서는 `doc-writer`(Haiku).
- 작업 묶음 하나를 끝내면 `docs/PROGRESS.md`의 "다음 작업"을 다음 세션이 바로 시작할 수 있게 구체적으로 고쳐 쓰고(권장 설정 줄 포함, 기준은 `docs/GUIDE.md` 5절), 커밋·푸시하고 `main` 대상 풀 리퀘스트를 만들어 병합까지 한다(사용자 상시 허락).
- 자동 이어 달리기: 병합까지 끝나면 `create_session`으로 새 세션을 열어 "계속 진행"을 보내고 이 세션은 끝낸다(사용자 상시 허락). 인자: `source_url` `https://github.com/smoothsea45/game2`, `model`·`effort`는 새 "다음 작업"의 권장 설정(Opus 5.5 → `claude-opus-5-5`, Sonnet 5.5 → `claude-sonnet-5-5`, 수준 그대로). 열었으면 세션 링크·이름을 답변에 남긴다.
- 멈추는 경우(새 세션을 열지 않고 이유를 `PushNotification`, 없으면 답변으로 알림): 다음 작업이 **새 단계**(단계 번호가 바뀜, 예: 1-7 → 2단계 설계)임, 사용자 판단이 필요한 설계 선택, 테스트가 끝내 통과하지 않음, 새 세션 열기 실패. Playwright 스크린샷·자동 플레이로 대신할 수 있는 화면 확인은 멈출 이유가 아니다.
- 답변은 결론 먼저, 짧게, 한국어.
