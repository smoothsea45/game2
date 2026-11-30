import {buildingTypes} from './buildings.mjs';
// 가족·세대 수치(3단계 처음 값, 3-3에서 조정). 이름은 이 게임을 위해 새로 지은 것이다.
export const kin = {
  seats: 4,                                            // 조작 가족 정원의 처음 값(실제 정원은 신분별, data/ranks.mjs·seatsOf). 인물 kin.seat: 'in' 조작 · 'wait' 대기 · 'out' 뺌
  adult: 16, school: 8, apprentice: 12,
  lifespan: {min: 52, span: 20},                       // 52~72세 + 기력 보정
  fertile: {min: 16, max: 40, chance: [[30, 0.6], [40, 0.35]]},   // 어머니 나이 < 30: 60%, < 40: 35%
  names: {
    m: ['다온', '해돌', '도운', '석구', '마루', '새벽', '원복', '이슬재'],
    f: ['곱단', '나린', '보람', '새결', '연이', '은솔', '해빛', '단아']
  },
  abilityRange: {min: 1, max: 10, base: 3},
  // 능력 효과 계수(값 3은 기준이라 계산하지 않는다). 효과 함수는 engine/kin.mjs.
  effects: {craft: 0.05, trade: 0.03, walk: 0.03, charm: 3, insight: 2, slander: 0.5, slotsPerStep: 2},
  // 경험치: 얻는 양(일은 workSeconds초마다 1, 총명이면 brightSeconds초). 능력 a → a+1 비용은 a.
  xp: {workSeconds: 30, brightSeconds: 20, trade: 1, social: 1, school: 4, apprentice: 4, start: 6},
  residents: {perTown: 4, age: [16, 28], leaveAt: 32},
  // 혼담 방법 4개(4.6-7). taste: 후보 취향 갈래(talk 말·gift 물건), ability: 마음 얻기에 쓰는 능력. 같은 상대에게 같은 방법 연속 금지.
  court: {need: 100, taste: 2, ways: {
    talk:   {name: '덕담', seconds: 20, gain: 10, cost: 0, taste: 'talk', ability: 'charm',   label: '덕담 건네기', doing: '덕담을 건네는 중'},
    letter: {name: '시문', seconds: 25, gain: 12, cost: 0, taste: 'talk', ability: 'letters', label: '시문 보내기', doing: '시문을 짓는 중'},
    gift:   {name: '예물', seconds: 10, gain: 18, cost: 3, taste: 'gift', ability: 'charm',   label: '예물 건네기', doing: '예물을 건네는 중'},
    feast:  {name: '대접', seconds: 40, gain: 32, cost: 8, taste: 'gift', ability: 'charm',   label: '한 상 대접하기', doing: '상을 차려 대접하는 중'}
  }},
  wedding: {cost: 12},
  ai: {children: 3, familyCap: 8},                       // AI 생애 규칙: 부부당 자녀 수, 가문 살아 있는 가족 상한
  educate: {school: {cost: 6, ability: 'letters'}, apprentice: {cost: 0}}
};
// 계열: 대표 능력·도제 특성. 업종은 data/buildings.mjs의 `calling`. 네 계열 모두 업종이 있다(7-1: 선비 약방·서사, 무뢰 호위패).
export const callings = {
  artisan: {name: '장인', ability: 'craft', trait: 'deft'},
  victualer: {name: '숙수', ability: 'trade', trait: 'shrewd'},
  scholar: {name: '선비', ability: 'letters', trait: null},
  rogue: {name: '무뢰', ability: 'martial', trait: null}
};
export const courtWays = Object.keys(kin.court.ways);
export const callingKeys = Object.keys(callings);
export const callingOfType = type => buildingTypes[type]?.calling ?? null;
// 열린 계열: 업종이 하나 이상 있는 계열(키 순서)
export const openCallings = () => callingKeys.filter(k => Object.values(buildingTypes).some(t => t.calling === k));
export const abilityKeys = ['craft', 'trade', 'vigor', 'stamina', 'charm', 'insight', 'letters', 'martial'];
export const defaultAbilities = () => Object.fromEntries(abilityKeys.map(k => [k, 3]));
export const defaultGrowth = () => ({xp: 0, work: 0});
// 특성(최대 2개). 효과는 engine/kin.mjs·engine/pack.mjs·engine/growth.mjs에서 키로 찾는다.
export const traits = {
  sturdy: {name: '장골', effect: '짐 칸 +1'},
  deft: {name: '잰손', effect: '제작 시간 ×0.9'},
  swift: {name: '발빠름', effect: '걷는 속도 ×1.1'},
  shrewd: {name: '셈밝음', effect: '판매 합계 +5%'},
  bright: {name: '총명', effect: '일 경험치 20초마다'}
};
export const traitKeys = Object.keys(traits);
export const traitRules = {max: 2, birth: 0.25, deft: 0.9, swift: 1.1, shrewd: 0.05};
