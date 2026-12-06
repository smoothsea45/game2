// 핵심 모드 평판 별(C-6). 로직은 engine/renown.mjs, 상태는 s.renown(core 전용). 평판 점수는 s.families.player.fame.
// 점수가 오르는 길: 판 장수(perSale장마다 +1) · 단골(하루 regular.min장 이상 판 날이 regular.days일 이어지면 그날부터 하루 +1)
//   · 관아 주문 납품(data/cards.mjs order.fame.kept). 어기면 깎이지만 한 번 오른 별은 내려가지 않는다.
// 별이 오를 때마다 해금 하나(unlocks: 별 → 키). 별 5 = 첫 목표 달성.
export const renown = {
  stars: [0, 2, 6, 10, 15],          // 별 1~5에 닿는 평판 점수
  perSale: 24,                       // E-1: 하루가 4배 길어 판매량도 늘어 8 → 24
  regular: {min: 24, days: 2, fame: 1},
  unlocks: {2: 'bigOrder', 3: 'expand', 4: 'cart', 5: 'grand'},   // E-5: 별 = 다음 단(지소·큰 지소)으로 증축할 자격(data/core-upgrades.mjs tiers.star)
  bigOrder: {qtys: [48, 60, 72]},     // 큰 주문: 관아 주문 장수(작은 주문 qtys와 같은 자리)
  cart: {person: 'porter', carry: {paper: 8, bark: 6}}   // 짐꾼 수레: 한 번에 나르는 양
};
export const renownWords = {
  star: '평판 별 {star}개가 되었다.',
  regular: '단골이 생겼다. {days}일째 꾸준히 팔았다.',
  unlock: {
    bigOrder: {title: '큰 주문', body: '관아가 이제 한지를 한 번에 {min}~{max}장씩 주문한다. 값도 그만큼 크다.', icon: 'scrollSeal'},
    // expand·grand(E-7): 주 공방 유형의 나무에서 이름을 채운다(renown-view.mjs). short = 별 줄의 "다음 해금"(게임 없이 읽음).
    expand: {title: '{tier2} 자격', short: '2단 증축 자격', body: '이제 {shop|을/를} {tier2|으로/로} 증축할 수 있다. 건물 시트의 개선에서 증축하면 일꾼 한 자리와 {new2|이/가} 열린다.', icon: 'hanok'},
    cart: {title: '짐꾼 수레', body: '{name|이/가} 수레를 끈다. 한 번에 한지 {paper}장, 닥 {bark}묶음을 나른다.', icon: 'haul'},
    grand: {title: '{tier3} 자격', short: '3단 증축 자격', body: '이제 {tier2|을/를} {tier3|으로/로} 증축할 수 있다. 건물 시트의 개선에서 증축하면 일꾼 한 자리가 더 생기고 {open3|을/를} 들일 수 있다.', icon: 'flag'}
  },
  goal: {title: '첫 목표 달성', body: '평판 별 다섯. 운종가에서 이름난 가게가 되었다. 다음 목표는 곧 열린다.', icon: 'flag'}
};
