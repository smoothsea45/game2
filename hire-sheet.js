// 일꾼 후보 시트(E-3): 시전 "일꾼 시장"의 오늘 후보 3명. 행동 바 "고용"이 연다. 뽑힌 후보는 "들였음"으로 흐려진다.
import {mk, abilityBar, traitBadges} from './person-card.js';
export function createHireSheet({dialog, icon, pause, resume, view, hire, coin, notify}) {
  dialog.tabIndex = -1;
  let was = 0, shown = false;
  dialog.addEventListener('close', () => { if (shown) { shown = false; resume(was); } });
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  function render() {
    const cards = view();
    dialog.replaceChildren();
    const head = mk('div', 'hs-head'); const title = mk('h2', 'hs-title', '일꾼 시장'); title.id = 'hire-title';
    const close = mk('button', 'pc-close'); close.type = 'button'; close.setAttribute('aria-label', '닫기'); close.append(icon('close')); close.onclick = () => dialog.close();
    head.append(title, close);
    const row = mk('div', 'hs-cards');
    for (const c of cards) {
      const card = mk('div', 'hs-card'); card.dataset.candidate = String(c.i); card.dataset.taken = String(c.taken);
      const top = mk('div', 'hs-top');
      const img = mk('img', 'hs-face'); img.src = './portraits/' + c.portrait + '.webp'; img.alt = ''; img.draggable = false;
      const names = mk('div', 'hs-names'); names.append(mk('b', 'hs-name', c.name), mk('span', 'hs-wage', '일당 ' + coin(c.wage)));
      top.append(img, names);
      const abs = mk('div', 'pc-abs hs-abs');
      for (const a of c.abilities) abs.append(abilityBar(a, false));
      const b = mk('button', 'hs-hire', c.taken ? '들였음' : '고용'); b.type = 'button';
      if (c.taken || !c.enabled) b.setAttribute('aria-disabled', 'true');
      b.onclick = () => {
        if (c.taken) return;
        if (!c.enabled) { notify(c.why, true); return; }
        hire(c.i); render();
      };
      card.append(top, abs);
      if (c.traits.length) card.append(traitBadges(c.traits));
      card.append(b);
      row.append(card);
    }
    dialog.append(head, row);
  }
  function show() {
    if (dialog.open) return false;
    was = pause(); shown = true;
    render();
    dialog.showModal(); dialog.querySelector('.hs-hire:not([aria-disabled])')?.focus();
    return true;
  }
  return {show, render, get open() { return dialog.open; }};
}
