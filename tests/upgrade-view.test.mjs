// 개선 나무 화면(E-5): 단별 열·카드 상태·다음에 살 것 한 줄. 순수 계산.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, command} from '../simulation.mjs';
import {upgradeTree, upgradeButton} from '../upgrade-view.mjs';
import {glyphs} from '../icons.js';
import {coreUpgrades} from '../data/core-upgrades.mjs';

const core = () => fresh(undefined, 'core');
const card = (tree, id) => tree.columns.flatMap(c => c.cards).find(c => c.id === id);

test('full mode has no tree', () => {
  assert.equal(upgradeTree(fresh(), 'workshop'), null);
  assert.equal(upgradeButton(fresh()), null);
});

test('fresh core: three columns, tier 1 current, states by money / tier / order', () => {
  const s = core(), t = upgradeTree(s);
  assert.deepEqual(t.columns.map(c => c.name), ['한지 공방', '지소', '큰 지소']);
  assert.deepEqual(t.columns.map(c => c.cards.length), [3, 3, 3]);
  assert.equal(t.columns[0].current, true);
  assert.equal(t.columns[0].raise, null);
  assert.equal(t.columns[1].raise.state, 'locked');
  assert.match(t.columns[1].raise.why, /평판 별 3/);
  assert.equal(card(t, 'storeroom').state, s.families.player.purse >= 1200 ? 'can' : 'short');
  assert.equal(card(t, 'workbench').state, 'locked');
  assert.match(card(t, 'workbench').why, /지소/);
  assert.equal(card(t, 'balTeul2').state, 'locked');
  for (const c of t.columns.flatMap(c => c.cards)) { assert.ok(glyphs[c.icon], c.icon); assert.ok(c.line && c.name && c.costText); }
});

test('owned / can / short and the next line', () => {
  const s = core();
  s.families.player.purse = 1300;
  let t = upgradeTree(s);
  assert.equal(card(t, 'storeroom').state, 'can');
  assert.equal(card(t, 'balTeul').state, 'short');
  assert.match(card(t, 'balTeul').why, /모자랍니다/);
  assert.equal(t.next.id, 'storeroom');
  assert.match(t.next.text, /창고 확장 살 수 있다/);
  command(s, 'master', 'buyUpgrade', {place: 'workshop', id: 'storeroom'});
  t = upgradeTree(s);
  assert.equal(card(t, 'storeroom').state, 'owned');
  assert.equal(s.families.player.purse, 100);
  assert.equal(t.next.id, 'balTeul');
  assert.equal(t.next.text, '발틀 개량까지 14냥');
  s.families.player.purse = 1520;
  assert.equal(upgradeTree(s).next.text, '발틀 개량 살 수 있다');
  s.families.player.purse = 1480;
  assert.equal(upgradeTree(s).next.text, '발틀 개량까지 20푼');
  assert.match(upgradeButton(s).small, /1\/9/);
});

test('tier columns: raise card state and tiers reached', () => {
  const s = core();
  s.renown.star = 3; s.families.player.purse = 500;
  assert.equal(upgradeTree(s).columns[1].raise.state, 'short');
  s.families.player.purse = coreUpgrades.tiers[2].cost + 300;
  assert.equal(upgradeTree(s).columns[1].raise.state, 'can');
  assert.equal(upgradeTree(s).columns[2].raise.state, 'locked');
  assert.ok(command(s, 'master', 'raiseTier', {place: 'workshop'}).ok);
  const t = upgradeTree(s);
  assert.equal(t.columns[1].raise.state, 'done');
  assert.equal(t.columns[1].current, true);
  assert.equal(card(t, 'workbench').state, 'short');
  assert.match(t.columns[2].raise.why, /평판 별 5/);
});
