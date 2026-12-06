// 핵심 모드 평판 별(C-6): 점수 → 별, 판 장수·단골·주문, 해금 4종(큰 주문·증축·장지·수레), 별은 내려가지 않음, 저장, AI 균형.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, loadGame, tick, options, renownView, starOf, unlocked, hiddenItem} from '../simulation.mjs';
import {renown} from '../data/renown.mjs';
import {cards} from '../data/cards.mjs';
import {renownTick, climb} from '../engine/renown.mjs';
import {cardTick, dayStart} from '../engine/cards.mjs';
import {activeScenario, doorstep} from '../world.mjs';

const core = () => fresh(undefined, 'core');
const roundTrip = s => { const text = JSON.stringify(s), back = loadGame(text); assert.ok(back, 'save accepted'); assert.equal(JSON.stringify(back), text); return back; };
const setFame = (s, n) => { s.families.player.fame = n; climb(s); };

test('fresh core starts at star 1 with nothing unlocked; full mode has no renown', () => {
  const s = core();
  assert.deepEqual(s.renown, {star: 1, sold: 0, mark: 0, streak: 0});
  assert.deepEqual(renownView(s), {star: 1, max: 5, fame: 0, next: 2, toNext: 2, from: 0, nextUnlock: 'bigOrder', goal: false, streak: 0, soldToNext: renown.perSale});
  for (const key of ['bigOrder', 'expand', 'cart', 'grand']) assert.equal(unlocked(s, key), false);
  const f = fresh();
  assert.equal(f.renown, undefined);
  assert.equal(renownView(f), null);
});

test('starOf follows the thresholds', () => {
  assert.deepEqual([0, 1, 2, 5, 6, 9, 10, 14, 15, 99].map(starOf), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
});

test('every perSale sheets sold is one fame point; reaching 2 points gives star 2 (big order)', () => {
  const s = core();
  s.counters.sold = renown.perSale * 2 - 1;
  renownTick(s, false);
  assert.equal(s.families.player.fame, 1);
  assert.equal(s.renown.star, 1);
  s.counters.sold += 1;
  renownTick(s, false);
  assert.equal(s.families.player.fame, 2);
  assert.equal(s.renown.star, 2);
  assert.equal(s.renown.sold, renown.perSale * 2);
  assert.ok(s.log.some(e => e.text.includes('평판 별 2개')));
  assert.ok(unlocked(s, 'bigOrder'));
});

test('regulars: selling regular.min sheets on consecutive days adds a point from the second day; a slow day resets', () => {
  const s = core();
  const day = n => { s.counters.sold += n; renownTick(s, true); };
  day(renown.regular.min);
  assert.equal(s.renown.streak, 1);
  const base = s.families.player.fame;
  day(renown.regular.min);
  assert.equal(s.renown.streak, 2);
  assert.equal(s.families.player.fame - base, renown.regular.fame + Math.floor(renown.regular.min / renown.perSale));
  day(renown.regular.min - 1);
  assert.equal(s.renown.streak, 0);
});

test('stars never go down when fame drops (broken order)', () => {
  const s = core();
  setFame(s, 2);
  assert.equal(s.renown.star, 2);
  s.families.player.fame = 0;
  renownTick(s, false);
  assert.equal(s.renown.star, 2);
});

test('big order: after star 2 the order card asks for the big quantity at the same slot', () => {
  const small = core();
  small.time = dayStart(1) + 180;
  cardTick(small, false);
  assert.equal(small.cards.open.qty, 24);
  const s = core();
  setFame(s, 2);
  s.time = dayStart(1) + 180;
  cardTick(s, false);
  assert.equal(s.cards.open.key, 'order');
  assert.equal(s.cards.open.qty, renown.bigOrder.qtys[cards.order.qtys.indexOf(24)]);
  assert.ok(s.cards.open.pay > small.cards.open.pay);
});

test('expand (star 3): a star only grants the right to raise to a small paper house; nothing changes by itself, core never offers paid expansion', () => {
  const s = core();
  const master = s.people.find(p => p.id === 'master');
  Object.assign(master, doorstep('master', 'workshop'), {at: 'workshop'});
  assert.ok(!options(s, 'master').some(o => o.id === 'commission'), 'no paid expansion in core');
  const purse = s.families.player.purse, people = s.people.length;
  setFame(s, 6);
  assert.equal(s.renown.star, 3);
  assert.equal(s.buildings.workshop.level, 1, 'no free expansion any more (E-5)');
  assert.equal(s.people.length, people);
  assert.equal(s.families.player.purse, purse);
  assert.equal(s.renown.helper, undefined);
  assert.ok(options(s, 'master').some(o => o.id === 'raiseTier' && o.target.place === 'workshop'));
  assert.ok(!options(s, 'master').some(o => o.id === 'commission'));
  roundTrip(s);
});

test('jangji (E-5): the thick paper stays hidden until the workshop is level 2, then the product opens; no star lock any more', () => {
  const s = core();
  setFame(s, 10);   // 별 4여도 단 1이면 장지는 없다
  const products = () => options(s, 'master').filter(o => o.id === 'setProduct').map(o => o.target.product);
  assert.ok(hiddenItem(s, 'thickPaper'));
  const jangji1 = options(s, 'master').find(o => o.id === 'setProduct' && o.target.product === 'pasteJangji');
  assert.equal(jangji1?.enabled, false, 'level 2 product shows as not yet');
  assert.ok(products().includes('cookPaste'), 'rice paste is open from the start (E-1)');
  s.buildings.workshop.level = 2;
  assert.ok(!hiddenItem(s, 'thickPaper'));
  const jangji = options(s, 'master').find(o => o.id === 'setProduct' && o.target.product === 'pasteJangji');
  assert.ok(jangji?.enabled);
  assert.equal(hiddenItem(fresh(), 'thickPaper'), false, 'full mode unaffected');
});

test('cart (star 4) and grand (star 5): the porter carries more at star 4; climbing several stars at once grants each in order; goal at star 5', () => {
  const s = core();
  setFame(s, 10);
  assert.equal(s.renown.star, 4);
  assert.deepEqual(s.people.find(p => p.id === 'porter').carry, {...activeScenario.people.find(p => p.id === 'porter').carry, ...renown.cart.carry});
  assert.ok(!renownView(s).goal);
  setFame(s, 15);
  assert.equal(s.renown.star, 5);
  assert.equal(s.buildings.workshop.level, 1);
  assert.ok(renownView(s).goal);
  assert.equal(renownView(s).nextUnlock, null);
  assert.ok(unlocked(s, 'grand'));
  for (const n of [2, 3, 4, 5]) assert.ok(s.log.some(e => e.text.includes('평판 별 ' + n + '개')));
  roundTrip(s);
});

test('save: missing renown in a core save is filled from current fame (no grants); bad or full-mode renown is refused', () => {
  const s = core();
  s.families.player.fame = 7;
  s.counters.sold = 30;
  const old = JSON.parse(JSON.stringify(s));
  delete old.renown;
  const back = loadGame(JSON.stringify(old));
  assert.deepEqual(back.renown, {star: 3, sold: 30, mark: 30, streak: 0});
  const bad = JSON.parse(JSON.stringify(s)); bad.renown.star = 6;
  assert.equal(loadGame(JSON.stringify(bad)), null);
  const ahead = JSON.parse(JSON.stringify(s)); ahead.renown.sold = 31;
  assert.equal(loadGame(JSON.stringify(ahead)), null);
  const extra = JSON.parse(JSON.stringify(s)); extra.renown.x = 1;
  assert.equal(loadGame(JSON.stringify(extra)), null);
  const full = JSON.parse(JSON.stringify(fresh())); full.renown = {star: 1, sold: 0, mark: 0, streak: 0};
  assert.equal(loadGame(JSON.stringify(full)), null);
});

test('balance: the rival hauler rests after a stall sale and its crafter stops at the shelf cap (core only)', () => {
  const s = core();
  for (let i = 0; i < 360 * 3; i++) tick(s, 1);
  const shelf = ['paper', 'thickPaper', 'patternPaper'].reduce((n, item) => n + s.ledger.get('rival:rival:shelf:' + item), 0);
  assert.ok(shelf <= activeScenario.core.aiShelfCap + 4, 'shelf near the cap: ' + shelf);
  assert.ok(s.mandates.rival.sales <= Math.ceil(3 * 360 / activeScenario.core.aiRest), 'sales limited by rest: ' + s.mandates.rival.sales);
  assert.ok(s.mandates.rival.sales > 0);
});
