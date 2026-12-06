// 2-1 시장 교체: 값(bid·ask·quote), 수요 소모·입고, sell·buy 단계, 박 가문 지물전과 AI 상시 규칙, headOf, 저장 v7.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {markets} from '../data/markets.mjs';
import {towns} from '../data/towns.mjs';
import {items} from '../data/items.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {scenario as hanji} from '../data/scenario-hanji.mjs';
import {ask, bid, buyable, dailyDemand, demandDue, marketTurn, quoteBuy, quoteSell, stockOf} from '../engine/market.mjs';
import {kinds, makePlan} from '../engine/steps.mjs';
import {isAiPerson} from '../engine/ai.mjs';
import {command, fresh, headOf, loadGame, options, tick} from '../simulation.mjs';
import {places} from '../world.mjs';
import {conservedTick} from './support/conserved.mjs';

const ITEMS = Object.keys(items).filter(k => !items[k].core);   // E-1 core 물품은 full 시장에 없다
const person = (s, id) => s.people.find(p => p.id === id);
const seller = (market, item) => `market:${market}:seller:${item}`;
function setStock(s, market, item, n) {
  const addr = seller(market, item), have = s.ledger.get(addr);
  if (n > have) s.ledger.produce(addr, n - have); else s.ledger.consume(addr, have - n);
}
function goTo(s, id, place) {
  assert.ok(command(s, id, 'move', place).ok);
  for (let t = 0; t < 400 && person(s, id).at !== place; t += 0.25) tick(s, 0.25);
  assert.equal(person(s, id).at, place);
}
const dummyPlan = () => makePlan('test', []);

// ---- 데이터 -----------------------------------------------------------------------
test('data: both markets list all six goods with a sound rule; towns own the markets', () => {
  assert.deepEqual(towns, {hanseong: {name: '한성', population: 600, markets: ['market'], court: {place: 'gwana', judge: '한성부 판관'}},
    yangju: {name: '양주', population: 300, markets: ['yangju'], court: {place: 'yangjuGwana', judge: '양주 목사'}}});
  for (const market of ['market', 'yangju']) {
    for (const item of ITEMS) {
      const rule = markets[market][item];
      assert.ok(rule, `${market}.${item}`);
      for (const key of ['base', 'perUnits', 'min', 'max', 'spread', 'need']) assert.ok(Number.isFinite(rule[key]), `${market}.${item}.${key}`);
      assert.ok(rule.min >= 1 && rule.min <= rule.max, `${market}.${item} min ≤ max`);
      assert.ok(rule.base >= rule.min && rule.perUnits >= 1, `${market}.${item} base/perUnits`);
      assert.ok(Number.isInteger(rule.spread) && rule.spread >= 1, `${market}.${item} spread ≥ 1`);
      assert.ok(rule.need >= 0, `${market}.${item} need`);
      assert.equal(rule.decayEvery, undefined);
      assert.equal(Object.hasOwn(rule, 'restockDaily'), Object.hasOwn(rule, 'cap'), `${market}.${item} restockDaily와 cap은 함께`);
    }
  }
  assert.ok(markets.market.orders.office && markets.market.labor);
  for (const market of Object.keys(markets)) assert.ok(Object.values(towns).some(t => t.markets.includes(market)), market + ' 고을');
});

test('data: every operating type and every scenario trade market carries its materials and products', () => {
  const operated = Object.entries(buildingTypes).filter(([, b]) => b.operation);
  assert.ok(operated.length >= 3);
  for (const [id, b] of operated) {
    assert.equal(b.operation.buy.price, undefined, id + ' buy.price는 없다');
    for (const market of Object.keys(markets)) for (const item of [b.operation.buy.item, ...Object.values(b.operation.products).map(d => d.sell.item)]) assert.ok(markets[market][item], `${id} ${market}.${item}`);
  }
  for (const [id, inst] of Object.entries(hanji.places)) {
    if (!buildingTypes[inst.type].operation) continue;
    assert.ok(markets[inst.trade], id + ' trade');
  }
});

// ---- 값 ---------------------------------------------------------------------------
test('quoteSell sells one by one at falling bids; quoteBuy buys one by one at rising asks, capped by stock', () => {
  const s = fresh();
  setStock(s, 'market', 'paper', 0);
  assert.equal(bid(s, 'market', 'paper'), 11);
  // 재고 0, 1, 2 -> 11, 11, 11 / 3, 4, 5 -> 10, 10, 10 / 6 -> 9
  assert.equal(quoteSell(s, 'market', 'paper', 4), 11 + 11 + 11 + 10);
  assert.equal(quoteSell(s, 'market', 'paper', 0), 0);
  const list = Array.from({length: 40}, (_, n) => quoteSell(s, 'market', 'paper', n + 1) - quoteSell(s, 'market', 'paper', n));
  for (let i = 1; i < list.length; i++) assert.ok(list[i] <= list[i - 1], 'falling at ' + i);
  assert.equal(list.at(-1), markets.market.paper.min);
  assert.ok(list[0] > list.at(-1));
  // 사기: 재고 7 -> ask(7), ask(6), ask(5)
  setStock(s, 'market', 'paper', 7);
  assert.equal(quoteBuy(s, 'market', 'paper', 3), ask(s, 'market', 'paper', 7) + ask(s, 'market', 'paper', 6) + ask(s, 'market', 'paper', 5));
  assert.equal(quoteBuy(s, 'market', 'paper', 3), (11 - 2 + 1) + (11 - 2 + 1) + (11 - 1 + 1));
  setStock(s, 'market', 'paper', 2);
  assert.equal(buyable(s, 'market', 'paper', 5), 2);
  assert.equal(quoteBuy(s, 'market', 'paper', 5), quoteBuy(s, 'market', 'paper', 2));
  setStock(s, 'market', 'paper', 0);
  assert.equal(quoteBuy(s, 'market', 'paper', 3), 0);
});

test('ask minus bid is the spread at every stock level, and buying then selling back never gains', () => {
  const s = fresh();
  for (const [market, rules] of Object.entries(markets)) {
    for (const item of ITEMS) {
      for (const stock of [0, 1, 5, 20, 80]) {
        assert.equal(ask(s, market, item, stock) - bid(s, market, item, stock), rules[item].spread, `${market}.${item}@${stock}`);
      }
      setStock(s, market, item, 30);
      assert.ok(quoteSell(s, market, item, 3) <= quoteBuy(s, market, item, 3) - 3 * rules[item].spread + 0, `${market}.${item} no free lunch`);
    }
  }
});

// ---- 수요 소모·입고 ------------------------------------------------------------------
function runMarket(s, seconds) {
  for (let i = 0; i < seconds * 64; i++) { const old = s.time; s.time += 1 / 64; marketTurn(s, old, false); }
}
// 값 배수 k = 1이 되도록 값을 base에 고정(perUnits를 크게)하고 하루 소모가 dailyDemand와 같은지 본다.
function withFlatPrices(fn) {
  const saved = [];
  for (const rules of Object.values(markets)) for (const rule of Object.values(rules)) if (rule?.perUnits) { saved.push([rule, rule.perUnits]); rule.perUnits = 1e9; }
  try { fn(); } finally { for (const [rule, n] of saved) rule.perUnits = n; }
}
test('demand: a day eats population × need / 100 of each good, and never more than the stock', () => withFlatPrices(() => {
  const s = fresh();
  const expected = [['market', 'paper'], ['market', 'cloth'], ['market', 'liquor'], ['market', 'rice'], ['market', 'cotton'],
    ['yangju', 'paper'], ['yangju', 'liquor'], ['yangju', 'rice'], ['yangju', 'cotton'], ['market', 'bark']];
  for (const [market, item] of expected) {
    const town = Object.values(towns).find(x => x.markets.includes(market));
    const d = town.population * markets[market][item].need / 100;
    setStock(s, market, item, 100);
    assert.equal(dailyDemand(market, item), d, `${market}.${item}`);
  }
  runMarket(s, 360);
  for (const [market, item] of expected) assert.equal(100 - stockOf(s, market, item), dailyDemand(market, item), `${market}.${item} 하루 소모`);
  // 재고가 모자라면 0에서 멈춘다
  setStock(s, 'market', 'paper', 5);
  runMarket(s, 360);
  assert.equal(stockOf(s, 'market', 'paper'), 0);
}));
test('demand: consumption is spread over the day, one unit at a time (paper = one unit per 360 / daily demand seconds)', () => withFlatPrices(() => {
  const s = fresh();
  const gap = 360 / dailyDemand('market', 'paper');
  setStock(s, 'market', 'paper', 100);
  runMarket(s, gap - 0.1); assert.equal(stockOf(s, 'market', 'paper'), 100);
  runMarket(s, 0.2); assert.equal(stockOf(s, 'market', 'paper'), 99);
}));
test('demand: a cheap price draws more — bid at or below base / k buys k times as much in a step', () => {
  const s = fresh();
  setStock(s, 'market', 'paper', 100);                     // bid가 min(3)까지 내림: base 11 → k = 3
  const k = Math.floor(markets.market.paper.base / bid(s, 'market', 'paper'));
  assert.ok(k >= 2, 'k ' + k);
  assert.equal(demandDue('market', 'paper', 100, 0, 360 / dailyDemand('market', 'paper')), k);
  runMarket(s, 360 / dailyDemand('market', 'paper') + 0.1);
  assert.equal(100 - stockOf(s, 'market', 'paper'), k);
  // 값이 base에 가까우면 배수 1, 재고보다 많이는 못 산다
  assert.equal(demandDue('market', 'paper', 0, 0, 360), 0);
  assert.equal(demandDue('market', 'paper', 2, 0, 360), 2);
});
test('restock: a new day brings restockDaily up to the cap; other ticks bring nothing', () => {
  const s = fresh();
  setStock(s, 'market', 'bark', 0);
  marketTurn(s, s.time, false);
  assert.equal(stockOf(s, 'market', 'bark'), 0);
  marketTurn(s, s.time, true);
  assert.equal(stockOf(s, 'market', 'bark'), markets.market.bark.restockDaily);
  setStock(s, 'market', 'bark', 20);
  marketTurn(s, s.time, true);
  assert.equal(stockOf(s, 'market', 'bark'), markets.market.bark.cap);
  setStock(s, 'yangju', 'rice', 25);
  marketTurn(s, s.time, true);
  assert.equal(stockOf(s, 'yangju', 'rice'), 30);
});

// ---- sell 단계 ---------------------------------------------------------------------
test('sell step: one by one at falling bids plus the family premium; total is the sum, unit the floor of the mean', () => {
  const s = fresh();
  setStock(s, 'market', 'paper', 0);
  const from = 'player:market:stall:paper';
  s.ledger.produce(from, 7);
  s.families.player.premiums.market.paper = 1;
  const want = quoteSell(s, 'market', 'paper', 7) + 7;
  const purse = s.families.player.purse, plan = dummyPlan();
  const step = {kind: 'sell', market: 'market', item: 'paper', from, all: true, family: 'player', shop: 'workshop', mandate: 'workshop', counter: 'sold',
    text: '{qty}|{unit}|{total}|{oldPrice}|{price}'};
  assert.ok(kinds.sell.validate(step, s));
  kinds.sell.run(s, person(s, 'master'), step, plan);
  assert.equal(plan.vars.total, want);
  assert.equal(plan.vars.unit, Math.floor(want / 7));
  assert.equal(plan.vars.oldPrice, 11);
  assert.equal(plan.vars.price, bid(s, 'market', 'paper'));
  assert.equal(s.families.player.purse, purse + want);
  assert.equal(s.counters.sold, 7);
  assert.equal(stockOf(s, 'market', 'paper'), 7);
  assert.equal(s.log[0].text, `7|${Math.floor(want / 7)}|${want}|11|${bid(s, 'market', 'paper')}`);
  assert.deepEqual(s.mandates.workshop.lastSale, {time: s.time, quantity: 7, unitPrice: Math.floor(want / 7), total: want});
  assert.equal(s.mandates.workshop.income, want);
  assert.ok(loadGame(JSON.stringify(s)), 'lastSale keeps the average rule on load');
});
test('sell step: nothing to sell reports the price before the sale and moves no money', () => {
  const s = fresh();
  s.families.player.premiums.market.paper = 1;
  const plan = dummyPlan(), purse = s.families.player.purse;
  kinds.sell.run(s, person(s, 'master'), {kind: 'sell', market: 'market', item: 'paper', from: 'player:market:stall:paper', all: true, family: 'player', text: 'x'}, plan);
  assert.equal(plan.vars.qty, 0);
  assert.equal(plan.vars.total, 0);
  assert.equal(plan.vars.unit, bid(s, 'market', 'paper') + 1);
  assert.equal(s.families.player.purse, purse);
});
test('a mandate sale record whose unit price is not the floor of the mean is refused on load', () => {
  const s = fresh();
  s.ledger.produce('player:market:stall:paper', 4);
  kinds.sell.run(s, person(s, 'master'), {kind: 'sell', market: 'market', item: 'paper', from: 'player:market:stall:paper', all: true, family: 'player',
    mandate: 'workshop', shop: 'workshop', text: 'x'}, dummyPlan());
  const raw = JSON.parse(JSON.stringify(s));
  assert.ok(loadGame(JSON.stringify(raw)));
  raw.mandates.workshop.lastSale.unitPrice += 1;
  assert.equal(loadGame(JSON.stringify(raw)), null);
});

// ---- buy 단계 ----------------------------------------------------------------------
const pickup = 'player:market:pickup:bark:workshop';
const buyStep = (over = {}) => ({kind: 'buy', market: 'market', item: 'bark', qty: 3, to: pickup, wallet: 'purse:player', ...over});
test('buy step: pays the rising asks one by one and counts the payment as the shop’s spending', () => {
  const s = fresh();
  setStock(s, 'market', 'bark', 7);   // ask 3, 3, 3? 재고 7 -> bid = 2 - 1 = 1 -> ask 2 ... 재고 5 -> bid 2 -> ask 3
  s.families.player.purse = 50;
  const price = quoteBuy(s, 'market', 'bark', 3);
  assert.equal(price, 2 + 2 + 3);
  const plan = dummyPlan();
  const step = buyStep({shop: 'workshop', text: '{qty}묶음 {total}말'});
  assert.ok(kinds.buy.validate(step, s));
  kinds.buy.run(s, person(s, 'master'), step, plan);
  assert.equal(s.families.player.purse, 50 - price);
  assert.equal(s.mandates.workshop.spent, price);
  assert.equal(s.ledger.get(pickup), 3);
  assert.equal(stockOf(s, 'market', 'bark'), 4);
  assert.deepEqual([plan.vars.qty, plan.vars.total], [3, price]);
  assert.equal(s.log[0].text, `3묶음 ${price}말`);
});
test('buy step: buys only what the wallet affords (zero means nothing), and no more than the stock', () => {
  const s = fresh();
  setStock(s, 'market', 'bark', 12);
  s.families.player.purse = 5;
  const plan = dummyPlan();
  kinds.buy.run(s, person(s, 'master'), buyStep({qty: 5}), plan);   // ask 2 마다 -> 2개(4말), 다음 2말은 모자람
  assert.deepEqual([plan.vars.qty, plan.vars.total, s.families.player.purse, s.ledger.get(pickup)], [2, 4, 1, 2]);
  const before = JSON.stringify(s.ledger);
  kinds.buy.run(s, person(s, 'master'), buyStep({qty: 5, shop: 'workshop'}), plan);
  assert.deepEqual([plan.vars.qty, plan.vars.total, s.families.player.purse, s.mandates.workshop.spent], [0, 0, 1, 0]);
  assert.equal(JSON.stringify(s.ledger), before);
  setStock(s, 'market', 'bark', 2);
  s.families.player.purse = 100;
  kinds.buy.run(s, person(s, 'master'), buyStep({qty: 5}), plan);
  assert.equal(plan.vars.qty, 2);
  assert.equal(stockOf(s, 'market', 'bark'), 0);
});
test('buy step from a building budget spends the budget once and adds the shop’s spent once', () => {
  const s = fresh();
  setStock(s, 'market', 'bark', 12);
  s.mandates.workshop.budget = 20;
  const purse = s.families.player.purse, plan = dummyPlan();
  kinds.buy.run(s, person(s, 'porter'), buyStep({wallet: 'budget:workshop', shop: 'workshop'}), plan);
  assert.equal(plan.vars.total, 6);
  assert.equal(s.mandates.workshop.budget, 14);
  assert.equal(s.mandates.workshop.spent, 6);
  assert.equal(s.families.player.purse, purse);
});
test('buy step validation: known market, item, wallet and shop', () => {
  const s = fresh();
  assert.ok(kinds.buy.validate(buyStep({wallet: 'budget:workshop'}), s));
  for (const bad of [{market: 'nowhere'}, {item: 'gold'}, {qty: -1}, {qty: 1.5}, {wallet: 'purse:nobody'}, {wallet: 'budget:home'}, {wallet: 'x'},
    {to: null}, {to: 'player:nowhere:shelf:bark'}, {shop: 'home'}, {text: ''}]) {
    assert.equal(kinds.buy.validate(buyStep(bad), s), false, JSON.stringify(bad));
  }
});
test('buy action (head): buys the lot at the asks into the head pack, charges the family purse, option follows the quote', () => {
  const s = fresh();
  goTo(s, 'master', 'market');
  const choice = () => options(s, 'master').find(o => o.id === 'buy' && o.target.item === 'bark');
  const lot = buildingTypes.paperShop.operation.buy.lot;
  const price = quoteBuy(s, 'market', 'bark', lot);
  assert.ok(choice().enabled);
  assert.ok(choice().detail.includes(price + '말'), choice().detail);
  s.families.player.purse = price - 1;
  assert.equal(choice().enabled, false);
  assert.equal(command(s, 'master', 'buy', {item: 'bark'}).ok, false);
  s.families.player.purse = price;
  setStock(s, 'market', 'bark', lot - 1);
  assert.equal(choice().enabled, false, '재고가 lot보다 적으면 못 산다');
  setStock(s, 'market', 'bark', 12);
  const price2 = quoteBuy(s, 'market', 'bark', lot);
  s.families.player.purse = price2;
  assert.ok(command(s, 'master', 'buy', {item: 'bark'}).ok);
  assert.equal(s.families.player.purse, 0);
  assert.equal(s.mandates.workshop.spent, 0, '손 매입은 위임 장부에 넣지 않는다');
  assert.equal(s.ledger.get(pickup), 0, '인수대가 아니라 짐으로 간다');
  assert.equal(s.ledger.get('player::master:bark'), lot);
  assert.ok(s.log[0].text.includes(price2 + '말'));
});

// ---- 박 가문 지물전과 AI 상시 규칙 --------------------------------------------------------
test('rival shop: a paperShop with Park (head) and two workers, drawn with the old rival look, wallet 40 spent into the budget', () => {
  const s = fresh();
  assert.equal(s.buildings.rival.type, 'paperShop');
  assert.equal(places.rival.model.type, 'rival');
  assert.equal(places.workshop.model.type, 'workshop');
  assert.equal(places.rival.trade, 'market');
  assert.deepEqual(s.people.filter(p => p.family === 'rival').map(p => [p.id, p.role, p.job?.as]),
    [['rival', '경쟁 상인', undefined], ['rivalCrafter', '장인', 'crafter'], ['rivalHauler', '짐꾼', 'hauler']]);
  assert.equal(person(s, 'rival').plans.length, 0);
  assert.equal(s.ledger.get('rival:rival:shelf:paper'), 0);
  assert.equal(s.ledger.get('rival:rival:shelf:bark'), 4);
  assert.equal(s.counters.rivalSales, undefined);
  assert.equal(s.buildings.rivalShop, undefined);
  // AI 상시 규칙이 fresh 직후 곧바로 돈다
  const mandate = s.mandates.rival;
  assert.equal(mandate.enabled, true);
  assert.ok(mandate.budget >= quoteBuy(s, 'market', 'bark', 6), '운영비는 재료 2회분 이상');
  assert.ok(s.families.rival.purse >= 10);
  assert.equal(s.families.rival.purse + mandate.budget, 40);
  for (const p of s.people.filter(q => q.family === 'rival')) {
    assert.ok(isAiPerson(s, p));
    assert.equal(command(s, p.id, 'move', 'market').ok, false);
    assert.deepEqual(options(s, p.id), []);
  }
  assert.equal(command(s, 'master', 'startOpportunity').ok, true);
});
test('AI keeps the delegation on, refills the budget from the purse but keeps ten in reserve, and writes nothing to the log', () => {
  const s = fresh();
  const logBefore = s.log.length;
  s.mandates.rival.enabled = false;
  s.mandates.rival.budget = 0;
  s.families.rival.purse = 14;
  tick(s, 1 / 64);
  assert.equal(s.mandates.rival.enabled, true);
  assert.equal(s.mandates.rival.budget, 4);          // 지갑 14 - 예비 10
  assert.equal(s.families.rival.purse, 10);
  s.families.rival.purse = 9;
  s.mandates.rival.budget = 0;
  tick(s, 1 / 64);
  assert.equal(s.mandates.rival.budget, 0);
  assert.equal(s.families.rival.purse, 9);
  assert.equal(s.log.length, logBefore);
});
test('changeMandate checks the owner against the given family (default player)', async () => {
  const {changeMandate} = await import('../engine/manager.mjs');
  const s = fresh();
  assert.equal(changeMandate(s, 'stop', undefined, 'rival').ok, false);
  assert.equal(changeMandate(s, 'stop', undefined, 'rival', 'player').ok, false);
  assert.equal(changeMandate(s, 'stop', undefined, 'workshop', 'rival').ok, false);
  assert.equal(changeMandate(s, 'stop', undefined, 'rival', 'rival').ok, true);
  assert.equal(s.mandates.rival.enabled, false);
});
test('one day of the rival shop: buys bark, brews paper out of it, sells it; no stock appears from nothing; only player work is counted', () => {
  const s = fresh();
  let made = 0, demanded = 0;
  while (s.time < 380) { const r = conservedTick(s); made += r.made; demanded += r.demanded; }
  const m = s.mandates.rival;
  assert.ok(m.spent > 0, 'bought bark');
  assert.ok(made > 0, 'brewed paper');
  assert.ok(m.sales > 0 && m.income > 0, 'sold paper');
  assert.ok(m.lastSale.total > 0);
  assert.equal(s.counters.sold, 0);
  assert.equal(s.counters.crafted, 0);
  assert.equal(s.counters.delivered, 0);
  assert.ok(s.families.rival.purse + m.budget >= 40 - 12, 'the AI does not go bankrupt');
  // 박 가문이 판 한지 줄은 있지만 생산·운반 기록 줄은 없다
  const lines = s.log.map(l => l.text);
  assert.ok(lines.some(l => /^경쟁 지물전이 한지 \d+장을 풀었다\. 시세 \d+말 → \d+말\.$/.test(l)), lines.join('\n'));
  assert.ok(!lines.some(l => /선반에 올렸다|지고 출발했다|내려놓았다|사서 인수대에/.test(l)));
  // 매 단계 총량 보존은 conservedTick이 검사했다(한지는 닥 1묶음당 4장, 수요 소모와 입고만 예외).
  assert.ok(demanded > 0);
});

// ---- headOf·저장 v7 ------------------------------------------------------------------
test('headOf finds each family’s head; unknown families have none', () => {
  const s = fresh();
  assert.equal(headOf(s, 'player').id, 'master');
  assert.equal(headOf(s, 'rival').id, 'rival');
  assert.equal(headOf(s, 'nobody'), undefined);
  const raw = JSON.parse(JSON.stringify(s));
  assert.ok(loadGame(JSON.stringify(raw)));
  assert.equal(headOf(loadGame(JSON.stringify(raw)), 'rival').name, '박만길');
});
test('v10 save round trip keeps market, AI and the empty route frame identical while running', () => {
  const s = fresh();
  for (let i = 0; i < 64 * 90; i++) tick(s, 1 / 64);
  const text = JSON.stringify(s);
  const loaded = loadGame(text);
  assert.ok(loaded);
  assert.equal(JSON.stringify(loaded), text);
  assert.equal(loaded.version, 14);
  assert.deepEqual(loaded.routes, s.routes);
  for (let i = 0; i < 64 * 60; i++) { tick(s, 1 / 64); tick(loaded, 1 / 64); }
  assert.equal(JSON.stringify(loaded), JSON.stringify(s));
});
