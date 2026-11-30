// 3.7-2 몸 상태: 기력·체력의 감소·회복·임계, 거부 규칙, 위임·AI, 저장 v9, 새 게임 첫 거래.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, held, loadGame, options, personView, spots, tick, workshopCommand} from '../simulation.mjs';
import {actions, buildPlan, startAction} from '../engine/actions.mjs';
import {assign, makePlan} from '../engine/steps.mjs';
import {exhausted, sick, tired} from '../engine/body.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const near = (a, b, eps = 0.01, why = '') => assert.ok(Math.abs(a - b) <= eps, `${why} ${a} vs ${b}`);
const advance = (s, seconds) => { for (let t = 0; t < seconds - 1e-9; t += 0.5) tick(s, 0.5); };
const until = (s, cond, max, why) => { for (let t = 0; t < max && !cond(); t += 0.5) tick(s, 0.5); assert.ok(cond(), 'stalled: ' + why); };
// 단계 하나짜리 시험 계획: 제자리 작업 n초 / 먼 곳으로 걷기
const workPlan = seconds => makePlan('labor', [{kind: 'work', tag: 't', label: '일하는 중', seconds}]);
const walkPlan = () => makePlan('move', [{kind: 'walk', to: 'yangju', tag: 'move', label: '걷는 중', interruptible: true}]);

test('new people start at 100 energy and 100 health, hires and kin included', () => {
  const s = fresh();
  for (const p of s.people) assert.deepEqual([p.energy, p.health], [100, 100], p.id);
  s.families.player.purse = 50;
  command(s, 'master', 'move', 'market');
  until(s, () => person(s, 'master').at === 'market', 200, 'master at market');
  assert.ok(command(s, 'master', 'hire').ok);
  const hire = s.people.find(p => p.id.startsWith('hire-'));
  assert.deepEqual([hire.energy, hire.health], [100, 100]);
});

test('work costs 1 energy per 3 s and walking 1 per 12 s', () => {
  const s = fresh();
  assign(s, person(s, 'apprentice'), workPlan(60));
  assign(s, person(s, 'porter'), walkPlan());
  advance(s, 30);
  near(person(s, 'apprentice').energy, 90);
  assert.equal(person(s, 'apprentice').health, 100);
  near(person(s, 'porter').energy, 100 - 30 / 12);
  // 걷기 12초 = -1
  const t = fresh();
  assign(t, person(t, 'porter'), walkPlan());
  advance(t, 12);
  near(person(t, 'porter').energy, 99);
});

test('rest restores 1 energy per 6 s and 1 health per 12 s; at the family home 1 per 2 s and 1 per 4 s', () => {
  const s = fresh();
  const a = person(s, 'apprentice'), m = person(s, 'master');
  assert.equal(a.at, 'workshop');
  assert.equal(m.at, s.families.player.home);
  Object.assign(a, {energy: 50, health: 50}); Object.assign(m, {energy: 50, health: 50});
  advance(s, 12);
  near(a.energy, 52); near(a.health, 51);
  near(m.energy, 56); near(m.health, 53);
  advance(s, 2);
  near(m.energy, 57);
});

test('energy and health are capped at 100 and waiting does not change them', () => {
  const s = fresh();
  const a = person(s, 'apprentice');
  advance(s, 20);
  assert.deepEqual([a.energy, a.health], [100, 100]);
  Object.assign(a, {energy: 40, health: 40});
  assign(s, a, makePlan('wait', [{kind: 'hold', tag: 'h', label: '기다리는 중'}]));
  advance(s, 30);
  assert.deepEqual([a.energy, a.health], [40, 40]);
});

test('below 30 energy work takes 1.5 times as long (paper craft 9 s -> 13.5 s)', () => {
  const fast = fresh(), slow = fresh();
  assert.ok(command(fast, 'apprentice', 'produce').ok);
  person(slow, 'apprentice').energy = 25;
  assert.ok(command(slow, 'apprentice', 'produce').ok);
  assert.ok(tired(person(slow, 'apprentice')) && !tired(person(fast, 'apprentice')));
  advance(fast, 9);
  assert.equal(fast.counters.crafted, 4);
  advance(slow, 9);
  assert.equal(slow.counters.crafted, 0);
  advance(slow, 4);
  assert.equal(slow.counters.crafted, 0);       // 12.5 s
  advance(slow, 1.5);
  assert.equal(slow.counters.crafted, 4);       // 14 s >= 13.5 s
});

test('at 0 energy: the produce option is disabled with the reason, the command and startAction refuse, cancel and move stay', () => {
  const s = fresh();
  const a = person(s, 'apprentice');
  a.energy = 0;
  assert.ok(exhausted(a));
  const produce = options(s, 'apprentice').find(o => o.id === 'produce');
  assert.equal(produce.enabled, false);
  assert.equal(produce.detail, '기력이 다했습니다. 쉬어야 합니다.');
  assert.equal(command(s, 'apprentice', 'produce').ok, false);
  assert.equal(startAction(s, a, 'produce'), false);
  assert.equal(a.plans.length, 0);
  assert.equal(startAction(s, a, 'move', {target: 'market'}), true);
  assert.equal(command(s, 'apprentice', 'move', 'workshop').ok, true);
  a.energy = 1;
  assert.equal(exhausted(a), false);
  assert.equal(options(s, 'apprentice').find(o => o.id === 'produce').enabled, true);
  a.energy = 0.99;
  assert.equal(personView(s, a).energy, 0);
  assert.equal(personView(s, a).exhausted, true);
});

test('at 0 energy the running task continues and health drops 1 per 3 s', () => {
  const s = fresh();
  const a = person(s, 'apprentice');
  assign(s, a, workPlan(60));
  a.energy = 0;
  advance(s, 3);
  near(a.health, 99);
  advance(s, 27);
  near(a.health, 90);
  assert.equal(a.energy, 0);
  assert.equal(a.plans.length, 1);
  // 기력이 0인 채 걷기만 해서는 체력이 줄지 않는다
  const t = fresh();
  person(t, 'porter').energy = 0;
  assign(t, person(t, 'porter'), walkPlan());
  advance(t, 12);
  assert.equal(person(t, 'porter').health, 100);
});

test('sick (health < 30): every option except cancel, dismiss and assignJob is disabled; move still works', () => {
  const s = fresh();
  s.families.player.purse = 60;
  const m = person(s, 'master');
  m.health = 29;
  assert.ok(sick(m));
  assert.equal(personView(s, m).sick, true);
  const list = options(s, 'master');
  assert.ok(list.length > 0);
  for (const o of list) {
    if (['cancel', 'dismiss', 'assignJob'].includes(o.id)) assert.notEqual(o.detail, '앓아누웠습니다.', o.id);
    else { assert.equal(o.enabled, false, o.id); assert.equal(o.detail, '앓아누웠습니다.', o.id); }
  }
  assert.equal(command(s, 'master', 'labor').ok, false);
  assert.ok(command(s, 'master', 'move', 'market').ok);
  until(s, () => person(s, 'master').at === 'market', 200, 'sick master walks');
  assert.equal(command(s, 'master', 'labor').message, '앓아누웠습니다.');
  m.health = 30;
  assert.equal(options(s, 'master').find(o => o.id === 'labor').enabled, true);
  // 일하던 중에 병들어도 취소는 된다
  assert.ok(command(s, 'master', 'labor').ok);
  m.health = 5;
  const cancel = options(s, 'master').find(o => o.id === 'cancel');
  assert.equal(cancel.enabled, true);
  assert.ok(command(s, 'master', 'cancel').ok);
});

test('a sick hired worker still shows dismiss and assignJob as usable ones', () => {
  const s = fresh();
  s.families.player.purse = 80;
  command(s, 'master', 'move', 'market');
  until(s, () => person(s, 'master').at === 'market', 200, 'master at market');
  assert.ok(command(s, 'master', 'hire').ok);
  const hire = s.people.find(p => p.id.startsWith('hire-'));
  hire.health = 10;
  const list = options(s, hire.id);
  const dismiss = list.find(o => o.id === 'dismiss');
  assert.ok(dismiss && dismiss.detail !== '앓아누웠습니다.' && dismiss.enabled);
  assert.ok(list.filter(o => o.id === 'assignJob').every(o => o.detail !== '앓아누웠습니다.'));
  assert.ok(list.filter(o => !['cancel', 'dismiss', 'assignJob'].includes(o.id)).every(o => !o.enabled));
});

test('0 health does not kill; the person lives on and recovers by resting', () => {
  const s = fresh();
  const a = person(s, 'apprentice');
  a.energy = 0; a.health = 0;
  advance(s, 12);
  assert.ok(s.people.includes(a));
  near(a.health, 1);
  assert.equal(a.energy >= 1.9, true);
});

test('the AI people lose energy by the same rules', () => {
  const s = fresh();
  const rivals = s.people.filter(p => p.family === 'rival');
  until(s, () => rivals.some(p => p.energy < 100), 400, 'a rival person works or walks');
  const before = rivals.map(p => p.energy);
  advance(s, 30);
  assert.ok(rivals.some((p, i) => p.energy !== before[i]));
  assert.ok(rivals.every(p => p.energy >= 0 && p.energy <= 100));
});

test('a delegated manager does not hand produce to an exhausted crafter, and does once energy is back to 1', () => {
  const s = fresh();
  const a = person(s, 'apprentice');
  a.energy = 0;
  s.mandates.workshop.budget = 30;
  assert.ok(workshopCommand(s, 'start', 0).ok);
  assert.ok(held(s, spots.shopBark) >= 1);
  advance(s, 3);
  assert.equal(a.plans.length, 0);
  assert.equal(s.counters.crafted, 0);
  advance(s, 4);                                                    // 기력 6초에 1 -> 7초
  assert.ok(a.plans.length > 0 || s.counters.crafted > 0);
});

test('startAction returns true on success and no plan is assigned on refusal', () => {
  const s = fresh();
  const a = person(s, 'apprentice');
  assert.equal(startAction(s, a, 'produce'), true);
  const b = person(fresh(), 'apprentice');
  b.health = 10;
  assert.equal(startAction(fresh(), b, 'produce'), false);
  assert.equal(b.plans.length, 0);
});

test('every registered action that can plan a work or construct step is flagged labor', () => {
  const s = fresh();
  const builder = structuredClone(person(s, 'apprentice'));
  builder.job = {place: 'workshop', as: 'builder'};
  const candidates = [...s.people, builder];
  const argSets = [{}, {resident: 'res-0'}, {target: 'market'}, {shop: 'workshop'}, {child: 'x', kind: 'school'}, {person: 'x'}, {route: 'x'}];
  const skipped = [], laborPlans = [];
  for (const [name, def] of Object.entries(actions)) {
    if (!def.plan) { skipped.push(name); continue; }
    let built = false;
    for (const p of candidates) for (const args of argSets) {
      try {
        const plan = buildPlan(name, s, p, args);
        built = true;
        const hasLabor = [...plan.steps, ...plan.undo].some(st => st.kind === 'work' || st.kind === 'construct');
        if (hasLabor) { laborPlans.push(name); assert.equal(def.labor, true, name + ' has a work step but is not flagged labor'); }
        else assert.notEqual(def.labor, true, name + ' is flagged labor without a work step');
      } catch (e) { if (e instanceof assert.AssertionError) throw e; }
    }
    if (!built) skipped.push(name);
  }
  // 건너뛴 행동(명시): 계획이 없는 exec 행동, 그리고 tradeRun(수레 노선 상태가 있어야 만들어지며 work·construct 단계가 없다)
  assert.deepEqual(skipped.sort(), ['assignJob', 'buyBuilding', 'buyCart', 'cancel', 'commission', 'designateHeir', 'dismiss', 'educate', 'hire', 'tradeRun', 'wedding']);
  assert.deepEqual([...new Set(laborPlans)].sort(), ['construct', 'court', 'gift', 'helpBuild', 'labor', 'produce', 'produceMax', 'seekChild']);
});

test('save v9 round trip keeps fractional energy and health; bad body fields are rejected', () => {
  const s = fresh();
  assign(s, person(s, 'apprentice'), workPlan(60));
  advance(s, 10);
  person(s, 'porter').health = 41.25;
  assert.equal(s.version, 9);
  const text = JSON.stringify(s);
  const loaded = loadGame(text);
  assert.ok(loaded);
  assert.equal(JSON.stringify(loaded), text);
  assert.equal(person(loaded, 'porter').health, 41.25);
  const bad = fn => { const raw = JSON.parse(text); fn(raw); return loadGame(JSON.stringify(raw)); };
  assert.equal(bad(r => { delete r.people[0].energy; }), null);
  assert.equal(bad(r => { r.people[0].energy = 101; }), null);
  assert.equal(bad(r => { r.people[1].health = -1; }), null);
  assert.equal(bad(r => { r.people[1].health = '50'; }), null);
  assert.equal(bad(r => { r.people[1].energy = null; }), null);
  assert.equal(bad(r => { r.version = 8; }), null);
});

test('new game first day: produce -> haul -> head walks to the market -> sell is never blocked by fatigue', () => {
  const s = fresh();
  const ok = (id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, id + ' ' + cmd + ': ' + r.message); };
  const idle = id => personView(s, id).task === 'idle';
  ok('apprentice', 'produce');
  until(s, () => s.counters.crafted >= 4, 60, 'first batch');
  until(s, () => idle('apprentice'), 20, 'apprentice idle');
  ok('porter', 'haul');
  ok('master', 'move', 'market');
  until(s, () => idle('porter') && person(s, 'master').at === 'market', 200, 'delivery and master at market');
  assert.ok(held(s, spots.stallPaper) >= 4);
  ok('master', 'sell');
  assert.ok(s.counters.sold > 0 || s.families.player.purse > 0);
  for (const id of ['master', 'apprentice', 'porter']) {
    assert.ok(!tired(person(s, id)) && !sick(person(s, id)), id + ' ' + person(s, id).energy);
  }
});
