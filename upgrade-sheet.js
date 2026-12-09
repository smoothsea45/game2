// 개선 나무 시트(E-5): 공방 시트·건물 안 띠의 "개선" 큰 버튼이 연다. 한 장 화면 — 세로는 단별 가로 띠 3개(위 → 아래), 가로는 열 3개.
// 산 것은 금색 테두리, 살 수 있는 것은 밝게, 잠긴 것은 흐리게. 누르면 산다(살 수 없으면 까닭을 알린다).
import {mk} from './person-card.js';
import {artImg} from './icons.js';
export function createUpgradeSheet({dialog, icon, pause, resume, view, buy, raise, notify}) {
  dialog.tabIndex = -1;
  let was = 0, shown = false, place = 'workshop';
  dialog.addEventListener('close', () => { if (shown) { shown = false; resume(was); } });
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  const stateWord = {owned: '들임', can: '살 수 있음', short: '돈이 모자람', locked: '잠김', done: '증축함'};
  function press(card) {
    if (card.state === 'owned' || card.state === 'done') return;
    if (card.state !== 'can') { notify(card.why, true); return; }
    const r = card.kind === 'tier' ? raise(place) : buy(place, card.id);
    if (r?.ok) render();
  }
  function cardNode(card) {
    const b = mk('button', 'us-card'); b.type = 'button'; b.dataset.state = card.state; b.dataset.kind = card.kind;
    if (card.id) b.dataset.id = card.id; else b.dataset.tier = String(card.tier);
    if (card.state === 'locked' || card.state === 'short') b.setAttribute('aria-disabled', 'true');
    const label = card.name + ' · ' + card.line + ' · ' + (card.state === 'owned' || card.state === 'done' ? stateWord[card.state] : card.costText + ' · ' + (card.why ?? stateWord[card.state]));
    b.setAttribute('aria-label', label); b.dataset.tip = label;
    const ic = mk('span', 'us-icon'); ic.append(icon(card.icon ?? 'expand'));
    const text = mk('span', 'us-text');
    text.append(mk('b', 'us-name', card.name), mk('span', 'us-line', card.line),
      mk('i', 'us-cost', card.state === 'owned' || card.state === 'done' ? stateWord[card.state] : card.costText));
    b.append(ic, text);
    b.onclick = () => press(card);
    return b;
  }
  function render() {
    const tree = view(place);
    dialog.replaceChildren();
    if (!tree) return;
    const head = mk('div', 'us-head'); const title = mk('h2', 'us-title', '공방 개선'); title.id = 'upgrade-title';
    const purse = mk('span', 'us-purse', '지갑 ' + tree.purseText);
    const close = mk('button', 'pc-close'); close.type = 'button'; close.setAttribute('aria-label', '닫기'); close.append(icon('close')); close.onclick = () => dialog.close();
    head.append(title, purse, close);
    const next = mk('p', 'us-next', tree.next ? '다음 · ' + tree.next.text : '모두 들였다'); next.dataset.state = tree.next?.state ?? 'none';
    const box = mk('div', 'us-tree');
    for (const col of tree.columns) {
      const tier = mk('section', 'us-tier'); tier.dataset.tier = String(col.tier); tier.dataset.reached = String(col.reached); tier.dataset.current = String(col.current);
      const top = mk('div', 'us-tier-head');
      if (col.art) top.append(artImg(col.art, 'shop-art us-pic'));
      top.append(mk('h3', 'us-tier-name', col.name + (col.current ? ' · 지금' : '')));
      if (col.raise) top.append(cardNode(col.raise));
      const cards = mk('div', 'us-cards');
      for (const c of col.cards) cards.append(cardNode(c));
      tier.append(top, cards);
      box.append(tier);
    }
    dialog.append(head, next, box);
  }
  function show(id = 'workshop') {
    if (dialog.open) return false;
    place = id; was = pause(); shown = true;
    render();
    if (!dialog.querySelector('.us-tree')) { shown = false; resume(was); return false; }
    dialog.showModal(); dialog.querySelector('.us-card[data-state=can]')?.focus();
    return true;
  }
  return {show, render, get open() { return dialog.open; }};
}
