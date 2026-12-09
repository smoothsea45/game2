// 건축 시트(E-7): 빈터를 누르거나 "지금 할 일"이 열면 뜬다. 업종 탭(지물·양조·떡) → 1~3단 카드. 1단만 짓는다(2·3단은 지은 뒤 증축).
import {mk} from './person-card.js';
import {artImg} from './icons.js';
export function createBuildSheet({dialog, icon, pause, resume, view, build, notify}) {
  dialog.tabIndex = -1;
  let was = 0, shown = false, place = null, type;
  dialog.addEventListener('close', () => { if (shown) { shown = false; resume(was); } });
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  function press(card) {
    if (card.state === 'grey' || card.state === 'locked' || card.state === 'short') { notify(card.why, true); return; }
    const r = build(place, type);
    if (r?.ok) { const id = place; dialog.close(); onBuilt?.(id); }
  }
  let onBuilt = null;
  function cardNode(card) {
    const b = mk('button', 'bs2-card'); b.type = 'button'; b.dataset.state = card.state; b.dataset.tier = String(card.tier);
    if (card.state !== 'can') b.setAttribute('aria-disabled', 'true');
    const label = card.name + ' · ' + card.line + ' · ' + card.costText + (card.state === 'can' ? '' : ' · ' + card.why);
    b.setAttribute('aria-label', label); b.dataset.tip = label;
    const ic = mk('span', 'bs2-icon');
    if (card.art) { ic.classList.add('bs2-pic'); ic.append(artImg(card.art)); } else ic.append(icon(card.icon));
    const text = mk('span', 'bs2-text');
    text.append(mk('b', 'bs2-name', card.tier + '단 · ' + card.name), mk('span', 'bs2-made', card.made.length ? card.made.join('·') : '—'), mk('span', 'bs2-line', card.line));
    text.append(mk('i', 'bs2-cost', card.state === 'grey' ? card.costText + ' · 증축' : card.costText));
    if (card.state === 'short' || card.state === 'locked') text.append(mk('em', 'bs2-why', card.why));
    b.append(ic, text);
    b.onclick = () => press(card);
    return b;
  }
  function render() {
    const v = view(place, type);
    dialog.replaceChildren();
    if (!v) return false;
    type = v.type;
    const head = mk('div', 'bs2-head'), title = mk('h2', 'bs2-title', v.name + ' · 새 사업 짓기'); title.id = 'build-title';
    const purse = mk('span', 'bs2-purse', '지갑 ' + v.purseText);
    const close = mk('button', 'pc-close'); close.type = 'button'; close.setAttribute('aria-label', '닫기'); close.append(icon('close')); close.onclick = () => dialog.close();
    if (v.lotArt) head.prepend(artImg(v.lotArt, 'shop-art bs2-lot'));
    head.append(title, purse, close);
    const tabs = mk('div', 'bs2-tabs'); tabs.setAttribute('role', 'tablist');
    for (const t of v.tabs) {
      const b = mk('button', 'bs2-tab'); b.type = 'button'; b.dataset.type = t.type; b.dataset.current = String(t.current);
      b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(t.current)); b.setAttribute('aria-label', t.shop);
      const ic = mk('span', 'bs2-tabicon'); ic.append(icon(t.icon)); b.append(ic, mk('span', 'bs2-tabname', t.name));
      b.onclick = () => { type = t.type; render(); };
      tabs.append(b);
    }
    const cards = mk('div', 'bs2-cards');
    for (const c of v.cards) cards.append(cardNode(c));
    const note = mk('p', 'bs2-note', '땅 값 ' + v.lotText + ' 포함 · 지으면 장인과 짐꾼이 바로 들어옵니다.');
    if (v.same) { const warn = mk('p', 'bs2-note bs2-same', v.same); dialog.append(head, tabs, warn, cards, note); return true; }
    dialog.append(head, tabs, cards, note);
    return true;
  }
  function show(id, built) {
    if (dialog.open) return false;
    place = id; type = undefined; onBuilt = built; was = pause(); shown = true;
    if (!render()) { shown = false; resume(was); return false; }
    dialog.showModal(); dialog.querySelector('.bs2-card[data-state=can]')?.focus();
    return true;
  }
  return {show, render, get open() { return dialog.open; }};
}
