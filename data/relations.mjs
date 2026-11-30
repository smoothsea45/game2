// 관계 수치(4단계 처음 값, 4-3에서 조정). 이름·수치·문구는 이 게임을 위해 새로 정한 것이다.
export const relations = {
  opinion: {min: -100, max: 100, decay: 10},        // 새 날마다 |v|를 max(1, trunc(|v|/decay))만큼 0 쪽으로
  witnessRadius: 10,                                // 이웃이 장터 문에서 이 거리(m) 안이면 본 사람
  present: {seconds: 10, cost: 3, gain: 8, charm: 3, taste: 2},   // 선물: 곡식 3, 호감 8 + 3(말솜씨−3), 취향 선물이면 ×2, 같은 사람 하루 한 번
  courtGift: 4,                                     // 혼담 선물(3단계 gift)이 그 후보 호감에 더하는 값
  courtBonus: 10,                                   // 구혼 마음 + trunc(후보 호감 / 10)(0이면 생략, 결과 최소 1)
  slander: {seconds: 20, charm: 2},                 // 헐뜯기 들은 효과 = 기본 − 2(말솜씨−3)
  rumor: {near: 60, far: 240, keep: 16},            // 같은 고을 60초 뒤, 다른 고을 240초 뒤. 끝난 소문은 최근 16개만
  kinds: {                                          // seen: 본 사람, heard: 들은 사람. 대상: actor(한 가문) | about(당한 가문)
    slander: {seen: {actor: -12}, heard: {about: -8}},
    promiseKept: {seen: {actor: 10}, heard: {actor: 5}},
    promiseBroken: {seen: {actor: -10}, heard: {actor: -15}},   // 나쁜 소문은 부풀려진다
    wedding: {seen: {actor: 6}, heard: {actor: 3}},
    wageFlight: {seen: {actor: -8}, heard: {actor: -6}}
  },
  request: {from: 615, due: 360, bonus: 4, direct: {kept: 20, broken: -25}, minOpinion: -20,
    goods: {hanseong: [['paper', 4], ['cloth', 2]], yangju: [['liquor', 3], ['paper', 3]]}},
  reputation: {price: 1000}                         // 판매 합계 + trunc(합계 × 평판 / 1000) → 평판 ±100에서 ±10%
};
