// 납품 연출·해 질 녘 정산(C-4): 판매 감지·단골 연속·하루 정산 카드·소문 한 줄. 화면용 순수 계산.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, clock} from '../simulation.mjs';
import {REGULAR_WINDOW, createDayBook, dayStats, duskCard, rumorLine} from '../dusk-view.mjs';

const core = () => fresh(undefined, 'core');
const sell = (s, qty, gain) => { s.counters.sold += qty; s.families.player.purse += gain; };
const nextDay = s => { const d = clock(s).day; while (clock(s).day === d) s.time += 5; };

test('dayBook: first observe only sets the baseline', () => {
  const s = core(), book = createDayBook();
  assert.deepEqual(book.observe(s), {sale: null, dusk: null});
  assert.equal(book.start.day, clock(s).day);
});

test('dayBook: purse growth without a sale is not a sale (no coins)', () => {
  const s = core(), book = createDayBook();
  book.observe(s);
  s.families.player.purse += 30;
  assert.equal(book.observe(s).sale, null);
  assert.equal(book.income, 0);
});

test('dayBook: a sale reports qty and gain, adds to income', () => {
  const s = core(), book = createDayBook();
  book.observe(s);
  s.time += 3; sell(s, 4, 22);
  const {sale} = book.observe(s);
  assert.deepEqual(sale, {qty: 4, gain: 22, regular: false, streak: 1});
  assert.equal(book.income, 22);
});

test('dayBook: quick repeat sales are regulars (heart), a long gap resets the streak', () => {
  const s = core(), book = createDayBook();
  book.observe(s);
  s.time += 1; sell(s, 1, 5); book.observe(s);
  s.time += REGULAR_WINDOW; sell(s, 1, 5);
  assert.deepEqual(book.observe(s).sale, {qty: 1, gain: 5, regular: true, streak: 2});
  s.time += 1; sell(s, 1, 5);
  assert.equal(book.observe(s).sale.streak, 3);
  s.time += REGULAR_WINDOW + 1; sell(s, 1, 5);
  assert.deepEqual(book.observe(s).sale, {qty: 1, gain: 5, regular: false, streak: 1});
});

test('dayBook: crossing the day gives one dusk card with that day\'s numbers, then starts over', () => {
  const s = core(), book = createDayBook();
  book.observe(s);
  const day = clock(s).day, purse0 = s.families.player.purse;
  s.time += 10; sell(s, 4, 20); book.observe(s);
  s.counters.crafted += 8; s.families.player.purse -= 6; book.observe(s);   // 닥 산 값(판매와 다른 갱신)
  s.time += 10; sell(s, 2, 9); book.observe(s);
  nextDay(s);
  const {dusk} = book.observe(s);
  assert.equal(dusk.day, day);
  assert.equal(dusk.title, day + '일째 해 질 녘');
  assert.deepEqual(dusk.rows.map(r => [r.key, r.value]), [['income', '29푼'], ['sold', '6장'], ['crafted', '8장'], ['fame', '★1 · 오늘 +0']]);
  assert.equal(dusk.net, s.families.player.purse - purse0);
  assert.equal(dusk.button, '다음 날');
  assert.equal(book.income, 0);
  assert.equal(book.start.day, day + 1);
  s.time += 1;
  assert.equal(book.observe(s).dusk, null, 'only once');
});

test('dayBook: a new game or time going back resets without a card', () => {
  const s = core(), book = createDayBook();
  book.observe(s);
  sell(s, 3, 12); s.time += 1; book.observe(s);
  const t = core();
  assert.deepEqual(book.observe(t), {sale: null, dusk: null});
  assert.equal(book.income, 0);
  nextDay(t);
  assert.equal(book.observe(t).dusk.rows[0].value, '0푼');
});

test('rumorLine: direction of the paper price over the day', () => {
  assert.equal(rumorLine(10, 14).dir, 'up');
  assert.equal(rumorLine(14, 10).dir, 'down');
  assert.equal(rumorLine(10, 10).dir, 'even');
  assert.equal(rumorLine(null, 10).dir, 'even');
  for (const r of [rumorLine(10, 14), rumorLine(14, 10), rumorLine(9, 9)]) assert.match(r.text, /^소문: 한지/);
});

test('duskCard: negative counts never show', () => {
  const s = core(), a = dayStats(s), b = {...a, sold: a.sold - 1};
  assert.equal(duskCard(a, b, 0).rows[1].value, '0장');
});

test('rumorLine: a planned card comes first (fair > rain > blight), else the price direction', () => {
  assert.deepEqual(rumorLine(10, 14, 'paper', ['rain', 'fair']), {dir: 'fair', text: '소문: 내일 장날이다. 손님이 몰린다.'});
  assert.equal(rumorLine(10, 14, 'paper', ['blight', 'rain']).dir, 'rain');
  assert.match(rumorLine(10, 10, 'paper', ['blight']).text, /닥 흉작/);
  assert.equal(rumorLine(10, 14, 'paper', ['order', 'push']).dir, 'up');
});

test('duskCard: day 2 fair is announced when day 1 ends', () => {
  const s = core(), book = createDayBook();
  book.observe(s);
  nextDay(s);
  assert.equal(clock(s).day, 2);
  const card = book.observe(s).dusk;
  assert.equal(card.rumor.dir, 'fair');
});
