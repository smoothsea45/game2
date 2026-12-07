// 핵심 모드 이벤트 카드(C-5): 하루 0~2번 뜨는 A/B 카드 6종. 로직은 engine/cards.mjs, 상태는 s.cards(core 전용).
// 하루 계획은 씨앗 + 날짜로만 정해진다(정산 카드가 "내일 장날"을 미리 말할 수 있게). 1~2일째는 script로 정해 둔다.
// at: 그날 07:00부터 게임초(core 1게임초 = 1분, E-1: 60 = 08:00, 720 = 19:00). 자정(정산)은 1020. 돈은 푼.
// 장날(fair)은 오일장 날(engine/time.mjs isFairDay)에만 08:00에 반드시 뜬다(무작위 뽑기에서 빠진다). 장날 손님 2배는 시장 규칙이 낸다.
// fx[선택]: 그 카드가 남기는 보정(engine/event-layer가 읽는다) — need 수요 배수 · base 값 더하기 · restock 입고 배수(모두 기록된 물건 하나에만: 카드 물건 item 또는 흉작 원재료 raw, 주 공방에서 정한다) · pace 그 인물 작업 속도 배수.
// auto: 답하지 않은 카드가 wait초 뒤 닫히는 쪽(무인 실행·창 숨김). gap: 같은 카드가 다시 나오기까지 쉬는 날.
import {items} from './items.mjs';
export const cardRules = {
  wait: 90, dusk: 1020, window: [60, 720], spacing: 240, fairAt: 60,
  count: [1, 2, 1],                                   // 하루 카드 0·1·2장 가중치(장날 카드는 따로)
  script: {1: [{key: 'order', at: 180, qty: 24}]},
  ahead: ['fair', 'rain', 'blight']                   // 정산 카드 소문이 미리 알리는 카드(우선순위 순)
};
export const cards = {
  // 드문 주문: 관아가 주 공방 물건을 해 질 녘(자정)까지. 받기 → 시전에서 납품하면 확정 값·평판 +1, 기한 넘기면 평판 −2·돈 없음.
  order:  {weight: 1, gap: 2, auto: 'b', qtys: [24, 36, 48], payRate: 1.1, fame: {kept: 1, broken: 2}, latest: 600},
  // 장날(오일장): 손님 2배는 시장 규칙. A 좋은 자리(카드 물건 값 +8푼, 자리세) · B 평소 자리.
  fair:   {weight: 0, auto: 'b', cost: {a: 300}, fx: {a: {base: 8}, b: {}}},
  // 비: 손님 절반(카드 물건 수요 ×0.5). A 차양(돈 내고 손님 그대로) · B 그냥 두기.
  rain:   {weight: 3, auto: 'b', cost: {a: 200}, fx: {a: {}, b: {need: 0.5}}},
  // 경쟁자 덤핑: 경쟁 지물전이 선반 한지를 한 번에 시전에 푼다. A 돈 주고 말리기 · B 그냥 두기(풀린다).
  dump:   {weight: 2, gap: 1, auto: 'b', cost: {a: 600}, family: 'rival', shop: 'rival', qty: 36, min: 18},
  // 원재료 흉작(주 공방 1단 생산품의 매입 물품): 오늘과 내일 그 값 +6푼·입고 절반. A 지금 값으로 그 재료를 주 공방에 들여놓기 · B 버티기.
  blight: {weight: 2, gap: 3, auto: 'b', days: 2, buy: 18, fx: {a: {base: 6, restock: 0.5}, b: {base: 6, restock: 0.5}}},
  // 일꾼 지침(도제가 있을 때만): A 쉬게(잠깐 멈추고 체력 회복) · B 밀어붙이기(해 질 녘까지 빠름, 체력 깎임).
  push:   {weight: 2, gap: 1, auto: 'a', person: 'apprentice', rest: 120, heal: 30, strain: 35, fx: {a: {pace: 0}, b: {pace: 1.5}}}
};
export const cardWords = {
  orderTaken: '관아의 {item} {qty}{unit} 주문을 받았다. 해 질 녘까지 시전에서 납품하면 {pay}말.',
  orderDeclined: '관아의 {item} 주문을 사양했다.',
  orderKept: '관아에 {item} {qty}{unit|을/를} 납품하고 {pay}말을 받았다. 평판이 올랐다.',
  orderBroken: '관아 주문 기한을 넘겼다. 평판이 떨어졌다.',
  fairA: '장날, 좋은 자리를 잡았다(자리세 {cost}말).', fairB: '장날이라 시전에 손님이 몰린다.',
  rainA: '비가 와 차양을 쳤다({cost}말).', rainB: '비가 와 손님이 줄었다.',
  dumpA: '경쟁 지물전에 {cost}말을 주고 오늘은 물건을 풀지 않게 했다.', dumpB: '경쟁 지물전이 한지 {qty}장을 한꺼번에 풀었다.',
  blightA: '{raw} 흉작 소식에 {raw} {qty}{unit|을/를} {total}말에 들여놓았다.', blightB: '{raw} 흉작으로 {raw} 값이 올랐다.',
  pushA: '{name}에게 잠시 쉬라고 했다.', pushB: '{name|이/가} 해 질 녘까지 몰아서 일한다.'
};
// 흉작 카드가 세는 단위(닥은 예전부터 "단", 나머지는 물품 단위)
export const rawUnit = item => (item === 'bark' ? '단' : items[item].unit);
