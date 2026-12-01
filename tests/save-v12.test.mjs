import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, held, loadGame, personView, spots, tick, workshopCommand} from '../simulation.mjs';
import {conservedTick} from './support/conserved.mjs';
import {doorstep} from '../world.mjs';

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
  assert.equal(edit(base, r => { r.version = 7; }), null);
  assert.equal(edit(base, r => { r.version = 8; }), null);       // v8 문서는 읽지 않는다(몸 상태 필드가 없다)
  assert.equal(edit(base, r => { r.version = 9; }), null);        // v9 문서는 읽지 않는다(관계 필드가 없다)
  assert.equal(edit(base, r => { r.version = 11; }), null);       // v11 문서는 읽지 않는다(신분·관직 필드가 없다)
  assert.equal(edit(base, r => { r.version = 12; }), null);       // v12 문서는 읽지 않는다(사건 필드가 없다)
  assert.equal(edit(base, r => { delete r.version; }), null);
  assert.equal(edit(base, r => { r.time = -1; }), null);
  assert.equal(edit(base, r => { r.time = 'x'; }), null);
  assert.equal(edit(base, r => { r.timeRemainder = 1 / 64; }), null);
  assert.equal(edit(base, r => { r.speed = 3; }), null);
  for (const speed of [0, 1, 2, 4]) assert.ok(edit(base, r => { r.speed = speed; }));
  assert.equal(loadGame('{'), null);
  assert.equal(loadGame('null'), null);
});

test('v14 frame: free carts and empty relations, counter keys sold crafted delivered contractDay hired routes kin residents rumors requests appointments cases trials', () => {
  const base = fresh();
  assert.equal(base.version, 14);
  assert.deepEqual(Object.keys(base.routes), ['route-0', 'route-1', 'route-2', 'route-3', 'route-4']);
  assert.deepEqual(Object.keys(base.counters).sort(), ['appointments', 'burned', 'cases', 'contractDay', 'crafted', 'delivered', 'hired', 'incidents', 'kin', 'requests', 'residents', 'routes', 'rumors', 'sold', 'trials']);
  assert.ok(loadGame(JSON.stringify(base)));
  assert.equal(edit(base, r => { delete r.routes; }), null);
  assert.equal(edit(base, r => { r.routes = {'route-0': {}}; }), null);       // 키가 모자라거나 모양이 틀림
  assert.equal(edit(base, r => { r.routes = []; }), null);
  assert.equal(edit(base, r => { r.counters.routes = 4; }), null);       // 키가 카운터보다 많다. (카운터가 더 큰 쪽은 7-3 건물 매각이 노선을 지워 번호가 비므로 읽는다)
  assert.ok(edit(base, r => { r.counters.routes = 6; }));
  assert.equal(edit(base, r => { delete r.counters.routes; }), null);
  assert.equal(edit(base, r => { r.counters.rivalSales = 0; }), null);
});

test('a version 7 save is not read', () => {
  const old = clone(fresh());
  old.version = 7;
  for (const k of ['year', 'settings', 'rng', 'residents']) delete old[k];
  delete old.counters.kin; delete old.counters.residents;
  for (const f of Object.values(old.families)) for (const k of ['home', 'heir', 'lineage', 'succession', 'extinct']) delete f[k];
  for (const p of old.people) { delete p.abilities; delete p.kin; }
  assert.equal(loadGame(JSON.stringify(old)), null);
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
  assert.ok(g.families.rival.goal);
  g.families.rival.goal = {action: 'buyCart', target: null, at: 'market'};
  assert.ok(loadGame(JSON.stringify(g)));
  assert.equal(JSON.stringify(loadGame(JSON.stringify(g))), JSON.stringify(g));
  const bad = fn => assert.equal(edit(g, r => fn(r.families.rival)), null);
  bad(f => { f.goal.action = 'nope'; });
  bad(f => { f.goal.at = 'nowhere'; });
  bad(f => { f.goal.at = null; });
  bad(f => { f.goal.extra = 1; });
  bad(f => { delete f.goal.at; });
  bad(f => { f.goal = 'hire'; });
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
  while (s.time < 1000 && !s.people.some(p => p.id === 'hire-0')) tick(s, 1);   // 막 고용된 수레꾼(아직 노선 물품 전)
  const hire = s.people.find(p => p.id === 'hire-0');
  assert.equal(hire.family, 'rival');
  assert.ok(loadGame(JSON.stringify(s)));
  assert.equal(edit(s, r => { r.people.find(p => p.id === 'hire-0').family = 'nobody'; }), null);
  assert.equal(edit(s, r => { r.people.find(p => p.id === 'hire-0').family = 'player'; }), null);   // 노선 driver와 가문이 어긋남
  assert.ok(edit(s, r => {                                                                           // 같은 가문이면 짝이 맞는다
    const p = r.people.find(q => q.id === 'hire-0');
    p.family = 'choe'; Object.assign(r.routes['route-2'], {family: 'choe', base: 'tavern'});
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

// ---- v8: 시간·난수·능력·가족·가문·혼처 후보 (3-1) ---------------------------------------
const kinAdd = (r, id, over = {}, k = {}) => {
  const base = clone(r.people.find(p => p.id === 'porter'));
  delete base.job; delete base.carry; delete base.doorOffset;
  r.counters.kin = Math.max(r.counters.kin, Number(id.slice(4)) + 1);
  r.people.push(Object.assign(base, doorstep(id, base.at), {id, name: '다온', role: '가족', ...over,
    kin: {born: 1580, sex: 'f', lifespan: 60, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: (k?.born ?? 1580) > 1584 ? 'wait' : 'in', ...k}}));
};

test('year, settings and rng are checked', () => {
  const base = fresh();
  assert.equal(base.year, 1600);
  assert.deepEqual(base.settings, {yearsPerDay: 4});
  assert.ok(Number.isInteger(base.rng) && base.rng >= 0 && base.rng <= 0xFFFFFFFF);
  for (const y of [1, 2, 4]) assert.ok(edit(base, r => { r.settings.yearsPerDay = y; }));
  for (const y of [0, 3, 8, '4', 1.5]) assert.equal(edit(base, r => { r.settings.yearsPerDay = y; }), null, String(y));
  assert.equal(edit(base, r => { r.settings.extra = 1; }), null);
  assert.equal(edit(base, r => { delete r.settings; }), null);
  assert.equal(edit(base, r => { r.year = 1600.5; }), null);
  assert.equal(edit(base, r => { r.year = '1600'; }), null);
  assert.equal(edit(base, r => { delete r.year; }), null);
  for (const v of [-1, 2 ** 32, 1.5, '5', null]) assert.equal(edit(base, r => { r.rng = v; }), null, String(v));
  assert.ok(edit(base, r => { r.rng = 0; }));
  assert.ok(edit(base, r => { r.rng = 2 ** 32 - 1; }));
});

const ab = (over = {}) => ({craft: 3, trade: 3, vigor: 3, stamina: 3, charm: 3, insight: 3, letters: 3, martial: 3, ...over});
test('abilities: exactly eight whole numbers from 1 to 10, on every person', () => {
  const base = fresh();
  assert.ok(edit(base, r => { r.people[1].abilities = ab({craft: 10, trade: 1, martial: 7}); }));
  const short = ab(); delete short.martial;
  for (const bad of [ab({craft: 0}), ab({craft: 11}), ab({craft: 2.5}), short, {...ab(), luck: 3}, ab({craft: '3'}), {craft: 3, trade: 3, vigor: 3, charm: 3}, null, []]) {
    assert.equal(edit(base, r => { r.people[1].abilities = bad; }), null, JSON.stringify(bad));
  }
  assert.equal(edit(base, r => { delete r.people[2].abilities; }), null);
  assert.equal(edit(base, r => { r.people[0].abilities.charm = 11; }), null);
});

test('traits and growth: known unique traits (at most two), {xp, work} with xp whole and 0 <= work < 30; only family earns', () => {
  const base = fresh();
  assert.deepEqual(person(base, 'master').traits, ['sturdy']);
  assert.deepEqual(person(base, 'master').growth, {xp: 6, work: 0});
  assert.deepEqual(person(base, 'porter').growth, {xp: 0, work: 0});
  assert.ok(edit(base, r => { person(r, 'master').traits = ['deft', 'bright']; person(r, 'master').growth = {xp: 12, work: 29.5}; }));
  for (const bad of [['sturdy', 'sturdy'], ['deft', 'swift', 'bright'], ['nope'], 'sturdy', null, [1]]) assert.equal(edit(base, r => { person(r, 'master').traits = bad; }), null, JSON.stringify(bad));
  for (const bad of [{xp: -1, work: 0}, {xp: 1.5, work: 0}, {xp: 0, work: -1}, {xp: 0, work: 30}, {xp: 0, work: NaN}, {xp: 0}, {xp: 0, work: 0, x: 1}, null, [], {xp: '1', work: 0}]) {
    assert.equal(edit(base, r => { person(r, 'master').growth = bad; }), null, JSON.stringify(bad));
  }
  assert.equal(edit(base, r => { delete person(r, 'master').traits; }), null);
  assert.equal(edit(base, r => { delete person(r, 'master').growth; }), null);
  assert.equal(edit(base, r => { person(r, 'porter').traits = ['deft']; }), null);
  assert.equal(edit(base, r => { person(r, 'porter').growth = {xp: 1, work: 0}; }), null);
  const s = fresh();
  person(s, 'master').growth = {xp: 3, work: 12.5}; person(s, 'master').traits = ['swift'];
  assert.deepEqual(person(JSON.parse(JSON.stringify(loadGame(JSON.stringify(s)))), 'master').growth, {xp: 3, work: 12.5});
});

test('scenario heads carry kin; a hired worker does not; kin fields are checked', () => {
  const base = fresh();
  assert.deepEqual(person(base, 'master').kin, {born: 1580, sex: 'm', lifespan: 60, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: 'artisan', natural: null, court: null, from: null, seat: 'in'});
  assert.deepEqual(person(base, 'master').abilities, ab({charm: 4}));
  assert.equal(person(base, 'rival').kin.born, 1566);
  assert.equal(person(base, 'choe').kin.lifespan, 64);
  assert.equal(person(base, 'porter').kin, undefined);
  assert.equal(edit(base, r => { person(r, 'porter').kin = clone(person(r, 'master').kin); }), null);
  assert.equal(edit(base, r => { delete person(r, 'master').kin; }), null);
  const bad = fn => assert.equal(edit(base, r => fn(person(r, 'master').kin)), null);
  bad(k => { k.sex = 'x'; });
  bad(k => { k.born = 1580.5; });
  bad(k => { k.lifespan = 0; });
  bad(k => { k.spouse = 5; });
  bad(k => { k.parents = ['하나']; });
  bad(k => { k.expecting = 'no'; });
  bad(k => { k.triedDay = -1; });
  bad(k => { k.school = 1; });
  bad(k => { k.calling = 'farm'; });
  bad(k => { k.natural = 'farm'; });
  bad(k => { k.extra = 1; });
  bad(k => { delete k.calling; });
  bad(k => { delete k.natural; });
  assert.ok(edit(base, r => { person(r, 'master').kin.calling = 'victualer'; }));
  assert.ok(edit(base, r => { person(r, 'master').kin.natural = 'rogue'; }));
  assert.ok(edit(base, r => { person(r, 'master').kin.calling = 'scholar'; }));   // 7-1: 네 계열 모두 업종이 있어 도제 계열이 될 수 있다
});

test('kin people: id is kin-N below the kin counter, no wage, head may be boolean', () => {
  const base = fresh();
  assert.ok(edit(base, r => kinAdd(r, 'kin-0')));
  assert.ok(edit(base, r => kinAdd(r, 'kin-3')));                                  // 순번이 비어도 N < counters.kin
  assert.equal(edit(base, r => { kinAdd(r, 'kin-0'); r.counters.kin = 0; }), null);
  assert.equal(edit(base, r => kinAdd(r, 'kin-01')), null);
  assert.equal(edit(base, r => kinAdd(r, 'kin-x')), null);
  assert.equal(edit(base, r => kinAdd(r, 'kin-0', {wage: 3, owed: 0})), null);
  assert.equal(edit(base, r => kinAdd(r, 'kin-0', {head: 'yes'})), null);
  assert.ok(edit(base, r => kinAdd(r, 'kin-0', {head: false})));
  assert.equal(edit(base, r => { kinAdd(r, 'kin-0'); r.people.push(clone(r.people.at(-1))); }), null);   // 중복
  assert.equal(edit(base, r => kinAdd(r, 'kin-0', {family: 'nobody'})), null);
});

test('people keep the saved order outside the scenario people (hires and kin)', () => {
  const base = fresh();
  const loaded = edit(base, r => {
    r.counters.hired = 1;
    kinAdd(r, 'kin-1'); kinAdd(r, 'kin-0');
    const h = clone(r.people.find(p => p.id === 'porter')); delete h.job; delete h.carry; delete h.doorOffset;
    r.people.push(Object.assign(h, doorstep('hire-0', h.at), {id: 'hire-0', wage: 3, owed: 0}));
    r.people.reverse();
  });
  assert.deepEqual(loaded.people.slice(12).map(p => p.id), ['hire-0', 'kin-0', 'kin-1']);
});

test('spouses: mutual, same family, opposite sex, both adults', () => {
  const base = fresh();
  const marry = (r, over = {}, kOver = {}) => {
    kinAdd(r, 'kin-0', {family: 'player', ...over}, {sex: 'f', born: 1580, spouse: 'master', ...kOver});
    person(r, 'master').kin.spouse = 'kin-0';
  };
  assert.ok(edit(base, r => marry(r)));
  assert.equal(edit(base, r => { marry(r); person(r, 'master').kin.spouse = null; }), null);             // 한쪽만
  assert.equal(edit(base, r => marry(r, {family: 'rival'})), null);                                   // 다른 가문
  assert.equal(edit(base, r => marry(r, {}, {sex: 'm'})), null);                                       // 같은 성
  assert.equal(edit(base, r => marry(r, {}, {born: 1590})), null);                                     // 아내가 미성년(10세)
  assert.equal(edit(base, r => { marry(r); person(r, 'master').kin.born = 1590; }), null);              // 남편이 미성년
  assert.equal(edit(base, r => { kinAdd(r, 'kin-0', {}, {spouse: 'nobody'}); }), null);
  assert.equal(edit(base, r => { kinAdd(r, 'kin-0', {}, {spouse: 'kin-0'}); }), null);
});

test('expecting: only a married woman', () => {
  const base = fresh();
  const wife = (r, k = {}) => {
    kinAdd(r, 'kin-0', {}, {sex: 'f', spouse: 'master', ...k});
    person(r, 'master').kin.spouse = 'kin-0';
  };
  assert.ok(edit(base, r => wife(r, {expecting: true})));
  assert.equal(edit(base, r => kinAdd(r, 'kin-0', {}, {expecting: true})), null);                       // 배우자 없음
  assert.equal(edit(base, r => { wife(r); person(r, 'master').kin.expecting = true; }), null);          // 남성
});

test('family fields: heir, succession, extinct, lineage, head count', () => {
  const base = fresh();
  const f = r => r.families.player;
  assert.deepEqual(base.families.player.home, 'home');
  assert.equal(base.families.rival.home, 'rival');
  assert.equal(base.families.choe.home, 'tavern');
  assert.deepEqual([f(base).heir, f(base).lineage, f(base).succession, f(base).extinct], [null, [], null, null]);
  assert.equal(edit(base, r => { delete f(r).heir; }), null);
  assert.equal(edit(base, r => { f(r).home = 'rival'; }), null);
  // heir: 같은 가문 살아 있는 가족
  assert.ok(edit(base, r => { kinAdd(r, 'kin-0', {family: 'player'}, {born: 1590}); f(r).heir = 'kin-0'; }));
  assert.ok(edit(base, r => { f(r).heir = 'master'; }));
  assert.equal(edit(base, r => { f(r).heir = 'kin-0'; }), null);                                       // 없는 사람
  assert.equal(edit(base, r => { f(r).heir = 'rival'; }), null);                                       // 다른 가문
  assert.equal(edit(base, r => { f(r).heir = 'porter'; }), null);                                      // 가족 아님
  assert.equal(edit(base, r => { kinAdd(r, 'kin-0', {family: 'rival'}); f(r).heir = 'kin-0'; }), null);
  // succession
  assert.ok(edit(base, r => { kinAdd(r, 'kin-0', {family: 'player'}, {born: 1570}); f(r).succession = {candidates: ['kin-0']}; }));
  assert.equal(edit(base, r => { kinAdd(r, 'kin-0', {family: 'player'}, {born: 1595}); f(r).succession = {candidates: ['kin-0']}; }), null);   // 미성년
  assert.equal(edit(base, r => { f(r).succession = {candidates: ['kin-9']}; }), null);
  assert.equal(edit(base, r => { f(r).succession = {candidates: 'master'}; }), null);
  assert.equal(edit(base, r => { f(r).succession = {}; }), null);
  assert.equal(edit(base, r => { f(r).succession = {candidates: [], extra: 1}; }), null);
  // extinct: 단절 가문은 가주 0명, 그 밖은 정확히 1명
  assert.equal(edit(base, r => { f(r).extinct = 5; }), null);                                           // 가주가 있는데 단절
  assert.ok(edit(base, r => { f(r).extinct = 5; person(r, 'master').head = false; }));
  assert.equal(edit(base, r => { f(r).extinct = Infinity; person(r, 'master').head = false; }), null);
  assert.equal(edit(base, r => { f(r).extinct = -1; person(r, 'master').head = false; }), null);
  assert.equal(edit(base, r => { f(r).extinct = '5'; person(r, 'master').head = false; }), null);
  assert.equal(edit(base, r => { person(r, 'master').head = false; }), null);                           // 가주 0명
  assert.equal(edit(base, r => { kinAdd(r, 'kin-0', {family: 'player', head: true}); }), null);         // 가주 2명
  // lineage
  const entry = {name: '이전', born: 1500, died: 1560, head: true};
  assert.ok(edit(base, r => { f(r).lineage = [entry]; }));
  assert.ok(edit(base, r => { f(r).lineage = Array.from({length: 16}, () => entry); }));
  assert.equal(edit(base, r => { f(r).lineage = Array.from({length: 17}, () => entry); }), null);
  assert.equal(edit(base, r => { f(r).lineage = {}; }), null);
  assert.equal(edit(base, r => { f(r).lineage = [{...entry, head: 1}]; }), null);
  assert.equal(edit(base, r => { f(r).lineage = [{...entry, died: 'x'}]; }), null);
  assert.equal(edit(base, r => { f(r).lineage = [{name: '이전', born: 1500, died: 1560}]; }), null);
  assert.equal(edit(base, r => { f(r).lineage = [{...entry, extra: 1}]; }), null);
});

test('residents: res-N entries below the counter, court by an unmarried adult kin', () => {
  const base = fresh();
  const res = (over = {}) => ({id: 'res-0', name: '곱단', sex: 'f', born: 1580, abilities: ab(),
    taste: 'talk', town: 'hanseong', court: null, ...over});
  const add = (over, count = 1) => r => { r.residents = [res(over)]; r.counters.residents = count; };
  assert.ok(edit(base, add()));
  assert.ok(edit(base, add({court: {by: 'master', progress: 20, last: 'gift'}})));
  assert.ok(edit(base, add({court: {by: 'master', progress: 0, last: null}})));
  assert.equal(edit(base, add({}, 0)), null);                                                          // N < counters.residents
  assert.equal(edit(base, add({id: 'res-x'})), null);
  assert.equal(edit(base, add({id: 'res-01'}, 2)), null);
  assert.equal(edit(base, add({id: 'kin-0'})), null);
  assert.equal(edit(base, add({sex: 'x'})), null);
  assert.equal(edit(base, add({born: 1580.5})), null);
  assert.equal(edit(base, add({taste: 'sing'})), null);
  assert.equal(edit(base, add({town: 'nowhere'})), null);
  assert.equal(edit(base, add({name: ''})), null);
  assert.equal(edit(base, add({abilities: {craft: 3}})), null);
  assert.equal(edit(base, add({abilities: {craft: 3, trade: 3, vigor: 3, charm: 3}})), null);   // 4능력은 거부
  assert.equal(edit(base, add({abilities: ab({martial: 11})})), null);
  assert.equal(edit(base, add({extra: 1})), null);
  assert.equal(edit(base, add({court: {by: 'porter', progress: 0, last: null}})), null);               // 가족 아님
  assert.equal(edit(base, add({court: {by: 'nobody', progress: 0, last: null}})), null);
  assert.equal(edit(base, add({court: {by: 'master', progress: -1, last: null}})), null);
  assert.equal(edit(base, add({court: {by: 'master', progress: 1.5, last: null}})), null);
  assert.equal(edit(base, add({court: {by: 'master', progress: 0, last: 'sing'}})), null);
  assert.equal(edit(base, add({court: {by: 'master', progress: 0, last: null, extra: 1}})), null);
  assert.equal(edit(base, add({court: 'master'})), null);
  assert.equal(edit(base, r => { add({court: {by: 'master', progress: 0, last: null}})(r); person(r, 'master').kin.born = 1590; }), null);   // 미성년 구혼자
  assert.equal(edit(base, r => { r.residents = {}; r.counters.residents = 0; }), null);
  assert.equal(edit(base, r => { r.residents = [res(), res()]; r.counters.residents = 2; }), null);       // 같은 id 두 번
  assert.equal(edit(base, r => { delete r.residents; }), null);
  // 구혼자가 기혼이면 거부
  assert.equal(edit(base, r => {
    kinAdd(r, 'kin-0', {}, {sex: 'f', spouse: 'master'}); person(r, 'master').kin.spouse = 'kin-0';
    add({court: {by: 'master', progress: 0, last: null}})(r);
  }), null);
});

// ---- v10: 호감·선물·소문·부탁 틀 (4-1) ---------------------------------------------------
test('v11 relations frame: empty opinions, gifted, rumors, requests on a new game; a filled one round-trips identically', () => {
  const base = fresh();
  assert.deepEqual([base.opinions, base.gifted, base.rumors, base.requests], [{}, {}, [], []]);
  assert.equal(base.counters.rumors, 0);
  assert.equal(base.counters.requests, 0);
  const s = fresh();
  s.opinions = {'nb-0': {player: 22, rival: -5}, 'res-1': {choe: 4}, rival: {player: 3}};
  s.gifted = {'nb-0': {player: 1}, rival: {player: 2}};
  const text = JSON.stringify(s);
  const loaded = loadGame(text);
  assert.ok(loaded);
  assert.equal(JSON.stringify(loaded), text);
  for (let t = 0; t < 40; t += 0.5) { tick(s, 0.5); tick(loaded, 0.5); }
  assert.equal(JSON.stringify(loaded), JSON.stringify(s));
});

test('opinions and gifted: holders must exist, family keys must exist and not be the holder\'s own, values in range and whole', () => {
  const base = fresh();
  const good = r => { r.opinions = {'nb-0': {player: 5}}; };
  assert.ok(edit(base, good));
  for (const [name, fn] of Object.entries({
    'unknown holder': r => { r.opinions = {stranger: {player: 5}}; },
    'unknown family': r => { r.opinions = {'nb-0': {nobody: 5}}; },
    'own family': r => { r.opinions = {rival: {rival: 5}}; },
    'zero cell': r => { r.opinions = {'nb-0': {player: 0}}; },
    'empty row': r => { r.opinions = {'nb-0': {}}; },
    'too high': r => { r.opinions = {'nb-0': {player: 101}}; },
    'too low': r => { r.opinions = {'nb-0': {player: -101}}; },
    'fraction': r => { r.opinions = {'nb-0': {player: 1.5}}; },
    'string': r => { r.opinions = {'nb-0': {player: '5'}}; },
    'array': r => { r.opinions = []; },
    'missing': r => { delete r.opinions; },
    'gifted unknown holder': r => { r.gifted = {stranger: {player: 1}}; },
    'gifted own family': r => { r.gifted = {master: {player: 1}}; },
    'gifted negative': r => { r.gifted = {'nb-0': {player: -1}}; },
    'gifted fraction': r => { r.gifted = {'nb-0': {player: 1.5}}; },
    'gifted missing': r => { delete r.gifted; },
    'rumors not empty': r => { r.rumors = [{id: 'rum-0'}]; },
    'rumors missing': r => { delete r.rumors; },
    'requests not empty': r => { r.requests = [{id: 'req-0'}]; },
    'requests object': r => { r.requests = {}; },
    'counter missing': r => { delete r.counters.rumors; },
    'counter negative': r => { r.counters.requests = -1; }
  })) assert.equal(edit(base, fn), null, name);
  assert.ok(edit(base, r => { r.opinions = {'nb-0': {player: 100}, 'nb-4': {player: -100}}; }));
  assert.ok(edit(base, r => { r.opinions = {'res-0': {player: 5}}; }));
  assert.equal(edit(base, r => { r.opinions = {'res-99': {player: 5}}; }), null);
});

// ---- v12: 신분·명성·관직·고시 -----------------------------------------------------------
test('v12: rank, fame, offices and edicts round trip; bad values are refused', () => {
  const base = fresh();
  assert.equal(base.version, 14);
  assert.deepEqual(Object.keys(base.offices), ['haengsu', 'pyeongsi', 'jwasu']);
  assert.deepEqual(base.offices.haengsu, {holder: null, outsider: null, since: null, until: null, next: 795, applicants: [], used: null, last: null});
  assert.equal(base.offices.pyeongsi.next, 1155);
  assert.equal(base.offices.jwasu.next, 1515);
  assert.deepEqual(base.edicts, []);
  assert.equal(base.counters.appointments, 0);
  const mid = fresh();
  mid.families.player.rank = 2; mid.families.player.fame = 5;
  const back = loadGame(JSON.stringify(mid));
  assert.deepEqual(back, mid);
  for (const bad of [-1, 4, 1.5, '1', null]) assert.equal(edit(base, r => { r.families.player.rank = bad; }), null, 'rank ' + bad);
  for (const bad of [-1, 1.5, '1', null]) assert.equal(edit(base, r => { r.families.player.fame = bad; }), null, 'fame ' + bad);
  assert.equal(edit(base, r => { delete r.families.player.rank; }), null);
  assert.equal(edit(base, r => { delete r.families.player.fame; }), null);
  assert.equal(edit(base, r => { delete r.offices; }), null);
  assert.equal(edit(base, r => { delete r.edicts; }), null);
  assert.equal(edit(base, r => { delete r.counters.appointments; }), null);
  assert.equal(edit(base, r => { delete r.offices.pyeongsi; }), null);
  assert.equal(edit(base, r => { r.offices.extra = r.offices.haengsu; }), null);
  assert.equal(edit(base, r => { r.offices.haengsu.next = 'x'; }), null);
  assert.equal(edit(base, r => { r.offices.haengsu.next = 794.5; }), null);
  assert.equal(edit(base, r => { r.offices.haengsu.next = -5; }), null, 'next must be after the clock');
  assert.equal(edit(base, r => { r.offices.haengsu.since = 0; }), null);
  assert.equal(edit(base, r => { r.offices.haengsu.mood = 1; }), null);
  assert.equal(edit(base, r => { r.offices.haengsu.used = 'x'; }), null);
});

test('v12 offices: held seat shape, applicants and last are checked', () => {
  const base = fresh();
  const held = r => { Object.assign(r.offices.haengsu, {holder: 'master', since: 0, until: 720, next: null}); };
  assert.ok(edit(base, held));
  assert.ok(edit(base, r => { Object.assign(r.offices.haengsu, {outsider: '한 진사', since: 0, until: 720, next: null}); }));
  assert.equal(edit(base, r => { held(r); r.offices.haengsu.next = 795; }), null, 'a held seat has no next');
  assert.equal(edit(base, r => { held(r); r.offices.haengsu.outsider = '한 진사'; }), null, 'holder and outsider together');
  assert.equal(edit(base, r => { held(r); r.offices.haengsu.until = 0; }), null, 'term already over');
  assert.equal(edit(base, r => { held(r); r.offices.haengsu.since = null; }), null);
  assert.equal(edit(base, r => { held(r); r.offices.haengsu.holder = 'nobody'; }), null);
  assert.equal(edit(base, r => { held(r); r.offices.pyeongsi = {...r.offices.haengsu}; }), null, 'one person, one seat');
  assert.equal(edit(base, r => { held(r); r.offices.haengsu.applicants = [{person: 'master', sponsor: 'nb-0'}]; }), null);
  const apply = list => edit(base, r => { r.offices.haengsu.applicants = list; });
  assert.ok(apply([{person: 'master', sponsor: 'nb-0'}]));
  assert.equal(apply([{person: 'master', sponsor: 'nb-4'}]), null, 'sponsor from another town');
  assert.equal(apply([{person: 'master', sponsor: 'nb-99'}]), null);
  assert.equal(apply([{person: 'apprentice', sponsor: 'nb-0'}]), null, 'not a kin person');
  assert.equal(apply([{person: 'master', sponsor: 'nb-0'}, {person: 'master', sponsor: 'nb-1'}]), null, 'duplicate person');
  assert.equal(apply([{person: 'master', sponsor: 'nb-0', extra: 1}]), null);
  const last = v => edit(base, r => { r.offices.haengsu.last = v; });
  const entry = {person: null, name: '한 진사', family: null, score: 3, yes: 0, no: 1};
  assert.ok(last(null));
  assert.ok(last({at: 800, list: [entry], chosen: 0}));
  assert.equal(last({at: 800, list: [entry], chosen: 1}), null);
  assert.equal(last({at: 800, list: [entry, entry, entry, entry], chosen: 0}), null);
  assert.equal(last({at: 800, list: [{...entry, score: 1.5}], chosen: 0}), null);
});

test('v12 edicts: kind, office, family, market, item and day are checked', () => {
  const base = fresh();
  const day = 1;
  const ban = {kind: 'ban', office: 'haengsu', family: 'player', market: 'market', item: 'paper', day};
  const withEdict = e => edit(base, r => { r.edicts = [e]; });
  assert.ok(withEdict(ban));
  assert.ok(withEdict({kind: 'fixPrice', office: 'pyeongsi', family: 'player', market: 'yangju', item: 'rice', day}));
  assert.equal(withEdict({...ban, kind: 'fixPrice'}), null, 'power must match the office');
  assert.equal(withEdict({...ban, office: 'nobody'}), null);
  assert.equal(withEdict({...ban, family: 'nobody'}), null);
  assert.equal(withEdict({...ban, market: 'nowhere'}), null);
  assert.equal(withEdict({...ban, item: 'gold'}), null);
  assert.equal(withEdict({...ban, item: 'orders'}), null, 'item must be traded in that market');
  assert.equal(withEdict({...ban, day: 2}), null, 'only today');
  assert.equal(withEdict({...ban, extra: 1}), null);
  assert.equal(edit(base, r => { r.edicts = {}; }), null);
});

test('v12: an unattended day-long run keeps loading (next appointment stays ahead of the clock)', () => {
  const s = fresh();
  for (let t = 0; t < 900; t += 1) tick(s, 1);
  assert.ok(s.time > 795);
  assert.ok(loadGame(JSON.stringify(s)));
  for (const r of Object.values(s.offices)) assert.ok(r.next === null ? r.until > s.time : r.next > s.time - 1);
});
