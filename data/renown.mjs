// 핵심 모드 평판 별(C-6). 로직은 engine/renown.mjs, 상태는 s.renown(core 전용). 평판 점수는 s.families.player.fame.
// 점수가 오르는 길: 판 장수(perSale장마다 +1) · 단골(하루 regular.min장 이상 판 날이 regular.days일 이어지면 그날부터 하루 +1)
//   · 관아 주문 납품(data/cards.mjs order.fame.kept). 어기면 깎이지만 한 번 오른 별은 내려가지 않는다.
// 별이 오를 때마다 해금 하나(unlocks: 별 → 키). 별 5 = 첫 목표 달성.
export const renown = {
  stars: [0, 2, 6, 10, 15],          // 별 1~5에 닿는 평판 점수
  perSale: 24,                       // E-1: 하루가 4배 길어 판매량도 늘어 8 → 24
  regular: {min: 24, days: 2, fame: 1},
  unlocks: {2: 'bigOrder', 3: 'expand', 4: 'jangji', 5: 'cart'},
  bigOrder: {qtys: [48, 60, 72]},     // 큰 주문: 관아 주문 장수(작은 주문 qtys와 같은 자리)
  expand: {level: 2, as: 'crafter'},  // 공방 증축: 규모 2 + 두 번째 도제(일꾼을 들여 바로 장인 자리에)
  cart: {person: 'porter', carry: {paper: 8, bark: 6}},   // 짐꾼 수레: 한 번에 나르는 양
  locked: {thickPaper: 'jangji'},     // 해금 전에는 시장·선택지에서 숨기는 물품
  lockedProducts: {jangji: 'jangji', pasteJangji: 'jangji'}  // 해금 전에는 고를 수 없는 생산품(pasteJangji = E-1 core 장지)
};
export const renownWords = {
  star: '평판 별 {star}개가 되었다.',
  regular: '단골이 생겼다. {days}일째 꾸준히 팔았다.',
  unlock: {
    bigOrder: {title: '큰 주문', body: '관아가 이제 한지를 한 번에 {min}~{max}장씩 주문한다. 값도 그만큼 크다.', icon: 'scrollSeal'},
    expand: {title: '공방 증축', body: '공방이 넓어져 도제 {name}{name|이/가} 들어왔다. 두 사람이 함께 한지를 뜬다.', icon: 'hanok'},
    jangji: {title: '장지 해금', body: '두꺼운 장지를 뜰 수 있다. 공방 시트에서 생산품을 장지로 바꾸면 된다. 시전에 장지 값이 보인다.', icon: 'sheet'},
    cart: {title: '짐꾼 수레', body: '{name}{name|이/가} 수레를 끈다. 한 번에 한지 {paper}장, 닥 {bark}묶음을 나른다.', icon: 'haul'}
  },
  goal: {title: '첫 목표 달성', body: '평판 별 다섯. 운종가에서 이름난 지물전이 되었다. 다음 목표는 곧 열린다.', icon: 'flag'}
};
