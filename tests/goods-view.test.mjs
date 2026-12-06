// E-4 그림 중심 화면의 순수 뷰: 시장 격자·생산 카드·창고 격자.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, tick} from '../simulation.mjs';
import {address} from '../engine/ledger.mjs';
import {ruleOf} from '../engine/market.mjs';
import {operationOf} from '../engine/buildings.mjs';
import {tiers} from '../data/core-economy.mjs';
import {usualStock, stockTip, marketGrid, productionCard, storeGrid, leftText} from '../goods-view.mjs';

const core = () => fresh(undefined, 'core');
const put = (s, addr, n) => s.ledger.produce(addr, n);
const shelf = (item, place = 'workshop') => address('player', place, 'shelf', item);

test('usualStock: 값이 최저~평소 값의 가운데가 되는 재고', () => {
  const s = core(), rule = ruleOf(s, 'market', 'bark');
  assert.equal(usualStock(rule), rule.perUnits * Math.round((rule.base - rule.min) / 2 / (rule.step ?? 1)));
  assert.equal(usualStock({base: 20, min: 10, perUnits: 6, step: 1}), 30);
  assert.equal(usualStock({base: 20, min: 20, perUnits: 6}), 0);
});

test('marketGrid: 행마다 값·재고·평소·fill·tip', () => {
  const s = core(), grid = marketGrid(s, 'market');
  assert.ok(grid.length >= 6);
  for (const g of grid) {
    assert.ok(g.fill >= 0 && g.fill <= 1, g.item);
    assert.equal(g.usual, usualStock(ruleOf(s, 'market', g.item)));
    assert.match(g.tip, /^평소 재고 \d+.* · 지금 \d+/);
  }
  const bark = grid.find(g => g.item === 'bark');
  assert.equal(bark.fill, Math.min(1, bark.stock / (2 * bark.usual)));
  assert.equal(stockTip({stock: 5, unit: '단'}, {base: 20, min: 10, perUnits: 6}), '평소 재고 30단 · 지금 5단');
  // 처음엔 없는 물건은 absent
  const s2 = core();
  tick(s2, 1);
  assert.ok(marketGrid(s2, 'market').every(g => typeof g.absent === 'boolean'));
});

test('leftText: 분·시간 글, 속도 0이면 null', () => {
  assert.equal(leftText(100, 60, 1), '남은 40분');
  assert.equal(leftText(200, 120, 1), '남은 1시간 20분');
  assert.equal(leftText(120, 0, 1), '남은 2시간');
  assert.equal(leftText(100, 0, 0), null);
});

test('productionCard: 결과·재료·모자람 이유·진행', () => {
  const s = core();
  const c = productionCard(s, 'workshop');
  assert.equal(c.out.item, 'paper');
  assert.deepEqual(c.inputs.map(i => i.item), ['bark']);
  assert.equal(c.inputs[0].have, 12); assert.equal(c.inputs[0].short, false);
  assert.equal(c.state, 'none'); assert.equal(c.pct, 0); assert.equal(c.left, null);
  // 장지: 한지 2 + 쌀풀 1 — 쌀풀은 시전에 아직 없음
  s.buildings.workshop.product = 'pasteJangji';
  put(s, shelf('paper'), 2);
  const t = productionCard(s, 'workshop');
  assert.equal(t.out.item, 'thickPaper');
  assert.deepEqual(t.inputs.map(i => [i.item, i.qty]), [['paper', 2], ['ricePaste', 1]]);
  assert.equal(t.inputs[0].short, false); assert.equal(t.inputs[0].why, null);
  assert.equal(t.inputs[1].short, true); assert.equal(t.inputs[1].why, '시전에 없음');
});

test('productionCard: 시전 값이 평소(base)보다 비싸면 "비쌈", 넉넉하면 null', () => {
  const s = core();
  s.buildings.workshop.product = 'pasteJangji';
  put(s, shelf('ricePaste'), 1);
  const paper = () => productionCard(s, 'workshop').inputs.find(i => i.item === 'paper');
  assert.equal(paper().short, true);
  assert.equal(paper().why, '비쌈');   // 시전 한지 재고 4 → 사는 값 82 > base 80
  put(s, address('market', 'market', 'seller', 'paper'), 60);
  assert.equal(paper().why, null);
});

test('productionCard: 진행과 남은 시간', () => {
  const s = core(), boss = s.people.find(p => p.head);
  s.buildings.workshop.product = 'hanji';
  const apprentice = s.people.find(p => p.family === 'player' && p.job?.as === 'crafter');
  assert.ok(apprentice);
  s.crews = {workshop: {recipe: 'hanji', effort: 40, need: 100, held: true}};
  assert.equal(productionCard(s, 'workshop').pct, 40);   // 일꾼이 없으면 남은 시간 없음
  assert.equal(productionCard(s, 'workshop').left, null);
  assert.ok(boss);
});

test('storeGrid: 선반 6칸·판매 칸 4칸 이상, 빈 칸 null, 짐은 칸 수만큼', () => {
  const s = core(), boss = s.people.find(p => p.head);
  const g = storeGrid(s, 'workshop', boss.id);
  assert.ok(g.shelf.length >= 6 && g.stall.length >= 4);
  assert.deepEqual(g.shelf[0], {item: 'bark', qty: 12});
  assert.equal(g.shelf.at(-1), null);
  assert.ok(g.stall.every(c => c === null));
  assert.equal(g.pack.cells.length, g.pack.slots);
  put(s, address('player', '', boss.id, 'rice'), 3);
  const h = storeGrid(s, 'workshop', boss.id);
  assert.deepEqual(h.pack.cells[0], {item: 'rice', qty: 3});
  assert.equal(h.pack.cells.length, h.pack.slots);
  // 판매 칸
  put(s, address('player', 'market', 'stall', 'paper'), 4);
  assert.deepEqual(storeGrid(s, 'workshop', boss.id).stall[0], {item: 'paper', qty: 4});
});

test('storeGrid: 짐꾼은 칸에 운반량 cap', () => {
  const s = core(), hauler = s.people.find(p => p.family === 'player' && p.job?.as === 'hauler');
  if (!hauler) return;
  put(s, address('player', '', hauler.id, 'paper'), 2);
  const cell = storeGrid(s, 'workshop', hauler.id).pack.cells[0];
  assert.equal(cell.item, 'paper'); assert.ok(cell.cap > 0);
});

test('core 물품 17개는 시장 격자 후보', () => {
  assert.equal([...tiers.raw, ...tiers.middle, ...tiers.final].length, 17);
});
