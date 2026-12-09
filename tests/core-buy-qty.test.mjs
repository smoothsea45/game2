// 핵심 모드 사기 수량·거래 막대 뷰·가주 짐 줄·튜토리얼 문구.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, tick, command, headOf} from '../simulation.mjs';
import {carried} from '../engine/steps.mjs';
import {room, lotOf} from '../engine/pack.mjs';
import {stockOf} from '../engine/market.mjs';
import {tradeBar, packLine} from '../goods-view.mjs';
import {tutorialNext, tutorialNow, tutorialStart, tutorialAdvance} from '../tutorial.mjs';

const run = (s, sec) => { for (let i = 0; i < sec * 64; i++) tick(s, 1 / 64); };
const atMarket = () => {
  const s = fresh(undefined, 'core', {origin: 'trader'}), h = headOf(s, 'player');
  assert.ok(command(s, h.id, 'move', 'market').ok); run(s, 200);
  assert.equal(h.at, 'market');
  return [s, h];
};

test('buy with qty: exact amount, clamped to room and stock, invalid rejected', () => {
  const [s, h] = atMarket(), lot = lotOf(s, 'player', 'market', 'bark');
  const free = room(s, h, 'bark'), stock = stockOf(s, 'market', 'bark');
  assert.ok(command(s, h.id, 'buy', {item: 'bark', qty: 1}).ok); run(s, 5);
  assert.equal(carried(s, h).bark, 1);
  const want = Math.min(free, stock) + 50;
  assert.ok(command(s, h.id, 'buy', {item: 'bark', qty: want}).ok); run(s, 5);
  assert.equal(carried(s, h).bark, Math.min(free, stock));   // 짐 칸·재고에 맞춰 줄어듦
  for (const bad of [0, -2, 1.5, '3', NaN, null]) assert.equal(command(s, h.id, 'buy', {item: 'bark', qty: bad}).ok, false);
  assert.ok(lot > 0);
});

test('buy with qty is clamped by purse', () => {
  const [s, h] = atMarket();
  s.families.player.purse = 20;
  assert.ok(command(s, h.id, 'buy', {item: 'bark', qty: 12}).ok); run(s, 5);
  const n = carried(s, h).bark ?? 0;
  assert.ok(n >= 1 && n < 12);
  assert.ok(s.families.player.purse >= 0);
});

test('buy default lot still works and a full pack disables it', () => {
  const [s, h] = atMarket();
  assert.ok(command(s, h.id, 'buy', {item: 'bark'}).ok); run(s, 5);
  assert.equal(carried(s, h).bark, lotOf(s, 'player', 'market', 'bark'));
  for (let i = 0; i < 12 && room(s, h, 'bark') > 0; i++) { command(s, h.id, 'buy', {item: 'bark'}); run(s, 5); }
  assert.equal(room(s, h, 'bark'), 0);
  assert.equal(command(s, h.id, 'buy', {item: 'bark', qty: 3}).ok, false);
});

test('full mode rejects qty and keeps the lot', () => {
  const s = fresh();
  const id = s.people.find(p => p.family === 'player')?.id;
  assert.equal(command(s, id, 'buy', {item: 'paper', qty: 2}).ok, false);
});

test('tradeBar: numbers, fill-up amount and reasons', () => {
  const [s, h] = atMarket();
  let v = tradeBar(s, 'market', 'bark', h.id);
  assert.equal(v.why, null); assert.equal(v.have, 0); assert.equal(v.room, room(s, h, 'bark'));
  assert.ok(v.lotQty > 0 && v.lotQty <= v.lot); assert.ok(v.max >= v.lotQty && v.max <= v.room);
  assert.ok(v.maxCost >= v.lotCost);
  command(s, h.id, 'buy', {item: 'bark', qty: v.max}); run(s, 5);
  v = tradeBar(s, 'market', 'bark', h.id);
  assert.equal(v.have, carried(s, h).bark); assert.equal(v.cap, v.have + v.room);
  if (v.room === 0) assert.match(v.why, /짐 칸이 찼습니다/);
  s.families.player.purse = 0; assert.match(tradeBar(s, 'market', 'bark', h.id).why, /찼습니다|모자랍니다|재고/);
  assert.equal(tradeBar(s, 'market', 'bark', 'nobody'), null);
  const idle = fresh(undefined, 'core', {origin: 'trader'});
  assert.equal(tradeBar(idle, 'market', 'bark', headOf(idle, 'player').id), null);   // 시전 밖
});

test('tradeBar: money reason when purse is empty and pack has room', () => {
  const [s, h] = atMarket(); s.families.player.purse = 0;
  assert.equal(tradeBar(s, 'market', 'bark', h.id).why, '돈이 모자랍니다');
});

test('packLine: totals and text', () => {
  const [s, h] = atMarket();
  assert.equal(packLine(s, h.id).total, 0); assert.equal(packLine(s, h.id).text, '가주 짐: 비었음');
  command(s, h.id, 'buy', {item: 'bark', qty: 6}); run(s, 5);
  const l = packLine(s, h.id);
  assert.equal(l.total, carried(s, h).bark); assert.match(l.text, /^가주 짐: 닥 \d+\/\d+$/);
});

test('tutorial trader texts carry lot, capacity and the close hint', () => {
  const s = fresh(undefined, 'core', {origin: 'trader'}), ui = {selected: 'master', inside: null, sheet: null, worker: null};
  let t = tutorialAdvance(s, ui, tutorialStart(s));
  t = tutorialNext(s, t); const h = headOf(s, 'player'); ui.selected = h.id;
  command(s, h.id, 'move', 'market'); run(s, 200);
  ui.sheet = 'market';
  for (let i = 0; i < 20 && tutorialNow(s, ui, t)?.id !== 'buyCheap'; i++) { run(s, 1); t = tutorialAdvance(s, ui, t); }
  const n = tutorialNow(s, ui, t);
  assert.equal(n.id, 'buyCheap');
  assert.match(n.text, /한 번 누르면 \d+\S+, 가주 짐은 \d+\S+까지 — '가득 사기'로 한 번에 채울 수 있습니다/);
  command(s, h.id, 'buy', {item: n.target.item}); run(s, 5);
  command(s, h.id, 'move', 'workshop'); run(s, 200);
  for (let i = 0; i < 20 && tutorialNow(s, ui, t)?.id !== 'putDown'; i++) { run(s, 1); t = tutorialAdvance(s, ui, t); }
  assert.match(tutorialNow(s, ui, t).text, /다 했으면 '닫기'\.$/);
});
