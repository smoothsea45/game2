// 관계 수치(4단계 처음 값, 4-3에서 조정). 이름·수치·문구는 이 게임을 위해 새로 정한 것이다.
export const relations = {
  opinion: {min: -100, max: 100, decay: 10},        // 새 날마다 |v|를 max(1, trunc(|v|/decay))만큼 0 쪽으로
  witnessRadius: 10,                                // 이웃이 장터 문에서 이 거리(m) 안이면 본 사람
  present: {seconds: 10, cost: 3, gain: 8, insight: 2, taste: 2},   // 선물: 곡식 3, 호감 8 + 2(눈치−3), 취향 선물이면 ×2, 같은 사람 하루 한 번
  courtGift: 4,                                     // 혼담 선물(3단계 gift)이 그 후보 호감에 더하는 값
  marriage: 20,                                     // 다른 가문 혼인: 두 가문 가족끼리 서로에게 호감 +
  breakOff: -20,                                    // 정혼(마음을 다 얻은 다른 가문 인물)을 깰 때 그 가문 가족의 호감
  consent: 0,                                       // 다른 가문 인물과 혼례: 그 가문 가주의 호감이 이 값 이상
  courtBonus: 10,                                   // 구혼 마음 + trunc(후보 호감 / 10)(0이면 생략, 결과 최소 1)
  slander: {seconds: 20, charm: 0.5},               // 헐뜯기 들은 효과 = 기본 − trunc(0.5(말솜씨−3)), −1 이하로 자른다
  rumor: {near: 60, far: 240, keep: 16},            // 같은 고을 60초 뒤, 다른 고을 240초 뒤. 끝난 소문은 최근 16개만
  kinds: {                                          // seen: 본 사람, heard: 들은 사람. 대상: actor(한 가문) | about(당한 가문)
    slander: {seen: {actor: -4}, heard: {about: -2}},
    promiseKept: {seen: {actor: 10}, heard: {actor: 5}},
    promiseBroken: {seen: {actor: -10}, heard: {actor: -15}},   // 나쁜 소문은 부풀려진다
    wedding: {seen: {actor: 6}, heard: {actor: 3}},
    wageFlight: {seen: {actor: -8}, heard: {actor: -6}},
    appointed: {seen: {actor: 6}, heard: {actor: 3}},
    ban: {seen: {actor: -3}, heard: {actor: -2}},   // 시전 횡포는 미움을 산다(5단계)
    crime: {seen: {actor: -6}, heard: {actor: -3}},   // 공작(6단계): 범인 가문에 대한 호감
    verdict: {seen: {actor: -4}, heard: {actor: -4}},   // 유죄 판결(6-2)
    denounce: {seen: {about: 0}, heard: {about: -3}}   // 익명 투서(7-2): 본 사람 없음, 들은 사람만. 문구에 쓴 가문이 드러나지 않는다
  },
  request: {from: 615, due: 360, bonus: 4, direct: {kept: 20, broken: -25}, minOpinion: -20,
    goods: {hanseong: [['paper', 4], ['cloth', 2]], yangju: [['liquor', 3], ['paper', 3]]}},
  reputation: {price: 1000}                         // 판매 합계 + trunc(합계 × 평판 / 1000) → 평판 ±100에서 ±10%
};

// 일지 문구(4-2). 본 문장은 플레이어 가문을 "우리 집안", 다른 가문은 가문 이름으로 쓴다. 들은 문장(따옴표 안)은 실제 가문 이름.
// seen: "{who}가 {place}에서 {act} 것을 보았다."  heard: "{town}에 '{say}'는 소문이 돈다."
export const words = {
  seen: {
    slander: '{actor|이/가} {about|을/를} 헐뜯는', promiseKept: '{actor|이/가} 약속을 지키는', promiseBroken: '{actor|이/가} 약속을 어기는',
    wedding: '{actor|이/가} 혼례를 올리는', wageFlight: '{actor}의 일꾼이 품삯을 못 받고 떠나는',
    appointed: '{actor}에서 관직에 낙점되는', ban: '{actor|이/가} 난전을 금하는',
    crime: '{actor|이/가} {about|을/를} 해치는', verdict: '{actor|이/가} 죄를 받는', denounce: '{about}에 대한 익명 투서가 나붙는'
  },
  heard: {
    slander: '{actor|이/가} {about|을/를} 헐뜯었다', promiseKept: '{actor|이/가} 약속을 지켰다', promiseBroken: '{actor|이/가} 약속을 어겼다',
    wedding: '{actor|이/가} 혼례를 올렸다', wageFlight: '{actor|이/가} 품삯을 떼먹었다',
    appointed: '{actor}에서 관직이 났다', ban: '{actor|이/가} 시전에서 난전을 금했다',
    crime: '{actor|이/가} {about|을/를} 해쳤다', verdict: '{actor|이/가} 죄를 받았다', denounce: '{about}에 대한 익명 투서가 나돌았다'
  },
  ownFamily: '우리 집안'
};
