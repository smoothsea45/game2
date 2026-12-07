// 핵심 모드 이벤트 카드(C-5). 상태 s.cards(core 전용, full에는 칸이 없다):
//   {day, next, open, active, seen, last}
//   day·next: 오늘 계획(cardPlan) 중 다음에 띄울 차례 · open: 답을 기다리는 카드 {key, day, at, ...} 또는 null
//   active: 남은 효과 [{key, choice, from, until, item?, ...}] (item = 보정이 붙는 물건: 카드 물건 또는 흉작 원재료) · seen: 띄운 카드 수 · last: 카드별 마지막으로 띄운 날
// 하루 계획은 씨앗 + 날짜만으로 정한다(cardPlan). 띄울 때 조건이 안 맞으면(경쟁 선반 한지 부족 등) 건너뛴다.
// 시장 보정(need·base·restock)과 작업 속도(pace)는 engine/event-layer.mjs가 active를 읽는다.
import {cards, cardRules, cardWords, rawUnit} from '../data/cards.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {mainShop} from './build.mjs';
import {items} from '../data/items.mjs';
import {activeScenario} from '../world.mjs';
import {next as draw, seedOf} from './random.mjs';
import {address} from './ledger.mjs';
import {affordable, ask, bid, quoteSell, stockOf} from './market.mjs';
import {baseProduct, productsOf} from './buildings.mjs';
import {coreMarkets} from '../data/core-economy.mjs';
import {CORE_DAY, isFairDay} from './time.mjs';
import {coinText} from './money.mjs';
import {carryAddress, clock, fillText, isCount, josa, note} from './steps.mjs';
import {hurt, sick, BODY_MAX} from './body.mjs';
import {registerAction, parked} from './actions.mjs';
import {unlocked} from './renown.mjs';
import {renown} from '../data/renown.mjs';

const DAY = CORE_DAY;   // 카드는 core 전용(E-1: 하루 1440게임초)
const MARKET = 'market';
const PLAYER = 'player';
export const cardKeys = Object.keys(cards);
// day일 07:00의 게임초, 그날 자정(정산)의 게임초
export const dayStart = day => DAY * (day - 1);
export const duskOf = day => dayStart(day) + cardRules.dusk;
const live = (a, time) => a.from <= time && time < a.until;

export const freshCards = () => ({day: 1, next: 0, open: null, active: [], seen: 0, last: {}});

// ---- 하루 계획(순수) -----------------------------------------------------------
// [{key, at, qty?}] at 순. 1일째는 script, 그 뒤는 씨앗 난수로 0~2장(장날·비는 같은 날 겹치지 않는다).
// 오일장 날(E-1)은 장날 카드가 08:00에 먼저 붙는다(무게 0이라 뽑기에는 안 나온다).
export function cardPlan(day) {
  const fair = isFairDay(day) ? [{key: 'fair', at: cardRules.fairAt}] : [];
  if (cardRules.script[day]) return [...fair, ...cardRules.script[day].map(c => ({...c}))].sort((a, b) => a.at - b.at);
  const state = {rng: (seedOf(activeScenario) + Math.imul(day, 0x2C1B3C6D)) >>> 0};
  const w = cardRules.count, total = w.reduce((a, b) => a + b, 0);
  let roll = draw(state) * total, count = 0;
  while (count < w.length - 1 && roll >= w[count]) { roll -= w[count]; count++; }
  const [lo, hi] = cardRules.window, out = [];
  for (let i = 0; i < count; i++) {
    const pool = cardKeys.filter(k => cards[k].weight > 0 && !(fair.length && k === 'rain') && !out.some(c => c.key === k));
    const sum = pool.reduce((a, k) => a + cards[k].weight, 0);
    let r = draw(state) * sum, key = pool[pool.length - 1];
    for (const k of pool) { r -= cards[k].weight; if (r < 0) { key = k; break; } }
    const latest = key === 'order' ? cards.order.latest : hi;
    const card = {key, at: lo + Math.floor(draw(state) * (latest - lo + 1))};
    if (key === 'order') card.qty = cards.order.qtys[Math.floor(draw(state) * cards.order.qtys.length)];
    out.push(card);
  }
  out.push(...fair);
  out.sort((a, b) => a.at - b.at);
  for (let i = 1; i < out.length; i++) out[i].at = Math.max(out[i].at, out[i - 1].at + cardRules.spacing);
  return out.filter(c => c.at <= (c.key === 'order' ? cards.order.latest : hi));
}
// 그날 계획에 든 카드 키(정산 카드 "내일 장날" 소문용)
export const cardsAhead = day => cardPlan(day).map(c => c.key);

// ---- 띄우기 -------------------------------------------------------------------
// 카드가 다루는 물건은 주 공방(출신 공방, 상인은 처음 지은 건물)의 1단 생산품에서 정한다. 공방이 없으면 null.
//   cardItem = 그 생산품(지물 paper · 양조 liquor · 떡 riceCake) · cardRaw = 그 생산품의 매입 물품(bark · rice · rice)
function baseDef(s) {
  const w = mainShop(s);
  if (!w) return null;
  const type = s.buildings[w].type, key = baseProduct(type, s);
  return key ? {def: productsOf(type, s)[0][1], op: buildingTypes[type].operation} : null;
}
export const cardItem = s => baseDef(s)?.def.sell.item ?? null;
export const cardRaw = s => { const b = baseDef(s); return b ? (b.def.buys?.[0] ?? b.def.buy ?? b.op.buy)?.item ?? null : null; };
// 열린 카드·효과에 적힌 물건(옛 손으로 만든 카드는 칸이 없으면 지금 주 공방 기준)
const itemOf = (s, c) => (c.item !== undefined ? c.item : cardItem(s));
const rawOf = (s, c) => (c.raw !== undefined ? c.raw : cardRaw(s));
const unitVars = item => ({item: items[item].name, unit: items[item].unit});
// 주문 값 = 장수 × 그 물건 base × payRate, 10말 단위
const orderPay = (qty, item) => Math.round(qty * coreMarkets[MARKET][item].base * cards.order.payRate / 10) * 10;
const rivalShelf = () => address(cards.dump.family, cards.dump.shop, 'shelf', 'paper');
const crafter = s => s.people.find(p => p.id === cards.push.person && p.family === PLAYER) ?? null;

function eligible(s, c) {
  const last = s.cards.last[c.key];
  if (last !== undefined && clock(s).day - last <= (cards[c.key].gap ?? 0)) return false;
  if (c.key === 'order') return cardItem(s) !== null && !s.cards.active.some(a => a.key === 'order');
  if (c.key === 'dump') return cardItem(s) === 'paper' && s.ledger.get(rivalShelf()) >= cards.dump.min;   // 경쟁 지물전의 한지
  if (c.key === 'blight') return cardRaw(s) !== null && !s.cards.active.some(a => a.key === 'blight');
  if (c.key === 'push') { const p = crafter(s); return Boolean(p) && !sick(p); }
  return true;
}
function openCard(s, c, day) {
  const card = {key: c.key, day, at: s.time};
  if (['order', 'fair', 'rain', 'dump'].includes(c.key)) card.item = cardItem(s);
  if (c.key === 'blight') card.raw = cardRaw(s);
  if (c.key === 'order') {
    // 큰 주문(C-6 평판 별 해금): 같은 자리의 큰 장수로 바꾼다(1일째 script 8장은 작은 주문 자리 0).
    const qty = unlocked(s, 'bigOrder') ? renown.bigOrder.qtys[Math.max(0, cards.order.qtys.indexOf(c.qty))] : c.qty;
    Object.assign(card, {qty, pay: orderPay(qty, card.item), until: duskOf(day)});
  }
  if (c.key === 'dump') card.qty = Math.min(cards.dump.qty, s.ledger.get(rivalShelf()));
  if (c.key === 'blight') card.qty = Math.min(cards.blight.buy, stockOf(s, MARKET, card.raw));
  if (c.key === 'push') card.person = cards.push.person;
  s.cards.open = card;
  s.cards.seen += 1;
  s.cards.last[c.key] = day;
}

// tick(core만): 새 날이면 계획을 새로, 효과 만료(주문은 어김 처리), 답 없는 카드 자동 선택, 차례가 된 카드 띄우기.
export function cardTick(s, newDay) {
  const c = s.cards, day = clock(s).day;
  if (newDay || c.day !== day) { c.day = day; c.next = 0; }
  for (let i = c.active.length - 1; i >= 0; i--) {
    const a = c.active[i];
    if (s.time < a.until) continue;
    c.active.splice(i, 1);
    if (a.key === 'order') {
      s.families[PLAYER].fame = Math.max(0, s.families[PLAYER].fame - cards.order.fame.broken);
      note(s, cardWords.orderBroken);
    }
  }
  if (c.open && s.time >= c.open.at + cardRules.wait) chooseCard(s, cards[c.open.key].auto, true);
  if (c.open) return;
  const plan = cardPlan(day);
  while (c.next < plan.length && s.time >= dayStart(day) + plan[c.next].at) {
    const card = plan[c.next++];
    if (eligible(s, card)) { openCard(s, card, day); return; }
  }
}

// ---- 선택 ---------------------------------------------------------------------
const pay = (s, n) => { s.families[PLAYER].purse -= n; };
const purse = s => s.families[PLAYER].purse;
function addFx(s, key, choice, until, extra = {}) {
  s.cards.active.push({key, choice, from: s.time, until, ...extra});
}
// 카드 선택지가 지금 되는가: null이면 됨, 아니면 까닭.
export function choiceBar(s, card, choice) {
  const cost = cards[card.key].cost?.[choice];
  if (cost && purse(s) < cost) return '돈이 ' + cost + '말 있어야 합니다.';   // 문구는 화면·기록에서 냥·푼으로 바뀐다
  if (card.key === 'fair' && choice === 'a' && itemOf(s, card) === null) return '아직 팔 공방 물건이 없습니다.';
  if (card.key === 'blight' && choice === 'a') {
    const raw = rawOf(s, card), name = raw ? items[raw].name : '재료';
    if (!raw || card.qty <= 0) return '시전에 ' + name + josa(name, '이/가') + ' 없습니다.';
    if (affordable(s, MARKET, raw, card.qty, purse(s)).qty <= 0) return name + ' 살 돈이 없습니다.';
  }
  if (card.key === 'push' && !crafter(s)) return '일꾼이 없습니다.';
  return null;
}
// 화면용: 열린 카드와 선택지 값(문구는 event-card-view.mjs). 없으면 null.
export function cardView(s) {
  const card = s.cards?.open;
  if (!card) return null;
  const out = {...card, left: Math.max(0, card.at + cardRules.wait - s.time), choices: {}};
  for (const choice of ['a', 'b']) out.choices[choice] = {bar: choiceBar(s, card, choice), cost: cards[card.key].cost?.[choice] ?? 0};
  if (card.key === 'blight') {
    const raw = rawOf(s, card), buy = raw ? affordable(s, MARKET, raw, card.qty, purse(s)) : {qty: 0, total: 0};
    Object.assign(out, {raw});
    Object.assign(out.choices.a, {qty: buy.qty, total: buy.total, ask: raw ? ask(s, MARKET, raw) : undefined});
  }
  if (['order', 'fair', 'rain', 'dump'].includes(card.key)) out.item = itemOf(s, card);
  if (card.key === 'dump') Object.assign(out.choices.b, {bidNow: bid(s, MARKET, 'paper'), bidAfter: bid(s, MARKET, 'paper', stockOf(s, MARKET, 'paper') + card.qty)});
  if ((card.key === 'fair' || card.key === 'rain') && out.item) out.bid = bid(s, MARKET, out.item);
  if (card.key === 'push') out.name = crafter(s)?.name ?? '';
  return out;
}
// 효과가 살아 있는 카드(화면: 비·장날 표시, 주문 기한)
export const activeCards = s => (s.cards?.active ?? []).filter(a => live(a, s.time)).map(a => ({...a, left: Math.max(0, a.until - s.time)}));
export const orderOf = s => s.cards?.active.find(a => a.key === 'order') ?? null;

// choice 'a' | 'b'. auto(답 없음)는 막힌 쪽이면 다른 쪽을 고른다.
export function chooseCard(s, choice, auto = false) {
  const card = s.cards?.open;
  if (!card) return {ok: false, message: '고를 카드가 없습니다.'};
  if (choice !== 'a' && choice !== 'b') return {ok: false, message: 'A나 B를 고르세요.'};
  let bar = choiceBar(s, card, choice);
  if (bar && auto) { choice = choice === 'a' ? 'b' : 'a'; bar = choiceBar(s, card, choice); }
  if (bar) return {ok: false, message: bar};
  s.cards.open = null;
  const dusk = duskOf(card.day), def = cards[card.key], cost = def.cost?.[choice] ?? 0;
  const item = ['order', 'fair', 'rain', 'dump'].includes(card.key) ? itemOf(s, card) : null, raw = card.key === 'blight' ? rawOf(s, card) : null;
  let line;
  switch (card.key) {
    case 'order':
      if (choice === 'a') { addFx(s, 'order', 'a', card.until, {item, qty: card.qty, pay: card.pay}); line = fillText(cardWords.orderTaken, {...card, ...unitVars(item)}); }
      else line = fillText(cardWords.orderDeclined, unitVars(item));
      break;
    case 'fair':
    case 'rain':
      if (cost) pay(s, cost);
      addFx(s, card.key, choice, dusk, {item});
      line = fillText(cardWords[card.key + choice.toUpperCase()], {cost});
      break;
    case 'dump':
      if (choice === 'a') { pay(s, cost); s.families[def.family].purse += cost; line = fillText(cardWords.dumpA, {cost}); }
      else line = dump(s, card.qty);
      break;
    case 'blight': {
      let bought = {qty: 0, total: 0};
      if (choice === 'a') bought = buyRaw(s, raw, card.qty);
      addFx(s, 'blight', choice, dusk + (def.days - 1) * DAY, {item: raw});
      line = choice === 'a' ? fillText(cardWords.blightA, {...bought, raw: items[raw].name, unit: rawUnit(raw)}) : fillText(cardWords.blightB, {raw: items[raw].name});
      break;
    }
    case 'push': {
      const p = crafter(s);
      if (choice === 'a') { addFx(s, 'push', 'a', s.time + def.rest, {person: p.id}); p.health = Math.min(BODY_MAX, p.health + def.heal); }
      else { addFx(s, 'push', 'b', dusk, {person: p.id}); hurt(p, def.strain); }
      line = fillText(cardWords['push' + choice.toUpperCase()], {name: p.name});
      break;
    }
  }
  note(s, line);
  return {ok: true, message: coinText(line), choice};
}
// 경쟁 지물전이 선반 한지를 시전 판매 칸으로 한 번에 판다(값은 한 장씩 차례 bid, 경쟁 가문 지갑으로).
function dump(s, want) {
  const from = rivalShelf(), n = Math.min(want, s.ledger.get(from));
  if (n <= 0) return cardWords.dumpB.replace('{qty}', '0');
  const total = quoteSell(s, MARKET, 'paper', n);
  s.ledger.move(from, address('market', MARKET, 'seller', 'paper'), n);
  s.families[cards.dump.family].purse += total;
  return fillText(cardWords.dumpB, {qty: n});
}
// 지금 값으로 원재료를 사서 주 공방 선반에 바로 들인다(한 단씩 차례 ask, 지갑 한도).
function buyRaw(s, raw, want) {
  const got = affordable(s, MARKET, raw, want, purse(s));
  if (got.qty <= 0) return got;
  s.ledger.move(address('market', MARKET, 'seller', raw), address(PLAYER, mainShop(s), 'shelf', raw), got.qty);
  pay(s, got.total);
  return got;
}

// ---- 주문 납품(시전, 플레이어 가문 누구나) -------------------------------------------
const stallOf = (family, item) => address(family, MARKET, 'stall', item);
registerAction('fillOrder', {
  who: (p, s) => p.family === PLAYER && Boolean(s.cards),
  option(s, p) {
    const order = orderOf(s);
    if (!order || p.at !== MARKET) return null;
    const item = order.item ?? cardItem(s), have = s.ledger.get(carryAddress(p, item)) + s.ledger.get(stallOf(p.family, item));
    const why = have < order.qty ? items[item].name + ' ' + order.qty + items[item].unit + '이 있어야 합니다(지금 ' + have + items[item].unit + ').' : null;
    return {target: {}, label: '관아 주문 납품', detail: why ?? items[item].name + ' ' + order.qty + items[item].unit + ' → ' + order.pay + '말', enabled: !why && parked(p, MARKET)};
  },
  exec(s, p) {
    const order = orderOf(s), item = order?.item ?? cardItem(s);
    if (!order || !parked(p, MARKET)) return {ok: false, message: '납품할 주문이 없습니다.'};
    const carry = carryAddress(p, item), stall = stallOf(p.family, item);
    const fromCarry = Math.min(order.qty, s.ledger.get(carry)), fromStall = order.qty - fromCarry;
    if (fromStall > s.ledger.get(stall)) return {ok: false, message: items[item].name + josa(items[item].name, '이/가') + ' 모자랍니다.'};
    if (fromCarry) s.ledger.consume(carry, fromCarry);
    if (fromStall) s.ledger.consume(stall, fromStall);
    s.families[PLAYER].purse += order.pay;
    s.families[PLAYER].fame += cards.order.fame.kept;
    s.counters.sold += order.qty;
    s.cards.active.splice(s.cards.active.indexOf(order), 1);
    const line = fillText(cardWords.orderKept, {...order, ...unitVars(item)});
    note(s, line);
    return {ok: true, message: line};
  }
});

// ---- 저장 검사 -----------------------------------------------------------------
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isTime = v => Number.isFinite(v) && v >= 0;
const exact = (o, keys) => isObj(o) && Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o, k));
// 물건 칸(item·raw)은 있어도 없어도 되는 칸: 옛 저장에는 없고 불러올 때 채운다(order·fair·rain·dump는 paper, blight는 bark).
const extraKeys = {order: ['qty', 'pay'], push: ['person']};
const thingKey = key => (key === 'blight' ? 'raw' : ['order', 'fair', 'rain', 'dump'].includes(key) ? 'item' : null);
const isThing = v => v === null || (typeof v === 'string' && Object.hasOwn(items, v));
function fillThing(c, openCard) {
  const k = openCard ? thingKey(c?.key) : c?.key === 'blight' || ['order', 'fair', 'rain'].includes(c?.key) ? 'item' : null;
  if (isObj(c) && k && c[k] === undefined) c[k] = c.key === 'blight' ? 'bark' : 'paper';
  return k;
}
function validOpen(c) {
  if (c === null) return true;
  const k = fillThing(c, true), extra = {order: ['qty', 'pay', 'until'], dump: ['qty'], blight: ['qty'], push: ['person']}[c?.key] ?? [];
  return isObj(c) && cardKeys.includes(c.key) && exact(c, ['key', 'day', 'at', ...extra, ...(k ? [k] : [])]) && (!k || isThing(c[k])) && isCount(c.day) && c.day >= 1 && isTime(c.at)
    && extra.every(k => (k === 'person' ? typeof c[k] === 'string' : isTime(c[k])));
}
function validActive(a) {
  if (!isObj(a) || !cardKeys.includes(a.key)) return false;
  const k = fillThing(a, false), extra = extraKeys[a.key] ?? [];
  return exact(a, ['key', 'choice', 'from', 'until', ...extra, ...(k ? ['item'] : [])]) && (!k || isThing(a.item)) && (a.choice === 'a' || a.choice === 'b') && isTime(a.from) && isTime(a.until)
    && extra.every(k => (k === 'person' ? typeof a[k] === 'string' : isCount(a[k])));
}
// 핵심 모드: 칸이 없으면 기본값을 넣는다. full 모드에 칸이 있으면 잘못된 저장.
export function validCards(s, core) {
  if (!core) return s.cards === undefined;
  if (s.cards === undefined) { s.cards = freshCards(); return true; }
  const c = s.cards;
  return exact(c, ['day', 'next', 'open', 'active', 'seen', 'last']) && isCount(c.day) && c.day >= 1 && isCount(c.next) && isCount(c.seen)
    && validOpen(c.open) && Array.isArray(c.active) && c.active.every(validActive)
    && isObj(c.last) && Object.entries(c.last).every(([k, d]) => cardKeys.includes(k) && isCount(d));
}
