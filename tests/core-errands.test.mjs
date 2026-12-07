// E-9b: 손으로 굴리는 심부름(fetchSupply·sellRun), 위임 수수료, 상인 시장 표시.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, tick, command, options, workshopCommand, headOf} from '../simulation.mjs';
import {startAction} from '../engine/actions.mjs';
import {mandateFee, priceSense} from '../data/core-economy.mjs';
import {marketGrid, isCheap, isDear} from '../goods-view.mjs';
import {ruleOf} from '../engine/market.mjs';
import {feeNotice} from '../engine/manager.mjs';
import {nextStep} from '../core-goal.mjs';

const make = origin => fresh(undefined, 'core', {origin});
const run = (s, seconds) => { for (let i = 0; i < seconds; i++) tick(s, 1); };
const porter = s => s.people.find(p => p.id === 'porter');
const led = (s, key) => s.ledger.get(key);
const MARKET_RICE = 'market:market:seller:rice';

test('core porter choices: fetchSupply and sellRun replace haul; haulBark only with a pickup; full keeps haul', () => {
  const s = make('cake');
  const ids = options(s, 'porter').map(o => o.id);
  assert.ok(ids.includes('fetchSupply') && ids.includes('sellRun'));
  assert.ok(!ids.includes('haul'));
  assert.ok(!ids.includes('haulBark'), 'nothing waits at the pickup desk');
  assert.equal(options(s, 'porter').find(o => o.id === 'fetchSupply').label, '쌀 사 오기');
  assert.equal(options(s, 'porter').find(o => o.id === 'sellRun').label, '시루떡 팔러 가기');
  s.ledger.produce('player:market:pickup:rice:workshop', 3);
  assert.ok(options(s, 'porter').some(o => o.id === 'haulBark'));
  const full = options(fresh(), 'porter').map(o => o.id);
  assert.ok(full.includes('haul') && !full.includes('fetchSupply') && !full.includes('sellRun'));
});

test('fetchSupply: porter buys rice at the market and shelves it (purse down, shelf up, market stock down)', () => {
  const s = make('cake');
  const purse = s.families.player.purse, shelf = led(s, 'player:workshop:shelf:rice'), stock = led(s, MARKET_RICE);
  const opt = options(s, 'porter').find(o => o.id === 'fetchSupply');
  assert.ok(opt.enabled, opt.detail);
  assert.match(opt.detail, /약 .*(푼|냥)/);
  assert.match(opt.detail, /짐 칸/);
  assert.ok(command(s, 'porter', 'fetchSupply').ok);
  run(s, 200);
  assert.ok(s.families.player.purse < purse, 'paid');
  assert.ok(led(s, 'player:workshop:shelf:rice') > shelf, 'shelf grew');
  assert.ok(led(s, MARKET_RICE) < stock, 'market stock fell');
  assert.equal(porter(s).plans.length, 0, 'idle again');
  assert.equal(porter(s).at, 'workshop');
});

test('fetchSupply is disabled with a reason when the purse is empty or the market is shut', () => {
  const s = make('cake');
  s.families.player.purse = 0;
  const poor = options(s, 'porter').find(o => o.id === 'fetchSupply');
  assert.equal(poor.enabled, false); assert.match(poor.detail, /돈이 모자랍니다/);
  const t = make('cake');
  run(t, 14 * 60);   // 시전 닫힌 밤
  const shut = options(t, 'porter').find(o => o.id === 'fetchSupply');
  assert.equal(shut.enabled, false); assert.match(shut.detail, /시전은/);
});

test('sellRun: shelf riceCake is sold at the market, purse and counters.sold rise, porter returns', () => {
  const s = make('cake');
  assert.equal(options(s, 'porter').find(o => o.id === 'sellRun').enabled, false, 'empty shelf');
  s.ledger.produce('player:workshop:shelf:riceCake', 4);
  const opt = options(s, 'porter').find(o => o.id === 'sellRun');
  assert.ok(opt.enabled, opt.detail);
  const purse = s.families.player.purse, sold = s.counters.sold, income = s.mandates.workshop.income;
  assert.ok(command(s, 'porter', 'sellRun').ok);
  run(s, 300);
  assert.ok(s.families.player.purse > purse);
  assert.ok(s.counters.sold > sold);
  assert.ok(s.mandates.workshop.income > income, 'income recorded');
  assert.ok(led(s, 'player:workshop:shelf:riceCake') < 4);
  assert.equal(porter(s).plans.length, 0);
  assert.equal(porter(s).at, 'workshop');
});

test('mandate sale takes the fee: net = round(gross x (1 - fee)); a non-mandate stall sale takes none', () => {
  assert.equal(mandateFee, 0.2);
  const a = make('cake'), b = make('cake');   // 같은 상태 두 벌
  for (const s of [a, b]) {
    s.ledger.produce('player:market:stall:riceCake', 3);
    s.families.player.purse = 0;
    porter(s).at = 'market';
  }
  startAction(a, porter(a), 'stallSell', {mandate: 'workshop', shop: 'workshop'});
  startAction(b, porter(b), 'stallSell', {shop: 'workshop'});
  run(a, 5); run(b, 5);
  const gross = b.families.player.purse, net = a.families.player.purse;
  assert.ok(gross > 0, 'sold ' + gross);
  assert.equal(net, gross - Math.round(gross * mandateFee));
  assert.equal(a.mandates.workshop.income, net);
  assert.ok(a.log.some(l => /수수료/.test(l.text)), 'fee noted');
});

test('counter customer sales carry no fee', () => {
  const s = make('trader');
  s.buildings.workshop.counter.open = true;
  s.ledger.produce('player:workshop:counter:paper', 6);
  const before = s.families.player.purse;
  run(s, 3 * 60);
  assert.ok(s.families.player.purse >= before, 'customers pay in full');
});

test('mandate start tells the fee', () => {
  const s = make('cake');
  assert.ok(workshopCommand(s, 'start').ok);
  assert.ok(feeNotice.includes('20%'));
  assert.ok(s.log.some(l => l.text.includes(feeNotice)));
});

test('market grid: sense (cheap/dear) shows only when the head\'s trade >= priceSense; no stall field anywhere', () => {
  const s = make('trader');
  assert.equal(headOf(s, 'player').abilities.trade, priceSense);
  const rows = marketGrid(s, 'market').filter(r => !r.absent);
  assert.ok(rows.length > 5);
  for (const r of rows) {
    assert.equal(r.stall, undefined);
    assert.equal(r.cheap, undefined);
    const rule = ruleOf(s, 'market', r.item);
    assert.equal(r.sense, isCheap(rule, r.ask) ? 'cheap' : isDear(rule, r.ask) ? 'dear' : null, r.item);
  }
  const c = make('cake'), head = headOf(c, 'player');
  assert.ok(head.abilities.trade < priceSense);
  assert.ok(marketGrid(c, 'market').every(r => r.sense === undefined && r.stall === undefined && r.cheap === undefined));
  head.abilities.trade = priceSense;
  assert.ok(marketGrid(c, 'market').filter(r => !r.absent).every(r => r.sense !== undefined));
  const rule = {base: 20, min: 10, max: 20, spread: 2};
  assert.ok(isCheap(rule, 17) && !isDear(rule, 17));
  assert.ok(isDear(rule, 22) && !isCheap(rule, 22));
  assert.ok(!isDear(rule, 18) && !isCheap(rule, 18));
});

test('trader goal points at cheap goods', () => {
  assert.match(nextStep(make('trader')).text, /값 싼 물건/);
});
