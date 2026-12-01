// 7-2 고을: 양주 관아 재판, 포졸 순찰·본 사람·현행범, 익명 투서, 향청 좌수 장세 감면, 저장 왕복.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, edictsAt, fresh, loadGame, options, patrolAt, tick} from '../simulation.mjs';
import {actions} from '../engine/actions.mjs';
import {courtOf, scoreParts, trialAfter} from '../engine/court.mjs';
import {recordCase} from '../engine/crime.mjs';
import {isPatrol, patrolIds, patrolsNear} from '../engine/patrol.mjs';
import {offices, appoint} from '../data/offices.mjs';
import {law} from '../data/law.mjs';
import {doorstep, distance} from '../world.mjs';
import {clock} from '../engine/steps.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, id + ' ' + cmd + ': ' + r.message); return r; };
const opt = (s, id, name, target) => options(s, id).find(o => o.id === name && (target === undefined || JSON.stringify(o.target) === JSON.stringify(target)));
const stand = (s, id, place, offset) => {
  const p = person(s, id);
  if (offset !== undefined) p.doorOffset = offset;
  return Object.assign(p, doorstep(id, place), {at: place, target: null, path: [], plans: [], status: '명령 대기'});
};
const roundTrip = s => { const back = loadGame(JSON.stringify(s)); assert.ok(back, 'save accepted'); assert.equal(JSON.stringify(back), JSON.stringify(s)); return back; };
const run = (s, seconds, step = 0.5) => { for (let t = 0; t < seconds; t += step) tick(s, step); };
const hanseong = {x: 0, z: 0};

// 직접 만든 사건.
function mk(s, over = {}) {
  const c = {id: 'case-' + s.counters.cases, crime: 'rob', at: s.time, town: 'hanseong', place: 'market', pos: {x: 16, z: 4}, culprit: 'rival', family: 'rival',
    victim: 'master', victimFamily: 'player', building: null, harm: 10, loot: null, ruined: null, caught: false, seen: over.found ?? [], found: [], inspected: null, asked: null, stay: null,
    suit: null, verdict: null, ...over};
  s.counters.cases += 1;
  s.cases.push(c);
  return c;
}
function bench(time = 700) {
  const s = fresh();
  s.time = time;
  for (const p of s.people) if (p.id !== 'master' && p.id !== 'rival') { delete p.job; p.plans = []; }
  return s;
}
// 포졸이 hanseong 길 한가운데(x=0)에 있는 시각(rest 20 + 16m/1 = 36초, 주기 104).
const midTime = 36 + 104 * 7;

test('양주 사건은 양주 관아에서만 검험·고소하고 한성 사건은 한성 관아 그대로', () => {
  const s = bench();
  const yang = mk(s, {crime: 'beat', town: 'yangju', place: 'yangju', pos: {x: 70, z: 0}});
  const han = mk(s, {crime: 'beat'});
  assert.equal(courtOf(yang), 'yangjuGwana');
  assert.equal(courtOf(han), 'gwana');
  stand(s, 'master', 'gwana');
  assert.deepEqual(options(s, 'master').filter(o => o.id === 'inspect').map(o => o.target.case), [han.id]);
  assert.ok(options(s, 'master').filter(o => o.id === 'sue').every(o => o.target.case === han.id));
  stand(s, 'master', 'yangjuGwana');
  assert.deepEqual(options(s, 'master').filter(o => o.id === 'inspect').map(o => o.target.case), [yang.id]);
  const sue = options(s, 'master').filter(o => o.id === 'sue');
  assert.ok(sue.length > 0 && sue.every(o => o.target.case === yang.id));
});

test('양주 재판은 양주 관아에 출석해야 하고 노역도 양주 관아에서 한다', () => {
  const s = bench();
  const c = mk(s, {crime: 'rob', town: 'yangju', place: 'yangju', pos: {x: 70, z: 0}, found: ['choeHauler', 'choeCrafter'], caught: true});
  c.suit = {plaintiff: 'master', accused: 'rival', filed: 700, trial: trialAfter(700)};
  s.time = c.suit.trial - 1;
  stand(s, 'master', 'gwana'); stand(s, 'rival', 'yangjuGwana');
  run(s, 3);
  assert.equal(c.verdict.dismissed, true, '한성 관아에 서 있으면 출석이 아니다');
  const t = bench();
  const d = mk(t, {crime: 'rob', town: 'yangju', place: 'yangju', pos: {x: 70, z: 0}, found: ['choeHauler', 'choeCrafter'], caught: true});
  d.suit = {plaintiff: 'master', accused: 'rival', filed: 700, trial: trialAfter(700)};
  t.time = d.suit.trial - 1;
  stand(t, 'master', 'yangjuGwana'); stand(t, 'rival', 'yangjuGwana');
  run(t, 3);
  assert.equal(d.verdict.guilty, true);
  assert.deepEqual([person(t, 'rival').sentence.grade, person(t, 'rival').sentence.place, person(t, 'rival').at], ['labor', 'yangjuGwana', 'yangjuGwana']);
  assert.equal(t.rumors.at(-1).kind, 'verdict');
  assert.equal(t.rumors.at(-1).place, 'yangjuGwana');
});

test('patrolAt: 시각만의 결정적 함수, 경로 위, 양 끝에서 rest초 멈춤', () => {
  const s = {time: 0};
  assert.deepEqual(patrolAt({time: 123.4}, 'yangju'), patrolAt({time: 123.4}, 'yangju'));
  for (const town of Object.keys(law.patrol.routes)) {
    const [[ax, az], [bx, bz]] = law.patrol.routes[town];
    for (let t = 0; t < 400; t += 3.7) {
      const p = patrolAt({time: t}, town);
      assert.ok(Math.abs((p.x - ax) * (bz - az) - (p.z - az) * (bx - ax)) < 1e-6, 'on the line');
      assert.ok(p.x >= Math.min(ax, bx) - 1e-9 && p.x <= Math.max(ax, bx) + 1e-9);
    }
    const len = Math.hypot(bx - ax, bz - az), leg = len / law.patrol.speed;
    const a = patrolAt({time: 1}, town), b = patrolAt({time: law.patrol.rest - 1}, town);
    assert.deepEqual([a.x, a.z, a.walking], [b.x, b.z, false]);
    const end1 = patrolAt({time: law.patrol.rest + leg + 1}, town), end2 = patrolAt({time: 2 * law.patrol.rest + leg - 1}, town);
    assert.deepEqual([end1.x, end1.z, end1.walking], [end2.x, end2.z, false]);
    assert.equal(patrolAt({time: law.patrol.rest + leg / 2}, town).walking, true);
  }
  assert.deepEqual(patrolIds, ['patrol-hanseong', 'patrol-yangju']);
  assert.ok(isPatrol('patrol-yangju') && !isPatrol('master'));
  assert.equal(s.time, 0);
});

test('포졸 반경 10 안이면 본 사람, 6 안이면 현행범(구타), 매리는 현행범 아님, 소문에는 포졸이 없다', () => {
  const s = bench(midTime);
  const rival = person(s, 'rival'), at = patrolAt(s, 'hanseong');
  assert.ok(Math.abs(at.x) < 1e-6);
  const place = (x) => Object.assign(rival, {at: null, path: [], plans: [], x, z: 0});
  // 9m 밖 → 본 사람만(근처 행인 한 명을 세워 소문이 나게 한다)
  Object.assign(person(s, 'choeHauler'), {at: null, path: [], plans: [], x: 8, z: 1});
  place(8);
  const far = recordCase(s, {crime: 'beat', culprit: rival, victim: person(s, 'master'), victimFamily: 'player'});
  assert.ok(far.seen.includes('patrol-hanseong'));
  assert.equal(far.caught, false);
  place(3);
  const near = recordCase(s, {crime: 'beat', culprit: rival, victim: person(s, 'master'), victimFamily: 'player'});
  assert.ok(near.seen.includes('patrol-hanseong') && near.found.includes('patrol-hanseong'));
  assert.equal(near.caught, true);
  const talk = recordCase(s, {crime: 'slander', culprit: rival, victimFamily: 'player', rumor: false});
  assert.ok(talk.seen.includes('patrol-hanseong'));
  assert.equal(talk.caught, false);
  place(40);
  const gone = recordCase(s, {crime: 'beat', culprit: rival, victim: person(s, 'master'), victimFamily: 'player'});
  assert.ok(!gone.seen.includes('patrol-hanseong'));
  for (const r of s.rumors) assert.ok(!r.known.some(isPatrol), 'no patrol in rumor known');
  assert.ok(s.rumors.length > 0);
  assert.equal(patrolsNear(s, hanseong, 6).length, 1);
  assert.equal(patrolsNear(s, {x: 40, z: 0}, 10).length, 0);
});

test('포졸 증인은 호감 없이 3점이고 현행범이 겹치면 판결 문턱을 넘는다', () => {
  const s = bench();
  const c = mk(s, {crime: 'beat', seen: ['patrol-hanseong'], found: ['patrol-hanseong']});
  const parts = scoreParts(s, c, person(s, 'master'), person(s, 'rival'), true);
  assert.equal(parts.witness, 3);
  c.suit = {plaintiff: 'master', accused: 'rival', filed: 700, trial: trialAfter(700)};
  s.time = c.suit.trial - 1;
  stand(s, 'master', 'gwana'); stand(s, 'rival', 'gwana');
  run(s, 3);
  assert.equal(c.verdict.parts.witness, 3);
});

// 밤이고 포졸이 관아에서 멀리 있는 시각(관아 x≈-8, 한성 포졸은 길이 z=0 위).
function quietNight(from) {
  for (let t = from; t < from + 20000; t++) {
    const h = clock({time: t}).hour;
    if (!(h >= 19 || h < 5)) continue;
    let far = true;
    for (let u = t; u <= t + 14; u += 1) if (distance(patrolAt({time: u}, 'hanseong'), {x: -8, z: 0}) < 14) { far = false; break; }
    if (far) return t;
  }
  throw new Error('no quiet night');
}

test('투서: 낮엔 선택지 없음, 밤 관아에서 10초 뒤 소문 slander(들은 사람만 -3), 아무도 없으면 사건 없음', () => {
  const day = bench(700 - 700 % 360 + 20);
  stand(day, 'master', 'gwana');
  assert.equal(opt(day, 'master', 'denounce'), undefined);
  const s = bench(quietNight(700));
  stand(s, 'master', 'gwana');
  assert.ok(opt(s, 'master', 'denounce', {family: 'rival'}));
  assert.equal(opt(s, 'master', 'denounce', {family: 'player'}), undefined);
  stand(s, 'master', 'market');
  assert.equal(opt(s, 'master', 'denounce'), undefined, '관아가 아니면 없다');
  stand(s, 'master', 'gwana');
  ok(s, 'master', 'denounce', {family: 'rival'});
  const cases = s.cases.length, rumors = s.rumors.length;
  run(s, law.denounce.seconds + 1);
  assert.equal(s.rumors.length, rumors + 1);
  const r = s.rumors.at(-1);
  assert.deepEqual([r.kind, r.actor, r.about, r.heard, r.seen], ['slander', 'player', 'rival', law.denounce.heard, 0]);
  assert.equal(s.cases.length, cases, 'nobody there: no case');
});

test('투서: 다른 가문 사람이 관아에 있으면 사건 denounce(장 60), 피해 가문이 고소할 수 있다', () => {
  const s = bench(quietNight(700));
  stand(s, 'master', 'gwana'); stand(s, 'choeHauler', 'gwana');
  ok(s, 'master', 'denounce', {family: 'rival'});
  run(s, law.denounce.seconds + 1);
  const c = s.cases.at(-1);
  assert.deepEqual([c.crime, c.culprit, c.victimFamily, c.place, c.town], ['denounce', 'master', 'rival', 'gwana', 'hanseong']);
  assert.ok(c.seen.includes('choeHauler'));
  assert.equal(s.cases.filter(x => x.suit).length, 0, '투서 자체로 재판은 열리지 않는다');
  stand(s, 'rival', 'gwana');
  const sue = actions.sue.option(s, person(s, 'rival'));      // 피해 가문 쪽은 AI라 공개 options가 비어 있다
  assert.ok(sue.some(o => o.target.case === c.id && o.target.accused === 'master'));
  roundTrip(s);
});

test('투서: 포졸이 곁이면 사건이 되고 현행범이다', () => {
  const s = bench(36 + 104 * 7 + 360 * 3 - (36 + 104 * 7 + 360 * 3) % 360 + 190);
  // 포졸을 관아 곁으로 보내는 대신 관아 근처 시각을 찾는다.
  let t = s.time;
  while (distance(patrolAt({time: t + 5}, 'hanseong'), {x: -8, z: 0}) > 3 || !(clock({time: t}).hour >= 18 || clock({time: t}).hour < 6)) t++;
  s.time = t;
  stand(s, 'master', 'gwana');
  ok(s, 'master', 'denounce', {family: 'rival'});
  run(s, law.denounce.seconds + 1);
  const c = s.cases.at(-1);
  assert.equal(c?.crime, 'denounce');
  assert.ok(c.seen.includes('patrol-hanseong'));
});

test('좌수: 관직 3자리, 첫 낙점 1515, 낙점 장소 양주 관아', () => {
  const s = fresh();
  assert.equal(Object.keys(s.offices).length, 3);
  assert.equal(appoint.first.jwasu, 1515);
  assert.equal(s.offices.jwasu.next, 1515);
  assert.equal(offices.jwasu.place, 'yangjuGwana');
  assert.equal(offices.jwasu.power, 'toll');
});

test('좌수: 장세 감면은 양주 장터에서 하루 한 번, 효과(edict)가 생긴다', () => {
  const s = bench();
  Object.assign(s.offices.jwasu, {holder: 'master', since: 700, until: 700 + offices.jwasu.term, next: null, applicants: []});
  stand(s, 'master', 'market');
  assert.equal(opt(s, 'master', 'toll'), undefined, '양주 장터가 아니면 선택지가 없다');
  assert.equal(command(s, 'master', 'toll', {item: 'paper'}).ok, false);
  stand(s, 'master', 'yangju');
  const choice = opt(s, 'master', 'toll', {item: 'paper'});
  assert.ok(choice && choice.enabled);
  const r = ok(s, 'master', 'toll', {item: 'paper'});
  assert.match(r.message, /양주/);
  assert.equal(s.edicts.length, 1);
  assert.deepEqual([s.edicts[0].kind, s.edicts[0].market, s.edicts[0].item, s.edicts[0].office], ['toll', 'yangju', 'paper', 'jwasu']);
  assert.deepEqual(edictsAt(s, 'yangju').map(e => e.kind), ['toll']);
  assert.equal(command(s, 'master', 'toll', {item: 'cloth'}).ok, false, '하루 한 번');
  assert.equal(opt(s, 'master', 'toll', {item: 'cloth'}).enabled, false);
  roundTrip(s);
});

test('저장 왕복: denounce 사건·투서 소문·장세 edict가 있어도 같은 상태', () => {
  const s = bench();
  mk(s, {crime: 'denounce', town: 'hanseong', place: 'gwana', pos: {x: -8, z: 0}, culprit: 'master', family: 'player', victim: null, victimFamily: 'rival', seen: ['patrol-hanseong', 'choeHauler'], found: ['patrol-hanseong'], caught: true});
  Object.assign(s.offices.jwasu, {holder: 'master', since: 700, until: 700 + offices.jwasu.term, next: null, applicants: []});
  stand(s, 'master', 'yangju');
  ok(s, 'master', 'toll', {item: 'paper'});
  const back = roundTrip(s);
  assert.equal(back.cases.at(-1).crime, 'denounce');
  assert.equal(back.edicts.length, 1);
});
