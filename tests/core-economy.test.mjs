// E-1 하루 리듬·냥·연쇄 생산법(core 전용): 시계·철·오일장·시전 시간·하루 값 띠·철별 수요·돈 표기·다중 재료 생산법·저장. full 회귀 없음.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, loadGame, tick, clock, options, command, marketView} from '../simulation.mjs';
import {bid, dailyDemand, stockOf} from '../engine/market.mjs';
import {address} from '../engine/ledger.mjs';
import {coinText, coinWords} from '../engine/money.mjs';
import {CORE_DAY, FULL_DAY, daysToFair, hourAt, isFairDay, marketOpen, seasonName, workHours} from '../engine/time.mjs';
import {coreMarketRules, coreMarkets, tiers, trades} from '../data/core-economy.mjs';
import {recipes} from '../data/recipes.mjs';
import {markets} from '../data/markets.mjs';
import {crewOf} from '../engine/crew.mjs';

const core = () => fresh(undefined, 'core');
const seller = item => address('market', 'market', 'seller', item);
const runTo = (s, time) => { while (s.time < time) tick(s, Math.min(1, time - s.time)); };
const master = s => s.people.find(p => p.id === 'master');

test('clock: core 1 game second = 1 minute (day 1440 s), full keeps 4 minutes (day 360 s)', () => {
  const s = core(), f = fresh();
  assert.deepEqual([clock(s).day, clock(s).text], [1, '07:00']);
  s.time = 60; f.time = 60;
  assert.equal(clock(s).text, '08:00');
  assert.equal(clock(f).text, '11:00');
  s.time = CORE_DAY; f.time = FULL_DAY;
  assert.deepEqual([clock(s).day, clock(s).text], [2, '07:00']);
  assert.deepEqual([clock(f).day, clock(f).text], [2, '07:00']);
  assert.equal(clock({time: 60}).text, '11:00', 'a bare {time} is the full clock');
  assert.equal(clock({time: 60, mode: 'core'}).text, '08:00');
  assert.equal(hourAt(s, 2, 19), CORE_DAY + 720);
});

test('calendar: one season a day (4 days = a year), a fair every five days from day 2', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(seasonName), ['봄', '여름', '가을', '겨울', '봄']);
  assert.deepEqual([1, 2, 3, 6, 7, 12].map(isFairDay), [false, true, false, false, true, true]);
  assert.deepEqual([1, 2, 3, 6, 7].map(daysToFair), [1, 0, 4, 1, 0]);
});

test('hours: the market opens 07:00-19:00, work runs 06:00-19:00, full never closes', () => {
  const s = core(), f = fresh();
  const at = (h, d = 1) => { s.time = hourAt(s, d, h); return [marketOpen(s), workHours(s)]; };
  assert.deepEqual(at(7), [true, true]);
  assert.deepEqual(at(18), [true, true]);
  assert.deepEqual(at(19), [false, false]);
  assert.deepEqual(at(5, 2), [false, false]);
  assert.deepEqual(at(6, 2), [false, true]);
  f.time = 200;
  assert.deepEqual([marketOpen(f), workHours(f)], [true, true]);
});

test('closed market: trade options are barred at night and demand eats nothing; carts arrive at 05:00, not at midnight', () => {
  const s = core(), m = master(s);
  m.at = 'market';
  s.ledger.produce(address('player', '', 'master', 'paper'), 4);
  assert.ok(options(s, 'master').find(o => o.id === 'sell').enabled);
  s.time = hourAt(s, 1, 19) + 1;
  const sell = options(s, 'master').find(o => o.id === 'sell');
  assert.equal(sell.enabled, false);
  assert.match(sell.detail, /07:00~19:00/);
  assert.equal(command(s, 'master', 'sell', {item: 'paper'}).ok, false);
  s.ledger.produce(seller('paper'), 40);
  const night = stockOf(s, 'market', 'paper'), bark = stockOf(s, 'market', 'bark');
  runTo(s, hourAt(s, 2, 4));
  assert.equal(stockOf(s, 'market', 'paper'), night, 'nobody buys at night');
  assert.equal(stockOf(s, 'market', 'bark'), bark, 'no cart at midnight');
  runTo(s, hourAt(s, 2, 5) + 2);
  assert.ok(stockOf(s, 'market', 'bark') > bark, 'the dawn cart brought bark');
});

test('price band: a day moves at most ±15% from yesterday\'s close; the close becomes tomorrow\'s anchor', () => {
  const s = core();
  const anchor = s.quotes.market.paper, b = coreMarketRules.band;
  s.ledger.produce(seller('paper'), 300);
  assert.equal(bid(s, 'market', 'paper'), Math.max(coreMarkets.market.paper.min, Math.ceil(anchor * (1 - b))), 'a glut only reaches the band floor today');
  s.ledger.consume(seller('paper'), stockOf(s, 'market', 'paper'));
  assert.ok(bid(s, 'market', 'paper') <= Math.floor(anchor * (1 + b)));
  s.ledger.produce(seller('paper'), 300);
  runTo(s, CORE_DAY - 420 + 1);   // 자정 직후
  const next = s.quotes.market.paper;
  assert.ok(next < anchor && next >= Math.ceil(anchor * (1 - b)), anchor + ' -> ' + next);
  // 열흘 동안 하루 마감값은 늘 ±15% 안에서 움직인다
  const closes = [next];
  for (let d = 0; d < 10; d++) { runTo(s, s.time + CORE_DAY); closes.push(s.quotes.market.paper); }
  for (let i = 1; i < closes.length; i++) assert.ok(Math.abs(closes[i] - closes[i - 1]) <= Math.ceil(closes[i - 1] * b) + 1, closes.join(','));
});

test('demand: seasons and fair days scale core demand; full demand is unchanged', () => {
  const s = core(), at = d => { s.time = hourAt(s, d, 12); return dailyDemand('market', 'soju', s); };
  assert.ok(at(4) > at(6) * 2, 'winter soju is far above summer (day 6 is not a fair)');
  s.time = hourAt(s, 7, 12);
  const fair = dailyDemand('market', 'paper', s);
  s.time = hourAt(s, 3, 12);
  assert.equal(fair, dailyDemand('market', 'paper', s) * 2, 'day 7 (autumn fair) vs day 3 (autumn)');
  const f = fresh();
  assert.equal(dailyDemand('market', 'paper', f), 600 * markets.market.paper.need / 100);
  assert.equal(f.quotes, undefined);
  assert.equal(bid(f, 'market', 'paper'), Math.max(markets.market.paper.min, markets.market.paper.base - Math.floor(stockOf(f, 'market', 'paper') / markets.market.paper.perUnits)));
});

test('money: 냥·푼 words; core notes, options and command replies never say 말', () => {
  assert.deepEqual([coinWords(50), coinWords(100), coinWords(1250), coinWords(-305), coinWords(150000)], ['50푼', '1냥', '12냥 50푼', '−3냥 5푼', '1,500냥']);
  assert.equal(coinText('팔아 곡식 1250말을 받았다. 곡식이 모자랍니다. 말순'), '팔아 12냥 50푼을 받았다. 돈이 모자랍니다. 말순');
  const s = core(), m = master(s);
  m.at = 'market';
  s.ledger.produce(address('player', '', 'master', 'paper'), 4);
  for (const o of options(s, 'master')) assert.ok(!/\d말/.test(o.label + o.detail), o.label + ' ' + o.detail);
  const r = command(s, 'master', 'sell', {item: 'paper'});
  assert.ok(r.ok, r.message);
  runTo(s, s.time + 2);
  assert.ok(s.log.some(l => /팔아 .*[냥푼]/.test(l.text)), s.log[0].text);
  assert.ok(s.log.every(l => !/\d말/.test(l.text)));
  assert.ok(marketView(s, 'market').rows.every(r => Number.isSafeInteger(r.bid) && r.bid > 0));
});

test('chains: three tiers, every core recipe is reachable from raw goods the dawn carts bring', () => {
  const raw = tiers.raw, all = [...tiers.raw, ...tiers.middle, ...tiers.final];
  for (const item of raw) assert.ok(coreMarkets.market[item].restockDaily > 0, item + ' arrives by cart');
  for (const item of [...tiers.middle, ...tiers.final]) assert.ok(!coreMarkets.market[item].restockDaily, item + ' must be made');
  for (const item of all) assert.ok(coreMarkets.market[item]?.base > 0, item + ' priced');
  const keys = Object.values(trades).flat();
  assert.ok(keys.some(k => Object.keys(recipes[k].inputs).length >= 3), 'a three-material recipe (yakgwa)');
  // 원재료에서 시작해 만들 수 있는 것을 넓혀 간다
  const made = new Set(raw);
  for (let changed = true; changed;) {
    changed = false;
    for (const k of keys) {
      const r = recipes[k];
      if (Object.keys(r.inputs).every(i => made.has(i)))
        for (const out of Object.keys(r.outputs)) if (!made.has(out)) { made.add(out); changed = true; }
    }
  }
  for (const item of all) assert.ok(made.has(item), item + ' reachable');
  for (const k of keys) assert.ok(recipes[k].core || k === 'hanji', k);
});

test('crew: the paste-and-paper jangji takes every material from the shelf; night stops the effort', () => {
  const s = core();
  s.buildings.workshop.level = 2;
  s.renown.star = 4;
  const m = master(s);
  m.at = 'workshop';
  assert.ok(command(s, 'master', 'setProduct', {place: 'workshop', product: 'pasteJangji'}).ok);
  const shelf = item => address('player', 'workshop', 'shelf', item);
  s.ledger.consume(shelf('bark'), s.ledger.get(shelf('bark')));   // 닥이 없으니 한지 연쇄(E-8)가 끼지 않는다
  s.ledger.produce(shelf('paper'), 4); s.ledger.produce(shelf('ricePaste'), 2);
  assert.ok(command(s, 'apprentice', 'produce').ok);
  runTo(s, 200);
  assert.ok(s.ledger.get(shelf('thickPaper')) >= 2, 'jangji made');
  assert.equal(s.ledger.get(shelf('paper')) + s.ledger.get(address('player', 'workshop', 'reserved', 'paper')), 4 - s.ledger.get(shelf('thickPaper')));
  // 밤: 공수가 쌓이지 않는다
  s.ledger.produce(shelf('paper'), 20); s.ledger.produce(shelf('ricePaste'), 10);
  s.time = hourAt(s, 1, 19) + 5;
  const c = crewOf(s, 'workshop'), effort = c.effort, made = s.ledger.get(shelf('thickPaper'));
  runTo(s, s.time + 120);
  assert.equal(crewOf(s, 'workshop').effort, effort);
  assert.equal(s.ledger.get(shelf('thickPaper')), made);
  assert.match(s.people.find(p => p.id === 'apprentice').status, /퇴근/);
});

test('save: core quotes round-trip, a core save without quotes gets today\'s prices, full mode has none', () => {
  const s = core();
  runTo(s, 30);
  const text = JSON.stringify(s), back = loadGame(text);
  assert.ok(back);
  assert.deepEqual(back.quotes, s.quotes);
  const none = JSON.parse(text); delete none.quotes;
  assert.ok(loadGame(JSON.stringify(none)).quotes.market.paper > 0);
  const bad = JSON.parse(text); bad.quotes.market.paper = 0;
  assert.equal(loadGame(JSON.stringify(bad)), null);
  const full = JSON.parse(JSON.stringify(fresh())); full.quotes = s.quotes;
  assert.equal(loadGame(JSON.stringify(full)), null);
});
