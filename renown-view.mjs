// 평판 별 화면(C-6): 상단 별 줄·해금 카드·별 오름 감지. 화면용 순수 계산, 엔진 규칙은 건드리지 않는다.
import {renownView, mainShop} from './simulation.mjs';
import {treeOf} from './data/core-upgrades.mjs';
import {productsOf} from './engine/buildings.mjs';
import {items} from './data/items.mjs';
import {renown, renownWords} from './data/renown.mjs';
import {fillText} from './engine/steps.mjs';

// 상단 별 줄. full 모드(renown 없음)는 null.
export function starRow(view) {
  if (!view) return null;
  const stars = Array.from({length: view.max}, (_, i) => i < view.star);
  const w = view.nextUnlock ? renownWords.unlock[view.nextUnlock] : null, unlock = w ? w.short ?? w.title : null;
  const text = view.goal ? '첫 목표 달성' : '다음 별까지 ' + view.toNext;
  const aria = '평판 별 ' + view.star + '개, ' + (view.goal ? '첫 목표 달성' : '다음 별까지 ' + view.toNext + (unlock ? ', 다음 해금 ' + unlock : ''));
  return {stars, star: view.star, text, unlock, aria, sig: [view.star, view.toNext, view.goal].join('|')};
}

const nameOf = (game, id) => game.people.find(p => p.id === id)?.name ?? '';
// 증축 자격 카드(E-7): 주 공방 유형의 단 이름·2단 새 물건·3단 생산품 개선. 생산 건물이 없으면(상인 처음) 일반 말.
function shopVars(game) {
  const place = mainShop(game), type = place ? game.buildings[place].type : null, tree = treeOf(type);
  if (!tree) return {shop: '공방', tier2: '2단', tier3: '3단', new2: '새 생산품', open3: '새 개선'};
  const new2 = productsOf(type, game).filter(([key, d]) => d.level === 2 && !Object.hasOwn(tree.productUnlock, key)).map(([, d]) => items[d.sell.item].name).join('·');
  const open3 = Object.values(tree.upgrades).find(u => u.tier === 3 && u.effect.product)?.name;
  return {shop: tree.tiers[1].name, tier2: tree.tiers[2].name, tier3: tree.tiers[3].name, new2: new2 || '새 생산품', open3: open3 ?? '새 개선'};
}
function unlockVars(game, key) {
  if (key === 'expand' || key === 'grand') return shopVars(game);
  if (key === 'bigOrder') return {min: Math.min(...renown.bigOrder.qtys), max: Math.max(...renown.bigOrder.qtys)};
  if (key === 'cart') return {name: nameOf(game, renown.cart.person), ...renown.cart.carry};
  return {};
}
// 별 star에 오른 해금 카드. 해금이 없는 별이면 null.
export function unlockCard(game, star) {
  const key = renown.unlocks[star], w = key && renownWords.unlock[key];
  if (!w) return null;
  const vars = unlockVars(game, key);
  return {key, icon: w.icon, title: '평판 별 ' + star + ' · ' + fillText(w.title, vars), body: fillText(w.body, vars), button: '좋다'};
}
export const goalCard = () => ({key: 'goal', icon: renownWords.goal.icon, title: renownWords.goal.title, body: renownWords.goal.body, button: '좋다'});
// 별 star에 오를 때 띄울 카드 목록(별 5면 해금 카드 뒤에 목표 카드).
export function cardsFor(game, star) {
  const list = [unlockCard(game, star)].filter(Boolean);
  if (star >= renown.stars.length) list.push(goalCard());
  return list;
}

// observe(game): 처음 본 게임(불러온 게임 포함)은 지금 별이 기준. 그 뒤 오른 별 {rose:[...]}.
export function createStarWatch() {
  let owner = null, last = 0, time = 0;
  function observe(game) {
    const v = renownView(game);
    if (!v) return {rose: []};
    if (owner !== game || game.time < time) { owner = game; last = v.star; time = game.time; return {rose: []}; }
    time = game.time;
    const rose = [];
    for (let s = last + 1; s <= v.star; s++) rose.push(s);
    last = Math.max(last, v.star);
    return {rose};
  }
  return {observe};
}
