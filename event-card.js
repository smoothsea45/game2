// 이벤트 카드(C-5): event-card-view의 문구를 모달 dialog로 보인다. dusk-card.js와 같은 모양, 엔진 규칙 없음.
import {itemArt} from './art.mjs';
import {itemGlyph} from './icons.js';
export function createEventCard({dialog, icon, pause, resume, bell, choose, notify}) {
  dialog.tabIndex = -1;
  dialog.addEventListener('cancel', e => e.preventDefault());   // Esc로는 닫지 않는다: 버튼으로만
  const mk = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  let shown = null, was = 0;
  function show(card, id) {
    if (dialog.open || shown === id) return false;
    shown = id;
    was = pause(); bell();
    dialog.replaceChildren();
    dialog.dataset.card = card.key;
    const title = mk('h2', 'event-title'); title.id = 'event-title';
    title.append(icon(card.icon), ...(card.item && itemArt(card.item) ? [itemGlyph(card.item)] : []), mk('span', '', card.title));
    const body = mk('p', 'event-body', card.body);
    const choices = mk('div', 'event-choices');
    for (const c of ['a', 'b']) {
      const o = card[c], btn = mk('button', 'event-choice'); btn.type = 'button'; btn.dataset.choice = c;
      btn.append(mk('b', 'event-verb', o.verb), mk('span', 'event-result', o.enabled ? o.result : o.why));
      if (!o.enabled) { btn.setAttribute('aria-disabled', 'true'); btn.title = o.why; }
      btn.onclick = () => {
        if (!o.enabled) { notify(o.why, true); return; }
        const r = choose(c);
        if (!r.ok) { notify(r.message, true); return; }
        dialog.close(); resume(was); notify(r.message);
      };
      choices.append(btn);
    }
    dialog.append(title, body, choices, mk('p', 'event-timer', card.timer.text));
    dialog.showModal();
    (choices.querySelector('[aria-disabled]') ? choices.querySelector(':not([aria-disabled])') : choices.firstChild)?.focus();
    return true;
  }
  const close = () => { if (dialog.open) { dialog.close(); resume(was); } };   // 카드가 엔진에서 먼저 닫혔을 때
  return {show, close, get open() { return dialog.open; }};
}
