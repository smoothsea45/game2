// 핵심 모드 인물 카드(E-3): person-view의 문구를 dialog로 보인다. 능력 막대 8개·특성·단계·효과 줄. 엔진 규칙 없음.
// 닫을 때까지 멈춘다(dusk-card와 같은 모양, Esc·닫기·바깥 누름으로 닫는다).
export const mk = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
// 능력 막대: 1~10칸. 3이 기준(가운데 표시).
export function abilityBar(a, effect = true) {
  const row = mk('div', 'pc-ab'); row.dataset.key = a.key;
  const bar = mk('span', 'pc-bar'); bar.setAttribute('aria-hidden', 'true');
  for (let i = 1; i <= 10; i++) { const c = mk('i'); if (i <= a.value) c.className = 'on'; bar.append(c); }
  row.append(mk('span', 'pc-ab-name', a.name), bar, mk('b', 'pc-ab-val', String(a.value)));
  row.setAttribute('aria-label', a.name + ' ' + a.value);
  if (effect && a.effect) row.dataset.tip = a.effect;
  return row;
}
export function traitBadges(traits) {
  const box = mk('div', 'pc-traits');
  for (const t of traits) { const b = mk('span', 'pc-trait'); b.append(mk('b', '', t.name), mk('i', '', t.effect)); box.append(b); }
  return box;
}
export function createPersonCard({dialog, icon, pause, resume, view}) {
  dialog.tabIndex = -1;
  let was = 0, shown = null;
  dialog.addEventListener('close', () => { if (shown) { shown = null; resume(was); } });
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });   // 바깥(배경)을 누르면 닫는다
  function show(id) {
    const card = view(id);
    if (!card || dialog.open) return false;
    was = pause(); shown = id;
    dialog.replaceChildren();
    dialog.dataset.person = id;
    const head = mk('div', 'pc-head');
    const img = mk('img', 'pc-face'); img.src = './portraits/' + card.portrait + '.webp'; img.alt = ''; img.draggable = false;
    const names = mk('div', 'pc-names'); const h = mk('h2', 'pc-name', card.name); h.id = 'person-title';
    names.append(h, mk('span', 'pc-role', card.role + (card.level ? ' · ' + card.level.text : '')));
    const close = mk('button', 'pc-close'); close.type = 'button'; close.setAttribute('aria-label', '닫기'); close.append(icon('close'));
    close.onclick = () => dialog.close();
    head.append(img, names, close);
    dialog.append(head);
    if (card.level) {
      const meter = mk('div', 'pc-xp'); const fill = mk('i');
      fill.style.width = Math.round(100 * Math.min(1, card.level.xp / Math.max(1, card.level.next))) + '%';
      meter.append(fill); dialog.append(meter);
    }
    const abs = mk('div', 'pc-abs'); abs.setAttribute('role', 'list');
    for (const a of card.abilities) abs.append(abilityBar(a));
    dialog.append(abs);
    if (card.traits.length) dialog.append(traitBadges(card.traits));
    if (card.effects.length) {
      const list = mk('ul', 'pc-effects');
      for (const e of card.effects) list.append(mk('li', '', e.text));
      dialog.append(list);
    }
    dialog.showModal(); close.focus();
    return true;
  }
  return {show, get open() { return dialog.open; }};
}
