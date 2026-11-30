// 수레 종류. slots = 칸 수, stack = 칸당 최대 개수, pace = 걷는 속도(m/s). 값은 곡식(말).
export const carts = {
  handcart: {name: '손수레', price: 20, slots: 1, stack: 20, pace: {empty: 2.3, loaded: 1.8}},
  barrow: {name: '짐수레', price: 40, slots: 2, stack: 20, pace: {empty: 2.1, loaded: 1.5}},
  oxcart: {name: '소달구지', price: 60, slots: 2, stack: 40, pace: {empty: 1.6, loaded: 1.2}},
  horsecart: {name: '말수레', price: 100, slots: 3, stack: 30, pace: {empty: 2.5, loaded: 1.9}}
};
// free: 건물마다 처음 받는 수레, max: 건물당 최대 대수, refund: 종류를 바꿀 때 옛 값에서 돌려받는 비율
export const cartRules = {free: 'handcart', max: 3, refund: 0.5};
export const cartKinds = Object.keys(carts);
// 한 물품만 실을 때 최대 수량
export const capacityOf = kind => carts[kind].slots * carts[kind].stack;
