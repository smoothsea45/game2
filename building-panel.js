// 건물 시트(내 생산 건물)·본가 시트·내 건물 목록. 3.6-2.
// 버튼에는 아이콘 + 숫자만 두고 설명은 data-tip(길게 누르기)에 둔다. 모든 아이콘 버튼은 aria-label.
// 한 번 만든 노드를 다시 쓰고 바뀐 값만 쓴다(HUD가 0.2초마다 다시 그려도 길게 누르는 중인 버튼이 사라지지 않는다).
import {coin} from './engine/money.mjs';
import {buildingsOf, clock, headOf, holdingsAtPlace, isCore, options, personView, places, refillShortage, staffOf, workshopStatus} from './simulation.mjs';
import {items} from './data/items.mjs';
import {markets} from './data/markets.mjs';
import {recipes} from './data/recipes.mjs';
import {carts, cartKinds, cartRules} from './data/vehicles.mjs';
import {operationOf, productsOf, typeOf} from './engine/buildings.mjs';
import {counterCap, counterTotal} from './engine/counter.mjs';
import {feeNotice} from './engine/manager.mjs';
import {upgradeButton} from './upgrade-view.mjs';
import {address} from './engine/ledger.mjs';
import {icon, itemIcon, buildingIcon} from './icons.js';
import {placeLabel} from './place-panel.js';
import {renderRoutePanel} from './route-panel.js';
import {cartsAt} from './engine/trade.mjs';
import {salePrice} from './engine/sale.mjs';
import {workshopCard} from './workshop-view.mjs';
import {productionCard, storeGrid} from './goods-view.mjs';

const panels = new WeakMap();
const keeperNames = {shelf: '선반', counter: '판매 칸', reserved: '작업용'};
const statusText = {works: '공사 중', working: '일하는 중', noInput: '재료 없음', idle: '쉬는 중'};
const portraitOf = p => p.portrait ?? p.look;

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
export const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
export const setData = (node, key, value) => { if (node.dataset[key] !== value) node.dataset[key] = value; };
export function setAttr(node, key, value) { if (node.getAttribute(key) !== value) node.setAttribute(key, value); }
// 아이콘 버튼: tip(길게 누르기 설명)과 aria-label(첫 마디)을 함께 맞추고 비활성은 aria-disabled로 둔다(눌러 이유를 알리게).
export function setButton(node, {tip, label, enabled = true, pressed}) {
  setData(node, 'tip', tip); setAttr(node, 'aria-label', label ?? tip.split(' · ')[0]);
  setAttr(node, 'aria-disabled', String(!enabled));
  if (pressed !== undefined) setAttr(node, 'aria-pressed', String(pressed));
}
// cap = 아이콘 아래 짧은 이름(3.7-1, 4자 이하). 숫자 칸(b)은 늘 마지막 자식이다.
function iconButton(act, glyph, withNumber = true, cap = '') {
  const b = el('button', 'bs-btn'); b.type = 'button'; b.dataset.act = act;
  b.append(icon(glyph));
  if (cap) b.append(el('i', 'bs-cap', cap));
  if (withNumber) b.append(el('b'));
  return b;
}
function stat(glyph, name = '') {
  const node = el('span', 'bs-stat'); node.setAttribute('role', 'group');
  node.append(icon(glyph));
  if (name) node.append(el('i', null, name));
  node.append(el('b'));
  return node;
}
// keys 순서대로 parent의 자식을 맞춘다. 없으면 make(key)로 만들고 있으면 그대로 둔다. 노드 배열을 돌려준다.
export function sync(parent, keys, make) {
  const have = new Map([...parent.children].map(n => [n.dataset.key, n]));
  const nodes = [];
  let prev = null;
  for (const key of keys) {
    let node = have.get(key);
    if (!node) { node = make(key); node.dataset.key = key; }
    have.delete(key);
    const want = prev ? prev.nextSibling : parent.firstChild;
    if (node !== want) parent.insertBefore(node, want);
    prev = node; nodes.push(node);
  }
  for (const node of have.values()) node.remove();
  return nodes;
}
function panelFor(container, kind, id, build) {
  let panel = panels.get(container);
  if (!panel || panel.kind !== kind || panel.id !== id) {
    panel = build(); panel.kind = kind; panel.id = id; panels.set(container, panel);
    container.replaceChildren(panel.root);
  } else if (panel.root.parentElement !== container) container.replaceChildren(panel.root);
  return panel;
}
function setHeadIcon(panel, glyph) {
  if (panel.glyph === glyph) return;
  panel.glyph = glyph; panel.iconBox.replaceChildren(icon(glyph));
}
function personButton(person) {
  const wrap = el('div', 'bs-staff-cell');
  const b = el('button', 'bs-person'); b.type = 'button'; b.dataset.act = 'person'; b.dataset.person = person.id;
  const img = el('img'); img.alt = ''; img.draggable = false; img.src = './portraits/' + portraitOf(person) + '.webp';
  b.append(img, el('span'));
  wrap.append(b);
  return wrap;
}
function fillPerson(wrap, game, person) {
  const b = wrap.firstChild, v = personView(game, person);
  setData(b, 'mode', v.mode);
  setButton(b, {tip: person.name + ' · ' + person.role + ' · ' + v.action, label: person.name + ' ' + person.role + ' 선택'});
  setText(b.lastChild, person.role);
  const hired = person.wage !== undefined;
  let fire = wrap.querySelector('[data-act=fire]');
  if (hired && !fire) { fire = iconButton('fire', 'fire', false); fire.classList.add('bs-fire'); fire.dataset.person = person.id; wrap.append(fire); }
  if (!hired && fire) fire.remove();
  return fire;
}

// 클릭은 root 하나에서 받는다. aria-disabled 버튼은 이유(툴팁 글)를 알리기만 한다.
function listen(panel, ctx, run) {
  panel.root.addEventListener('click', event => {
    const button = event.target.closest('button[data-act]');
    if (!button || !panel.root.contains(button)) return;
    if (button.getAttribute('aria-disabled') === 'true') { if (button.dataset.tip) ctx.notify(button.dataset.tip, true); return; }
    run(button, button.dataset.act);
  });
}
function head(panel, className) {
  const root = el('section', 'bs ' + className), top = el('header', 'bs-head');
  panel.iconBox = el('span', 'bs-icon'); panel.name = el('h3'); panel.level = el('span', 'bs-level');
  top.append(panel.iconBox, panel.name, panel.level);
  panel.bar = el('div', 'bs-bar'); panel.bar.append(el('i')); panel.bar.hidden = true;
  root.append(top, panel.bar);
  panel.root = root;
}
const headOptions = game => {
  const h = headOf(game, 'player');
  return h ? options(game, h.id) : [];
};

// ---- 수레 줄(건물 시트·본가 시트 공통): 수레 n/3 + 종류 4개 들이기 버튼 --------------
function buildCartRow(panel) {
  panel.cartRow = el('div', 'bs-row bs-carts'); panel.cartRow.setAttribute('role', 'group'); panel.cartRow.setAttribute('aria-label', '수레');
  panel.cartCount = el('span', 'bs-cart-count');
  panel.cartRow.append(panel.cartCount, ...cartKinds.map(kind => { const b = iconButton('buyCart', 'haul', true, carts[kind].name); b.dataset.kind = kind; return b; }));
  panel.routes = el('div', 'bs-routes'); panel.routes.hidden = true;
}
function fillCartRow(panel, game, id) {
  const mine = cartsAt(game, id).filter(([, r]) => r.family === 'player');
  const carts_ = !isCore(game);   // 핵심 모드: 수레 노선은 숨긴다
  panel.cartRow.hidden = game.properties[id]?.owner !== 'player' || !carts_;
  setText(panel.cartCount, '수레 ' + mine.length + '/' + cartRules.max);
  const choices = headOptions(game).filter(o => o.id === 'buyCart' && o.target.place === id);
  for (const b of panel.cartRow.querySelectorAll('button[data-kind]')) {
    const kind = b.dataset.kind, o = choices.find(c => c.target.kind === kind);
    setData(b, 'target', JSON.stringify({place: id, kind}));
    setText(b.lastChild, String(carts[kind].price));
    setButton(b, {tip: o ? o.label + ' · ' + o.detail : carts[kind].name + ' 들이기', label: carts[kind].name + ' 들이기', enabled: Boolean(o?.enabled)});
  }
  panel.routes.hidden = mine.length === 0 || !carts_;
  if (mine.length && carts_) renderRoutePanel(panel.routes, game, panel.ctx.manageRoute, {filter: ([, r]) => r.base === id});
}

// ---- 건물 시트 ----------------------------------------------------------------
function buildBuilding(id, ctx) {
  const panel = {}; head(panel, 'bs-building');
  panel.staff = el('div', 'bs-row bs-staff'); panel.staff.setAttribute('role', 'group'); panel.staff.setAttribute('aria-label', '직원');
  panel.products = el('div', 'bs-row bs-products'); panel.products.setAttribute('role', 'group'); panel.products.setAttribute('aria-label', '생산품'); panel.products.hidden = true;
  panel.acts = el('div', 'bs-row bs-acts'); panel.acts.setAttribute('role', 'group'); panel.acts.setAttribute('aria-label', '생산과 위임');
  panel.make = iconButton('produce', 'make', true, '뜨기'); panel.makeMax = iconButton('produceMax', 'make', true, '최대');
  panel.haul = iconButton('haul', 'load', false, '운송');
  panel.delegate = iconButton('delegate', 'delegate', false, '위임'); panel.expand = iconButton('expand', 'expand', true, '증축');
  panel.acts.append(panel.make, panel.makeMax, panel.haul, panel.delegate, panel.expand);
  // 핵심 모드(C-1): 가주도 일꾼이다. 장인·짐꾼 자리에 가주를 세우고, 다시 누르면 물러난다.
  panel.headRow = el('div', 'bs-row bs-headwork'); panel.headRow.setAttribute('role', 'group'); panel.headRow.setAttribute('aria-label', '가주 일'); panel.headRow.hidden = true;
  panel.headWork = iconButton('headJob', 'hire', false, '가주일'); panel.headWork.dataset.as = 'crafter';
  panel.headRow.append(panel.headWork);
  panel.status = el('p', 'bs-status'); panel.status.setAttribute('role', 'status');
  panel.counter = el('div', 'bs-row bs-counter'); panel.counter.setAttribute('role', 'group'); panel.counter.setAttribute('aria-label', '판매 칸'); panel.counter.hidden = true;
  panel.counterOpen = iconButton('setCounter', 'sell', false, '판매칸'); panel.counterFill = iconButton('stock', 'load', true, '채우기');
  panel.counterText = el('span', 'bs-counter-text'); panel.counter.append(panel.counterOpen, panel.counterFill, panel.counterText);
  panel.ops = el('div', 'bs-row bs-ops'); panel.ops.setAttribute('role', 'group'); panel.ops.setAttribute('aria-label', '운영');
  panel.fund = iconButton('fund', 'plus', true, '넣기'); panel.withdraw = iconButton('withdraw', 'minus', true, '빼기');
  panel.refill = iconButton('refill', 'delegate', false, '보충');
  panel.budget = stat('coin', '예산'); panel.budget.classList.add('bs-budget');
  panel.income = stat('sell', '수입'); panel.spent = stat('buy', '재료'); panel.wages = stat('hand', '임금'); panel.profit = stat('coin', '이익'); panel.profit.classList.add('bs-profit');
  panel.ops.append(panel.budget, panel.fund, panel.withdraw, panel.refill, panel.income, panel.spent, panel.wages, panel.profit);
  panel.stock = el('div', 'bs-row bs-stock'); panel.stock.setAttribute('role', 'group'); panel.stock.setAttribute('aria-label', '선반 재고');
  panel.empty = el('span', 'bs-empty', '선반이 비었습니다.');
  panel.carry = el('div', 'bs-row bs-carry'); panel.carry.setAttribute('role', 'group'); panel.carry.setAttribute('aria-label', '선택 인물의 짐'); panel.carry.hidden = true;
  buildCartRow(panel);
  // 건물 팔기(7-3): 한 번 누르면 받는 값을 보이고, 한 번 더 누르면 판다(5초 안에).
  panel.sellRow = el('div', 'bs-row bs-sell'); panel.sellRow.setAttribute('role', 'group'); panel.sellRow.setAttribute('aria-label', '건물 팔기');
  panel.sell = iconButton('sellBuilding', 'lot', true, '팔기'); panel.sellRow.append(panel.sell);
  buildCore(panel);
  panel.fullNodes = [panel.staff, panel.products, panel.acts, panel.headRow, panel.status, panel.counter, panel.ops, panel.stock, panel.empty, panel.carry];
  panel.done = el('p', 'ms-done', "판매 칸에 올렸습니다. 손님이 와서 사 갑니다 — '닫기'로 마을로 돌아가세요."); panel.done.hidden = true;
  panel.root.append(panel.core, panel.details, ...panel.fullNodes, panel.done, panel.cartRow, panel.routes, panel.sellRow);
  panel.layout = 'full';
  panel.ctx = ctx; panel.staffNodes = new Map();
  listen(panel, ctx, (button, act) => {
    const {game} = panel, cx = panel.ctx;
    if (act === 'person') cx.selectPerson(button.dataset.person);
    else if (act === 'pickWorker') { panel.worker = button.dataset.worker; renderBuildingSheet(panel.container, game, panel.id, cx); }
    else if (act === 'bigAct') bigAct(panel, button);
    else if (act === 'openUpgrades') cx.openUpgrades?.(panel.id);
    else if (act === 'fire') {
      // 해고도 팔기처럼 두 번 누름(5초 안에).
      if (panel.fireArmed !== button.dataset.person) {
        panel.fireArmed = button.dataset.person; button.dataset.armed = 'true';
        cx.notify(button.dataset.tip + ' · 한 번 더 누르면 해고합니다.', false);
        setTimeout(() => { if (panel.fireArmed === button.dataset.person) panel.fireArmed = null; delete button.dataset.armed; }, 5000);
        return;
      }
      panel.fireArmed = null; delete button.dataset.armed;
      cx.issue('dismiss', undefined, button.dataset.person);
    }
    else if (act === 'produce' || act === 'produceMax' || act === 'haul') cx.issue(act, button.dataset.target ? JSON.parse(button.dataset.target) : undefined, button.dataset.crafter);
    else if (act === 'pickUp' || act === 'putDown') cx.issue(act, JSON.parse(button.dataset.target), button.dataset.person);
    else if (act === 'headJob') {
      const h = headOf(game, 'player');
      if (h.job?.place === panel.id) cx.issue('releaseJob', undefined, h.id);
      else cx.issue('assignJob', {place: panel.id, as: button.dataset.as}, h.id);
    }
    else if (act === 'delegate') cx.manageWorkshop(game.mandates[panel.id].enabled ? 'stop' : 'start', undefined, panel.id);
    else if (act === 'refill') cx.manageWorkshop('refill', !game.mandates[panel.id].refill, panel.id);
    else if (act === 'fund' || act === 'withdraw') cx.manageWorkshop(act, Number(button.dataset.amount), panel.id);
    else if (act === 'setCounter') cx.issue('setCounter', JSON.parse(button.dataset.target), headOf(game, 'player').id);
    else if (act === 'stock') cx.issue('stock', undefined, button.dataset.crafter);
    else if (act === 'setProduct') cx.issue('setProduct', JSON.parse(button.dataset.target), headOf(game, 'player').id);
    else if (act === 'buyCart') cx.issue('buyCart', JSON.parse(button.dataset.target), headOf(game, 'player').id);
    else if (act === 'expand') cx.issue('commission', {expand: true}, headOf(game, 'player').id);
    else if (act === 'sellBuilding') {
      if (!panel.sellArmed) {
        panel.sellArmed = true;
        cx.notify(button.dataset.tip + ' · 한 번 더 누르면 팝니다.', false);
        setTimeout(() => { panel.sellArmed = false; setText(panel.sell.querySelector('.bs-cap'), '팔기'); }, 5000);
        setText(panel.sell.querySelector('.bs-cap'), '확인');
        return;
      }
      panel.sellArmed = false;
      cx.issue('sellBuilding', {place: panel.id}, headOf(game, 'player').id);
    }
  });
  return panel;
}


// ---- 핵심 모드 공방 시트(C-3): 일꾼 줄 · 큰 버튼 3개 · 재고 그림 · "자세히" 접기 ----------
const RING = 2 * Math.PI * 19;
function workerChip(w) {
  const b = el('button', 'ws-chip'); b.type = 'button'; b.dataset.act = 'pickWorker'; b.dataset.worker = w.id;
  const img = el('img'); img.alt = ''; img.draggable = false; img.src = './portraits/' + w.portrait + '.webp';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 44 44'); svg.setAttribute('class', 'ws-ring'); svg.setAttribute('aria-hidden', 'true');
  const track = document.createElementNS(svg.namespaceURI, 'circle'), arc = document.createElementNS(svg.namespaceURI, 'circle');
  for (const [c, cls] of [[track, 'ws-ring-track'], [arc, 'ws-ring-arc']]) { c.setAttribute('cx', '22'); c.setAttribute('cy', '22'); c.setAttribute('r', '19'); c.setAttribute('class', cls); svg.append(c); }
  arc.setAttribute('stroke-dasharray', String(RING));
  b.append(img, svg, el('span', 'ws-name'), el('i', 'ws-badge', '가주'));
  return b;
}
function bigButton(act) {
  const b = el('button', 'ws-big'); b.type = 'button'; b.dataset.act = 'bigAct'; b.dataset.big = act;
  const box = el('span', 'ws-big-icon');
  b.append(box, el('span', 'ws-big-text'));
  const t = b.lastChild; t.append(el('b', 'ws-verb'), el('span', 'ws-result'), el('i', 'ws-small'));
  return b;
}
function buildCore(panel) {
  panel.core = el('div', 'ws-core'); panel.core.hidden = true;
  panel.workers = el('div', 'ws-workers'); panel.workers.setAttribute('role', 'group'); panel.workers.setAttribute('aria-label', '일꾼');
  panel.bigs = el('div', 'ws-bigs'); panel.bigs.setAttribute('role', 'group'); panel.bigs.setAttribute('aria-label', '공방 일');
  // 창고 격자(E-4): 공방 선반 · 시전 판매 칸 · 고른 사람 짐. 칸마다 그림 + 수.
  panel.pic = el('div', 'ws-pic'); panel.pic.setAttribute('role', 'group'); panel.pic.setAttribute('aria-label', '창고');
  panel.groups = {};
  for (const key of ['shelf', 'stall', 'pack']) {
    const g = el('div', 'ws-store'); g.dataset.group = key;
    g.append(el('h4', 'ws-store-title'), el('div', 'ws-store-cells'));
    panel.groups[key] = g; panel.pic.append(g);
  }
  // 생산 카드(E-4): 결과 그림 ← 재료 그림, 공방 공동 작업 진행 막대와 남은 시간.
  panel.crew = el('div', 'ws-prod'); panel.crew.setAttribute('role', 'status');
  const row = el('div', 'ws-prod-row');
  panel.prodOut = el('span', 'ws-prod-out'); panel.prodIns = el('span', 'ws-prod-ins');
  row.append(panel.prodOut, el('i', 'ws-prod-arrow', '←'), panel.prodIns);
  panel.crewText = el('span', 'ws-prod-text'); panel.crewBar = el('span', 'ws-crew-bar'); panel.crewBar.append(el('i'));
  const meter = el('div', 'ws-prod-meter'); meter.append(panel.crewBar, panel.crewText);
  panel.crew.append(row, meter); panel.crew.hidden = true;
  panel.skill = el('p', 'ws-skill'); panel.skill.hidden = true;   // E-3: 고른 일꾼의 손재주 → 뜨기 초
  // 개선(E-5): 개선 나무 시트를 여는 큰 버튼
  panel.upgrade = bigButton('upgrades'); panel.upgrade.dataset.act = 'openUpgrades'; panel.upgrade.classList.add('ws-upgrade');
  panel.upgrade.firstChild.append(icon('expand')); panel.upgrade.lastChild.children[0].textContent = '개선';
  panel.core.append(panel.workers, panel.skill, panel.crew, panel.bigs, panel.upgrade, panel.pic);
  panel.details = el('details', 'ws-details'); panel.details.hidden = true;
  panel.details.append(el('summary', null, '자세히'));
  panel.lastPaper = null;
}
// 핵심 모드에서는 옛 줄들을 "자세히" 안으로, 그 밖에는 시트 맨 위 그대로 둔다. 부모만 바꾼다(노드는 다시 만들지 않는다).
function setLayout(panel, core) {
  const want = core ? 'core' : 'full';
  if (panel.layout === want) return;
  panel.layout = want;
  if (core) panel.details.append(...panel.fullNodes);
  else panel.root.insertBefore(panel.fullNodes[0], panel.cartRow), panel.fullNodes.forEach(n => panel.root.insertBefore(n, panel.cartRow));
}
function pressFx(button) {
  button.dataset.pressedAt = String(Math.round(performance.now()));
  button.classList.add('ws-pressed');
  setTimeout(() => { button.classList.remove('ws-pressed'); delete button.dataset.pressedAt; }, 200);
}
function bigAct(panel, button) {
  const card = panel.card, cx = panel.ctx;
  if (!card) return;
  const a = card.actions.find(x => x.act === button.dataset.big);
  if (!a) return;
  pressFx(button);
  const worker = card.selected;
  if (a.needsAssign) {
    const r = cx.issue('assignJob', card.assignTarget, card.bossId);
    if (!r?.ok) return;
    cx.issue(a.issue ?? a.act, undefined, worker);
  } else cx.issue(a.issue ?? a.act, a.target, worker);
}
// 물건 칸: 그림 + 수(짐꾼이면 n/cap). cell이 null이면 빈 칸(점선).
function goodCell(cell, name) {
  const b = el('span', 'ws-cell'); b.setAttribute('role', 'img');
  if (!cell) { b.dataset.empty = 'true'; b.setAttribute('aria-label', '빈 칸'); return b; }
  const text = cell.cap ? cell.qty + '/' + cell.cap : String(cell.qty), full = items[cell.item].name + ' ' + text + items[cell.item].unit;
  b.append(icon(itemIcon(cell.item)), el('b', null, text));
  b.dataset.tip = full; b.setAttribute('aria-label', full);
  return b;
}
function fillGroup(group, title, cells) {
  setText(group.firstChild, title);
  const key = cells.map(c => c ? c.item + ':' + c.qty + ':' + (c.cap ?? '') : '-').join(',');
  const box = group.lastChild;
  if (box.dataset.k !== key) { box.dataset.k = key; box.replaceChildren(...cells.map(c => goodCell(c))); }
}
// 재료 칸: 모자라면 빨강(data-short) + 이유 글.
function fillProduction(panel, card, prod) {
  panel.crew.hidden = !prod;
  if (!prod) return;
  const outKey = prod.out.item + prod.out.qty, inKey = prod.inputs.map(i => [i.item, i.qty, i.short, i.why, i.have].join(':')).join(',');
  setData(panel.crew, 'state', prod.state);
  if (panel.prodOut.dataset.k !== outKey) {
    panel.prodOut.dataset.k = outKey;
    const c = el('span', 'ws-good'); c.append(icon(itemIcon(prod.out.item)), el('b', null, '×' + prod.out.qty));
    c.dataset.tip = prod.out.name + ' ' + prod.out.qty + items[prod.out.item].unit; c.setAttribute('aria-label', c.dataset.tip);
    panel.prodOut.replaceChildren(c);
  }
  if (panel.prodIns.dataset.k !== inKey) {
    panel.prodIns.dataset.k = inKey;
    panel.prodIns.replaceChildren(...prod.inputs.map(i => {
      const c = el('span', 'ws-good'); c.dataset.short = String(i.short);
      c.append(icon(itemIcon(i.item)), el('b', null, '×' + i.qty));
      if (i.why) c.append(el('em', 'ws-why', i.why));
      const tip = items[i.item].name + ' ' + i.qty + items[i.item].unit + ' 필요 · 선반 ' + i.have + (i.short ? ' · 모자람' + (i.why ? ' · ' + i.why : '') : '');
      c.dataset.tip = tip; c.setAttribute('aria-label', tip);
      return c;
    }));
  }
  const w = prod.pct + '%';
  if (panel.crewBar.firstChild.style.width !== w) panel.crewBar.firstChild.style.width = w;
  const text = prod.pct + '%' + (prod.left ? ' · ' + prod.left : prod.state === 'wait' ? ' · 재료를 기다림' : prod.state === 'none' ? ' · 일꾼 없음' : '');
  setText(panel.crewText, text);
  setData(panel.crew, 'tip', card.crew?.text ?? text);
  setAttr(panel.crew, 'aria-label', prod.out.name + ' ' + prod.out.qty + ' ← ' + prod.inputs.map(i => items[i.item].name + ' ' + i.qty).join(' + ') + ' · ' + text);
}
function floatPlus(panel, n) {
  const chip = el('span', 'ws-plus', '+' + n); chip.setAttribute('aria-hidden', 'true');
  panel.pic.append(chip);
  setTimeout(() => chip.remove(), 1000);
}
function fillCore(panel, game, id) {
  const card = workshopCard(game, id, panel.worker);
  panel.card = card;
  if (!card) return;
  const chosen = card.workers.find(w => w.selected);
  panel.skill.hidden = !chosen?.skill; setText(panel.skill, chosen?.skill ? chosen.name + ' · ' + chosen.skill : '');
  const wn = sync(panel.workers, card.workers.map(w => w.id), key => workerChip(card.workers.find(w => w.id === key)));
  wn.forEach((chip, i) => {
    const w = card.workers[i], prog = card.progress.find(x => x.id === w.id), left = prog ? Math.ceil(prog.remaining) : 0;
    const state = prog ? '일하는 중 · 남은 ' + left + '초' : w.mode === 'walk' ? '오가는 중' : w.busy ? '움직이는 중' : '쉬는 중';
    setData(chip, 'mode', w.mode); setData(chip, 'head', String(w.head));
    setText(chip.querySelector('.ws-name'), w.name);
    setAttr(chip, 'aria-pressed', String(w.selected));
    setData(chip, 'tip', w.name + ' · ' + w.role + ' · ' + state + (w.skill ? ' · ' + w.skill : '') + (w.head && !w.onJob ? ' · 눌러 고르면 가주가 공방 일에 나섭니다' : ''));
    setAttr(chip, 'aria-label', w.name + ' ' + w.role + ' · ' + state + (w.selected ? ' · 고른 일꾼' : ''));
    chip.querySelector('.ws-badge').hidden = !w.head;
    const arc = chip.querySelector('.ws-ring-arc');
    const dash = prog ? String(Math.max(0, Math.min(1, prog.remaining / prog.duration)) * RING) : '0';
    if (arc.dataset.d !== dash) { arc.dataset.d = dash; arc.setAttribute('stroke-dashoffset', String(RING - Number(dash))); }
  });
  fillProduction(panel, card, productionCard(game, id));
  const bn = sync(panel.bigs, card.actions.map(a => a.act), bigButton);
  bn.forEach((b, i) => {
    const a = card.actions[i];
    if (b.dataset.icon !== a.icon) { b.dataset.icon = a.icon; b.firstChild.replaceChildren(icon(a.icon)); }
    const t = b.lastChild;
    setText(t.children[0], a.verb); setText(t.children[1], '→ ' + a.result); setText(t.children[2], a.small);
    setButton(b, {tip: a.tip, label: a.verb + ' → ' + a.result, enabled: a.enabled});
  });
  const up = upgradeButton(game, id);
  panel.upgrade.hidden = !up;
  if (up) {
    const t = panel.upgrade.lastChild;
    setText(t.children[1], '→ ' + up.result); setText(t.children[2], up.small);
    setData(panel.upgrade, 'can', String(up.can));
    setButton(panel.upgrade, {tip: '공방 개선 · ' + up.result, label: '개선 → ' + up.result, enabled: true});
  }
  // 창고 격자: 공방 선반 · 시전 판매 칸 · 고른 사람 짐.
  const grid = storeGrid(game, id, card.selected), rows = card.stock.shelf.filter(r => r.item === card.items.bark || r.item === card.items.paper);
  const who = chosen?.head ? '가주' : chosen?.name ?? '';
  fillGroup(panel.groups.shelf, '공방 선반', grid.shelf);
  fillGroup(panel.groups.stall, '시전 판매 칸', grid.stall);
  fillGroup(panel.groups.pack, (who ? who + ' ' : '') + '짐', grid.pack.cells);
  const paper = rows.find(r => r.item === card.items.paper)?.qty ?? 0;
  if (panel.lastPaper !== null && paper > panel.lastPaper) floatPlus(panel, paper - panel.lastPaper);
  panel.lastPaper = paper;
}

export function renderBuildingSheet(container, game, id, ctx) {
  const panel = panelFor(container, 'building', id, () => buildBuilding(id, ctx));
  panel.ctx = ctx; panel.game = game; panel.container = container;
  const b = game.buildings[id], type = typeOf(game, id), op = operationOf(game, id), mandate = game.mandates?.[id];
  const stallOnly = !op && Boolean(type?.counterGoods), counterOn = Boolean(op) || stallOnly;   // 좌판(E-6 상인): 판매 칸만 있다(생산·위임 없음)
  setHeadIcon(panel, buildingIcon(b.type));
  setText(panel.name, placeLabel(game, id));
  const levels = type?.levels?.length ?? 0;
  panel.level.hidden = !op;
  if (op) { setText(panel.level, b.level + '/' + levels); setData(panel.level, 'tip', '규모 ' + b.level + ' / 최대 ' + levels); }
  panel.bar.hidden = !b.works;
  if (b.works) {
    const done = Math.round(100 * (b.works.total - b.works.left) / b.works.total);
    if (panel.bar.firstChild.style.width !== done + '%') panel.bar.firstChild.style.width = done + '%';
    setData(panel.bar, 'tip', '공사 중 · ' + done + '% (남은 약 ' + Math.ceil(b.works.left) + '초)');
    setAttr(panel.bar, 'role', 'progressbar'); setAttr(panel.bar, 'aria-valuenow', String(done)); setAttr(panel.bar, 'aria-label', '공사 진행');
  }
  // 직원 초상 줄
  const staff = staffOf(game, id);
  const nodes = sync(panel.staff, staff.map(p => p.id), key => personButton(staff.find(p => p.id === key)));
  nodes.forEach((wrap, i) => {
    const fire = fillPerson(wrap, game, staff[i]);
    if (fire) {
      const opt = options(game, staff[i].id).find(o => o.id === 'dismiss');
      setButton(fire, {tip: '해고 · ' + staff[i].name + (opt ? ' · ' + opt.detail : ''), label: staff[i].name + ' 해고', enabled: Boolean(opt?.enabled)});
    }
  });
  panel.staff.hidden = staff.length === 0;
  // 생산품 줄: 생산품이 둘 이상인 유형만. 지금 생산품은 눌린 칩, 아직 못 여는 것은 꺼진 칩.
  const kinds = op ? productsOf(b.type, game) : [];
  panel.products.hidden = kinds.length < 2;
  if (kinds.length >= 2) {
    const choices = headOptions(game).filter(o => o.id === 'setProduct' && o.target.place === id);
    sync(panel.products, kinds.map(([key]) => key), key => {
      const chip = el('button', 'bs-btn bs-chip'); chip.type = 'button'; chip.dataset.act = 'setProduct';
      const item = kinds.find(([k]) => k === key)[1].sell.item;
      chip.append(icon(itemIcon(item)), el('i', 'bs-name', items[item].name)); return chip;
    }).forEach((chip, i) => {
      const [key, def] = kinds[i], name = items[def.sell.item].name, o = choices.find(c => c.target.product === key);
      const now = b.product === key, locked = def.level > b.level;
      setData(chip, 'target', JSON.stringify({place: id, product: key}));
      setButton(chip, {tip: o ? o.label + ' · ' + o.detail : now ? name + ' · 지금 만드는 생산품입니다.' : locked ? name + ' · 규모 ' + def.level + '에서 만들 수 있습니다' : name,
        label: name + (now ? ' 생산 중' : ' 생산품으로 바꾸기'), enabled: !now && !locked && o?.enabled !== false, pressed: now});
    });
  }
  // 생산·위임·증축
  panel.make.hidden = panel.makeMax.hidden = panel.delegate.hidden = !op;
  panel.haul.hidden = true;
  if (op) {
    const recipe = recipes[op.recipe], need = recipe.inputs[op.buy.item] ?? 1, out = Object.values(recipe.outputs)[0];
    const have = game.ledger.get(address('player', id, 'shelf', op.buy.item));
    const crafters = staff.filter(p => p.job.as === 'crafter');
    const choices = p => (p ? options(game, p.id) : []);
    const pick = crafters.find(c => choices(c).some(o => o.id === 'produce' && o.enabled)) ?? crafters[0];
    const opts = choices(pick);
    const noteDelegated = mandate?.enabled ? ' · 직접 지시하면 위임이 멈춥니다' : '';
    for (const [node, act, number] of [[panel.make, 'produce', out], [panel.makeMax, 'produceMax', Math.floor(have / need) * out]]) {
      const o = opts.find(x => x.id === act);
      node.dataset.crafter = pick?.id ?? '';
      if (o?.target !== undefined) node.dataset.target = JSON.stringify(o.target); else delete node.dataset.target;
      setText(node.lastChild, String(number));
      setButton(node, {tip: o ? o.label + ' · ' + o.detail + noteDelegated : (b.works ? '공사 중에는 생산할 수 없습니다.' : pick ? pick.name + '이(가) 지금은 지시를 받을 수 없습니다.' : '장인이 없습니다.'),
        label: o?.label ?? (act === 'produce' ? '한 번 생산' : '최대 생산'), enabled: Boolean(o?.enabled)});
    }
    // 운송: 이 건물의 짐꾼에게 한지 운송을 바로 지시한다(그 직원의 행동 바를 거치지 않는다).
    const hauler = staff.find(p => p.job.as === 'hauler'), haulOpt = hauler && choices(hauler).find(o => o.id === 'haul');
    panel.haul.hidden = !hauler;
    if (hauler) {
      panel.haul.dataset.crafter = hauler.id;
      if (haulOpt?.target !== undefined) panel.haul.dataset.target = JSON.stringify(haulOpt.target); else delete panel.haul.dataset.target;
      setButton(panel.haul, {tip: haulOpt ? haulOpt.label + ' · ' + haulOpt.detail + noteDelegated : hauler.name + '은(는) 지금 운송을 받을 수 없습니다.', label: haulOpt?.label ?? '한지 운송', enabled: Boolean(haulOpt?.enabled)});
    }
    setButton(panel.delegate, {tip: (mandate.enabled ? '위임 끄기' : '위임 켜기') + ' · ' + workshopStatus(game, id) + (isCore(game) ? ' · ' + feeNotice : ''), label: mandate.enabled ? '위임 끄기' : '위임 켜기', pressed: mandate.enabled});
  }
  const next = !b.works && levels && type.levels[b.level];
  panel.expand.hidden = !next;
  if (next) {
    const opt = headOptions(game).find(o => o.id === 'commission' && o.target?.expand);
    setText(panel.expand.lastChild, String(next.cost));
    setButton(panel.expand, {tip: opt ? opt.label + ' · ' + opt.detail : '증축 · ' + coin(game, next.cost) + ' · 가주가 이 건물에 서 있어야 합니다', label: '증축', enabled: Boolean(opt?.enabled)});
  }
  panel.sellRow.hidden = !op || game.properties[id]?.owner !== 'player' || isCore(game);   // 건물 팔기는 핵심 모드에서 숨긴다
  const boss = headOf(game, 'player');
  panel.headRow.hidden = !(op && isCore(game) && boss && game.properties[id]?.owner === 'player' && !b.works);
  if (!panel.headRow.hidden) {
    const on = boss.job?.place === id, o = options(game, boss.id).find(c => c.id === 'assignJob' && c.target.place === id);
    setButton(panel.headWork, {tip: on ? boss.name + ' · 가주도 일하는 중 · 누르면 일에서 물러납니다' : o ? o.label + ' · ' + o.detail : boss.name + ' · 지금은 일에 나설 수 없습니다.',
      label: on ? '가주 일에서 물러나기' : '가주도 일하기', enabled: on || Boolean(o?.enabled), pressed: on});
  }
  panel.acts.hidden = !op && !next;
  panel.status.hidden = !op;
  if (op) setText(panel.status, workshopStatus(game, id) + (refillShortage(game, id) ? ' 가산이 모자라 운영비를 보충하지 못했습니다.' : '') + (isCore(game) ? ' ' + feeNotice : ''));
  // 판매 칸 줄: 열기/닫기(가주) · 채우기(장인) · 상태 글
  panel.counter.hidden = !counterOn;
  panel.counterFill.hidden = stallOnly;
  if (counterOn) {
    const c = b.counter, total = counterTotal(game, id), cap = counterCap(game, id);
    const openOpt = headOptions(game).find(o => o.id === 'setCounter' && o.target.place === id);
    if (openOpt) setData(panel.counterOpen, 'target', JSON.stringify(openOpt.target));
    setButton(panel.counterOpen, {tip: openOpt ? openOpt.label + ' · ' + openOpt.detail : '판매 칸 ' + (c.open ? '열림' : '닫힘'), label: '판매 칸 ' + (c.open ? '닫기' : '열기'),
      enabled: Boolean(openOpt?.enabled), pressed: c.open});
    const crafters = staff.filter(p => p.job.as === 'crafter'), stockOf = p => options(game, p.id).find(o => o.id === 'stock');
    const pickStock = crafters.find(p => stockOf(p)?.enabled) ?? crafters[0], so = pickStock && stockOf(pickStock);
    panel.counterFill.dataset.crafter = pickStock?.id ?? '';
    setText(panel.counterFill.lastChild, String(so?.qty ?? 0));
    setButton(panel.counterFill, {tip: so ? so.label + ' · ' + so.detail + (mandate?.enabled ? ' · 직접 지시하면 위임이 멈춥니다' : '') : crafters.length ? '지금은 지시를 받을 수 없습니다.' : '장인이 없습니다.',
      label: '판매 칸 채우기', enabled: Boolean(so?.enabled)});
    setText(panel.counterText, c.open ? '판매 칸 ' + total + '/' + cap + ' · 오늘 손님 ' + (c.day === clock(game).day ? c.served : 0) + ' · 헛걸음 ' + (c.day === clock(game).day ? c.missed : 0)
      : '판매 칸 닫힘 · ' + total + '/' + cap);
  }
  // 운영
  panel.ops.hidden = !op;
  if (op) {
    const purse = game.families.player.purse;
    const set = (node, value, tip) => { setText(node.lastChild, String(value)); setData(node, 'tip', tip + ' ' + coin(game, value)); setAttr(node, 'aria-label', tip + ' ' + coin(game, value)); };
    set(panel.budget, mandate.budget, '운영 예산');
    set(panel.income, mandate.income, '판매 수입'); set(panel.spent, mandate.spent, '재료비'); set(panel.wages, mandate.wages, '임금');
    set(panel.profit, mandate.income - mandate.spent - mandate.wages, '운영 이익');
    for (const [node, act, balance, verb] of [[panel.fund, 'fund', purse, '넣기'], [panel.withdraw, 'withdraw', mandate.budget, '빼기']]) {
      const amount = Math.min(5, balance);
      node.dataset.amount = String(amount); setText(node.lastChild, String(amount || 5));
      setButton(node, {tip: '운영 예산 ' + verb + (amount ? ' · ' + coin(game, amount) : ' · ' + (act === 'fund' ? '가산이 없습니다' : '뺄 예산이 없습니다')),
        label: '운영 예산 ' + verb, enabled: amount > 0});
    }
    const short = refillShortage(game, id);
    setButton(panel.refill, {tip: '자동 보충 ' + (mandate.refill ? '켬' : '끔') + ' · 운영비가 모자라면 가산에서 옮깁니다' + (short ? ' · 가산이 모자라 옮기지 못했습니다' : ''),
      label: mandate.refill ? '자동 보충 끄기' : '자동 보충 켜기', pressed: mandate.refill});
  }
  // 선반 재고
  const rows = holdingsAtPlace(game, id).filter(r => r.owner === 'player')
    .sort((x, y) => (x.item === y.item ? x.holder.localeCompare(y.holder) : x.item.localeCompare(y.item)));
  const cells = sync(panel.stock, rows.map(r => r.holder + ':' + r.item), key => {
    const [holder, item] = key.split(':'), cell = el('span', 'bs-item');
    cell.setAttribute('role', 'group'); cell.append(icon(itemIcon(item)), el('i', 'bs-name', items[item].name), el('b'));
    cell.dataset.holder = holder; return cell;
  });
  cells.forEach((cell, i) => {
    const r = rows[i], tip = (keeperNames[r.holder] ?? r.holder) + ' · ' + items[r.item].name + ' ' + r.quantity + items[r.item].unit;
    setText(cell.lastChild, String(r.quantity)); setData(cell, 'tip', tip); setAttr(cell, 'aria-label', tip);
  });
  // 집기·내려놓기: 선택한 인물이 이 건물 안에 서 있는 거래 인물일 때
  const sel = ctx.selected?.(), chooser = sel ? game.people.find(p => p.id === sel && p.family === 'player' && p.at === id) : null;
  const trades = chooser ? options(game, chooser.id).filter(c => c.id === 'pickUp' || c.id === 'putDown') : [];
  cells.forEach((cell, i) => {
    const r = rows[i], o = r.holder === 'shelf' || r.holder === 'counter' ? trades.find(c => c.id === 'pickUp' && c.target.holder === r.holder && c.target.item === r.item) : null;
    let take = cell.querySelector('[data-act=pickUp]');
    if (!o) { take?.remove(); return; }
    if (!take) { take = iconButton('pickUp', 'load', false); cell.insertBefore(take, cell.lastChild); }
    setData(take, 'target', JSON.stringify(o.target)); setData(take, 'person', chooser.id);
    setButton(take, {tip: chooser.name + ' · ' + o.detail, label: items[r.item].name + ' 집기', enabled: o.enabled});
  });
  const drops = trades.filter(c => c.id === 'putDown');
  panel.carry.hidden = drops.length === 0;
  sync(panel.carry, drops.map(c => c.target.item), item => {
    const b = iconButton('putDown', 'unload', true, '내려놓기'); b.prepend(icon(itemIcon(item))); return b;
  }).forEach((b, i) => {
    const o = drops[i];
    setData(b, 'target', JSON.stringify(o.target)); setData(b, 'person', chooser.id);
    setText(b.lastChild, String(o.qty));
    setButton(b, {tip: chooser.name + ' · ' + o.detail, label: items[o.target.item].name + ' 내려놓기', enabled: o.enabled});
  });
  panel.stock.hidden = rows.length === 0;
  setText(panel.empty, stallOnly ? '판매 칸이 비었습니다. 시전에서 사 와 내려놓으세요.' : '선반이 비었습니다.');
  panel.empty.hidden = rows.length > 0 || !counterOn;
  panel.done.hidden = !(stallOnly && rows.length > 0 && game.mode === 'core');
  fillCartRow(panel, game, id);
  const coreSheet = isCore(game) && Boolean(op) && game.properties[id]?.owner === 'player';
  setLayout(panel, coreSheet);
  panel.core.hidden = panel.details.hidden = !coreSheet;
  if (coreSheet) fillCore(panel, game, id);
}

// ---- 본가 시트 ----------------------------------------------------------------
function buildHome(id, ctx) {
  const panel = {}; head(panel, 'bs-home');
  panel.purse = el('div', 'bs-row bs-purse'); panel.purseStat = stat('grain', '금고'); panel.purse.append(panel.purseStat);
  panel.family = el('div', 'bs-row bs-staff'); panel.family.setAttribute('role', 'group'); panel.family.setAttribute('aria-label', '가족');
  buildCartRow(panel);
  panel.root.append(panel.purse, panel.family, panel.cartRow, panel.routes);
  panel.ctx = ctx;
  listen(panel, ctx, (button, act) => {
    if (act === 'person') panel.ctx.selectPerson(button.dataset.person);
    else if (act === 'buyCart') panel.ctx.issue('buyCart', JSON.parse(button.dataset.target), headOf(panel.game, 'player').id);
  });
  return panel;
}

export function renderHomeSheet(container, game, id, ctx) {
  const panel = panelFor(container, 'home', id, () => buildHome(id, ctx));
  panel.ctx = ctx; panel.game = game;
  setHeadIcon(panel, buildingIcon('home'));
  setText(panel.name, placeLabel(game, id)); panel.level.hidden = true;
  const purse = game.families.player.purse;
  setText(panel.purseStat.lastChild, game.mode === 'core' ? coin(game, purse) : String(purse));
  setData(panel.purseStat, 'tip', '가문 금고(가산) ' + coin(game, purse)); setAttr(panel.purseStat, 'aria-label', '가문 금고 ' + coin(game, purse));
  const kin = game.people.filter(p => p.family === 'player' && p.kin);
  const nodes = sync(panel.family, kin.map(p => p.id), key => personButton(kin.find(p => p.id === key)));
  nodes.forEach((wrap, i) => fillPerson(wrap, game, kin[i]));
  fillCartRow(panel, game, id);
}

// ---- 내 건물 목록 ---------------------------------------------------------------
export function renderBuildingList(container, game, ctx) {
  const panel = panelFor(container, 'list', '', () => {
    const root = el('section', 'bl'); root.setAttribute('aria-label', '내 건물');
    const panel = {root, ctx};
    root.addEventListener('click', event => {
      const card = event.target.closest('button[data-building]');
      if (card) panel.ctx.openBuilding(card.dataset.building);
    });
    return panel;
  });
  panel.ctx = ctx;
  const list = buildingsOf(game, 'player');
  const cards = sync(panel.root, list.map(b => b.id), key => {
    const c = el('button', 'bl-card'); c.type = 'button'; c.dataset.building = key;
    c.append(el('span', 'bs-icon'), el('span', 'bl-name'), el('i', 'bl-dot'));
    return c;
  });
  cards.forEach((card, i) => {
    const b = list[i], type = typeOf(game, b.id), label = placeLabel(game, b.id);
    if (card.dataset.type !== b.type) { card.dataset.type = b.type; card.firstChild.replaceChildren(icon(buildingIcon(b.type))); }
    setText(card.children[1], label);
    setData(card, 'status', b.status);
    const levels = type?.levels?.length;
    setButton(card, {tip: label + (levels ? ' · 규모 ' + b.level + '/' + levels : '') + ' · ' + statusText[b.status], label: label + ' 열기'});
  });
}
