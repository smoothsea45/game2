// 가족·세대 수치(3단계 처음 값, 3-3에서 조정). 이름은 이 게임을 위해 새로 지은 것이다.
export const kin = {
  adult: 16, school: 8, apprentice: 12,
  lifespan: {min: 52, span: 20},                       // 52~72세 + 기력 보정
  fertile: {min: 16, max: 40, chance: [[30, 0.6], [40, 0.35]]},   // 어머니 나이 < 30: 60%, < 40: 35%
  names: {
    m: ['다온', '해돌', '도운', '석구', '마루', '새벽', '원복', '이슬재'],
    f: ['곱단', '나린', '보람', '새결', '연이', '은솔', '해빛', '단아']
  },
  abilityRange: {min: 1, max: 5, base: 3},
  residents: {perTown: 4, age: [16, 28], leaveAt: 32},
  court: {need: 100, talk: {seconds: 20, gain: 10}, gift: {seconds: 10, gain: 18, cost: 3}, taste: 2, repeat: 0.5},
  wedding: {cost: 12},
  ai: {children: 3, familyCap: 8},                       // AI 생애 규칙: 부부당 자녀 수, 가문 살아 있는 가족 상한
  educate: {school: {cost: 6, ability: 'charm'}, apprentice: {cost: 0, choices: ['craft', 'trade']}}
};
export const abilityKeys = ['craft', 'trade', 'vigor', 'charm'];
export const defaultAbilities = () => ({craft: 3, trade: 3, vigor: 3, charm: 3});
