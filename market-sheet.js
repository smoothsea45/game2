// 시장 시트(마을별 시세 + 선택 인물의 사기·팔기). 3.6-3.
// 글은 숫자만, 설명은 data-tip(길게 누르기). 노드를 만들어 두고 바뀐 값만 쓴다(HUD 재그림에도 길게 누르는 버튼 유지).
import {marketView, options, places} from './simulation.mjs';
import {items} from './data/items.mjs';
import {towns} from './data/towns.mjs';
import {operationOf} from './engine/actions.mjs';
import {address} from './engine/ledger.mjs';
import {icon, itemIcon, buildingIcon} from './icons.js';
import {el, setButton, setData, setText, sync} from './building-panel.js';

const panels = new WeakMap();
export const marketIds = () => Object.values(towns).flatMap(t => t.markets);
const townOf = market => towns[Object.keys(towns).find(id => towns[id].markets.includes(market))];
const arrows = {high: '↑', low: '↓', even: ''};
const arrowTip = {high: '평소보다 비쌉니다', low: '평소보다 쌉니다(수요가 늘어납니다)', even: '평소 값입니다'};

function stat(glyph) {
  const node = el('span', 'ms-stat'); node.append(icon(glyph), el('b'));
  return node;
}
function build() {
  const root = el('section', 'ms');
  const townRow = el('div', 'ms-towns'); townRow.setAttribute('role', 'group'); townRow.setAttribute('aria-label', '마을');
  const title = el('p', 'ms-title');
  const grid = el('div', 'ms-grid'); grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', '물품');
  const trade = el('div', 'ms-trade'); trade.setAttribute('role', 'group'); trade.hidden = true;
  // 격자 머리 한 줄: 칸의 세 숫자가 무엇인지(사는 값 · 파는 값 · 재고).
  const legend = el('div', 'ms-legend'); legend.setAttribute('aria-hidden', 'true');
  for (const [glyph, text] of [['buy', '사는 값'], ['sell', '파는 값'], ['sheet', '재고']]) { const n = el('span'); n.append(icon(glyph), el('i', null, text)); legend.append(n); }
  root.append(townRow, title, trade, legend, grid);
  return {root, towns: townRow, title, grid, trade, item: null};
}
function makeItem(item) {
  const b = el('button', 'ms-item'); b.type = 'button'; b.dataset.act = 'item'; b.dataset.item = item;
  const top = el('span', 'ms-top'); top.append(icon(itemIcon(item)), el('strong', 'ms-name'), el('em', 'ms-arrow'), el('i', 'ms-mult'));
  const nums = el('span', 'ms-nums'); nums.append(stat('buy'), stat('sell'), stat('sheet'));
  b.append(top, nums);
  return b;
}
function fillItem(b, row, selected) {
  const [top, nums] = b.children, [ask, bid, stock] = nums.children;
  setText(top.children[1], row.name);
  setText(top.children[2], arrows[row.price]);
  setText(top.children[3], row.multiplier > 1 ? '×' + row.multiplier : '');
  setText(ask.lastChild, String(row.ask)); setText(bid.lastChild, String(row.bid)); setText(stock.lastChild, String(row.stock));
  setData(ask, 'tip', '사는 값 · 한 ' + row.unit + '에 ' + row.ask + '말');
  setData(bid, 'tip', '파는 값 · 한 ' + row.unit + '에 ' + row.bid + '말');
  setData(stock, 'tip', '시장 재고 · ' + row.stock + row.unit);
  const tip = row.name + ' · 사는 값 ' + row.ask + '말 · 파는 값 ' + row.bid + '말 · 재고 ' + row.stock + row.unit
    + ' · 하루 수요 ' + (row.daily ? row.daily + row.unit + (row.multiplier > 1 ? ' ×' + row.multiplier : '') : '없음') + ' · ' + arrowTip[row.price];
  setButton(b, {tip, label: row.name + ' 시세 ' + row.ask + '/' + row.bid, pressed: selected});
}
function makeTown(market) {
  const b = el('button', 'ms-town'); b.type = 'button'; b.dataset.act = 'town'; b.dataset.market = market;
  b.append(icon(buildingIcon(places[market].initialType)), el('i', 'ms-cap'));
  return b;
}
function makeTrade(key) {
  const kind = key.split(':')[0];
  const b = el('button', 'ms-btn'); b.type = 'button'; b.dataset.act = 'trade'; b.dataset.kind = kind;
  b.append(icon(kind), el('i', 'ms-cap', kind === 'buy' ? '사기' : '팔기'), el('b'));
  return b;
}

// 이 물품의 거래 선택지: 선택 인물의 buy/sell 중 이 시장·이 물품의 것. 없으면 이유가 든 비활성 버튼 둘.
function tradeRows(game, market, item, personId) {
  const person = game.people.find(p => p.id === personId), choices = person ? options(game, personId) : [];
  const out = [];
  for (const c of choices) {
    if (c.id !== 'buy' && c.id !== 'sell') continue;
    const shop = c.target?.shop, op = shop && operationOf(game, shop);
    if (!op || places[shop].trade !== market || op[c.id].item !== item) continue;
    const qty = c.id === 'buy' ? op.buy.lot
      : Math.min(op.sell.batch, game.ledger.get(address(game.properties[shop]?.owner ?? null, market, op.sell.role, item)));
    const hint = person.at === market ? c.detail : '가주가 이 시장에 있어야 합니다. ' + c.detail;
    out.push({key: c.id + ':' + shop, kind: c.id, qty, enabled: c.enabled, tip: (c.id === 'buy' ? '사기' : '팔기') + ' · ' + places[shop].name + ' · ' + hint, target: c.target});
  }
  if (out.length) return out;
  const why = !person ? '인물을 고르세요.'
    : person.family !== 'player' ? '내 가문의 인물만 거래를 지시합니다.'
    : !choices.length ? '이 인물은 거래를 지시할 수 없습니다. 가주를 고르세요.'
    : '이 시장에서 ' + items[item].name + ' 거래를 맡길 내 건물이 없습니다.';
  return ['buy', 'sell'].map(kind => ({key: kind + ':none', kind, qty: null, enabled: false, tip: (kind === 'buy' ? '사기' : '팔기') + ' · ' + why}));
}

// ctx: {issue(id, target), chooseMarket(id), refresh(), notify(text, error)}
export function renderMarketSheet(container, game, market, selectedId, ctx) {
  let panel = panels.get(container);
  if (!panel) { panel = build(); panels.set(container, panel); listen(panel); }
  if (panel.root.parentElement !== container) container.replaceChildren(panel.root);
  panel.ctx = ctx;
  const view = marketView(game, market);
  sync(panel.towns, marketIds(), makeTown).forEach(b => {
    const m = b.dataset.market, name = townOf(m).name + ' ' + places[m].name;
    setText(b.lastChild, townOf(m).name);
    setButton(b, {tip: name, label: name, pressed: m === market});
  });
  setText(panel.title, view.name);
  if (!view.rows.some(r => r.item === panel.item)) panel.item = null;
  sync(panel.grid, view.rows.map(r => r.item), makeItem).forEach((b, i) => fillItem(b, view.rows[i], b.dataset.item === panel.item));
  panel.trade.hidden = !panel.item;
  if (!panel.item) return;
  const row = view.rows.find(r => r.item === panel.item), rows = tradeRows(game, market, panel.item, selectedId);
  panel.trade.setAttribute('aria-label', row.name + ' 거래');
  sync(panel.trade, rows.map(r => r.key), makeTrade).forEach((b, i) => {
    const r = rows[i];
    setText(b.lastChild, r.qty === null ? '' : String(r.qty));
    setData(b, 'target', JSON.stringify(r.target ?? null)); setData(b, 'order', r.kind);
    setButton(b, {tip: r.tip, label: (r.kind === 'buy' ? '사기 ' : '팔기 ') + row.name, enabled: r.enabled});
  });
}
function listen(panel) {
  panel.root.addEventListener('click', event => {
    const button = event.target.closest('button[data-act]');
    if (!button || !panel.root.contains(button)) return;
    const act = button.dataset.act;
    if (act === 'town') { panel.item = null; panel.ctx.chooseMarket(button.dataset.market); return; }
    if (act === 'item') { panel.item = panel.item === button.dataset.item ? null : button.dataset.item; panel.ctx.refresh(); return; }
    if (button.getAttribute('aria-disabled') === 'true') { if (button.dataset.tip) panel.ctx.notify(button.dataset.tip, true); return; }
    panel.ctx.issue(button.dataset.order, JSON.parse(button.dataset.target));
  });
}
