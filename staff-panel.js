// 고용인 메뉴(하단 "고용인"): 가족이 아닌 내 일꾼 카드 — 초상·이름·일터·지금 하는 일(진행 막대)·짐 칸(인물별 인벤토리).
import {coin} from './engine/money.mjs';
// 카드를 누르면 그 사람을 고른다(행동 바). 구조가 바뀔 때만 다시 만들고, 진행·짐은 제자리에서 고친다.
import {staffView} from './staff-view.mjs';
import {icon, itemIcon} from './icons.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const panels = new WeakMap();

function slots(row) {
  const box = el('span', 'sf-slots');
  const n = Math.max(row.cap, row.qty);
  for (let i = 0; i < n; i++) {
    const cell = el('span', 'sf-slot' + (i < row.qty ? ' on' : ''));
    if (i < row.qty) cell.append(icon(itemIcon(row.item)));
    box.append(cell);
  }
  return box;
}
function packRow(pack) {
  const wrap = el('div', 'sf-pack');
  if (!pack.some(r => r.qty > 0 || r.cap > 0)) { wrap.append(el('span', 'sf-empty', '빈손 · 짐 칸 없음')); return wrap; }
  for (const r of pack) {
    const line = el('div', 'sf-pack-row');
    line.append(el('span', 'sf-pack-name', r.name), slots(r), el('span', 'sf-pack-qty', r.qty + (r.cap ? '/' + r.cap : '') + r.unit));
    line.setAttribute('aria-label', r.name + ' ' + r.qty + r.unit + (r.cap ? ' (최대 ' + r.cap + r.unit + ')' : ''));
    wrap.append(line);
  }
  return wrap;
}
export function renderStaffPanel(container, game, {select}) {
  const list = staffView(game);
  const key = JSON.stringify(list.map(p => [p.id, p.name, p.role, p.work, p.where, p.action, p.pack, p.wage, p.owed]));
  let panel = panels.get(container);
  if (panel?.key === key && panel.root.parentElement === container) {
    list.forEach(p => { const bar = panel.bars.get(p.id); if (bar) { bar.hidden = p.progress == null; if (p.progress != null) bar.firstChild.style.width = Math.round(p.progress * 100) + '%'; } });
    return;
  }
  const root = el('div', 'staff-panel'), bars = new Map();
  if (!list.length) root.append(el('p', 'sf-none', '고용한 일꾼이 없습니다. 시전에서 가주가 "일꾼 고용"을 할 수 있습니다.'));
  for (const p of list) {
    const card = el('button', 'sf-card'); card.type = 'button'; card.dataset.person = p.id;
    card.setAttribute('aria-label', p.name + ' ' + p.role + ' 고르기 · ' + p.action);
    const img = el('img', 'sf-face'); img.src = './portraits/' + p.portrait + '.webp'; img.alt = ''; img.draggable = false;
    const body = el('span', 'sf-body');
    const head = el('span', 'sf-head'); head.append(el('b', 'sf-name', p.name), el('span', 'sf-role', p.role), el('span', 'sf-pick', '고르기 ›'));
    const meta = el('span', 'sf-meta', p.work + ' · 지금 ' + p.where);
    const now = el('span', 'sf-now', p.action);
    const bar = el('span', 'sf-bar'); bar.append(el('i')); bar.hidden = p.progress == null;
    if (p.progress != null) bar.firstChild.style.width = Math.round(p.progress * 100) + '%';
    bars.set(p.id, bar);
    body.append(head, meta, now, bar, packRow(p.pack));
    if (p.wage != null) body.append(el('span', 'sf-wage', '품삯 하루 ' + coin(game, p.wage) + (p.owed ? ' · 밀린 ' + coin(game, p.owed) : '')));
    card.append(img, body);
    card.onclick = () => select(p.id);
    root.append(card);
  }
  container.replaceChildren(root);
  panels.set(container, {key, root, bars});
}
