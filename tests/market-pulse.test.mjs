// 살아 있는 시장(C-2): 손님 수·값 표본·아침 값·날 바뀜·경쟁 덤핑·종이 더미·한 줄 문구. 모두 화면용 순수 계산.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, marketView} from '../simulation.mjs';
import {address} from '../engine/ledger.mjs';
import {coreMarkets} from '../data/core-economy.mjs';
import {CROWD_CAP, DUMP_MIN, PILE_CAP, createPulse, crowdSize, sellLine} from '../market-pulse.mjs';

// E-1: core 하루 1440게임초, 값 표본은 1시간(60게임초)마다. 하루 값 띠(±15%)가 있어 바닥까지 떨어뜨리려면 띠 기준값도 낮춘다.
const SAMPLE = 60, DAY_SECONDS = 1440;
// E-2: 시장 시트 물건 = core 지물 물건 + 시전에 나온 물건(새벽 수레의 꿀·참깨·숯).
const ITEMS = ['bark', 'rice', 'honey', 'sesame', 'charcoal', 'paper', 'ricePaste'];
const floorQuotes = s => { for (const item of ITEMS) s.quotes.market[item] = coreMarkets.market[item].min; };

const core = () => fresh(undefined, 'core');
const seller = item => address('market', 'market', 'seller', item);
const addStock = (s, item, n) => s.ledger.produce(seller(item), n);
const bidOf = (s, item) => marketView(s, 'market').rows.find(r => r.item === item).bid;

test('crowdSize: 0..cap, fewer people as stock piles up and prices fall, more again when stock sells off', () => {
  const s = core();
  const before = crowdSize(s);
  assert.ok(before >= 0 && before <= CROWD_CAP);
  for (const item of ['paper', 'honey', 'charcoal']) addStock(s, item, 24);   // E-2: 물건이 7개라 한 물건 더미로는 무리가 덜 줄어든다
  const glut = crowdSize(s);
  assert.ok(glut < before, 'stock in the market thins the crowd');
  floorQuotes(s);
  for (const item of ITEMS) addStock(s, item, 400);
  assert.equal(crowdSize(s), 0, 'every price at its floor: nobody comes');
  s.ledger.consume(seller('paper'), s.ledger.get(seller('paper')));
  s.quotes.market.paper = coreMarkets.market.paper.base;   // 며칠 지나 띠가 다시 올라왔다
  assert.ok(crowdSize(s) > 0, 'selling paper off brings people back');
});

test('crowdSize: full price everywhere fills the plaza to the cap', () => {
  const s = core();
  for (const item of ITEMS) { s.ledger.consume(seller(item), s.ledger.get(seller(item))); s.quotes.market[item] = 1000; }
  assert.equal(crowdSize(s), CROWD_CAP);
});

test('pulse: samples every SAMPLE game seconds, the first of the day is the morning value', () => {
  const s = core(), p = createPulse();
  assert.equal(p.morning('paper'), null);
  assert.deepEqual(p.curve('paper'), []);
  assert.equal(p.sample(s), true);
  const first = bidOf(s, 'paper');
  assert.equal(p.morning('paper'), first);
  s.time += SAMPLE - 1;
  assert.equal(p.sample(s), false, 'too soon');
  addStock(s, 'paper', 12);
  s.time += 1;
  assert.equal(p.sample(s), true);
  assert.equal(p.curve('paper').length, 2);
  assert.equal(p.curve('paper')[1], bidOf(s, 'paper'));
  assert.ok(p.curve('paper')[1] < first);
  assert.equal(p.morning('paper'), first, 'morning stays the first sample');
});

test('pulse: a new day clears the curve and the new morning is that day\'s first sample', () => {
  const s = core(), p = createPulse();
  p.sample(s); s.time += SAMPLE; p.sample(s);
  assert.equal(p.curve('paper').length, 2);
  addStock(s, 'paper', 12);
  s.time = DAY_SECONDS + 3;
  assert.equal(p.sample(s), true);
  assert.equal(p.curve('paper').length, 1);
  assert.equal(p.morning('paper'), bidOf(s, 'paper'));
});

test('pulse: a loaded game (different object, even mid-day) starts a fresh curve', () => {
  const a = core(), p = createPulse();
  p.sample(a); a.time += SAMPLE; p.sample(a);
  const b = core(); b.time = 200;
  p.sample(b);
  assert.equal(p.curve('paper').length, 1);
  assert.deepEqual(p.dumps, []);
});

test('pulse: rival moving stock into the market is a dump; the player selling or demand is not', () => {
  const s = core(), p = createPulse();
  s.ledger.produce(address('rival', 'rival', 'shelf', 'paper'), 60);
  p.sample(s);
  // 내 가문이 시장에 푼다: 경쟁 가문 보유는 그대로 -> 덤핑 아님
  s.time += SAMPLE; addStock(s, 'paper', DUMP_MIN + 2); p.sample(s);
  assert.deepEqual(p.dumps, []);
  // 경쟁 가문이 같은 양을 시장으로 옮긴다
  const stockBefore = s.ledger.get(seller('paper')), bidBefore = bidOf(s, 'paper');
  s.time += SAMPLE;
  s.ledger.move(address('rival', 'rival', 'shelf', 'paper'), seller('paper'), 20);
  p.sample(s);
  assert.equal(p.dumps.length, 1);
  const [d] = p.dumps;
  assert.equal(d.item, 'paper');
  assert.equal(d.qty, 20);
  assert.equal(d.base, stockBefore);
  assert.equal(d.drop, bidBefore - bidOf(s, 'paper'));
  assert.ok(d.drop > 0);
  assert.equal(d.at, s.time);
});

test('pulse: a small sale below the threshold is not a dump, and only the latest few are kept', () => {
  const s = core(), p = createPulse();
  s.ledger.produce(address('rival', 'rival', 'shelf', 'paper'), 200);
  p.sample(s);
  s.time += SAMPLE; s.ledger.move(address('rival', 'rival', 'shelf', 'paper'), seller('paper'), DUMP_MIN - 1); p.sample(s);
  assert.deepEqual(p.dumps, []);
  for (let i = 0; i < 7; i++) { s.time += SAMPLE; s.ledger.move(address('rival', 'rival', 'shelf', 'paper'), seller('paper'), 20); p.sample(s); }
  assert.equal(p.dumps.length, 4);
  assert.deepEqual(p.dumps.map(d => d.id), [4, 5, 6, 7]);
});

test('pulse piles: the pile is the dumped amount still in the market and shrinks as stock sells down', () => {
  const s = core(), p = createPulse();
  s.ledger.produce(address('rival', 'rival', 'shelf', 'paper'), 100);
  p.sample(s);
  assert.deepEqual(p.piles(s), {});
  s.time += SAMPLE; s.ledger.move(address('rival', 'rival', 'shelf', 'paper'), seller('paper'), 20); p.sample(s);
  assert.equal(p.piles(s).paper, 20);
  s.ledger.consume(seller('paper'), 8);
  assert.equal(p.piles(s).paper, 12);
  s.ledger.consume(seller('paper'), s.ledger.get(seller('paper')));
  assert.deepEqual(p.piles(s), {});
  s.time += SAMPLE; s.ledger.move(address('rival', 'rival', 'shelf', 'paper'), seller('paper'), 30); p.sample(s);
  s.time += SAMPLE; s.ledger.move(address('rival', 'rival', 'shelf', 'paper'), seller('paper'), 30); p.sample(s);
  assert.ok(p.piles(s).paper <= PILE_CAP);
});

test('sellLine: now value, direction against the morning value, one-line text', () => {
  const row = {bid: 9};
  assert.deepEqual(sellLine(row, 7), {now: 9, dir: 'up', text: '지금 팔면 9말 · 아침보다 ↑'});
  assert.deepEqual(sellLine(row, 11), {now: 9, dir: 'down', text: '지금 팔면 9말 · 아침보다 ↓'});
  assert.deepEqual(sellLine(row, 9), {now: 9, dir: 'even', text: '지금 팔면 9말 · 아침 그대로'});
  assert.equal(sellLine(row, null).dir, 'even');
});
