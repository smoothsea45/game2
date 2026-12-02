// 평판 별 화면(C-6): 상단 별 줄·해금 카드·별 오름 감지. 화면용 순수 계산, 엔진 규칙은 건드리지 않는다.
import {renownView} from './simulation.mjs';
import {renown, renownWords} from './data/renown.mjs';
import {fillText} from './engine/steps.mjs';

// 상단 별 줄. full 모드(renown 없음)는 null.
export function starRow(view) {
  if (!view) return null;
  const stars = Array.from({length: view.max}, (_, i) => i < view.star);
  const unlock = view.nextUnlock ? renownWords.unlock[view.nextUnlock]?.title ?? null : null;
  const text = view.goal ? '첫 목표 달성' : '다음 별까지 ' + view.toNext;
  const aria = '평판 별 ' + view.star + '개, ' + (view.goal ? '첫 목표 달성' : '다음 별까지 ' + view.toNext + (unlock ? ', 다음 해금 ' + unlock : ''));
  return {stars, star: view.star, text, unlock, aria, sig: [view.star, view.toNext, view.goal].join('|')};
}

const nameOf = (game, id) => game.people.find(p => p.id === id)?.name ?? '';
function unlockVars(game, key) {
  if (key === 'bigOrder') return {min: Math.min(...renown.bigOrder.qtys), max: Math.max(...renown.bigOrder.qtys)};
  if (key === 'expand') return {name: nameOf(game, game.renown?.helper)};
  if (key === 'cart') return {name: nameOf(game, renown.cart.person), ...renown.cart.carry};
  return {};
}
// 별 star에 오른 해금 카드. 해금이 없는 별이면 null.
export function unlockCard(game, star) {
  const key = renown.unlocks[star], w = key && renownWords.unlock[key];
  if (!w) return null;
  return {key, icon: w.icon, title: '평판 별 ' + star + ' · ' + w.title, body: fillText(w.body, unlockVars(game, key)), button: '좋다'};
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
