// 3.7-2 몸 상태(체력만): 회복·상한, 병(health < 30) 거부 규칙, 위임·AI, 저장 v10, 새 게임 첫 거래.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, held, loadGame, options, personView, spots, tick} from '../simulation.mjs';
import {startAction} from '../engine/actions.mjs';
import {assign, makePlan} from '../engine/steps.mjs';
import {sick} from '../engine/body.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const near = (a, b, eps = 0.01, why = '') => assert.ok(Math.abs(a - b) <= eps, `${why} ${a} vs ${b}`);
const advance = (s, seconds) => { for (let t = 0; t < seconds - 1e-9; t += 0.5) tick(s, 0.5); };
const until = (s, cond, max, why) => { for (let t = 0; t < max && !cond(); t += 0.5) tick(s, 0.5); assert.ok(cond(), 'stalled: ' + why); };
const workPlan = seconds => makePlan('labor', [{kind: 'work', tag: 't', label: '일하는 중', seconds}]);
const walkPlan = () => makePlan('move', [{kind: 'walk', to: 'yangju', tag: 'move', label: '걷는 중', interruptible: true}]);

test('new people start at 100 health, hires included; no energy field', () => {
  const s = fresh();
  for (const p of s.people) { assert.equal(p.health, 100, p.id); assert.equal(p.energy, undefined); }
  s.families.player.purse = 50;
  command(s, 'master', 'move', 'market');
  until(s, () => person(s, 'master').at === 'market', 200, 'master at market');
  assert.ok(command(s, 'master', 'hire').ok);
  assert.equal(s.people.find(p => p.id.startsWith('hire-')).health, 100);
});

test('work and walking do not reduce health', () => {
  const s = fresh();
  assign(s, person(s, 'apprentice'), workPlan(60));
  assign(s, person(s, 'porter'), walkPlan());
  advance(s, 30);
  assert.equal(person(s, 'apprentice').health, 100);
  assert.equal(person(s, 'porter').health, 100);
});

test('rest restores 1 health per 12 s; at the family home 1 per 4 s; capped at 100; waiting does not change it', () => {
  const s = fresh();
  const a = person(s, 'apprentice'), m = person(s, 'master');
  assert.equal(m.at, s.families.player.home);
  a.health = 50; m.health = 50;
  advance(s, 12);
  near(a.health, 51); near(m.health, 53);
  a.health = 99.9; advance(s, 12);
  assert.equal(a.health, 100);
  a.health = 40;
  assign(s, a, makePlan('wait', [{kind: 'hold', tag: 'h', label: '기다리는 중'}]));
  advance(s, 30);
  assert.equal(a.health, 40);
});

test('sick (health < 30): every option except cancel, dismiss and assignJob is disabled; move still works', () => {
  const s = fresh();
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
  assert.ok(command(s, 'master', 'labor').ok);
  m.health = 5;
  assert.equal(options(s, 'master').find(o => o.id === 'cancel').enabled, true);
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

test('startAction refuses a sick person (manager path) except move, and returns true otherwise', () => {
  const s = fresh();
  const a = person(s, 'apprentice');
  a.health = 10;
  assert.equal(startAction(s, a, 'produce'), false);
  assert.equal(a.plans.length, 0);
  assert.equal(startAction(s, a, 'move', {target: 'market'}), true);
  const t = fresh();
  assert.equal(startAction(t, person(t, 'apprentice'), 'produce'), true);
});

test('a delegated manager does not hand produce to a sick crafter, and does once health is back to 30', () => {
  const s = fresh();
  const a = person(s, 'apprentice');
  a.health = 29.9;
  s.mandates.workshop.budget = 30;
  s.mandates.workshop.enabled = true;
  assert.ok(held(s, spots.shopBark) >= 1);
  advance(s, 0.5);
  assert.equal(a.plans.length, 0);
  assert.equal(s.counters.crafted, 0);
  advance(s, 3);                                 // 12초에 +1 -> 30 도달
  assert.ok(a.plans.length > 0 || s.counters.crafted > 0);
});

test('the AI people obey the same sick rule', () => {
  const s = fresh();
  const rivalCrafter = person(s, 'rivalCrafter');
  rivalCrafter.health = 10;
  advance(s, 20);
  assert.equal(rivalCrafter.plans.length, 0);
  assert.ok(!personView(s, rivalCrafter).mode || personView(s, rivalCrafter).mode === 'idle');
  assert.equal(rivalCrafter.health > 10, true);
});

test('0 health does not kill; the person lives on and recovers by resting', () => {
  const s = fresh();
  const a = person(s, 'apprentice');
  a.health = 0;
  advance(s, 12);
  assert.ok(s.people.includes(a));
  near(a.health, 1);
});

test('save v10 round trip keeps fractional health; bad body fields are rejected', () => {
  const s = fresh();
  advance(s, 10);
  person(s, 'porter').health = 41.25;
  assert.equal(s.version, 14);
  const text = JSON.stringify(s);
  const loaded = loadGame(text);
  assert.ok(loaded);
  assert.equal(JSON.stringify(loaded), text);
  assert.equal(person(loaded, 'porter').health, 41.25);
  const bad = fn => { const raw = JSON.parse(text); fn(raw); return loadGame(JSON.stringify(raw)); };
  assert.equal(bad(r => { delete r.people[0].health; }), null);
  assert.equal(bad(r => { r.people[0].health = 101; }), null);
  assert.equal(bad(r => { r.people[1].health = -1; }), null);
  assert.equal(bad(r => { r.people[1].health = '50'; }), null);
  assert.equal(bad(r => { r.people[1].health = null; }), null);
  assert.equal(bad(r => { r.version = 8; }), null);
});

test('new game first day: produce -> haul -> head walks to the market -> sell is never blocked', () => {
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
  ok('master', 'pickUp', {holder: 'stall', item: 'paper'});
  ok('master', 'sell', {item: 'paper'});
  assert.ok(s.counters.sold > 0 || s.families.player.purse > 0);
});
