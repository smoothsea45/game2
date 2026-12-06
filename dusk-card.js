// 해 질 녘 정산 카드(C-4): dusk-view의 카드를 모달 dialog로 보인다. 화면 전용, 엔진 규칙 없음.
import {coinWords} from './engine/money.mjs';
export function createDuskCard({dialog, icon, pause, resume, gong}) {
  dialog.tabIndex = -1;
  dialog.addEventListener('cancel', e => e.preventDefault());   // Esc로는 닫지 않는다: 버튼으로만
  const mk = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  function show(card) {
    if (dialog.open) return;
    pause(); gong();
    dialog.replaceChildren();
    const title = mk('h2', 'dusk-title', card.title); title.id = 'dusk-title';
    const rows = mk('ul', 'dusk-rows');
    for (const r of card.rows) {
      const li = mk('li', 'dusk-row'); li.dataset.key = r.key;
      const ic = mk('span', 'dusk-ic'); ic.append(icon(r.icon));
      li.append(ic, mk('span', 'dusk-label', r.label), mk('b', 'dusk-value', r.value));
      rows.append(li);
    }
    const sign = card.net > 0 ? '+' : '';
    const purse = mk('p', 'dusk-purse', '지갑 ' + coinWords(card.purse) + ' (오늘 ' + sign + coinWords(card.net) + ')');
    const rumor = mk('p', 'dusk-rumor', card.rumor.text); rumor.dataset.dir = card.rumor.dir;
    const next = mk('button', 'dusk-next', card.button); next.type = 'button';
    next.onclick = () => { dialog.close(); resume(); };
    dialog.append(title, rows, purse, rumor, next);
    dialog.showModal(); next.focus();
  }
  return {show};
}
