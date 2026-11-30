// 인물 짐 규칙: 칸 수 = base + floor(max(0, 능력 − 능력 기본값) / per) + 장골(engine/pack.mjs slotsOf), 칸마다 한 물품 stack개까지.
// lot = 공방이 없는 물품의 기본 매입 단위.
export const pack = {slots: {base: 1, ability: 'vigor', per: 2, trait: 'sturdy'}, stack: 6, lot: 3};
