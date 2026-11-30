// 수레 장부: 가문 수레(노선)마다 수레꾼·노선·운영비·켜기/끄기와 운송 이익을 보인다. 명령은 act(노선 id, action, args)로 넘긴다.
import {clock, personView, places} from './simulation.mjs';
import {items} from './data/items.mjs';
import {markets} from './data/markets.mjs';
import {carts, cartKinds, cartRules, capacityOf} from './data/vehicles.mjs';
import {typeOf} from './engine/buildings.mjs';
import {placeLabel} from './place-panel.js';
import {playerRoutes, routeProfit} from './screen.mjs';

const panels = new WeakMap();

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function setText(node, text) { if (node.textContent !== text) node.textContent = text; }
function row(label, valueKey) {
  const div = el('div'), dt = el('dt', '', label), dd = el('dd');
  dd.dataset.readout = valueKey; div.append(dt, dd);
  return div;
}
function select(name, label) {
  const wrap = el('label', 'route-field'), caption = el('span', '', label), node = el('select');
  node.dataset.field = name; wrap.append(caption, node);
  return {wrap, node};
}
// 선택지 목록이 바뀌었을 때만 다시 만든다(고르는 중인 값은 지킨다).
function fill(node, options, keep) {
  const key = JSON.stringify(options);
  if (node.dataset.key === key) return;
  const value = keep ?? node.value;
  node.dataset.key = key; node.replaceChildren();
  for (const [v, label] of options) { const o = el('option', '', label); o.value = v; node.append(o); }
  node.value = options.some(([v]) => v === value) ? value : options[0]?.[0] ?? '';
}

function buildCard(id) {
  const root = el('section', 'route-card');
  root.dataset.route = id;
  root.append(el('h3', 'route-title'));
  const status = el('p', 'route-status'); status.dataset.readout = 'status'; root.append(status);
  const driver = select('driver', '수레꾼'), driverBox = el('div', 'route-driver');
  const set = el('button', '', '세우기'), unset = el('button', '', '내리기');
  set.dataset.order = 'driverSet'; unset.dataset.order = 'driverUnset';
  driverBox.append(driver.wrap, set, unset); root.append(driverBox);
  const goods = el('div', 'route-goods');
  const from = select('from', '출발'), to = select('to', '도착'), item = select('item', '물품'), back = select('back', '돌아올 물품');
  const qty = el('label', 'route-field'), qtyInput = el('input');
  qtyInput.type = 'number'; qtyInput.min = '1'; qtyInput.max = String(capacityOf(cartRules.free)); qtyInput.inputMode = 'numeric'; qtyInput.dataset.field = 'qty';
  const qtyCap = el('span'); qty.append(qtyCap, qtyInput);
  const apply = el('button', '', '노선 정하기'); apply.dataset.order = 'goods';
  goods.append(from.wrap, to.wrap, item.wrap, qty, back.wrap, apply); root.append(goods);
  const balances = el('dl', 'route-rows');
  balances.append(row('가문 곡식', 'grain'), row('수레 운영비', 'budget')); root.append(balances);
  const transfers = el('div', 'route-buttons');
  for (const [order, amount] of [['fund', 5], ['withdraw', 5]]) {
    const b = el('button'); b.dataset.order = order; b.dataset.amount = String(amount); transfers.append(b);
  }
  root.append(transfers);
  const run = el('div', 'route-buttons');
  const toggle = el('button', 'route-toggle'), once = el('button', '', '한 번 보내기');
  toggle.dataset.order = 'start'; once.dataset.order = 'once'; run.append(toggle, once); root.append(run);
  const ledger = el('dl', 'route-rows');
  ledger.append(row('수입', 'income'), row('매입', 'spent'), row('수레꾼 임금', 'wages'), row('포기한 현지 판매값', 'forgone'),
    row('운송 이익', 'profit'), row('운행', 'trips'), row('마지막 운행', 'last'));
  root.append(ledger);
  const swap = el('div', 'route-swap'), kind = select('kind', '수레 종류'), change = el('button', '', '바꾸기');
  change.dataset.order = 'kind'; swap.append(kind.wrap, change); root.append(swap);
  const compare = el('p', 'route-compare'); compare.dataset.readout = 'compare'; root.append(compare);
  const fields = {kind: kind.node, driver: driver.node, from: from.node, to: to.node, item: item.node, back: back.node, qty: qtyInput};
  const values = Object.fromEntries([...root.querySelectorAll('[data-readout]')].map(n => [n.dataset.readout, n]));
  const buttons = Object.fromEntries([...root.querySelectorAll('button[data-order]')].map(n => [n.dataset.order, n]));
  return {root, title: root.querySelector('.route-title'), qtyCap, fields, values, buttons, drafted: false};
}

const endName = (game, id) => (Object.hasOwn(markets, id) ? places[id].name : placeLabel(game, id));
function endOptions(game) {
  const ends = Object.keys(markets).map(m => [m, places[m].name]);
  for (const id of Object.keys(game.buildings)) {
    const t = typeOf(game, id);
    if (game.properties[id]?.owner === 'player' && t?.storage.includes('shelf') && places[id].trade && t.operation) ends.push([id, placeLabel(game, id) + ' (건물)']);
  }
  return ends;
}
const itemOptions = Object.entries(items).map(([k, v]) => [k, v.name]);

function fillCard(card, game, id, r) {
  const {fields, values, buttons} = card;
  const driver = r.driver ? game.people.find(p => p.id === r.driver) : null;
  const spec = carts[r.kind], cap = capacityOf(r.kind);
  setText(card.title, spec.name + (driver ? ' · ' + driver.name : ' · 수레꾼 없음'));
  setText(card.qtyCap, '수량 (최대 ' + cap + ')'); card.fields.qty.max = String(cap);
  card.root.dataset.running = String(r.enabled);
  const goodsSet = r.from !== null;
  const nowLoad = driver ? personView(game, driver).action : '';
  setText(values.status, spec.slots + '칸 × ' + spec.stack + ' · ' + (r.enabled ? '운행 중' : '멈춤') + (goodsSet ? ' · ' + endName(game, r.from) + ' → ' + endName(game, r.to) + ' · ' + items[r.item].name + ' ' + r.qty + items[r.item].unit
    + (r.back ? ' · 돌아올 때 ' + items[r.back].name : '') : ' · 노선을 정하세요') + (nowLoad ? ' · ' + nowLoad : ''));
  const free = game.people.filter(p => p.family === 'player' && !p.head && p.id !== r.driver && !p.plans.length && !p.owed && !p.job?.route)
    .map(p => [p.id, p.name + ' · ' + p.role]);
  fill(fields.driver, free.length ? free : [['', '(세울 사람 없음)']]);
  buttons.driverSet.setAttribute('aria-disabled', String(!free.length));
  buttons.driverUnset.hidden = !driver;
  fill(fields.from, endOptions(game)); fill(fields.to, endOptions(game));
  fill(fields.item, itemOptions); fill(fields.back, [['', '없음'], ...itemOptions]);
  if (!card.drafted && goodsSet) {
    Object.assign(fields.from, {value: r.from}); fields.to.value = r.to; fields.item.value = r.item; fields.back.value = r.back ?? ''; fields.qty.value = String(r.qty);
    card.drafted = true;
  } else if (!card.drafted && !fields.qty.value) fields.qty.value = String(cap);
  fill(fields.kind, cartKinds.filter(k => k !== r.kind).map(k => [k, carts[k].name + ' · ' + carts[k].slots + '칸 × ' + carts[k].stack]));
  const to = fields.kind.value, diff = Object.hasOwn(carts, to) ? carts[to].price - Math.floor(spec.price * cartRules.refund) : 0;
  buttons.kind.setAttribute('aria-disabled', String(Boolean(driver)));
  buttons.kind.title = driver ? '수레꾼을 먼저 내리세요.' : diff >= 0 ? '곡식 ' + diff + '말을 냅니다.' : '곡식 ' + (-diff) + '말을 돌려받습니다.';
  setText(values.grain, game.families.player.purse + '말');
  setText(values.budget, r.budget + '말');
  for (const [order, label, balance] of [['fund', '맡기기', game.families.player.purse], ['withdraw', '거두기', r.budget]]) {
    const amount = Math.min(5, balance), b = buttons[order];
    b.dataset.amount = String(amount); b.setAttribute('aria-disabled', String(amount === 0));
    setText(b, amount ? '운영비 ' + amount + '말 ' + label : '운영비 ' + label);
  }
  buttons.start.dataset.order = r.enabled ? 'stop' : 'start';
  setText(buttons.start, r.enabled ? '운행 끄기' : '운행 켜기');
  buttons.once.setAttribute('aria-disabled', String(!driver || !goodsSet));
  const profit = routeProfit(r);
  setText(values.income, r.income + '말'); setText(values.spent, r.spent + '말'); setText(values.wages, r.wages + '말');
  setText(values.forgone, r.forgone + '말'); setText(values.profit, profit + '말');
  setText(values.trips, r.trips + '번');
  const last = r.lastTrip, when = last ? clock({time: last.time}) : null;
  setText(values.last, last ? when.day + '일 ' + when.text + ' · ' + last.qty + '개 실음 · 수입 ' + last.income + '말' : '아직 없음');
  setText(values.compare, r.forgone > 0
    ? '직판 대비: 실은 물건을 현지 시장에 바로 팔았다면 ' + r.forgone + '말. 그 값과 임금·매입을 뺀 운송 이익이 ' + profit + '말이라 '
      + (profit > 0 ? '직판보다 ' + profit + '말 낫습니다.' : profit < 0 ? '직판이 ' + (-profit) + '말 낫습니다.' : '직판과 같습니다.')
    : '직판 대비: 건물 물품을 싣지 않은 노선이라 포기한 현지 판매값이 없습니다. 운송 이익 ' + profit + '말.');
}

// opts.filter([id, route]) -> 보일 노선만 거른다(건물 시트·본가 시트). opts.filter가 있으면 빈 안내 글은 감춘다.
export function renderRoutePanel(container, game, act, opts = {}) {
  let panel = panels.get(container);
  if (!panel) {
    const root = el('section', 'route-panel');
    root.setAttribute('aria-label', '수레');
    root.append(el('p', 'route-empty', '수레가 없습니다.'));
    panel = {root, cards: new Map(), act: null};
    root.addEventListener('click', event => {
      const button = event.target.closest('button[data-order]');
      const card = event.target.closest('[data-route]');
      if (!button || !card || button.getAttribute('aria-disabled') === 'true') return;
      const id = card.dataset.route, c = panel.cards.get(id), order = button.dataset.order, f = c.fields;
      if (order === 'driverSet') panel.act(id, 'driver', {person: f.driver.value});
      else if (order === 'driverUnset') panel.act(id, 'driver', {person: null});
      else if (order === 'kind') panel.act(id, 'kind', {kind: f.kind.value});
      else if (order === 'goods') panel.act(id, 'goods', {from: f.from.value, to: f.to.value, item: f.item.value, qty: Number(f.qty.value), back: f.back.value || null});
      else if (order === 'fund' || order === 'withdraw') panel.act(id, order, {amount: Number(button.dataset.amount)});
      else panel.act(id, order, {});
    });
    panels.set(container, panel);
  }
  panel.act = act;
  if (panel.root.parentElement !== container) container.replaceChildren(panel.root);
  const routes = playerRoutes(game).filter(opts.filter ?? (() => true));
  const shown = new Set(routes.map(([id]) => id));
  panel.root.querySelector('.route-empty').hidden = routes.length > 0 || Boolean(opts.filter);
  for (const [id, r] of routes) {
    let card = panel.cards.get(id);
    if (!card) { card = buildCard(id); panel.cards.set(id, card); panel.root.append(card.root); }
    fillCard(card, game, id, r);
  }
  for (const [id, card] of panel.cards) if (!shown.has(id)) { card.root.remove(); panel.cards.delete(id); }
}
