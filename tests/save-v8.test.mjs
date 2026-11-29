import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, held, loadGame, personView, spots, tick, workshopCommand} from '../simulation.mjs';
import {conservedTick} from './support/conserved.mjs';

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
  assert.equal(edit(base, r => { r.version = 6; }), null);
  assert.equal(edit(base, r => { r.version = 8; }), null);
  assert.equal(edit(base, r => { delete r.version; }), null);
  assert.equal(edit(base, r => { r.time = -1; }), null);
  assert.equal(edit(base, r => { r.time = 'x'; }), null);
  assert.equal(edit(base, r => { r.timeRemainder = 1 / 64; }), null);
  assert.equal(edit(base, r => { r.speed = 3; }), null);
  for (const speed of [0, 1, 2, 4]) assert.ok(edit(base, r => { r.speed = speed; }));
  assert.equal(loadGame('{'), null);
  assert.equal(loadGame('null'), null);
});

test('v7 frame: empty routes and counter keys sold crafted delivered contractDay hired routes', () => {
  const base = fresh();
  assert.equal(base.version, 7);
  assert.deepEqual(base.routes, {});
  assert.deepEqual(Object.keys(base.counters).sort(), ['contractDay', 'crafted', 'delivered', 'hired', 'routes', 'sold']);
  assert.ok(loadGame(JSON.stringify(base)));
  assert.equal(edit(base, r => { delete r.routes; }), null);
  assert.equal(edit(base, r => { r.routes = {'route-0': {}}; }), null);       // 2-1은 빈 객체만
  assert.equal(edit(base, r => { r.routes = []; }), null);
  assert.equal(edit(base, r => { r.counters.routes = 1; }), null);
  assert.equal(edit(base, r => { delete r.counters.routes; }), null);
  assert.equal(edit(base, r => { r.counters.rivalSales = 0; }), null);
});

test('a version 6 save is not read', () => {
  const old = clone(fresh());
  old.version = 6;
  delete old.routes;
  delete old.counters.routes;
  old.counters.rivalSales = 0;
  assert.equal(loadGame(JSON.stringify(old)), null);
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

// ---- AI 가문 goal · 재매물 asking · AI 고용 인물 (2-3) -------------------------------------
const untilGoal = family => {
  const s = fresh();
  while (s.time < 700 && !s.families[family].goal) tick(s, 0.5);
  assert.ok(s.families[family].goal, family + ' has a goal');
  return s;
};
test('families.goal: AI families only, null or a registered action at a known place', () => {
  const base = fresh();
  assert.equal(base.families.rival.goal, null);
  assert.equal(base.families.choe.goal, null);
  assert.equal(Object.hasOwn(base.families.player, 'goal'), false);
  assert.ok(loadGame(JSON.stringify(base)));
  assert.equal(edit(base, r => { delete r.families.rival.goal; }), null);
  assert.equal(edit(base, r => { r.families.player.goal = null; }), null);       // 플레이어 가문엔 키가 없다
  const g = untilGoal('rival');
  assert.deepEqual(g.families.rival.goal, {action: 'buyCart', target: null, at: 'market'});
  assert.ok(loadGame(JSON.stringify(g)));
  assert.equal(JSON.stringify(loadGame(JSON.stringify(g))), JSON.stringify(g));
  const bad = fn => assert.equal(edit(g, r => fn(r.families.rival)), null);
  bad(f => { f.goal.action = 'nope'; });
  bad(f => { f.goal.at = 'nowhere'; });
  bad(f => { f.goal.at = null; });
  bad(f => { f.goal.extra = 1; });
  bad(f => { delete f.goal.at; });
  bad(f => { f.goal = 'buyCart'; });
  bad(f => { f.goal.target = {place: 'rival', as: 'crafter'}; });                // 고용 아닌 행동은 target null
  assert.ok(edit(g, r => { r.families.rival.goal = {action: 'hire', target: {place: 'rival', as: 'crafter'}, at: 'market'}; }));
  assert.ok(edit(g, r => { r.families.rival.goal = {action: 'hire', target: {route: 'route-0'}, at: 'market'}; }));
  assert.ok(edit(g, r => { r.families.rival.goal = {action: 'hire', target: null, at: 'market'}; }));
  assert.ok(edit(g, r => { r.families.rival.goal = {action: 'buyBuilding', target: null, at: 'weaver'}; }));
  assert.equal(edit(g, r => { r.families.rival.goal = {action: 'hire', target: {route: ''}, at: 'market'}; }), null);
  assert.equal(edit(g, r => { r.families.rival.goal = {action: 'hire', target: {place: 'nowhere', as: 'crafter'}, at: 'market'}; }), null);
  assert.equal(edit(g, r => { r.families.rival.goal = {action: 'hire', target: {place: 'rival'}, at: 'market'}; }), null);
});

test('properties.asking: null or a positive whole number on an unowned deed only', () => {
  const base = fresh();
  assert.equal(base.properties.plot.asking, null);
  assert.ok(loadGame(JSON.stringify(base)));
  assert.ok(edit(base, r => { r.properties.plot.asking = 12; }));
  assert.ok(edit(base, r => { r.properties.weaver.asking = 80; }));
  for (const v of [0, -1, 1.5, '12', undefined]) assert.equal(edit(base, r => { r.properties.plot.asking = v; }), null, String(v));
  assert.equal(edit(base, r => { delete r.properties.plot.asking; }), null);
  assert.equal(edit(base, r => { r.properties.home.asking = 5; }), null);         // 주인이 있으면 값이 없어야 한다
});

test('a family other than the player may hold hired people; the family must exist', () => {
  const s = fresh();
  while (s.time < 1000) tick(s, 1);
  const hire = s.people.find(p => p.id === 'hire-0');
  assert.equal(hire.family, 'rival');
  assert.ok(loadGame(JSON.stringify(s)));
  assert.equal(edit(s, r => { r.people.find(p => p.id === 'hire-0').family = 'nobody'; }), null);
  assert.equal(edit(s, r => { r.people.find(p => p.id === 'hire-0').family = 'player'; }), null);   // 노선 driver와 가문이 어긋남
  assert.ok(edit(s, r => {                                                                           // 같은 가문이면 짝이 맞는다
    const p = r.people.find(q => q.id === 'hire-0');
    p.family = 'choe'; r.routes['route-0'].family = 'choe';
    for (const k of Object.keys(r.ledger)) if (k.startsWith('rival::hire-0:')) { r.ledger[k.replace('rival::', 'choe::')] = r.ledger[k]; delete r.ledger[k]; }
  }));
});

// ---- 저장 왕복 --------------------------------------------------------------------
const states = {
  aiGoal() { return untilGoal('rival'); },
  aiWorking() { const s = fresh(); while (s.time < 1100) tick(s, 1); return s; },
  relisted() {
    const s = fresh();
    ok(s, 'master', 'startOpportunity');
    while (s.time < 256) { s.families.rival.purse = 0; tick(s, 0.5); }
    assert.equal(s.properties.plot.asking, 12);
    return s;
  },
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
    assert.deepEqual(person(s, 'rival').plans.map(plan => plan.action), ['rivalPlotDetour']);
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
test('every tick changes stock only through production, demand consumption and restock', () => {
  const s = fresh();
  ok(s, 'master', 'move', 'yangju');
  workshopCommand(s, 'fund', 15); workshopCommand(s, 'start');
  let produced = 0, demanded = 0, restocked = 0;
  while (s.time < 760) {
    const r = conservedTick(s);
    produced += r.made; demanded += r.demanded; restocked += r.restocked;
  }
  // 긴 실행이 세 가지 변화를 모두 겪었는지 확인한다(박 가문 제작도 포함해 센다).
  assert.ok(produced >= 8 && demanded > 0 && restocked > 0, JSON.stringify({produced, demanded, restocked}));
  assert.ok(s.mandates.workshop.sales > 0 && s.mandates.rival.sales > 0);
});
