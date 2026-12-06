// 핵심 모드 개선 나무·3단 증축(E-5): 구매 조건, 효과 곱, 단 올리기, 능화지 잠금, 저장 검증.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, loadGame, options, command, hiddenItem} from '../simulation.mjs';
import {coreUpgrades} from '../data/core-upgrades.mjs';
import {crewRate, crewNeedOf} from '../engine/crew.mjs';
import {counterCap, visitsPerDay, wantedList} from '../engine/counter.mjs';
import {upgradeEffect, lotAt} from '../engine/upgrades.mjs';
import {hireWage} from '../engine/payroll.mjs';
import {operationOf} from '../engine/buildings.mjs';
import {lockedProduct} from '../engine/mode.mjs';

const core = () => fresh(undefined, 'core');
const rich = s => { s.families.player.purse = 1000000; return s; };
const buy = (s, id, place = 'workshop') => command(s, 'master', 'buyUpgrade', {place, id});
const roundTrip = s => { const text = JSON.stringify(s), back = loadGame(text); assert.ok(back, 'save accepted'); assert.equal(JSON.stringify(back), text); return back; };
const worker = s => s.people.find(p => p.family === 'player' && p.job?.as === 'crafter');

test('fresh: core has an empty upgrade map, full has none; no upgrade options in full', () => {
  assert.deepEqual(core().upgrades, {});
  const f = fresh();
  assert.equal(f.upgrades, undefined);
  assert.ok(!options(f, 'master').some(o => ['buyUpgrade', 'raiseTier'].includes(o.id)));
  assert.equal(command(f, 'master', 'buyUpgrade', {place: 'workshop', id: 'balTeul'}).ok, false);
});

test('buy: money, tier and "after" conditions with Korean reasons; the wallet pays the price', () => {
  const s = core();
  const opt = id => options(s, 'master').find(o => o.id === 'buyUpgrade' && o.target.id === id);
  assert.equal(opt('balTeul').enabled, s.families.player.purse >= 1500);
  s.families.player.purse = 1400;
  assert.equal(buy(s, 'balTeul').ok, false);
  assert.match(buy(s, 'balTeul').message, /모자랍니다/);
  rich(s);
  assert.match(buy(s, 'workbench').message, /지소.*되어야/);
  assert.match(buy(s, 'bigCounter').message, /큰 지소/);
  s.buildings.workshop.level = 2;
  assert.match(buy(s, 'balTeul2').message, /발틀 개량.*먼저 사야/);
  const before = s.families.player.purse;
  assert.ok(buy(s, 'balTeul').ok);
  assert.equal(s.families.player.purse, before - coreUpgrades.upgrades.balTeul.cost);
  assert.deepEqual(s.upgrades, {workshop: ['balTeul']});
  assert.equal(buy(s, 'balTeul').ok, false, 'already owned');
  assert.ok(!opt('balTeul'), 'owned upgrades leave the option list');
  assert.ok(buy(s, 'balTeul2').ok);
  assert.ok(s.log.some(l => l.text.includes('발틀 개량')));
  assert.equal(buy(s, 'nonsense').ok, false);
  assert.equal(buy(s, 'balTeul', 'rival').ok, false, 'not the rival shop');
});

test('effects: rate and need multiply, lot takes the max, cap adds, visits multiply', () => {
  const s = rich(core()), crafter = worker(s), recipe = operationOf(s, 'workshop').recipe;
  s.buildings.workshop.level = 3;
  const rate0 = crewRate(s, crafter, 'workshop'), need0 = crewNeedOf(recipe, s, 'workshop'), cap0 = counterCap(s, 'workshop'), v0 = visitsPerDay('workshop', s);
  assert.equal(crewNeedOf(recipe), need0, 'no shop given = base need');
  for (const id of ['balTeul', 'balTeul2', 'workbench', 'workbench2', 'storeroom', 'storeroom2', 'counterStall', 'bigCounter']) assert.ok(buy(s, id).ok, id);
  assert.ok(Math.abs(crewRate(s, crafter, 'workshop') / rate0 - 1.25 * 1.2) < 1e-9);
  assert.ok(Math.abs(crewNeedOf(recipe, s, 'workshop') / need0 - 0.64) < 1e-9);
  assert.equal(counterCap(s, 'workshop'), cap0 + 6 + 12);
  assert.ok(Math.abs(visitsPerDay('workshop', s) / v0 - 2.25) < 1e-9);
  assert.equal(upgradeEffect(s, 'workshop').lot, 3);
  assert.equal(lotAt(s, 'workshop', 3), 9);
  assert.equal(lotAt(s, 'rival', 3), 3, 'the rival shop gets nothing');
  assert.equal(crewRate(s, crafter, 'rival'), crewRate(s, crafter, 'rival'));
  assert.equal(upgradeEffect(s, 'rival').rate, 1);
  assert.equal(upgradeEffect(fresh(), 'workshop').rate, 1);
});

test('stored crew need follows the workbench from the next batch', () => {
  const s = rich(core());
  s.buildings.workshop.level = 2;
  assert.ok(buy(s, 'workbench').ok);
  assert.equal(crewNeedOf(operationOf(s, 'workshop').recipe, s, 'workshop'), crewNeedOf(operationOf(s, 'workshop').recipe) * 0.8);
});

test('raiseTier: needs the star and money + a day wage; pays, adds a crafter on the spot, opens the new product', () => {
  const s = core(), head = s.people.find(p => p.id === 'master');
  const tier = () => options(s, 'master').find(o => o.id === 'raiseTier');
  assert.match(tier().detail, /평판 별 3/);
  assert.equal(command(s, 'master', 'raiseTier', {place: 'workshop'}).ok, false);
  s.renown.star = 3;
  s.families.player.purse = coreUpgrades.tiers[2].cost + hireWage(s) - 1;
  assert.match(command(s, 'master', 'raiseTier', {place: 'workshop'}).message, /모자랍니다/);
  s.families.player.purse = coreUpgrades.tiers[2].cost + hireWage(s);
  const people = s.people.length;
  const r = command(s, 'master', 'raiseTier', {place: 'workshop'});
  assert.ok(r.ok, r.message);
  assert.equal(s.buildings.workshop.level, 2);
  assert.equal(s.families.player.purse, 0);
  assert.equal(s.people.length, people + 1);
  const w = s.people[s.people.length - 1];
  assert.deepEqual(w.job, {place: 'workshop', as: 'crafter'});
  assert.equal(w.at, 'workshop');
  assert.ok(s.log.some(l => l.text.includes('지소') && l.text.includes('장지')));
  assert.ok(options(s, 'master').find(o => o.id === 'setProduct' && o.target.product === 'pasteJangji').enabled);
  assert.ok(!hiddenItem(s, 'thickPaper'));
  // 단 3: 별 5
  s.renown.star = 4;
  s.families.player.purse = 100000;
  assert.match(command(s, 'master', 'raiseTier', {place: 'workshop'}).message, /평판 별 5/);
  s.renown.star = 5;
  assert.ok(command(s, 'master', 'raiseTier', {place: 'workshop'}).ok);
  assert.equal(s.buildings.workshop.level, 3);
  assert.equal(options(s, 'master').some(o => o.id === 'raiseTier'), false, 'top tier has no raise option');
  assert.equal(command(s, 'master', 'raiseTier', {place: 'workshop'}).ok, false);
  assert.equal(command(s, 'master', 'raiseTier', {place: 'rival'}).ok, false);
  assert.ok(head);
  roundTrip(s);
});

test('pattern board: the pattern-paper product and its customers wait for the board; the item waits for tier 3', () => {
  const s = rich(core());
  s.buildings.workshop.level = 3;
  assert.ok(lockedProduct(s, 'pressPattern'));
  assert.equal(options(s, 'master').find(o => o.id === 'setProduct' && o.target.product === 'pressPattern'), undefined, 'hidden until the board');
  assert.equal(command(s, 'master', 'setProduct', {place: 'workshop', product: 'pressPattern'}).ok, false);
  assert.ok(!wantedList('paperShop', 3, 'market', s, 'workshop').includes('patternPaper'));
  assert.ok(buy(s, 'patternBoard').ok);
  assert.ok(!lockedProduct(s, 'pressPattern'));
  assert.ok(command(s, 'master', 'setProduct', {place: 'workshop', product: 'pressPattern'}).ok);
  assert.equal(operationOf(s, 'workshop').recipe, 'pressPattern');
  assert.ok(wantedList('paperShop', 3, 'market', s, 'workshop').includes('patternPaper'));
  assert.ok(s.log.some(l => l.text.includes('능화지')));
  const s2 = core();
  assert.ok(hiddenItem(s2, 'patternPaper'));
  s2.buildings.workshop.level = 3;
  assert.ok(!hiddenItem(s2, 'patternPaper'));
});

test('save: round trip; missing upgrades are filled; full with upgrades, unknown ids, duplicates, tier and order violations are refused', () => {
  const s = rich(core());
  s.buildings.workshop.level = 2;
  for (const id of ['balTeul', 'workbench', 'balTeul2']) buy(s, id);
  roundTrip(s);
  const old = JSON.parse(JSON.stringify(core()));
  delete old.upgrades;
  assert.deepEqual(loadGame(JSON.stringify(old)).upgrades, {});
  const edit = fn => { const o = JSON.parse(JSON.stringify(s)); fn(o); return loadGame(JSON.stringify(o)); };
  assert.equal(edit(o => { o.upgrades.workshop = ['nonsense']; }), null);
  assert.equal(edit(o => { o.upgrades.workshop = ['balTeul', 'balTeul']; }), null);
  assert.equal(edit(o => { o.upgrades.workshop = ['balTeul2', 'balTeul']; }), null, 'after must come first');
  assert.equal(edit(o => { o.upgrades.workshop = ['patternBoard']; }), null, 'tier 3 item on a tier 2 shop');
  assert.equal(edit(o => { o.upgrades = {market: ['balTeul']}; }), null, 'not a shop');
  assert.equal(edit(o => { o.upgrades = []; }), null);
  const full = JSON.parse(JSON.stringify(fresh())); full.upgrades = {};
  assert.equal(loadGame(JSON.stringify(full)), null);
});
