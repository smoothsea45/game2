// 6-3 AI 공작·송사와 균형: 615초 전 없음 · 1 출석 · 2 고소(탐문 먼저) · 3 회유 · 4 호위 · 5 공작(rob·wreck, 하루 한 번) · 형 집행 중 건너뛰기 ·
// 균형 1(강탈 확률 0.5·0.25) · 균형 2(증인 수별 판결) · 새 goal 저장 왕복.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, loadGame, tick} from '../simulation.mjs';
import {ai, setAiTrace} from '../engine/ai.mjs';
import {scoreParts, trialAfter} from '../engine/court.mjs';
import {assaultOdds, seenAt} from '../engine/crime.mjs';
import {address} from '../engine/ledger.mjs';
import {addOpinion} from '../engine/relations.mjs';
import {carryAddress, headOf} from '../engine/steps.mjs';
import {law} from '../data/law.mjs';
import {doorstep} from '../world.mjs';
import {person} from './support/operating.mjs';

const stand = (s, id, place, offset) => {
  const p = person(s, id);
  if (offset !== undefined) p.doorOffset = offset;
  return Object.assign(p, doorstep(id, place), {at: place, target: null, path: [], plans: [], status: '명령 대기'});
};
const run = (s, seconds, each, step = 1) => {
  const end = s.time + seconds;
  while (s.time < end - 1e-9) { tick(s, step); if (each?.(s)) return true; }
  return false;
};
const traced = fn => { const log = []; setAiTrace(e => log.push(e)); try { fn(); } finally { setAiTrace(null); } return log; };
const text = (log, family) => log.filter(e => e.family === family).map(e => e.text).join(' / ');
const roundTrip = s => { const back = loadGame(JSON.stringify(s)); assert.ok(back, 'save accepted'); assert.equal(JSON.stringify(back), JSON.stringify(s)); return back; };
const CRIME_ACTIONS = ['appear', 'inquire', 'sue', 'rob', 'wreck', 'hireGuard'];

// 직접 만든 사건(시나리오 인물 id 사용). 기본: 박 가문 박만길이 최 가문 언년의 짐을 강탈.
function mk(s, over = {}) {
  const c = {id: 'case-' + s.counters.cases, crime: 'rob', at: s.time, town: 'hanseong', place: 'market', pos: {x: 16, z: 4}, culprit: 'rival', family: 'rival',
    victim: 'choeHauler', victimFamily: 'choe', building: null, harm: 10, loot: null, ruined: null, caught: false, seen: [], found: [], inspected: null, asked: null, stay: null,
    suit: null, verdict: null, ...over};
  s.counters.cases += 1;
  s.cases.push(c);
  return c;
}
// 615초 뒤 시험대: 최덕보(choe)가 시전에 서 있고 AI 목표는 비어 있다.
function bench(time = 640) {
  const s = fresh();
  run(s, time - s.time, undefined, 5);
  for (const f of ['rival', 'choe']) s.families[f].goal = null;
  stand(s, 'rival', 'market', -1.2);
  stand(s, 'choe', 'market', 1.2);
  s.families.choe.purse = 40;
  return s;
}
const crimeGoal = (s, family) => (CRIME_ACTIONS.includes(s.families[family].goal?.action) ? s.families[family].goal : null);

test('(a) before 615 seconds no AI family sets any appear, inquire, sue, rob, wreck or guard goal', () => {
  const s = fresh();
  s.families.choe.purse = 200;
  s.families.rival.purse = 200;
  const c = mk(s, {caught: true, seen: ['master'], found: ['master'], victim: 'choeHauler'});
  c.suit = {plaintiff: 'choe', accused: 'rival', filed: 0, trial: 700};
  s.opinions.choe = {rival: -60};
  s.ledger.produce(address('rival', 'rival', 'shelf', 'paper'), 6);
  run(s, 614 - s.time, t => { for (const f of ['rival', 'choe']) assert.equal(crimeGoal(t, f), null, f + ' @' + t.time); });
  // 문이 열리면(615 뒤) 걸린다
  const log = traced(() => run(s, 40));
  assert.ok(log.some(e => e.family === 'choe' && e.rule === 'crime'), text(log, 'choe'));
});

test('(b) appear: plaintiff and defendant AIs walk to the court 120 seconds before the trial (overriding goals) and are there at the verdict', () => {
  const s = bench(600 + 29);
  const c = mk(s, {caught: true});
  const filed = 630;
  c.suit = {plaintiff: 'choe', accused: 'rival', filed, trial: 750};      // 09:00
  assert.equal(c.suit.trial, 750);
  run(s, c.suit.trial - law.ai.lead - 2 - s.time);
  for (const f of ['rival', 'choe']) s.families[f].goal = {action: 'present', target: {holder: 'nb-0'}, at: 'market'};
  assert.equal(person(s, 'rival').at === 'gwana', false);
  run(s, 3);
  assert.deepEqual([s.families.choe.goal?.action, s.families.choe.goal?.target, s.families.choe.goal?.person], ['appear', {case: c.id}, 'choe']);
  assert.deepEqual([s.families.rival.goal?.action, s.families.rival.goal?.person], ['appear', 'rival']);
  run(s, c.suit.trial - 1 - s.time);
  for (const id of ['choe', 'rival']) assert.equal(person(s, id).at, 'gwana', id + ' waits at the court');
  run(s, 3);
  assert.ok(c.verdict, 'verdict');
  assert.equal(c.verdict.dismissed, false, 'plaintiff was present');
  assert.equal(c.verdict.guilty, true);
  assert.equal(s.families.choe.goal?.action === 'appear', false, 'goal released after the verdict');
});

test('(c) sue: asks the people who saw first, sues the culprit at the court when the expected score is >= 4; unknown culprit or score < 4 = no suit', () => {
  const s = bench();
  s.families.choe.purse = 40;
  const head = headOf(s, 'choe');
  const c = mk(s, {seen: ['master', 'porter']});
  person(s, 'choe').abilities.charm = person(s, 'rival').abilities.charm;
  const log = traced(() => run(s, 240, t => c.suit !== null));
  assert.ok(c.found.length === 2, 'inquired first: ' + text(log, 'choe'));
  assert.ok(c.suit, 'sued: ' + text(log, 'choe'));
  assert.deepEqual([c.suit.plaintiff, c.suit.accused], ['choe', 'rival']);
  assert.ok(log.findIndex(e => e.text.startsWith('탐문 goal')) < log.findIndex(e => e.text.startsWith('고소 goal')));
  assert.equal(head.at, 'gwana');
  const sc = scoreParts(s, c, head, person(s, 'rival'), true);
  assert.ok(sc.witness + sc.caught + sc.loot + sc.plea >= 4);

  // 범인을 모른다(본 사람도 없다) → 고소하지 않는다
  const a = bench();
  person(a, 'choe').abilities.charm = person(a, 'rival').abilities.charm + 2;
  const unknown = mk(a, {seen: [], found: [], caught: false});
  run(a, 120);
  assert.equal(unknown.suit, null);
  assert.equal(crimeGoal(a, 'choe'), null);

  // 증인 하나(3) + 변론 0 = 3 < 4 → 고소하지 않는다
  const b = bench();
  person(b, 'choe').abilities.charm = person(b, 'rival').abilities.charm;
  const weak = mk(b, {seen: ['master'], found: ['master']});
  b.time += 0;
  run(b, 120);
  assert.equal(weak.suit, null);
  // 변론 +1이면 4 → 고소한다
  const d = bench();
  person(d, 'choe').abilities.charm = person(d, 'rival').abilities.charm + 1;
  const edge = mk(d, {seen: ['master'], found: ['master']});
  run(d, 200, t => edge.suit !== null);
  assert.ok(edge.suit, 'one witness plus plea +1 = 4');
});

test('(d) soothe: gifts to a witness only when the gifts can bring its opinion under the silence line by the trial day; unreachable = no gift', () => {
  const build = opinion => {
    const s = bench();
    s.families.rival.purse = 40;
    // 7-1: 한 가문이 615초 뒤 박 가문을 헐뜯어 매리 사건과 소문(호감 -2)이 먼저 생긴다. 이 시험은 호감 15 → 문턱 20 계산을 재므로 그 사건·소문은 치운다.
    s.cases.length = 0; s.rumors.length = 0;
    const c = mk(s, {seen: ['master'], found: ['master'], victimFamily: 'choe'});
    c.suit = {plaintiff: 'choe', accused: 'rival', filed: 640, trial: 1110};
    s.opinions.master = {rival: opinion};
    stand(s, 'master', 'market', 0.3);
    return {s, c};
  };
  const reach = build(15);
  const log = traced(() => run(reach.s, 100, t => (t.opinions.master?.rival ?? 0) > 15));
  assert.ok((reach.s.opinions.master.rival ?? 0) > 15, 'gifted: ' + text(log, 'rival'));
  assert.ok(text(log, 'rival').includes('회유 goal'));
  const far = build(-100);
  const log2 = traced(() => run(far.s, 100));
  assert.equal(text(log2, 'rival').includes('회유 goal'), false);
  assert.equal(far.s.gifted.master?.rival, undefined, 'no gift given');
  // 이미 침묵 문턱 이상이면(증인 노릇을 안 함) 줄 필요가 없다
  const high = build(25);
  const log3 = traced(() => run(high.s, 60));
  assert.equal(text(log3, 'rival').includes('회유 goal'), false);
});

test('(e) guard: a wrecked building gets one guard, a robbed person one escort; one guard per family', () => {
  const s = bench();
  s.families.choe.purse = 60;
  mk(s, {crime: 'wreck', victim: null, building: 'tavern', place: 'tavern', ruined: {item: 'rice', qty: 2}});
  const log = traced(() => run(s, 200, t => t.people.some(p => p.family === 'choe' && p.job?.as === 'guard')));
  const guard = s.people.find(p => p.family === 'choe' && p.job?.as === 'guard');
  assert.ok(guard, text(log, 'choe'));
  assert.deepEqual(guard.job, {as: 'guard', place: 'tavern'});
  run(s, 200);
  assert.equal(s.people.filter(p => p.family === 'choe' && ['guard', 'escort'].includes(p.job?.as)).length, 1, 'one per family');

  const t = bench();
  t.families.choe.purse = 60;
  mk(t, {crime: 'rob', victim: 'choeHauler'});
  const log2 = traced(() => run(t, 200, u => u.people.some(p => p.family === 'choe' && p.job?.as === 'escort')));
  const escort = t.people.find(p => p.family === 'choe' && p.job?.as === 'escort');
  assert.ok(escort, text(log2, 'choe'));
  assert.deepEqual(escort.job, {as: 'escort', person: 'choeHauler'});

  const u = bench();
  u.families.choe.purse = 0;                  // 일급 x 4 + 10 = 26 미만
  mk(u, {crime: 'rob', victim: 'choeHauler'});
  run(u, 30);
  assert.equal(u.people.some(p => p.family === 'choe' && ['guard', 'escort'].includes(p.job?.as)), false);
});

// 공작 시험대: 최 가문이 가해자, 박 가문이 대상. 박 가문 수레꾼(hire-0)을 길 위에 세운다.
function sabotage(time = 640) {
  const s = bench(time);
  s.families.choe.purse = 150;                 // 공작 지갑 문턱 120(7-3) 위, 최 납속 문턱(60 + 120) 아래
  s.opinions.choe = {rival: -40};
  s.families.rival.purse = 100;
  return s;
}
const hauler = (s, x = 45, z = 0) => {
  const q = person(s, 'hire-0');
  Object.assign(q, {x, z, at: null, target: null, path: [{x: x + 30, z}], plans: [], status: '명령 대기'});
  s.ledger.produce(carryAddress(q, 'paper'), 6);
  Object.assign(s.routes['route-2'], {from: 'market', to: 'yangju', item: 'paper', qty: 6});
  return q;
};
const freeze = s => { for (const id of ['rival', 'rivalCrafter', 'rivalHauler', 'master', 'porter', 'apprentice', 'hire-0']) stand(s, id, 'workshop', 0.2); };

test('(f) sabotage: needs envy or dislike and a purse of 120 (7-3); a lone cart driver on the road is robbed, otherwise an unguarded shop is wrecked; once a day', () => {
  // 조건 없음: 호감 0, 순자산 비슷 → 안 한다
  const none = sabotage();
  none.opinions.choe = {rival: 0};
  none.families.rival.purse = 0;               // 최 지갑을 120 위로 올렸으니 시기(2배)가 안 걸리게 박 지갑을 비운다
  hauler(none);
  const l1 = traced(() => run(none, 60));
  assert.equal(l1.some(e => e.family === 'choe' && /강탈|훼방/.test(e.text)), false, text(l1, 'choe'));
  // 지갑 120 미만 → 안 한다
  const poor = sabotage();
  poor.families.choe.purse = 119;
  hauler(poor);
  const l2 = traced(() => run(poor, 60));
  assert.equal(l2.some(e => e.family === 'choe' && /강탈|훼방/.test(e.text)), false);
  // 시기(순자산 2배)만으로도 대상이 된다
  const envy = sabotage();
  envy.opinions.choe = {rival: 0};
  envy.families.rival.purse = 5000;
  for (const r of envy.residents) r.court = {by: 'nobody', progress: 0, last: null};     // 구혼 goal이 자리를 먼저 차지하지 않게
  hauler(envy);
  const l3 = traced(() => run(envy, 40, t => t.families.choe.goal?.action === 'rob'));
  assert.ok(l3.some(e => e.family === 'choe' && e.text.startsWith('강탈 goal')), text(l3, 'choe'));

  // 길 위 본 사람 없는 수레꾼 → 강탈 추적 → 사건
  const s = sabotage();
  const q = hauler(s);
  assert.deepEqual(seenAt(s, {place: null, pos: q}, s.people.filter(p => ['rival', 'choe'].includes(p.family)).map(p => p.id)), []);
  const log = traced(() => run(s, 150, t => t.cases.some(c => c.crime === 'rob' && c.family === 'choe'), 0.5));
  const c = s.cases.find(x => x.crime === 'rob' && x.family === 'choe');
  assert.ok(c, text(log, 'choe') + ' goal=' + JSON.stringify(s.families.choe.goal));
  assert.equal(c.culprit, 'choe');
  assert.equal(c.victimFamily, 'rival');
  assert.equal(s.families.choe.goal?.action === 'rob', false, 'goal released');
  // 같은 날 두 번째는 없다
  run(s, 200);
  assert.equal(s.cases.filter(x => x.family === 'choe' && ['beat', 'rob', 'wreck'].includes(x.crime)).length, 1);

  // 수레꾼이 없으면 지킴 없는 건물 훼방
  const w = sabotage();
  freeze(w);
  stand(w, 'hire-0', 'workshop', 0.4);
  w.ledger.produce(address('rival', 'rival', 'shelf', 'paper'), 6);
  const log4 = traced(() => run(w, 200, t => t.cases.some(x => x.crime === 'wreck' && x.family === 'choe'), 0.5));
  const wc = w.cases.find(x => x.crime === 'wreck' && x.family === 'choe');
  assert.ok(wc, text(log4, 'choe') + ' goal=' + JSON.stringify(w.families.choe.goal));
  assert.equal(wc.building, 'rival');
  assert.ok(wc.ruined?.qty > 0);
  // 호위꾼이 지키면 훼방 goal을 걸지 않는다
  const g = sabotage();
  freeze(g);
  stand(g, 'hire-0', 'workshop', 0.4);
  g.ledger.produce(address('rival', 'rival', 'shelf', 'paper'), 6);
  person(g, 'rivalCrafter').job = {as: 'guard', place: 'rival'};
  const log5 = traced(() => run(g, 60));
  assert.equal(log5.some(e => e.family === 'choe' && e.text.startsWith('훼방 goal')), false);
});

test('(g) a head serving a sentence is never called: no act for that person, goals dropped', () => {
  const s = bench(700);
  const head = person(s, 'rival');
  head.sentence = {grade: 'labor', until: s.time + 720, place: 'gwana'};
  Object.assign(head, doorstep('rival', 'gwana'), {at: 'gwana', path: [], plans: []});
  s.families.rival.purse = 400;
  s.opinions.rival = {choe: -50};
  const calls = [];
  const act = (state, p, cmd, target) => { calls.push([p.id, cmd, JSON.stringify(target)]); return {ok: false, message: 'x'}; };
  const goals = [{action: 'court', target: {resident: 'res-3'}, at: 'market', person: 'rival'}, {action: 'present', target: {holder: 'nb-0'}, at: 'market'},
    {action: 'hire', target: {place: 'rival', as: 'crafter'}, at: 'market'}, {action: 'inquire', target: {case: 'case-0'}, at: 'market', person: 'rival'}, {action: 'apply', target: {office: 'haengsu'}, at: 'market', person: 'rival'}];
  mk(s, {victimFamily: 'rival', family: 'choe', culprit: 'choe', victim: 'rival', seen: ['master'], caught: true});
  for (const g of goals) {
    s.families.rival.goal = g;
    ai.merchant(s, 'rival', act, false);
    assert.equal(s.families.rival.goal === g, false, g.action + ' dropped');
  }
  s.families.rival.goal = null;
  for (let t = 0; t < 30; t++) { s.time = 700 + t; ai.merchant(s, 'rival', act, t === 0); }
  assert.deepEqual(calls.filter(c => c[0] === 'rival'), []);
  assert.equal(s.families.rival.goal?.person === 'rival', false);
  // 형이 끝나면 다시 쓴다
  delete head.sentence;
  s.families.rival.goal = null;
  for (let t = 0; t < 30; t++) { s.time = 800 + t; ai.merchant(s, 'rival', act, false); }
  assert.ok(calls.some(c => c[0] === 'rival'), 'after the sentence the head acts again');
});

// 시험대: 윤서진(master)이 박 가문 짐꾼(rivalHauler)을 시전에서 만난다.
function arena() {
  const s = fresh();
  s.time = 700;
  stand(s, 'master', 'market', 0);
  stand(s, 'rivalHauler', 'market', 1.3);
  delete person(s, 'rivalHauler').job;
  return s;
}

test('(h) balance 1: robbery odds 0.5 at equal martial arts, 0.25 against a martial-5 guard', () => {
  const s = arena();
  const thief = person(s, 'master'), target = person(s, 'rivalHauler');
  thief.abilities.martial = 3;
  target.abilities.martial = 3;
  assert.equal(assaultOdds(s, thief, target).chance, 0.5);
  const guard = person(s, 'rivalCrafter');
  guard.job = {as: 'escort', person: 'rivalHauler'};
  guard.abilities.martial = law.guard.martial;
  assert.equal(law.guard.martial, 5);
  stand(s, 'rivalCrafter', 'market', 0.1);
  const o = assaultOdds(s, thief, target);
  assert.equal(o.guards.length, 1);
  assert.ok(Math.abs(o.chance - 0.25) < 1e-9, String(o.chance));
});

// 재판 시험대(6-2 시험과 같은 방식)
function trialBench() {
  const s = fresh();
  s.time = 700;
  stand(s, 'master', 'gwana', 0);
  for (const id of ['choeHauler', 'choeCrafter']) { delete person(s, id).job; stand(s, id, 'market'); }
  return s;
}
function judged(over, charmGap, absent = false) {
  const s = trialBench();
  const c = mk(s, {culprit: 'rival', family: 'rival', victim: 'porter', victimFamily: 'player', ...over});
  person(s, 'master').abilities.charm = person(s, 'rival').abilities.charm + charmGap;
  c.suit = {plaintiff: 'master', accused: 'rival', filed: Math.floor(s.time), trial: trialAfter(Math.floor(s.time))};
  s.time = c.suit.trial - 1;
  stand(s, 'master', 'gwana');
  if (!absent) stand(s, 'rival', 'gwana');
  run(s, 3, undefined, 0.5);
  assert.ok(c.verdict);
  return c.verdict;
}

test('(i) balance 2: two witnesses = guilty even with plea -2, one witness is decided by the plea, none = not guilty', () => {
  const two = judged({found: ['choeHauler', 'choeCrafter']}, -2);
  assert.deepEqual([two.parts.witness, two.parts.plea, two.score, two.guilty], [6, -2, 4, true]);
  const oneLead = judged({found: ['choeHauler']}, 1);
  assert.deepEqual([oneLead.score, oneLead.guilty], [4, true]);
  const oneEven = judged({found: ['choeHauler']}, 0);
  assert.deepEqual([oneEven.score, oneEven.guilty], [3, false]);
  const oneBehind = judged({found: ['choeHauler']}, -1);
  assert.deepEqual([oneBehind.score, oneBehind.guilty], [2, false]);
  const none = judged({found: []}, 5);
  assert.deepEqual([none.parts.witness, none.score, none.guilty], [0, 2, false]);
  const absent = judged({found: []}, 0, true);
  assert.deepEqual([absent.parts.plea, absent.score, absent.guilty], [2, 2, false], 'even an absent defendant is safe without evidence');
});

test('(j) the new goal shapes survive save and load unchanged; malformed ones are refused', () => {
  const s = bench(700);
  const shapes = [
    ['rival', {action: 'appear', target: {case: 'case-0'}, at: 'gwana', person: 'rival'}],
    ['rival', {action: 'inquire', target: {case: 'case-0'}, at: 'market', person: 'rival'}],
    ['rival', {action: 'sue', target: {case: 'case-0', accused: 'choe'}, at: 'gwana', person: 'rival'}],
    ['rival', {action: 'rob', target: {person: 'choeHauler', until: 800}, at: 'tavern', person: 'rival'}],
    ['rival', {action: 'wreck', target: {place: 'tavern', until: 820}, at: 'tavern', person: 'rival'}],
    ['choe', {action: 'hireGuard', target: {place: 'tavern', as: 'guard'}, at: 'market'}],
    ['choe', {action: 'hireGuard', target: {person: 'choeHauler', as: 'escort'}, at: 'market'}],
    ['rival', {action: 'present', target: {holder: 'master'}, at: 'market'}]
  ];
  for (const [family, goal] of shapes) {
    const t = JSON.parse(JSON.stringify(s));
    t.families[family].goal = goal;
    const back = loadGame(JSON.stringify(t));
    assert.ok(back, goal.action + ' accepted');
    assert.deepEqual(back.families[family].goal, goal);
    assert.equal(JSON.stringify(back), JSON.stringify(t));
  }
  const bad = [
    ['rival', {action: 'rob', target: {person: 'choeHauler'}, at: 'tavern', person: 'rival'}],
    ['rival', {action: 'wreck', target: {place: 'nowhere', until: 820}, at: 'tavern', person: 'rival'}],
    ['rival', {action: 'sue', target: {case: 'case-0'}, at: 'gwana', person: 'rival'}],
    ['rival', {action: 'appear', target: {case: 'case-0', extra: 1}, at: 'gwana', person: 'rival'}],
    ['rival', {action: 'appear', target: {case: 'case-0'}, at: 'gwana'}],
    ['choe', {action: 'hireGuard', target: {place: 'tavern', as: 'crafter'}, at: 'market'}],
    ['choe', {action: 'hireGuard', target: null, at: 'market'}],
    ['choe', {action: 'hireGuard', target: {person: 'choeHauler', as: 'escort'}, at: 'market', person: 'choe'}]
  ];
  for (const [family, goal] of bad) {
    const t = JSON.parse(JSON.stringify(s));
    t.families[family].goal = goal;
    assert.equal(loadGame(JSON.stringify(t)), null, JSON.stringify(goal));
  }
  // 진행 중 저장: 실제로 걸린 공작 goal이 저장 왕복 뒤에도 같다
  const w = sabotage();
  freeze(w);
  stand(w, 'hire-0', 'workshop', 0.4);
  w.ledger.produce(address('rival', 'rival', 'shelf', 'paper'), 6);
  run(w, 60, t => t.families.choe.goal?.action === 'wreck', 0.5);
  assert.equal(w.families.choe.goal?.action, 'wreck');
  const back = roundTrip(w);
  assert.deepEqual(back.families.choe.goal, w.families.choe.goal);
  run(w, 20, undefined, 0.5);
  run(back, 20, undefined, 0.5);
  assert.equal(JSON.stringify(back), JSON.stringify(w));
});
