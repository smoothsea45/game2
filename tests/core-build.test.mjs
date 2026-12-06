// E-7 빈터·건축(docs/CORE2.md 12-2): core에서만 weaver·gwana 자리가 빈터, buildShop으로 1단을 바로 짓고 장인·짐꾼이 들어온다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh, tick, command, options, loadGame, places, hiddenItem, workshopCommand, openLots, builtLots, buildCost, cheapestBuild} from '../simulation.mjs';
import {lockedProduct} from '../engine/mode.mjs';
import {nextStep, buildHint, mainShop} from '../core-goal.mjs';
import {hireWage} from '../engine/payroll.mjs';

const rich = (s, n = 20000) => { s.families.player.purse = n; return s; };

test('core lots: weaver·gwana are unowned lots with core names; full keeps the old buildings', () => {
  const s = fresh(undefined, 'core');
  assert.deepEqual(openLots(s), ['weaver', 'gwana']);
  assert.equal(s.buildings.weaver.type, 'lot');
  assert.equal(s.buildings.gwana.type, 'lot');
  assert.equal(s.properties.gwana.owner, null);
  assert.equal(places.weaver.name, '종로 빈터');
  assert.equal(places.gwana.name, '운종가 빈터');
  const f = fresh();
  assert.equal(f.buildings.weaver.type, 'clothShop');
  assert.equal(f.buildings.gwana.type, 'office');
  assert.equal(places.weaver.name, '베 짜는 집');
  assert.equal(Object.hasOwn(f.properties, 'gwana'), false);
  assert.equal(options(f, 'master').some(o => o.id === 'buildShop'), false);
});

test('buildShop: lot + tier-1 cost + two wages, crafter and hauler join, place renamed, save round-trips', () => {
  const s = fresh(undefined, 'core');
  const cost = buildCost(s, 'weaver', 'brewery');
  assert.deepEqual(cost, {lot: 3000, build: 5000, wages: 2 * hireWage(s), total: 8000 + 2 * hireWage(s)});
  s.families.player.purse = cost.total - 1;
  const short = command(s, 'master', 'buildShop', {place: 'weaver', type: 'brewery'});
  assert.equal(short.ok, false);
  assert.match(short.message, /모자랍니다/);
  s.families.player.purse = cost.total + 50;
  const people = s.people.length;
  assert.equal(command(s, 'master', 'buildShop', {place: 'weaver', type: 'brewery'}).ok, true);
  assert.equal(s.families.player.purse, 50);
  assert.equal(s.properties.weaver.owner, 'player');
  assert.deepEqual({type: s.buildings.weaver.type, level: s.buildings.weaver.level, product: s.buildings.weaver.product}, {type: 'brewery', level: 1, product: 'brewTakju'});
  assert.ok(s.mandates.weaver);
  assert.equal(s.people.length, people + 2);
  assert.deepEqual(s.people.slice(-2).map(p => p.job), [{place: 'weaver', as: 'crafter'}, {place: 'weaver', as: 'hauler'}]);
  assert.equal(places.weaver.name, '종로 주막');
  assert.deepEqual(builtLots(s), ['weaver']);
  assert.deepEqual(openLots(s), ['gwana']);
  // 다시 지을 수 없다 · 나무 없는 업종은 못 짓는다
  rich(s);
  assert.equal(command(s, 'master', 'buildShop', {place: 'weaver', type: 'paperShop'}).ok, false);
  assert.equal(command(s, 'master', 'buildShop', {place: 'gwana', type: 'stall'}).ok, false);
  const text = JSON.stringify(s);
  fresh(undefined, 'core');
  assert.equal(places.weaver.name, '종로 빈터');
  const t = loadGame(text);
  assert.ok(t);
  assert.equal(places.weaver.name, '종로 주막');
  assert.equal(t.buildings.weaver.type, 'brewery');
});

test('a built shop runs on its own: mandate, crews, upgrades keyed by its place; no lot rent in core', () => {
  const s = rich(fresh(undefined, 'core'), 30000);
  command(s, 'master', 'buildShop', {place: 'gwana', type: 'paperShop'});
  assert.equal(workshopCommand(s, 'start', undefined, 'gwana').ok, true);
  workshopCommand(s, 'fund', 2000, 'gwana');
  const purse = s.families.player.purse;
  const made = () => s.ledger.entries({}).filter(e => e.place === 'gwana' || e.origin === 'gwana').reduce((n, e) => n + (e.item === 'paper' ? e.quantity : 0), 0);
  for (let i = 0; i < 900; i++) tick(s, 1);
  assert.ok(made() + s.mandates.gwana.sales > 0, 'gwana made or sold paper');
  assert.ok(s.families.player.purse <= purse + s.mandates.gwana.income, 'no rent income');
  assert.equal(command(s, 'master', 'buyUpgrade', {place: 'gwana', id: 'storeroom'}).ok, true);
  assert.deepEqual(s.upgrades.gwana, ['storeroom']);
  assert.equal((s.upgrades.workshop ?? []).length, 0);
});

test('market visibility follows player shops: a new brewery shows its goods, tier items wait for its tier', () => {
  const s = rich(fresh(undefined, 'core'));
  assert.equal(hiddenItem(s, 'nuruk') && !s.npc.seen.includes('nuruk'), true);
  command(s, 'master', 'buildShop', {place: 'weaver', type: 'brewery'});
  assert.equal(hiddenItem(s, 'liquor'), false);
  assert.equal(hiddenItem(s, 'nuruk'), false);
  assert.equal(hiddenItem(s, 'clearWine'), true);   // 술도가(2단) 물품
  s.buildings.weaver.level = 2;
  assert.equal(hiddenItem(s, 'clearWine'), false);
  assert.equal(hiddenItem(s, 'thickPaper'), true);  // 한지 공방은 여전히 1단
  assert.equal(lockedProduct(s, 'distillSoju', 'weaver'), true);
  assert.equal(lockedProduct(s, 'pressPattern'), true);
});

test('build hint: once the purse reaches the cheapest build, the goal points at that lot; trader then follows the new shop', () => {
  const s = fresh(undefined, 'core');
  assert.equal(buildHint(s), null);
  const c = cheapestBuild(s);
  assert.equal(c.place, 'gwana');
  s.families.player.purse = c.total;
  assert.deepEqual({act: buildHint(s).act, place: buildHint(s).place}, {act: 'build', place: 'gwana'});
  assert.match(buildHint(s).text, /두 번째 사업/);

  const t = fresh(undefined, 'core', {origin: 'trader'});
  assert.equal(mainShop(t), null);
  assert.equal(buildHint(t), null);   // 시작 돈 80냥 < 가장 싼 짓기(빈터 25냥 + 50냥 + 일급) → 되팔기로 벌어야 한다
  t.families.player.purse = cheapestBuild(t).total;
  assert.match(buildHint(t).text, /첫 공방/);
  assert.equal(command(t, 'master', 'buildShop', {place: 'gwana', type: 'paperShop'}).ok, true);
  assert.equal(mainShop(t), 'gwana');
  assert.equal(buildHint(t), null);
  const step = nextStep(t);
  assert.ok(step.place === 'gwana' || step.place === 'market', step.text);
});

test('build sheet view: trade tabs, tier 1 buildable when affordable, tiers 2·3 grey; null for a built or non-lot place', async () => {
  const {buildSheet} = await import('../build-view.mjs');
  const s = fresh(undefined, 'core');
  const v = buildSheet(s, 'weaver', 'riceCake');
  assert.deepEqual(v.tabs.map(t => t.name), ['지물', '양조', '떡']);
  assert.equal(v.tabs.find(t => t.current).type, 'riceCake');
  assert.deepEqual(v.cards.map(c => c.state), ['short', 'grey', 'grey']);
  assert.deepEqual(v.cards.map(c => c.name), ['떡집', '큰 떡집', '떡전']);
  assert.ok(v.cards[0].made.includes('시루떡'));
  assert.equal(v.same, null, 'artisan has no rice-cake shop');
  assert.match(buildSheet(s, 'weaver', 'paperShop').same, /같은 업종/, 'E-8: same trade warns that prices fall');
  rich(s);
  assert.equal(buildSheet(s, 'weaver', 'riceCake').cards[0].state, 'can');
  assert.equal(buildSheet(s, 'workshop'), null);
  command(s, 'master', 'buildShop', {place: 'weaver', type: 'riceCake'});
  assert.equal(buildSheet(s, 'weaver'), null);
});

test('star unlock cards name the main shop tiers (tavern: 술도가), trader before a shop gets generic words', async () => {
  const {unlockCard} = await import('../renown-view.mjs');
  const t = fresh(undefined, 'core', {origin: 'tavern'});
  assert.match(unlockCard(t, 3).title, /술도가 자격/);
  assert.match(unlockCard(t, 3).body, /주막을 술도가로/);
  assert.match(unlockCard(t, 5).body, /소줏고리를/);
  const r = fresh(undefined, 'core', {origin: 'trader'});
  assert.ok(!unlockCard(r, 3).body.includes('{'));
  rich(r);
  command(r, 'master', 'buildShop', {place: 'gwana', type: 'paperShop'});
  assert.match(unlockCard(r, 3).body, /한지 공방을 지소로/);
});
