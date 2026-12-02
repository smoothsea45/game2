// 평판 해금 카드(C-6): renown-view의 카드를 모달 dialog로 보인다. event-card.js·dusk-card.js와 같은 모양, 엔진 규칙 없음.
// 카드가 여러 장이면 큐로 차례로. blocked()가 true(정산·이벤트 카드가 열림)면 기다렸다가 pump()에서 띄운다.
export function createUnlockCard({dialog, icon, pause, resume, gong, blocked = () => false}) {
  dialog.tabIndex = -1;
  dialog.addEventListener('cancel', e => e.preventDefault());   // Esc로는 닫지 않는다: 버튼으로만
  const mk = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const queue = [];
  let was = 0, opening = false;   // pause()가 화면을 다시 그리며 pump를 되부를 수 있어 열리는 동안은 막는다
  function open(card, first) {
    if (first) { opening = true; try { was = pause(); gong(); } finally { opening = false; } }
    dialog.replaceChildren();
    dialog.dataset.card = card.key;
    const title = mk('h2', 'unlock-title'); title.id = 'unlock-title';
    title.append(icon(card.icon), mk('span', '', card.title));
    const next = mk('button', 'unlock-next', card.button); next.type = 'button';
    next.onclick = () => {
      if (queue.length) { open(queue.shift(), false); return; }
      dialog.close(); resume(was);
    };
    dialog.append(title, mk('p', 'unlock-body', card.body), next);
    if (!dialog.open) dialog.showModal();
    next.focus();
  }
  function pump() {
    if (opening || dialog.open || !queue.length || blocked()) return;
    open(queue.shift(), true);
  }
  function push(cards) { queue.push(...cards); pump(); }
  return {push, pump, get open() { return dialog.open; }, get pending() { return queue.length; }};
}
