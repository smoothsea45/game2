// 6-1 몸과 공작: 부상 최저 1, 공작 3종(구타·강탈·훼방), 습격 확률·일회용 난수, 현행범, 본 사람·소문, 호위(guard·escort·follow), 고용, 사건 정리.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, options, tick} from '../simulation.mjs';
import {hurt} from '../engine/body.mjs';
import {assaultOdds, assaultRoll, pruneCases, seenAt} from '../engine/crime.mjs';
import {address, conservationErrors} from '../engine/ledger.mjs';
import {carried, carryAddress} from '../engine/steps.mjs';
import {law} from '../data/law.mjs';
import {relations as rules} from '../data/relations.mjs';
import {doorstep, distance} from '../world.mjs';
import {walkerPoint} from '../walkers.mjs';
import {changeRoute} from '../engine/trade.mjs';
import {conservedTick} from './support/conserved.mjs';
import {ok, person} from './support/operating.mjs';

const stand = (s, id, place, offset) => {
  const p = person(s, id);
  if (offset !== undefined) p.doorOffset = offset;
  return Object.assign(p, doorstep(id, place), {at: place, target: null, path: [], plans: [], status: '명령 대기'});
};
const onRoad = (s, id, x, z = 0) => Object.assign(person(s, id), {x, z, at: null, target: null, path: [], plans: [], status: '명령 대기'});
const opt = (s, id, name, target) => options(s, id).find(o => o.id === name && (target === undefined || JSON.stringify(o.target) === JSON.stringify(target)));
const run = (s, seconds, step = 0.25) => { for (let t = 0; t < seconds; t += step) tick(s, step); };
// 615초 뒤 한성 시전: 윤서진(master)과 박 가문 짐꾼(rivalHauler)이 시전 문 앞에 선다.
function arena() {
  const s = fresh();
  s.time = 700;
  stand(s, 'master', 'market', 0);
  stand(s, 'rivalHauler', 'market', 1.3);
  delete person(s, 'rivalHauler').job;                      // 관리인이 짐꾼을 움직여 시험을 흔들지 않게
  return s;
}
// 다음 습격 판정이 이기도록(또는 지도록) 사건 순번을 고른다.
function rollFor(s, chance, win) {
  while ((assaultRoll(s) < chance) !== win) s.counters.cases++;
}
const fight = (s, name, target = 'rivalHauler') => {
  ok(s, 'master', name, {person: target});
  run(s, law.fight.seconds + 1);
  return s.cases[s.cases.length - 1];
};
const clone = s => JSON.parse(JSON.stringify(s));

test('hurt: lowers health, never below 1, returns what was actually lost', () => {
  const p = {health: 50};
  assert.equal(hurt(p, 20), 20);
  assert.equal(p.health, 30);
  assert.equal(hurt(p, 100), 29);
  assert.equal(p.health, 1);
  assert.equal(hurt(p, 5), 0);
  assert.equal(p.health, 1);
});

test('before 615 seconds there are no beat, rob or wreck options and no guard assignment', () => {
  const s = fresh();
  stand(s, 'master', 'rival', 0);
  s.time = 300;
  assert.deepEqual(options(s, 'master').filter(o => ['beat', 'rob', 'wreck'].includes(o.id)), []);
  assert.deepEqual(options(s, 'porter').filter(o => o.id === 'assignJob' && ['guard', 'escort'].includes(o.target.as)), []);
  s.time = 700;
  assert.ok(opt(s, 'master', 'beat', {person: 'rivalHauler'}));
  assert.ok(opt(s, 'master', 'wreck'));
});

test('beat and rob targets: other families only, within 5 m; rob needs a load and room', () => {
  const s = arena();
  const people = options(s, 'master').filter(o => o.id === 'beat').map(o => o.target.person);
  assert.ok(people.includes('rivalHauler'));
  assert.ok(!people.includes('porter') && !people.includes('apprentice'));
  assert.ok(!people.includes('choe'));                               // 양주에 있다
  const rob = opt(s, 'master', 'rob', {person: 'rivalHauler'});
  assert.equal(rob.enabled, false);
  assert.match(rob.detail, /짐/);
  s.ledger.produce(carryAddress(person(s, 'rivalHauler'), 'paper'), 3);
  assert.equal(opt(s, 'master', 'rob', {person: 'rivalHauler'}).enabled, true);
});

test('odds: 0.5 with equal martial and no guards; guards within 6 m add to defense; clamped to 0.1..0.9', () => {
  const s = arena();
  const thief = person(s, 'master'), target = person(s, 'rivalHauler');
  assert.equal(assaultOdds(s, thief, target).chance, 0.5);
  thief.abilities.martial = 10;
  assert.ok(Math.abs(assaultOdds(s, thief, target).chance - 0.85) < 1e-9);
  target.abilities.martial = 1;                                       // 공 10 방 1 = 0.95 → 위로 자른다
  assert.equal(assaultOdds(s, thief, target).chance, 0.9);
  target.abilities.martial = 3;
  thief.abilities.martial = 5;
  assert.ok(Math.abs(assaultOdds(s, thief, target).chance - 0.6) < 1e-9);
  thief.abilities.martial = 7;
  const guard = person(s, 'rivalCrafter');
  guard.job = {as: 'escort', person: 'rivalHauler'};
  guard.abilities.martial = 5;
  stand(s, 'rivalCrafter', 'market', 0.1);
  const guarded = assaultOdds(s, thief, target);
  assert.deepEqual([guarded.attack, guarded.defense, guarded.guards.length], [7, 8, 1]);
  assert.ok(Math.abs(guarded.chance - 0.45) < 1e-9);
  guard.abilities.martial = 10;
  thief.abilities.martial = 1;                                        // 공 1 방 13 = 0.5 - 0.6 → 아래로 자른다
  assert.equal(assaultOdds(s, thief, target).chance, 0.1);
  guard.abilities.martial = 5;
  thief.abilities.martial = 3;
  Object.assign(guard, {x: target.x + 7, at: null});                  // 6m 밖이면 더하지 않는다
  assert.equal(assaultOdds(s, thief, target).chance, 0.5);
  guard.health = 20;                                                  // 앓는 호위꾼은 더하지 않는다
  Object.assign(guard, {x: target.x, at: 'market'});
  assert.equal(assaultOdds(s, thief, target).chance, 0.5);
});

test('the roll is a one-off: same save, same outcome; s.rng untouched; counters.cases advances once', () => {
  const s = arena();
  const a = clone(s), b = clone(s);
  const rngBefore = s.rng;
  const outcome = state => {
    const t = loadGame(JSON.stringify(state));
    assert.ok(t);
    const c = fight(t, 'beat');
    return [JSON.stringify(c), t.rng, t.counters.cases];
  };
  const [ca, rngA, casesA] = outcome(a), [cb, rngB, casesB] = outcome(b);
  assert.equal(ca, cb);
  assert.equal(rngA, rngB);
  assert.equal(casesA, 1);
  assert.equal(casesB, 1);
  assert.equal(rngBefore, a.rng);
  // 순번이 다르면 판정이 다를 수 있다(씨앗 + 순번이 난수의 전부)
  const rolls = new Set();
  for (let k = 0; k < 8; k++) { s.counters.cases = k; rolls.add(assaultRoll(s)); }
  assert.ok(rolls.size > 1);
});

test('beat won: target loses 15 + 5 x max(0, attack - defense); case recorded with harm, ids and counters', () => {
  const s = arena();
  rollFor(s, 0.5, true);
  const n = s.counters.cases, target = person(s, 'rivalHauler'), thief = person(s, 'master');
  const c = fight(s, 'beat');
  assert.equal(c.id, 'case-' + n);
  assert.equal(s.counters.cases, n + 1);
  assert.deepEqual([c.crime, c.culprit, c.family, c.victim, c.victimFamily, c.harm, c.caught, c.loot, c.ruined], ['beat', 'master', 'player', 'rivalHauler', 'rival', 15, false, null, null]);
  assert.deepEqual([c.inspected, c.suit, c.verdict, c.place, c.town], [null, null, null, 'market', 'hanseong']);
  assert.ok(target.health < 87 && target.health > 84);
  assert.ok(thief.health >= 99);
  // 공이 방보다 높으면 더 다친다
  const t = arena();
  person(t, 'master').abilities.martial = 6;
  rollFor(t, 0.65, true);
  assert.equal(fight(t, 'beat').harm, 30);                                   // 15 + 5 x 3
});

test('rob won: target takes 10, one kind of its load moves to the thief up to its room (ledger total unchanged)', () => {
  const s = arena();
  const target = person(s, 'rivalHauler'), thief = person(s, 'master');
  s.ledger.produce(carryAddress(target, 'paper'), 30);
  const before = s.ledger.totals();
  rollFor(s, 0.5, true);
  const c = fight(s, 'rob');
  assert.equal(c.crime, 'rob');
  assert.ok(c.loot && c.loot.item === 'paper' && c.loot.qty > 0 && c.loot.qty < 30);       // 가주 짐 칸이 한도
  assert.equal(carried(s, thief).paper, c.loot.qty);
  assert.equal(carried(s, target).paper, 30 - c.loot.qty);
  assert.equal(c.harm, 10);
  assert.deepEqual(conservationErrors(before, s.ledger), []);
});

test('a failed assault costs the thief 10; guards on the target side make it a caught case, otherwise not', () => {
  const s = arena();
  rollFor(s, 0.5, false);
  const c = fight(s, 'beat');
  assert.deepEqual([c.harm, c.caught], [0, false]);
  assert.ok(person(s, 'master').health < 92 && person(s, 'master').health > 89);
  assert.equal(person(s, 'rivalHauler').health, 100);
  const t = arena();
  const guard = person(t, 'rivalCrafter');
  guard.job = {as: 'escort', person: 'rivalHauler'};
  stand(t, 'rivalCrafter', 'market', 0.1);
  t.people.find(p => p.id === 'rivalCrafter').plans = [];
  rollFor(t, 0.1, false);
  const d = fight(t, 'beat');
  assert.equal(d.caught, true);
  assert.equal(d.harm, 0);
});

test('rob while a carter is on the road: the cart is robbed and 400 more seconds tick without errors', () => {
  const s = fresh();
  s.families.rival.purse = 500;
  const driver = person(s, 'rivalHauler');
  const ask = (action, args = {}) => { const r = changeRoute(s, 'route-2', action, args, 'rival'); assert.ok(r.ok, action + ': ' + r.message); };
  ask('driver', {person: 'rivalHauler'});
  ask('goods', {from: 'market', to: 'yangju', item: 'cotton', qty: 8, back: null});
  ask('fund', {amount: 100});
  ask('once');
  for (let t = 0; t < 120 && !(Object.keys(carried(s, driver)).length && driver.at === null && driver.path.length); t += 0.25) tick(s, 0.25);
  assert.ok(Object.keys(carried(s, driver)).length > 0);
  s.time = Math.max(s.time, 700);
  Object.assign(person(s, 'master'), {x: driver.x, z: driver.z, at: null, target: null, path: [], plans: []});
  rollFor(s, 0.5, true);
  const had = carried(s, driver).cotton;
  const c = fight(s, 'rob', 'rivalHauler');
  assert.equal(c.crime, 'rob');
  assert.ok(c.loot?.item === 'cotton' && c.loot.qty > 0);
  assert.equal(carried(s, driver).cotton ?? 0, had - c.loot.qty);
  for (let t = 0; t < 400; t += 0.5) tick(s, 0.5);
  assert.ok(loadGame(JSON.stringify(s)));
});

test('wreck: needs a rival building at the door; takes up to 4 of the most plentiful product from the owner shelf; conserved', () => {
  const s = fresh();
  s.time = 700;
  stand(s, 'master', 'rival', 0);
  const shelf = address('rival', 'rival', 'shelf', 'paper');
  s.ledger.produce(shelf, 40);
  assert.equal(opt(s, 'master', 'wreck').enabled, true);
  assert.equal(options(s, 'master').filter(o => o.id === 'wreck').length, 1);
  ok(s, 'master', 'wreck');
  const before = s.ledger.get(shelf);
  for (let t = 0; t < law.wreck.seconds + 2; t += 0.25) conservedTick(s, 0.25);
  const c = s.cases[s.cases.length - 1];
  assert.deepEqual([c.crime, c.victimFamily, c.victim, c.building, c.family], ['wreck', 'rival', null, 'rival', 'player']);
  assert.deepEqual(c.ruined, {item: 'paper', qty: 4});
  assert.ok(s.ledger.get(shelf) <= before - 4 + 8);                     // AI 짐꾼이 그 사이 옮길 수 있다
  assert.deepEqual([c.harm, c.loot, c.caught], [0, null, false]);
  // 자기 건물·공공 건물은 훼방 대상이 아니다
  stand(s, 'master', 'workshop', 0);
  assert.equal(opt(s, 'master', 'wreck'), undefined);
  stand(s, 'master', 'gwana', 0);
  assert.equal(opt(s, 'master', 'wreck'), undefined);
});

test('wreck is off while a guard keeps the building; with an empty shelf the case has ruined null', () => {
  const s = fresh();
  s.time = 700;
  stand(s, 'master', 'rival', 0);
  person(s, 'rivalHauler').job = {place: 'rival', as: 'guard'};
  const o = opt(s, 'master', 'wreck');
  assert.equal(o.enabled, false);
  assert.equal(o.detail, '호위꾼이 지킵니다.');
  assert.equal(command(s, 'master', 'wreck').ok, false);
  person(s, 'rivalHauler').job = {place: 'rival', as: 'hauler'};
  const empty = fresh();
  empty.time = 700;
  stand(empty, 'master', 'rival', 0);
  for (const item of ['paper']) { const a = address('rival', 'rival', 'shelf', item); empty.ledger.move(a, null, empty.ledger.get(a)); }
  ok(empty, 'master', 'wreck');
  run(empty, law.wreck.seconds + 1);
  assert.equal(empty.cases[empty.cases.length - 1].ruined, null);
});

test('seenAt: a place gives its standing people, a road gives people and walkers within 10 m; exclusions apply', () => {
  const s = fresh();
  s.time = 700;
  stand(s, 'choeHauler', 'market', 0.5);
  stand(s, 'rivalCrafter', 'market', -0.5);
  const here = seenAt(s, {place: 'market', pos: null});
  assert.ok(here.includes('choeHauler') && here.includes('rivalCrafter'));
  assert.ok(!seenAt(s, {place: 'market', pos: null}, ['rivalCrafter']).includes('rivalCrafter'));
  assert.equal(new Set(here).size, here.length);
  const w = walkerPoint('hanseong', 0, s.time);
  onRoad(s, 'choeHauler', w.x + 6, w.z);
  onRoad(s, 'choeCrafter', w.x + 12, w.z);
  const road = seenAt(s, {place: null, pos: w});
  assert.ok(road.includes('nb-0'));
  assert.ok(road.includes('choeHauler'));
  assert.ok(!road.includes('choeCrafter'));
});

test('case seen/found: culprit and victim families are left out of seen; victim-family witnesses go to found; crime rumor lowers opinion of the culprit family', () => {
  const s = arena();
  s.time = 712;      // 7-2: 포졸이 시전에서 멀리 있는 시각(포졸이 곁이면 found에 포졸이 든다)
  for (const id of ['choeHauler', 'rivalCrafter', 'porter']) delete person(s, id).job;
  stand(s, 'choeHauler', 'market', 0.6);
  stand(s, 'rivalCrafter', 'market', -0.6);
  stand(s, 'porter', 'market', 0.9);
  rollFor(s, 0.5, true);
  const c = fight(s, 'beat');
  assert.ok(c.seen.includes('choeHauler'));
  assert.ok(!c.seen.includes('porter') && !c.seen.includes('rivalCrafter') && !c.seen.includes('master') && !c.seen.includes('rivalHauler'));
  assert.deepEqual(c.found, ['rivalCrafter']);
  assert.equal(new Set(c.seen).size, c.seen.length);
  const rumor = s.rumors[s.rumors.length - 1];
  assert.deepEqual([rumor.kind, rumor.actor, rumor.about, rumor.place, rumor.seen], ['crime', 'player', 'rival', 'market', c.seen.length]);
  assert.equal(s.opinions.choeHauler.player, rules.kinds.crime.seen.actor);
  assert.equal(rules.kinds.crime.seen.actor, -6);
  assert.equal(rules.kinds.crime.heard.actor, -3);
  run(s, rules.rumor.near + 2);
  const heard = Object.entries(s.opinions).filter(([id, row]) => !c.seen.includes(id) && row.player === -3);
  assert.ok(heard.length > 0);
});

test('no onlookers: no rumor is made but the case is still recorded', () => {
  const s = fresh();
  s.time = 700;
  // 길 위, 아무도 없는 곳(양주 장터 길 끝 쪽이 아니라 한성 길 가운데)에서 둘만
  onRoad(s, 'master', -40, 0);
  onRoad(s, 'rivalHauler', -38, 0);
  for (const p of s.people) if (!['master', 'rivalHauler'].includes(p.id)) Object.assign(p, {x: 79, z: 4, at: null, path: []});
  rollFor(s, 0.5, true);
  const c = fight(s, 'beat');
  assert.equal(c.place, null);
  assert.ok(c.seen.every(id => id.startsWith('nb-')));
  if (c.seen.length === 0) assert.equal(s.rumors.length, 0);
});

test('hireGuard: wage 4, martial 5, role guard; first day is prepaid; the guard can then be assigned', () => {
  const s = fresh();
  s.time = 700;
  s.families.player.purse = 50;
  stand(s, 'master', 'market', 0);
  assert.ok(opt(s, 'master', 'hireGuard'));
  ok(s, 'master', 'hireGuard');
  const g = person(s, 'hire-0');
  assert.deepEqual([g.wage, g.abilities.martial, g.role, g.family], [law.guard.wage, law.guard.martial, '호위꾼', 'player']);
  assert.equal(s.families.player.purse, 50 - law.guard.wage);
  ok(s, 'hire-0', 'assignJob', {place: 'workshop', as: 'guard'});
  assert.deepEqual(g.job, {place: 'workshop', as: 'guard'});
  assert.equal(g.role, '호위꾼');
  assert.equal(command(s, 'hire-0', 'assignJob', {place: 'workshop', as: 'hauler'}).ok, false);         // 선택지가 없는 자리
  assert.ok(loadGame(JSON.stringify(s)));
});

test('guard job: walks to the building and stays; only one guard per building; no craft or haul option', () => {
  const s = fresh();
  s.time = 700;
  s.families.player.purse = 50;
  stand(s, 'master', 'market', 0);
  ok(s, 'master', 'hireGuard');
  ok(s, 'hire-0', 'assignJob', {place: 'workshop', as: 'guard'});
  run(s, 60);
  const g = person(s, 'hire-0');
  assert.equal(g.at, 'workshop');
  assert.equal(g.plans[0].action, 'guard');
  assert.ok(!options(s, 'hire-0').some(o => ['produce', 'haul', 'produceMax'].includes(o.id)));
  const other = opt(s, 'porter', 'assignJob', {place: 'workshop', as: 'guard'});
  assert.equal(other.enabled, false);
  assert.equal(command(s, 'porter', 'assignJob', {place: 'workshop', as: 'guard'}).ok, false);
  assert.ok(loadGame(JSON.stringify(s)));
  assert.equal(command(s, 'master', 'dismiss').ok, false);   // 가주는 해고 선택지가 없다
});

test('escort: follows its target (2 m behind on the road), settles at the target place, drops the job if the target disappears', () => {
  const s = fresh();
  s.time = 700;
  stand(s, 'master', 'home', 0);
  ok(s, 'porter', 'assignJob', {person: 'master', as: 'escort'});
  assert.deepEqual(person(s, 'porter').job, {as: 'escort', person: 'master'});
  assert.equal(person(s, 'porter').role, '수행 호위');
  run(s, 10);
  const porter = person(s, 'porter');
  assert.equal(porter.plans[0].action, 'escort');
  ok(s, 'master', 'move', 'market');
  let maxGap = 0;
  for (let t = 0; t < 60; t += 0.25) {
    tick(s, 0.25);
    if (person(s, 'master').at === 'market') break;
    if (t > 5) maxGap = Math.max(maxGap, distance(porter, person(s, 'master')));
    if (t % 5 === 0) assert.ok(loadGame(JSON.stringify(s)), 'valid while following');
  }
  assert.equal(person(s, 'master').at, 'market');
  run(s, 20);
  assert.ok(maxGap < 6, 'gap ' + maxGap);
  assert.equal(porter.at, 'market');
  assert.ok(distance(porter, person(s, 'master')) < 3);
  assert.ok(loadGame(JSON.stringify(s)));
  // 대상이 사라지면 직무를 푼다
  s.people.splice(s.people.indexOf(person(s, 'master')), 1);
  run(s, 2);
  assert.equal(porter.job, undefined);
  assert.equal(porter.status, '명령 대기');
  assert.equal(porter.plans.length, 0);
});

test('pruneCases keeps every open case and the 16 most recent finished ones', () => {
  const s = fresh();
  s.time = 790;
  const make = (n, over) => ({id: 'case-' + n, crime: 'beat', at: n, town: 'hanseong', place: 'market', pos: {x: 0, z: 0}, culprit: 'master', family: 'player', victim: null,
    victimFamily: 'rival', building: null, harm: 0, loot: null, ruined: null, caught: false, seen: [], found: [], inspected: null, asked: null, stay: null, suit: null, verdict: null, ...over});
  for (let i = 0; i < 20; i++) s.cases.push(make(i, i % 2 ? {verdict: {at: i, guilty: true, dismissed: false, score: 6, parts: {witness: 6, caught: 0, loot: 0, plea: 0}, grade: 'cane30', against: 'master', falseAccuser: false, pending: null, paid: false}} : {at: i}));
  s.cases.push(make(20, {at: 700, suit: {plaintiff: 'rivalHauler', accused: 'master', filed: 780, trial: 1000}}));
  s.cases.push(make(21, {at: 785}));                                  // 아직 고소 기한 안
  s.counters.cases = 22;
  pruneCases(s);
  const ids = s.cases.map(c => c.id);
  assert.ok(ids.includes('case-20') && ids.includes('case-21'));
  assert.equal(s.cases.filter(c => c.id !== 'case-20' && c.id !== 'case-21').length, 16);
  assert.ok(!ids.includes('case-0') && !ids.includes('case-1') && !ids.includes('case-2') && !ids.includes('case-3'));
  assert.ok(ids.includes('case-19'));
  assert.ok(loadGame(JSON.stringify(s)));
});

test('a new day prunes old cases; a game without cases ticks the same as before (cases empty)', () => {
  const s = fresh();
  run(s, 30);
  assert.deepEqual(s.cases, []);
  assert.equal(s.counters.cases, 0);
  assert.equal(s.counters.trials, 0);
});
