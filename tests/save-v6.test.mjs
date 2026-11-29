import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, held, loadGame, personView, spots, tick, workshopCommand} from '../simulation.mjs';
import {conservationErrors} from '../engine/ledger.mjs';
import {markets} from '../data/markets.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, r.message); };
const clone = s => JSON.parse(JSON.stringify(s));
function edit(source, fn) {
  const raw = clone(source);
  fn(raw);
  return loadGame(JSON.stringify(raw));
}
function crafting() {
  const s = fresh();
  ok(s, 'apprentice', 'produce');
  tick(s, 2);
  return s;
}

// ---- 구조 검사: 범주마다 거부 사례 -------------------------------------------------
test('a fresh game and a mid-craft game load; version and clock ranges are checked', () => {
  const base = crafting();
  assert.ok(loadGame(JSON.stringify(base)));
  assert.equal(edit(base, r => { r.version = 4; }), null);
  assert.equal(edit(base, r => { r.version = 5; }), null);
  assert.equal(edit(base, r => { r.version = 7; }), null);
  assert.equal(edit(base, r => { delete r.version; }), null);
  assert.equal(edit(base, r => { r.time = -1; }), null);
  assert.equal(edit(base, r => { r.time = 'x'; }), null);
  assert.equal(edit(base, r => { r.timeRemainder = 1 / 64; }), null);
  assert.equal(edit(base, r => { r.speed = 3; }), null);
  for (const speed of [0, 1, 2, 4]) assert.ok(edit(base, r => { r.speed = speed; }));
  assert.equal(loadGame('{'), null);
  assert.equal(loadGame('null'), null);
});

test('wallets, mandates and counters must be non-negative integers', () => {
  const base = fresh();
  assert.equal(edit(base, r => { r.families.player.purse = -1; }), null);
  assert.equal(edit(base, r => { r.families.rival.purse = 1.5; }), null);
  assert.equal(edit(base, r => { r.families.player.premiums.market.paper = -1; }), null);
  assert.equal(edit(base, r => { r.families.nobody = {name: 'x', purse: 1, premiums: {}}; }), null);
  assert.equal(edit(base, r => { r.mandates.workshop.budget = -5; }), null);
  assert.equal(edit(base, r => { r.mandates.workshop.income = -1; }), null);
  assert.equal(edit(base, r => { r.mandates.workshop.wages = 1.5; }), null);
  assert.equal(edit(base, r => { delete r.mandates.workshop.income; }), null);
  assert.equal(edit(base, r => { r.counters.hired = -1; }), null);
  assert.equal(edit(base, r => { r.mandates.workshop.enabled = 'yes'; }), null);
  assert.equal(edit(base, r => { r.mandates.ghost = r.mandates.workshop; }), null);
  assert.equal(edit(base, r => { r.counters.sold = -1; }), null);
  assert.equal(edit(base, r => { delete r.counters.crafted; }), null);
  assert.equal(edit(base, r => { r.properties.plot.owner = 'master'; }), null);
  assert.equal(edit(base, r => { r.log = [{time: 0}]; }), null);
});

test('people must include every scenario person once (any order), with known places', () => {
  const base = fresh();
  assert.ok(edit(base, r => { r.people.reverse(); }));
  assert.equal(edit(base, r => { r.people[1].id = 'stranger'; }), null);
  assert.equal(edit(base, r => { r.people.pop(); }), null);
  assert.equal(edit(base, r => { r.people.push(clone(r.people[0])); }), null);
  assert.equal(edit(base, r => { r.people[3] = clone(r.people[2]); }), null);
  assert.equal(edit(base, r => { r.people[0].family = 'nobody'; }), null);
  assert.equal(edit(base, r => { r.people[1].job.place = 'nowhere'; }), null);
  assert.equal(edit(base, r => { r.people[0].at = 'nowhere'; }), null);
  assert.equal(edit(base, r => { r.people[0].plans = {}; }), null);
});

test('ledger addresses must be canonical, known, and hold positive whole quantities', () => {
  const base = fresh();
  const bad = (key, qty = 1) => edit(base, r => { r.ledger[key] = qty; });
  assert.ok(bad('player:workshop:shelf:paper'));
  assert.equal(bad('player:workshop:shelf'), null);
  assert.equal(bad('player:workshop:shelf:bark:'), null);
  assert.equal(bad('player:workshop:shelf:gold'), null);
  assert.equal(bad('ghost:workshop:shelf:paper'), null);
  assert.equal(bad('player:plot:shelf:paper'), null);
  assert.equal(bad('player:market:shelf:paper'), null);
  assert.equal(bad('player::stranger:paper'), null);
  assert.equal(bad('player:workshop:shelf:paper', -2), null);
  assert.equal(bad('player:workshop:shelf:paper', 0), null);
  assert.equal(bad('player:workshop:shelf:paper', 2.5), null);
  assert.equal(edit(base, r => { r.ledger = []; }), null);
});

test('plans and steps are validated by their kind, and bounds are checked', () => {
  const base = crafting();
  const plan = r => person(r, 'apprentice').plans[0];
  assert.ok(person(base, 'apprentice').plans[0].steps.length > 3);
  assert.equal(edit(base, r => { plan(r).steps[1].kind = 'teleport'; }), null);
  assert.equal(edit(base, r => { plan(r).steps[0].qty = -1; }), null);
  assert.equal(edit(base, r => { plan(r).steps[0].from = 'player:workshop:shelf:gold'; }), null);
  assert.equal(edit(base, r => { plan(r).steps.find(x => x.kind === 'work').seconds = 0; }), null);
  assert.equal(edit(base, r => { plan(r).steps.find(x => x.kind === 'walk').to = 'nowhere'; }), null);
  assert.equal(edit(base, r => { plan(r).steps.find(x => x.kind === 'count').key = 'gold'; }), null);
  assert.equal(edit(base, r => { plan(r).i = 99; }), null);
  assert.equal(edit(base, r => { plan(r).i = -1; }), null);
  assert.equal(edit(base, r => { plan(r).remaining = -1; }), null);
  assert.equal(edit(base, r => { plan(r).remaining = plan(r).duration + 1; }), null);
  assert.equal(edit(base, r => { plan(r).steps = []; }), null);
  assert.equal(edit(base, r => { plan(r).undo.push({kind: 'hold', tag: 't', label: 'l'}); }), null);
  assert.equal(edit(base, r => { delete plan(r).steps; }), null);
});

test('positions must lie on the street and routes must match their targets', () => {
  const base = fresh();
  ok(base, 'master', 'move', 'market');
  assert.ok(loadGame(JSON.stringify(base)));
  assert.equal(edit(base, r => { r.people[0].x = 999; }), null);
  assert.equal(edit(base, r => { r.people[0].z = NaN; }), null);
  assert.equal(edit(base, r => { r.people[0].path.push({x: 999, z: 999}); }), null);
  assert.equal(edit(base, r => { r.people[0].target = 'yangju'; }), null);
  assert.equal(edit(base, r => { r.people[0].heading = null; }), null);
});

test('event state must match its shape', () => {
  const base = fresh();
  assert.equal(edit(base, r => { r.events.yangjuAppointment.queued = 'dance'; }), null);
  assert.equal(edit(base, r => { r.events.yangjuAppointment.extra = 1; }), null);
  assert.equal(edit(base, r => { delete r.events.yangjuAppointment; }), null);
  assert.equal(edit(base, r => { r.events.other = {}; }), null);
  assert.equal(edit(base, r => { r.events.yangjuAppointment.startedAt = 5; }), null);
});

// ---- 저장 왕복 --------------------------------------------------------------------
const states = {
  walking() { const s = fresh(); ok(s, 'master', 'move', 'yangju'); tick(s, 3); return s; },
  crafting,
  waitPaper() {
    const s = fresh();
    ok(s, 'porter', 'haul');
    for (let t = 0; t < 120 && personView(s, 'porter').task !== 'waitPaper'; t += 0.5) tick(s, 0.5);
    assert.equal(personView(s, 'porter').task, 'waitPaper');
    return s;
  },
  delegated() {
    const s = fresh();
    ok(s, 'master', 'move', 'yangju');
    workshopCommand(s, 'fund', 10); workshopCommand(s, 'start');
    tick(s, 45);
    return s;
  },
  rivalDetour() {
    const s = fresh(); tick(s, 3);
    ok(s, 'master', 'startOpportunity'); tick(s, 5);
    assert.equal(person(s, 'rival').plans.length, 2);
    return s;
  },
  queued() {
    const s = fresh();
    ok(s, 'master', 'startOpportunity');
    ok(s, 'master', 'move', 'plot');
    for (let t = 0; t < 120 && person(s, 'master').at !== 'plot'; t += 0.5) tick(s, 0.5);
    ok(s, 'master', 'claimPlot');
    assert.equal(s.events.yangjuAppointment.queued, 'plot');
    return s;
  }
};
for (const [name, build] of Object.entries(states)) {
  test('round trip from the ' + name + ' state is identical and stays identical while running', () => {
    const original = build();
    const text = JSON.stringify(original);
    const loaded = loadGame(text);
    assert.ok(loaded);
    assert.equal(JSON.stringify(loaded), text);
    assert.deepEqual(loaded, original);
    for (let t = 0; t < 60; t += 0.5) {
      tick(original, 0.5); tick(loaded, 0.5);
      if (t === 20) { ok(original, 'master', 'move', 'home'); ok(loaded, 'master', 'move', 'home'); }
      assert.equal(JSON.stringify(loaded), JSON.stringify(original), name + ' at +' + t);
    }
    assert.ok(loadGame(JSON.stringify(original)));
  });
}

// ---- 총량 보존 --------------------------------------------------------------------
test('every tick changes stock only through production, consumption, decay and restock', () => {
  const s = fresh();
  ok(s, 'master', 'move', 'yangju');
  workshopCommand(s, 'fund', 15); workshopCommand(s, 'start');
  const STEP = 1 / 64, marketBark = 'market:market:seller:bark', supply = 'market:market:seller:paper';
  let produced = 0, restocked = 0, refilled = 0, decayed = 0;
  while (s.time < 760) {
    const before = s.ledger.totals(), crafted = s.counters.crafted, oldTime = s.time, day = Math.floor((7 * 60 + Math.floor(oldTime * 4)) / 1440);
    const cottonOnMarket = s.ledger.get('market:market:seller:cotton'), riceOnMarket = s.ledger.get('market:yangju:seller:rice');
    const barkOnMarket = s.ledger.get(marketBark), supplyBefore = s.ledger.get(supply);
    const rival = person(s, 'rival'), tagBefore = personView(s, rival).task;
    tick(s, STEP);
    const made = s.counters.crafted - crafted;
    const expected = {paper: made, bark: -made / 4};
    if (Math.floor(oldTime / 9) < Math.floor(s.time / 9) && supplyBefore > 0) { expected.paper -= 1; decayed++; }
    if (Math.floor((7 * 60 + Math.floor(s.time * 4)) / 1440) !== day) {
      const arriving = Math.min(3, 12 - barkOnMarket);
      expected.bark += Math.max(0, arriving); restocked += Math.max(0, arriving);
      const {cotton, rice} = {cotton: markets.market.cotton, rice: markets.yangju.rice};
      expected.cotton = Math.max(0, Math.min(cotton.restockDaily, cotton.cap - cottonOnMarket)); expected.rice = Math.max(0, Math.min(rice.restockDaily, rice.cap - riceOnMarket));
    }
    if (tagBefore === 'rivalReturn' && personView(s, rival).task === 'rivalWork') { expected.paper += 6; refilled++; }
    produced += made;
    const errors = conservationErrors(before, s.ledger, expected);
    assert.deepEqual(errors, [], 'tick at t=' + s.time);
  }
  // 긴 실행이 네 가지 변화를 모두 겪었는지 확인한다.
  assert.ok(produced >= 8 && decayed > 0 && restocked > 0 && refilled > 0, JSON.stringify({produced, decayed, restocked, refilled}));
  assert.ok(s.mandates.workshop.sales > 0);
});
