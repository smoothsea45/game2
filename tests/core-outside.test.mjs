// 바깥 흐름(사용자 2026-12-07: 한성 시전이 세상 전부가 아니다). engine/npc.mjs outsideHour·outsideNote, data/core-economy.mjs outsideTrade.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, loadGame, tick} from '../simulation.mjs';
import {bid, stockOf} from '../engine/market.mjs';
import {address} from '../engine/ledger.mjs';
import {hourAt} from '../engine/time.mjs';
import {coreMarkets, outsideTrade} from '../data/core-economy.mjs';
import {usualStock} from '../engine/npc.mjs';
import {usualStock as viewUsual} from '../goods-view.mjs';

const M = coreMarkets.market;
const seller = item => address('market', 'market', 'seller', item);
const runTo = (s, time) => { while (s.time < time) tick(s, 1); };

test('usual stock is the same number the market sheet shows', () => {
  for (const item of Object.keys(M).filter(i => M[i]?.base !== undefined)) assert.equal(usualStock(M[item]), viewUsual(M[item]), item);
});

test('a glut drains back toward usual stock through the open hours (outside merchants buy the excess)', () => {
  const s = fresh(undefined, 'core');
  runTo(s, hourAt(s, 1, 9));
  const usual = usualStock(M.rice);
  s.ledger.produce(seller('rice'), 400);
  const glut = stockOf(s, 'market', 'rice');
  runTo(s, hourAt(s, 1, 10) + 1);
  assert.ok(stockOf(s, 'market', 'rice') < glut, 'bought some within an hour');
  runTo(s, hourAt(s, 1, 19) + 1);
  assert.ok(s.npc.outside.sold.rice > 0);
  assert.ok(stockOf(s, 'market', 'rice') - usual < (glut - usual) * 0.5, 'more than half the excess gone by evening');
  assert.match(s.log.at(-1).text + s.log.map(l => l.text).join(), /바깥 장사꾼이 오늘 .*쌀/);
});

test('a known good that runs short is topped up only to a fraction of usual stock; an unseen good is not brought', () => {
  const s = fresh(undefined, 'core');
  runTo(s, hourAt(s, 1, 9));
  s.ledger.consume(seller('paper'), stockOf(s, 'market', 'paper'));
  runTo(s, hourAt(s, 1, 12) + 1);
  const floor = Math.floor(usualStock(M.paper) * outsideTrade.importTo);
  assert.ok(s.npc.outside.brought.paper > 0, 'paper brought');
  assert.ok(stockOf(s, 'market', 'paper') <= floor, 'not above the import floor');
  assert.ok(bid(s, 'market', 'paper') > (M.paper.base + M.paper.min) / 2, 'price stays above the usual middle (room for the maker)');
  const unseen = Object.keys(M).filter(i => M[i]?.base !== undefined && !s.npc.seen.includes(i));
  assert.ok(unseen.length > 0, 'some good not yet in the market (pattern paper)');
  for (const item of unseen) assert.equal(s.npc.outside.brought[item] ?? 0, 0, item);
});

test('idle ten days: no raw good sits on its floor price most of the time', () => {
  const s = fresh(undefined, 'core');
  let n = 0, low = {bark: 0, rice: 0};
  for (let t = 0; t < 1440 * 10; t += 30) { runTo(s, t); n++; for (const item of Object.keys(low)) if (bid(s, 'market', item) <= M[item].min) low[item]++; }
  for (const [item, k] of Object.entries(low)) assert.ok(k / n < 0.2, item + ' at floor ' + Math.round(100 * k / n) + '%');
});

test('save: outside tally round-trips; an old save without it is filled', () => {
  const s = fresh(undefined, 'core');
  runTo(s, hourAt(s, 1, 20));
  const text = JSON.stringify(s), back = loadGame(text);
  assert.ok(back);
  assert.deepEqual(back.npc.outside, s.npc.outside);
  const old = JSON.parse(text);
  delete old.npc.outside;
  const filled = loadGame(JSON.stringify(old));
  assert.ok(filled, 'old save accepted');
  assert.deepEqual(filled.npc.outside, {day: 0, sold: {}, brought: {}});
  const bad = JSON.parse(text); bad.npc.outside.sold = {nothing: 3};
  assert.equal(loadGame(JSON.stringify(bad)), null);
});
