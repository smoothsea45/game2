// 레벨업 카드(E-3): 경험치가 단계를 넘은 사람마다 카드 3장 중 하나를 고른다. unlock-card.js와 같은 줄(blocked)을 쓴다.
// view()가 지금 고를 사람 하나를 돌려주고(없으면 null), choose(person, pick)이 command(levelUp)이다. 고르면 다음 사람이 이어서 뜬다.
import {mk} from './person-card.js';
export function createLevelCard({dialog, icon, pause, resume, gong, blocked = () => false, view, choose, notify}) {
  dialog.tabIndex = -1;
  dialog.addEventListener('cancel', e => e.preventDefault());   // Esc로는 닫지 않는다: 카드로만
  let was = 0, opening = false;
  function fill(card) {
    dialog.replaceChildren();
    dialog.dataset.person = card.person;
    const head = mk('div', 'lv-head');
    const img = mk('img', 'lv-face'); img.src = './portraits/' + card.portrait + '.webp'; img.alt = ''; img.draggable = false;
    const title = mk('h2', 'lv-title'); title.id = 'levelup-title';
    title.append(icon('star'), mk('span', '', card.name + ' · 단계 ' + card.stage));
    head.append(img, title);
    const row = mk('div', 'lv-cards');
    for (const c of card.cards) {
      const b = mk('button', 'lv-card'); b.type = 'button'; b.dataset.pick = String(c.pick); b.dataset.kind = c.kind;
      b.append(mk('b', 'lv-verb', c.title), mk('span', 'lv-line', c.line || (c.kind === 'ability' ? '능력이 오릅니다' : '')));
      b.onclick = () => {
        const r = choose(card.person, c.pick);
        if (!r.ok) { notify(r.message, true); return; }
        notify(r.message);
        const next = view();
        if (next) { fill(next); dialog.querySelector('.lv-card')?.focus(); } else { dialog.close(); resume(was); }
      };
      row.append(b);
    }
    dialog.append(head, row);
  }
  function pump() {
    if (opening || dialog.open || blocked()) return;
    const card = view();
    if (!card) return;
    opening = true; try { was = pause(); gong(); } finally { opening = false; }
    fill(card);
    dialog.showModal();
    dialog.querySelector('.lv-card')?.focus();
  }
  return {pump, get open() { return dialog.open; }};
}
