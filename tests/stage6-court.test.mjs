// 6-2 송사: 탐문·검험·고소·출석·점수·형 집행·속전·반좌·장물 반환·배상·파직·형 집행 중 차단·매리, 완료 기준 대본 (가)(나)(다).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {casesView, command, courtView, fresh, loadGame, options, tick} from '../simulation.mjs';
import {startAction} from '../engine/actions.mjs';
import {askCount, trialAfter} from '../engine/court.mjs';
import {assaultRoll, deadlineOf} from '../engine/crime.mjs';
import {address} from '../engine/ledger.mjs';
import {addOpinion, witnesses} from '../engine/relations.mjs';
import {carried, carryAddress, clock} from '../engine/steps.mjs';
import {markets} from '../data/markets.mjs';
import {law} from '../data/law.mjs';
import {doorstep} from '../world.mjs';
import {conservedTick} from './support/conserved.mjs';
import {goTo, ok, person} from './support/operating.mjs';

const stand = (s, id, place, offset) => {
  const p = person(s, id);
  if (offset !== undefined) p.doorOffset = offset;
  return Object.assign(p, doorstep(id, place), {at: place, target: null, path: [], plans: [], status: '명령 대기'});
};
const opt = (s, id, name, target) => options(s, id).find(o => o.id === name && (target === undefined || JSON.stringify(o.target) === JSON.stringify(target)));
const run = (s, seconds, step = 1) => { for (let t = 0; t < seconds; t += step) tick(s, step); };
const clone = s => JSON.parse(JSON.stringify(s));
const roundTrip = s => { const back = loadGame(JSON.stringify(s)); assert.ok(back, 'save accepted'); assert.equal(JSON.stringify(back), JSON.stringify(s)); return back; };
const rollFor = (s, chance, win) => { while ((assaultRoll(s) < chance) !== win) s.counters.cases++; };
const paperBase = markets.market.paper.base;

// 직접 만든 사건(시나리오 인물 id 사용). 기본: 시전에서 박 가문 박만길이 윤 가문 돌석의 짐을 강탈.
function mk(s, over = {}) {
  const c = {id: 'case-' + s.counters.cases, crime: 'rob', at: s.time, town: 'hanseong', place: 'market', pos: {x: 16, z: 4}, culprit: 'rival', family: 'rival',
    victim: 'porter', victimFamily: 'player', building: null, harm: 10, loot: null, ruined: null, caught: false, seen: over.found ?? [], found: [], inspected: null, asked: null, stay: null,
    suit: null, verdict: null, ...over};
  s.counters.cases += 1;
  s.cases.push(c);
  return c;
}
// 시험대: 시간 700, 윤서진이 관아에, 최 가문 둘이 증인감.
function bench() {
  const s = fresh();
  s.time = 700;
  stand(s, 'master', 'gwana', 0);
  for (const id of ['choeHauler', 'choeCrafter']) { delete person(s, id).job; stand(s, id, 'market'); }
  delete person(s, 'porter').job;
  return s;
}
// 고소 기록을 직접 넣고(원고 윤서진, 피고 박만길) 재판 직전까지 시간을 둔다.
function filed(s, c, accused = 'rival', plaintiff = 'master') {
  c.suit = {plaintiff, accused, filed: Math.floor(s.time), trial: trialAfter(Math.floor(s.time))};
  s.time = c.suit.trial - 1;
  return c;
}
const judged = (s, c) => { run(s, 3, 0.5); assert.ok(c.verdict, 'verdict reached'); return c.verdict; };

test('inquire: finds 2 + trunc((insight - 3) / 2) witnesses (at least 1) in seen order, once per case per day', () => {
  const s = bench();
  const c = mk(s, {seen: ['choeHauler', 'choeCrafter', 'choe', 'rivalCrafter', 'rivalHauler']});
  stand(s, 'master', 'market', 0);
  const p = person(s, 'master');
  assert.equal(askCount(p), 2);
  p.abilities.insight = 7; assert.equal(askCount(p), 4);
  p.abilities.insight = 1; assert.equal(askCount(p), 1);
  p.abilities.insight = 3;
  ok(s, 'master', 'inquire', {case: c.id});
  assert.equal(c.found.length, 0, 'takes 20 seconds');
  run(s, law.inquire.seconds + 1);
  assert.deepEqual(c.found, ['choeHauler', 'choeCrafter']);
  assert.equal(c.asked, clock(s).day);
  const again = opt(s, 'master', 'inquire', {case: c.id});
  assert.equal(again.enabled, false);
  assert.match(again.detail, /오늘은 이미/);
  assert.equal(command(s, 'master', 'inquire', {case: c.id}).ok, false);
  s.time += 360;                                    // 이튿날 다시 물을 수 있다
  p.abilities.insight = 7;
  ok(s, 'master', 'inquire', {case: c.id});
  run(s, law.inquire.seconds + 1);
  assert.deepEqual(c.found, ['choeHauler', 'choeCrafter', 'choe', 'rivalCrafter', 'rivalHauler'], 'only three were left to find');
  roundTrip(Object.assign(s, {}));
});

test('inquire needs the case place or the town market; other families and finished cases get no option', () => {
  const s = bench();
  const c = mk(s, {seen: ['choeHauler']});
  assert.equal(opt(s, 'master', 'inquire', {case: c.id}).enabled, false);      // 관아에서는 안 된다
  assert.match(opt(s, 'master', 'inquire', {case: c.id}).detail, /시장|장소/);
  stand(s, 'master', 'market');
  assert.equal(opt(s, 'master', 'inquire', {case: c.id}).enabled, true);
  stand(s, 'rival', 'market');
  assert.equal(opt(s, 'rival', 'inquire'), undefined);                       // 피해 가문이 아니다
  c.verdict = {at: 1, guilty: false, dismissed: true, score: 0, parts: {witness: 0, caught: 0, loot: 0, plea: 0}, grade: null, against: null, falseAccuser: false, pending: null, paid: false};
  assert.equal(opt(s, 'master', 'inquire'), undefined);
});

test('inspect: the victim at the gwana within 360 s; sets inspected = harm; beat at 20 or more is judged one grade up', () => {
  const s = bench();
  const c = mk(s, {crime: 'beat', harm: 25, victim: 'porter'});
  assert.equal(opt(s, 'porter', 'inspect'), undefined, 'not at the gwana');
  stand(s, 'porter', 'gwana', 0.5);
  assert.equal(opt(s, 'master', 'inspect'), undefined, 'only the victim');
  ok(s, 'porter', 'inspect', {case: c.id});
  assert.equal(c.inspected, 25);
  assert.equal(opt(s, 'porter', 'inspect'), undefined, 'once');
  // 기한
  const late = mk(s, {crime: 'beat', harm: 25, at: s.time - 361});
  assert.equal(opt(s, 'porter', 'inspect', {case: late.id}).enabled, false);
  assert.equal(command(s, 'porter', 'inspect', {case: late.id}).ok, false);
  assert.equal(late.inspected, null);
  // 상처 20 이상이면 장 60, 아니면 태 30
  const test2 = inspected => {
    const t = bench();
    const k = mk(t, {crime: 'beat', caught: true, inspected});
    filed(t, k);
    stand(t, 'master', 'gwana'); stand(t, 'rival', 'gwana');
    t.families.rival.purse = 500;
    return judged(t, k).grade;
  };
  assert.equal(test2(25), 'rod60');
  assert.equal(test2(5), 'cane30');
  assert.equal(test2(null), 'cane30');
});

test('sue is off: past the deadline, already filed, immune office, wrong place, own family', () => {
  const s = bench();
  const c = mk(s, {seen: ['choeHauler']});
  const sue = (id = 'rival') => opt(s, 'master', 'sue', {case: c.id, accused: id});
  assert.equal(sue().enabled, true);
  assert.equal(sue('master'), undefined, 'not against own family');
  assert.equal(sue('rivalHauler'), undefined, 'adult kin only');
  // 면책 관직
  s.offices.pyeongsi = {...s.offices.pyeongsi, holder: 'choe', since: 600, until: 3000, applicants: []};
  assert.equal(sue('choe').enabled, false);
  assert.equal(sue('choe').detail, '평시서 관원은 재직 중 송사를 받지 않습니다.');
  assert.equal(command(s, 'master', 'sue', {case: c.id, accused: 'choe'}).ok, false);
  s.offices.pyeongsi.holder = null;
  s.offices.haengsu = {...s.offices.haengsu, holder: 'choe', since: 600, until: 3000, applicants: []};
  assert.equal(sue('choe').enabled, true, '행수는 면책이 아니다');
  // 장소
  stand(s, 'master', 'market');
  assert.equal(opt(s, 'master', 'sue'), undefined);
  stand(s, 'master', 'gwana');
  // 접수 → 같은 사건은 두 번 못 한다
  const r = ok(s, 'master', 'sue', {case: c.id, accused: 'rival'});
  assert.match(r.message, /재판은/);
  assert.equal(c.suit.accused, 'rival');
  assert.equal(c.suit.trial, trialAfter(c.suit.filed));
  assert.ok(c.suit.trial >= c.suit.filed + 180 && (c.suit.trial - 30) % 360 === 0);
  assert.equal(sue().enabled, false);
  assert.match(sue().detail, /이미 고소/);
  assert.equal(command(s, 'master', 'sue', {case: c.id, accused: 'rival'}).ok, false);
  // 기한
  const d = mk(s);
  s.time = d.at + 721;
  assert.equal(opt(s, 'master', 'sue', {case: d.id, accused: 'rival'}).enabled, false);
  assert.match(opt(s, 'master', 'sue', {case: d.id, accused: 'rival'}).detail, /기한/);
  s.time = d.at + 719;
  assert.equal(opt(s, 'master', 'sue', {case: d.id, accused: 'rival'}).enabled, true);
});

test('sue before 615 seconds is off', () => {
  const s = bench();
  s.time = 500;
  const c = mk(s);
  assert.equal(opt(s, 'master', 'sue', {case: c.id, accused: 'rival'}).enabled, false);
  assert.equal(command(s, 'master', 'sue', {case: c.id, accused: 'rival'}).ok, false);
});

test('stay: an immune culprit pushes the deadline to the term end + 720; ordinary culprits do not', () => {
  const s = bench();
  const c = mk(s);
  s.offices.pyeongsi = {...s.offices.pyeongsi, holder: 'rival', since: 600, until: 2000, applicants: []};
  tick(s, 0.25);
  assert.equal(c.stay, 2000);
  assert.equal(deadlineOf(c), 2720);
  s.time = 1500;                                    // 사건 뒤 720초가 지났어도 아직 고소할 수 있다
  assert.equal(opt(s, 'master', 'sue', {case: c.id, accused: 'rival'}).enabled, false, 'the accused is immune while seated');
  s.offices.pyeongsi = {...s.offices.pyeongsi, holder: null, since: null, until: null, next: 5000};
  stand(s, 'master', 'gwana');
  const d = mk(s, {stay: null});
  tick(s, 0.25);
  assert.equal(d.stay, null);
  assert.equal(deadlineOf(d), d.at + 720);
});

test('attendance: plaintiff absent = dismissed without punishment; accused absent = plea +2 only', () => {
  const s = bench();
  const c = mk(s, {caught: true, found: ['choeHauler']});
  filed(s, c);
  stand(s, 'master', 'market');                     // 원고 불출석
  stand(s, 'rival', 'gwana');
  const v = judged(s, c);
  assert.deepEqual([v.dismissed, v.guilty, v.grade, v.against, v.pending], [true, false, null, null, null]);
  assert.equal(s.counters.trials, 1);
  assert.equal(person(s, 'rival').sentence, undefined);
  // 피고 불출석: 증거는 그대로, 변론만 +2
  const t = bench();
  const k = mk(t, {caught: true});
  filed(t, k);
  stand(t, 'master', 'gwana'); stand(t, 'rival', 'market');
  const w = judged(t, k);
  assert.deepEqual([w.parts.plea, w.parts.caught, w.score, w.dismissed, w.guilty], [2, 6, 8, false, true]);
  // 같이 나오면 말솜씨 차(4 - 3 = +1)
  const u = bench();
  const m = mk(u, {caught: true});
  filed(u, m);
  stand(u, 'master', 'gwana'); stand(u, 'rival', 'gwana');
  assert.equal(judged(u, m).parts.plea, 1);
  // 말솜씨 차는 ±2에서 자른다
  const x = bench();
  const n = mk(x, {caught: true});
  filed(x, n);
  stand(x, 'master', 'gwana'); stand(x, 'rival', 'gwana');
  person(x, 'rival').abilities.charm = 9;
  assert.equal(judged(x, n).parts.plea, -2);
});

test('score: witness 3 each, silenced by opinion >= 16 or an own-family witness; caught 6; loot 4; guilty at 4; evidence only against the real culprit', () => {
  const trial = (setup, accused = 'rival', over = {}) => {
    const s = bench();
    const c = mk(s, {found: ['choeHauler', 'choeCrafter'], ...over});
    setup?.(s, c);
    filed(s, c, accused);
    stand(s, 'master', 'gwana'); stand(s, accused, 'gwana');
    return judged(s, c);
  };
  const two = trial();
  assert.deepEqual([two.parts.witness, two.parts.plea, two.score, two.guilty], [6, 1, 7, true]);
  const one = trial(s => addOpinion(s, 'choeHauler', 'rival', 20));
  assert.deepEqual([one.parts.witness, one.score, one.guilty], [3, 4, true]);          // 증인 하나 + 변론 +1 = 문턱
  const oneWeak = trial(s => { addOpinion(s, 'choeHauler', 'rival', 20); person(s, 'master').abilities.charm = person(s, 'rival').abilities.charm; });
  assert.deepEqual([oneWeak.parts.plea, oneWeak.score, oneWeak.guilty], [0, 3, false], 'one witness is decided by the plea');
  const kept = trial(s => addOpinion(s, 'choeHauler', 'rival', 15));
  assert.equal(kept.parts.witness, 6, '15 is not enough to silence (7-3: line 16)');
  const none = trial(s => { addOpinion(s, 'choeHauler', 'rival', 25); addOpinion(s, 'choeCrafter', 'rival', 20); });
  assert.deepEqual([none.parts.witness, none.score, none.guilty, none.falseAccuser, none.against, none.dismissed], [0, 1, false, false, null, false]);
  const own = trial(null, 'rival', {found: ['rivalCrafter', 'rivalHauler']});
  assert.equal(own.parts.witness, 0, 'accused family cannot testify against itself');
  const gone = trial(null, 'rival', {found: ['nobody', 'choeHauler']});
  assert.equal(gone.parts.witness, 3, 'a witness who has left does not count');
  const caught = trial(null, 'rival', {found: [], caught: true});
  assert.deepEqual([caught.parts.caught, caught.score, caught.guilty], [6, 7, true]);
  const loot = trial(s => { s.ledger.produce(carryAddress(person(s, 'rival'), 'paper'), 3); }, 'rival', {found: [], loot: {item: 'paper', qty: 3}});
  assert.deepEqual([loot.parts.loot, loot.score, loot.guilty], [4, 5, true]);
  // 엉뚱한 사람에게는 증인·현행범이 붙지 않는다
  const wrong = trial(null, 'choe', {found: ['choeHauler', 'rivalCrafter'], caught: true});
  assert.deepEqual([wrong.parts.witness, wrong.parts.caught], [0, 0]);
});

test('guilty rob: labor sentence (hurt 50, 2 days at the gwana), loot returned, grain for the rest, office removed, verdict rumor', () => {
  const s = bench();
  s.families.rival.purse = 60;
  const loot = {item: 'paper', qty: 3};
  const c = mk(s, {found: ['choeHauler', 'choeCrafter'], loot});
  s.ledger.produce(carryAddress(person(s, 'rival'), 'paper'), 2);            // 3개 가운데 2개만 손에 남았다
  s.offices.haengsu = {...s.offices.haengsu, holder: 'rival', since: 600, until: 3000, applicants: []};
  filed(s, c);
  stand(s, 'master', 'gwana'); stand(s, 'rival', 'gwana');
  const playerPurse = s.families.player.purse, rumors = s.rumors.length, paperBefore = s.ledger.totals().paper;
  const v = judged(s, c);
  const rival = person(s, 'rival');
  assert.deepEqual([v.guilty, v.grade, v.against, v.paid, v.pending], [true, 'labor', 'rival', false, null]);
  assert.ok(Math.abs(rival.health - 50) < 1, 'hurt 50 (a little rest since)');
  assert.deepEqual([rival.sentence.grade, rival.sentence.place], ['labor', 'gwana']);
  assert.ok(Math.abs(rival.sentence.until - (v.at + 720)) < 1e-6);
  assert.equal(rival.at, 'gwana');
  assert.equal(rival.status, '노역 중');
  assert.equal(carried(s, person(s, 'porter')).paper, 2, 'what was in hand goes back');
  assert.equal(carried(s, rival).paper ?? 0, 0);
  assert.equal(s.families.player.purse - playerPurse, paperBase, 'the missing one is paid in grain at base');
  assert.equal(s.offices.haengsu.holder, null, 'removed from office');
  assert.equal(s.rumors.length, rumors + 1);
  assert.equal(s.rumors.at(-1).kind, 'verdict');
  assert.equal(s.rumors.at(-1).actor, 'rival');
  assert.equal(s.counters.trials, 1);
  assert.ok(s.ledger.totals().paper <= paperBefore, 'goods only moved (the market eats a little)');
  assert.deepEqual(roundTrip(s).cases[0].verdict, v);
});

test('loot the culprit cannot give back is paid in grain from his purse (as much as he has)', () => {
  const s = bench();
  s.families.rival.purse = 2;
  const c = mk(s, {found: ['choeHauler', 'choeCrafter'], loot: {item: 'paper', qty: 4}});
  filed(s, c);
  stand(s, 'master', 'gwana'); stand(s, 'rival', 'gwana');
  const playerPurse = s.families.player.purse;
  judged(s, c);
  assert.equal(s.families.rival.purse, 0);
  assert.equal(s.families.player.purse, playerPurse + 2);
});

test('light sentences: ransom window of 30 s (paid by the family, else beaten); AI pays at once when purse >= ransom + 40', () => {
  // 피고가 플레이어 가문: 박 가문이 윤서진을 고소
  const make = () => {
    const s = bench();
    stand(s, 'master', 'gwana'); stand(s, 'rival', 'gwana');
    const c = mk(s, {crime: 'beat', culprit: 'master', family: 'player', victim: 'rivalHauler', victimFamily: 'rival', caught: true});
    filed(s, c, 'master', 'rival');
    return {s, c};
  };
  const {s, c} = make();
  const v = judged(s, c);
  assert.deepEqual([v.guilty, v.grade, v.against, v.paid], [true, 'cane30', 'master', false]);
  assert.ok(Math.abs(v.pending - (v.at + 30)) < 1e-6);
  assert.equal(person(s, 'master').health, 100, 'not beaten yet');
  assert.equal(person(s, 'master').sentence, undefined);
  const o = opt(s, 'master', 'ransom', {case: c.id});
  assert.equal(o.enabled, true);
  const purse = s.families.player.purse;
  ok(s, 'master', 'ransom', {case: c.id});
  assert.equal(s.families.player.purse, purse - 5);
  assert.deepEqual([c.verdict.paid, c.verdict.pending], [true, null]);
  run(s, 40);
  assert.equal(person(s, 'master').health, 100, 'ransom paid: no beating');
  assert.equal(command(s, 'master', 'ransom', {case: c.id}).ok, false);
  // 안 내면 pending에 맞는다
  const t = make();
  judged(t.s, t.c);
  run(t.s, 31);
  assert.equal(t.c.verdict.pending, null);
  assert.equal(t.c.verdict.paid, false);
  assert.ok(Math.abs(person(t.s, 'master').health - 85) < 1.5);
  // 곡식이 모자라면 속전은 꺼진다
  const u = make();
  u.s.families.player.purse = 4;
  judged(u.s, u.c);
  assert.equal(opt(u.s, 'master', 'ransom', {case: u.c.id}).enabled, false);
  assert.equal(command(u.s, 'master', 'ransom', {case: u.c.id}).ok, false);
  // AI 가문: 지갑이 속전 + 40 이상이면 판결 순간 낸다, 아니면 바로 맞는다
  const rich = bench();
  rich.families.rival.purse = 100;
  const rc = mk(rich, {crime: 'beat', caught: true});
  filed(rich, rc); stand(rich, 'master', 'gwana'); stand(rich, 'rival', 'gwana');
  const rv = judged(rich, rc);
  assert.deepEqual([rv.paid, rv.pending, rv.grade, rich.families.rival.purse], [true, null, 'cane30', 95]);
  assert.equal(person(rich, 'rival').health, 100);
  const poor = bench();
  poor.families.rival.purse = 44;
  const pc = mk(poor, {crime: 'beat', caught: true});
  filed(poor, pc); stand(poor, 'master', 'gwana'); stand(poor, 'rival', 'gwana');
  const pv = judged(poor, pc);
  assert.deepEqual([pv.paid, pv.pending], [false, null]);
  assert.ok(person(poor, 'rival').health < 90);
});

test('false accusation: not guilty and not the culprit = the plaintiff gets the crime grade + 1 (rob: exile, beat: rod60, wounded beat: rod100)', () => {
  const trial = over => {
    const s = bench();
    s.families.player.purse = 100;
    const c = mk(s, {found: ['choeHauler', 'choeCrafter'], ...over});
    filed(s, c, 'choe');
    stand(s, 'master', 'gwana'); stand(s, 'choe', 'gwana');
    return {s, c, v: judged(s, c)};
  };
  const rob = trial({});
  assert.deepEqual([rob.v.guilty, rob.v.falseAccuser, rob.v.against, rob.v.grade, rob.v.dismissed], [false, true, 'master', 'exile', false]);
  assert.deepEqual([rob.v.parts.witness, rob.v.parts.caught], [0, 0]);
  assert.equal(person(rob.s, 'choe').sentence, undefined, 'the accused goes free');
  const master = person(rob.s, 'master');
  assert.deepEqual([master.sentence.grade, master.sentence.place, master.at, master.status], ['exile', null, 'home', '유배 중']);
  assert.ok(Math.abs(master.health - 50) < 1);
  assert.equal(rob.s.rumors.at(-1).actor, 'player');
  assert.equal(trial({crime: 'beat'}).v.grade, 'rod60');
  assert.equal(trial({crime: 'beat', inspected: 22}).v.grade, 'rod100');
  assert.equal(trial({crime: 'wreck'}).v.grade, 'rod100');
  const slander = trial({crime: 'slander', victim: null});
  assert.equal(slander.v.grade, 'cane30');
  // 속전 창: 플레이어 원고가 유배가 아닌 매를 받으면 pending이 열린다
  assert.ok(slander.v.pending > slander.v.at);
});

test('guilty real culprit acquitted: no counter-punishment, just the dismissal of the claim', () => {
  const s = bench();
  const c = mk(s, {found: []});                                              // 증인 없음 = 변론만으로는 무죄
  filed(s, c);
  stand(s, 'master', 'gwana'); stand(s, 'rival', 'gwana');
  const v = judged(s, c);
  assert.deepEqual([v.guilty, v.falseAccuser, v.against, v.grade, v.pending, v.dismissed], [false, false, null, null, null, false]);
  assert.equal(person(s, 'master').sentence, undefined);
  assert.equal(person(s, 'master').health, 100);
  assert.equal(s.rumors.filter(r => r.kind === 'verdict').length, 0);
});

test('wreck: guilty culprit repays base x qty in grain; conservation holds across the judgement', () => {
  const s = bench();
  s.families.rival.purse = 100;
  const c = mk(s, {crime: 'wreck', victim: null, building: 'workshop', ruined: {item: 'paper', qty: 4}, caught: true, place: 'workshop'});
  filed(s, c);
  stand(s, 'master', 'gwana'); stand(s, 'rival', 'gwana');
  const purse = s.families.player.purse;
  const v = judged(s, c);
  assert.equal(v.grade, 'rod60');
  assert.equal(s.families.player.purse - purse, 4 * paperBase);
});

test('office removal on conviction applies to the punished plaintiff on a false accusation too', () => {
  const s = bench();
  s.offices.haengsu = {...s.offices.haengsu, holder: 'master', since: 600, until: 3000, applicants: []};
  const c = mk(s, {crime: 'beat'});
  filed(s, c, 'choe');
  stand(s, 'master', 'gwana'); stand(s, 'choe', 'gwana');
  judged(s, c);
  assert.equal(s.offices.haengsu.holder, null);
});

test('serving: every option off, command and move refused, startAction refused; the term ends by itself', () => {
  const s = bench();
  s.families.player.purse = 100;
  const c = mk(s, {crime: 'rob'});
  filed(s, c, 'choe');
  stand(s, 'master', 'gwana'); stand(s, 'choe', 'gwana');
  judged(s, c);
  const master = person(s, 'master');
  assert.equal(master.sentence.grade, 'exile');
  const list = options(s, 'master');
  assert.ok(list.length > 0 && list.every(o => !o.enabled && o.detail === '형을 사는 중입니다.'));
  for (const [cmd, target] of [['move', 'market'], ['move', {x: 0, z: 0}], ['cancel'], ['present', {holder: 'choeHauler'}]]) {
    const r = command(s, 'master', cmd, target);
    assert.deepEqual([r.ok, r.message], [false, '형을 사는 중입니다.'], cmd);
  }
  assert.equal(startAction(s, master, 'move', {target: 'market'}), false);
  assert.deepEqual(master.plans, []);
  const tick1 = s.time;
  run(s, 100);
  assert.equal(master.sentence.grade, 'exile');
  assert.deepEqual(courtView(s).serving.map(r => [r.id, r.grade, r.place]), [['master', '유배', null]]);
  s.time = master.sentence.until - 1;
  run(s, 3, 0.5);
  assert.equal(master.sentence, undefined);
  assert.equal(master.status, '명령 대기');
  assert.ok(command(s, 'master', 'move', 'market').ok);
  assert.ok(s.time > tick1);
});

test('labor serves at the gwana (still seen there), exile leaves the witness list, gift and crime targets', () => {
  const s = bench();
  const rival = person(s, 'rival'), porter = stand(s, 'porter', 'home');
  Object.assign(rival, {sentence: {grade: 'exile', until: s.time + 1000, place: null}});
  Object.assign(rival, doorstep('rival', 'rival'), {at: 'rival'});
  assert.ok(!witnesses(s, 'rival').includes('rival'));
  rival.sentence = {grade: 'labor', until: s.time + 1000, place: 'gwana'};
  Object.assign(rival, doorstep('rival', 'gwana'), {at: 'gwana'});
  assert.ok(witnesses(s, 'gwana').includes('rival'));
  // 선물 대상
  stand(s, 'master', 'gwana');
  assert.ok(opt(s, 'master', 'present', {holder: 'rival'}));
  rival.sentence = {grade: 'exile', until: s.time + 1000, place: null};
  assert.equal(opt(s, 'master', 'present', {holder: 'rival'}), undefined);
  assert.equal(opt(s, 'master', 'beat', {person: 'rival'}), undefined);
  assert.ok(porter);
});

test('slander becomes a 매리 case only from 615 s; the slander rumor is alone (no crime rumor)', () => {
  const early = fresh();
  early.time = 300;
  stand(early, 'master', 'market', 0);
  ok(early, 'master', 'slander', {family: 'rival'});
  run(early, 25);
  assert.equal(early.cases.length, 0);
  assert.equal(early.rumors.filter(r => r.kind === 'slander').length, 1);

  const s = fresh();
  s.time = 700;
  stand(s, 'master', 'market', 0);
  delete person(s, 'choeHauler').job;
  stand(s, 'choeHauler', 'market', 0.5);
  ok(s, 'master', 'slander', {family: 'rival'});
  run(s, 25);
  assert.equal(s.cases.length, 1);
  const c = s.cases[0];
  assert.deepEqual([c.crime, c.culprit, c.family, c.victim, c.victimFamily, c.place, c.town], ['slander', 'master', 'player', null, 'rival', 'market', 'hanseong']);
  assert.ok(c.seen.includes('choeHauler'));
  assert.deepEqual(s.rumors.map(r => r.kind), ['slander']);
  assert.equal(s.counters.cases, 1);
  assert.deepEqual([c.asked, c.stay, c.suit, c.verdict], [null, null, null, null]);
  roundTrip(s);
  c.found.length = 0;                                  // 피해 가문 사람이 본 게 없으면 범인 이름은 가려진다
  const view = casesView(s, 'rival')[0];
  assert.deepEqual([view.id, view.name, view.roles, view.culprit], [c.id, '매리', ['victim'], null]);
  assert.equal(casesView(s, 'choe')[0].roles[0], 'witness');
  assert.equal(casesView(s, 'player')[0].culprit, '윤서진');
});

test('casesView and courtView: roles, hidden culprit until found or caught, evidence boxes, verdict line', () => {
  const s = bench();
  const c = mk(s, {seen: ['choeHauler', 'choeCrafter'], found: []});
  let v = casesView(s, 'player');
  assert.equal(v.length, 1);
  assert.deepEqual([v[0].roles, v[0].culprit, v[0].culpritFamily, v[0].victim, v[0].evidence.seen, v[0].evidence.witnesses], [['victim'], null, null, '돌석', 2, 0]);
  assert.equal(v[0].deadline, c.at + 720);
  assert.deepEqual(casesView(s, 'rival').map(x => x.roles), [['culprit']]);
  assert.equal(casesView(s, 'rival')[0].culprit, '박만길');
  assert.deepEqual(casesView(s, 'choe').map(x => x.roles), [['witness']]);
  c.found.push('choeHauler');
  assert.equal(casesView(s, 'player')[0].culprit, '박만길');
  c.found.length = 0; c.caught = true;
  assert.equal(casesView(s, 'player')[0].culprit, '박만길');
  c.caught = false;
  assert.equal(casesView(s, 'player').length, 1);
  assert.equal(courtView(s).trials.length, 0);
  // 재판 일정과 판결 한 줄
  c.found.push('choeHauler', 'choeCrafter');
  s.ledger.produce(carryAddress(person(s, 'rival'), 'paper'), 3);
  c.loot = {item: 'paper', qty: 3};
  c.suit = {plaintiff: 'master', accused: 'rival', filed: 710, trial: 750};
  const cv = courtView(s);
  assert.deepEqual(cv.trials.map(t => [t.case, t.trial, t.plaintiff.name, t.accused.name]), [[c.id, 750, '윤서진', '박만길']]);
  assert.equal(casesView(s, 'rival')[0].roles.join(), 'culprit,accused');
  s.time = 749;
  stand(s, 'master', 'gwana'); stand(s, 'rival', 'gwana');
  person(s, 'master').abilities.charm = 3;
  judged(s, c);
  const line = casesView(s, 'player')[0].verdict.line;
  assert.equal(line, '도 2일 · 박만길 · 증인 2 + 장물 = 10');
  assert.equal(casesView(s, 'player')[0].deadline, null);
  assert.equal(courtView(s).trials.length, 0);
});

test('court tick is free of side effects without cases or sentences (state unchanged by ticking)', () => {
  const s = fresh();
  const before = JSON.stringify(s.cases) + JSON.stringify(s.counters) + s.people.filter(p => p.sentence).length;
  run(s, 20);
  assert.equal(JSON.stringify(s.cases) + JSON.stringify(s.counters) + s.people.filter(p => p.sentence).length, before);
  assert.ok(s.people.every(p => !('sentence' in p)));
});

// ---- 완료 기준 대본: 같은 사건, 다른 증거, 다른 판결 -------------------------------------------------------------
// 박 가문 가주가 시전에서 윤 가문 짐꾼의 짐을 강탈하는 사건 하나를 만들어 저장한다.
function crimeSave() {
  const s = fresh();
  s.time = 712;      // 7-2: 포졸이 시전에서 멀리 있는 시각(포졸이 곁이면 증인·현행범이 늘어 이 대본이 달라진다)
  for (const id of ['porter', 'choeHauler', 'choeCrafter']) delete person(s, id).job;
  stand(s, 'porter', 'market', 1.3);
  stand(s, 'choeHauler', 'market', 0.5);
  stand(s, 'rival', 'market', 0);
  s.ledger.produce(carryAddress(person(s, 'porter'), 'paper'), 4);
  rollFor(s, 0.5, true);
  assert.ok(startAction(s, person(s, 'rival'), 'rob', {person: 'porter'}));
  run(s, law.fight.seconds + 1, 0.25);
  assert.equal(s.cases.length, 1);
  const c = s.cases[0];
  assert.equal(c.crime, 'rob');
  assert.ok(c.loot && c.loot.qty > 0);
  assert.ok(c.seen.length >= 3 && c.found.length === 0, 'seen by neighbours, none of them ours yet');
  // 범인이 장물을 이미 손에서 놓았다(자기 선반으로)
  const item = c.loot.item, rival = person(s, 'rival');
  s.ledger.move(carryAddress(rival, item), address('rival', 'rival', 'shelf', item), carried(s, rival)[item]);
  return JSON.stringify(s);
}
const clearLoot = (s, c) => {
  const rival = person(s, 'rival'), n = carried(s, rival)[c.loot.item] ?? 0;
  if (n) s.ledger.move(carryAddress(rival, c.loot.item), address('rival', 'rival', 'shelf', c.loot.item), n);
};
// 윤 가문이 탐문·검험·고소까지 하고 재판 직전까지 간다. accused는 박만길 또는 최덕보.
function pursue(s, accused) {
  const c = s.cases[0];
  goTo(s, 'master', 'market');
  ok(s, 'master', 'inquire', {case: c.id});
  run(s, law.inquire.seconds + 1, 0.5);
  assert.equal(c.found.length, 2);
  assert.ok(s.time <= c.at + law.inspect.window);
  goTo(s, 'porter', 'gwana');
  assert.ok(s.time <= c.at + law.inspect.window, 'inspection window');
  ok(s, 'porter', 'inspect', {case: c.id});
  assert.equal(c.inspected, c.harm);
  goTo(s, 'master', 'gwana');
  ok(s, 'master', 'sue', {case: c.id, accused});
  assert.equal(c.suit.accused, accused);
  return c;
}
const calm = (s, c) => { for (const id of c.found) delete s.opinions[id]?.rival; };   // 7-3: AI 회유로 오른 증인 호감을 지운다
const toTrial = (s, c, afterClear) => {
  while (s.time < c.suit.trial - 2) tick(s, 1);
  afterClear?.();
  while (!c.verdict && s.time < c.suit.trial + 20) tick(s, 1);
  assert.ok(c.verdict, 'verdict reached');
  return c.verdict;
};

test('script (가): two witnesses by inquiry + inspection + suit = guilty; labor sentence, goods paid back in grain; same after save and load', () => {
  const saved = crimeSave();
  const s = loadGame(saved);
  assert.ok(s);
  const purse = s.families.player.purse, rivalPurse = s.families.rival.purse;
  const c = pursue(s, 'rival');
  const mid = loadGame(JSON.stringify(s));                       // 고소 뒤 저장
  assert.ok(mid);
  // 7-3: 박 가문 AI가 하루 두 번 회유해 증인 호감이 침묵선(16)을 넘을 수 있다. 이 대본은 증인이 증언하는 길을 재므로 재판 직전 호감을 지운다.
  const v = toTrial(s, c, () => { clearLoot(s, c); calm(s, c); });
  assert.deepEqual([v.guilty, v.grade, v.against, v.falseAccuser, v.dismissed], [true, 'labor', 'rival', false, false]);
  assert.ok(v.parts.witness >= 4 && v.score >= 4);
  assert.equal(v.parts.caught, 0);
  const rival = person(s, 'rival');
  assert.equal(rival.sentence.grade, 'labor');
  assert.equal(rival.health <= 50, true);
  assert.equal(s.families.player.purse - purse >= c.loot.qty * markets.market[c.loot.item].base - 20, true, 'paid back (day wages aside)');
  assert.ok(s.families.rival.purse < rivalPurse + 1000);
  // 저장 왕복: 고소 뒤 저장에서 이어 돌려도 같은 판결
  const t = toTrial(mid, mid.cases[0], () => { clearLoot(mid, mid.cases[0]); calm(mid, mid.cases[0]); });
  assert.deepEqual(t, v);
  const back = loadGame(JSON.stringify(s));
  assert.ok(back);
  assert.deepEqual(back.cases[0].verdict, v);
  assert.deepEqual(back.people.find(p => p.id === 'rival').sentence, rival.sentence);
  // 장물이 아직 피고 손에 있었다면 물건 그대로 돌려받고 장물 증거 +4
  const g = loadGame(saved);
  const gc = pursue(g, 'rival');
  const rv = toTrial(g, gc, () => {
    calm(g, gc);
    const r = person(g, 'rival'), have = g.ledger.get(address('rival', 'rival', 'shelf', gc.loot.item));
    g.ledger.move(address('rival', 'rival', 'shelf', gc.loot.item), carryAddress(r, gc.loot.item), Math.min(have, gc.loot.qty));
    r.carry = r.carry ?? undefined;
    assert.ok((carried(g, r)[gc.loot.item] ?? 0) > 0);
  });
  const returned = carried(g, person(g, 'porter'))[gc.loot.item] ?? 0;
  assert.equal(rv.parts.loot, 4);
  assert.ok(returned >= 1, 'goods go back to the victim');
});

test('script (나): the witnesses are won over (opinion >= 20 of the culprit family) = not guilty, no counter-punishment; same after save and load', () => {
  const s = loadGame(crimeSave());
  const c = pursue(s, 'rival');
  for (const id of c.found) addOpinion(s, id, 'rival', 25);
  const mid = loadGame(JSON.stringify(s));
  assert.ok(mid);
  const v = toTrial(s, c, () => clearLoot(s, c));
  assert.deepEqual([v.guilty, v.falseAccuser, v.against, v.grade, v.dismissed, v.pending], [false, false, null, null, false, null]);
  assert.equal(v.parts.witness, 0);
  assert.ok(v.score < 4);
  assert.equal(person(s, 'rival').sentence, undefined);
  assert.equal(person(s, 'master').sentence, undefined);
  const t = toTrial(mid, mid.cases[0], () => clearLoot(mid, mid.cases[0]));
  assert.deepEqual(t, v);
  assert.deepEqual(loadGame(JSON.stringify(s)).cases[0].verdict, v);
});

test('script (다): sueing the Choe family head instead = not guilty and the plaintiff is punished one grade up (exile); same after save and load', () => {
  const s = loadGame(crimeSave());
  const c = pursue(s, 'choe');
  const mid = loadGame(JSON.stringify(s));
  assert.ok(mid);
  const v = toTrial(s, c, () => clearLoot(s, c));
  assert.deepEqual([v.guilty, v.falseAccuser, v.against, v.grade], [false, true, 'master', 'exile']);
  assert.equal(v.parts.witness, 0);
  const master = person(s, 'master');
  assert.deepEqual([master.sentence.grade, master.sentence.place], ['exile', null]);
  assert.equal(person(s, 'choe').sentence, undefined);
  assert.ok(master.health <= 50);
  const t = toTrial(mid, mid.cases[0], () => clearLoot(mid, mid.cases[0]));
  assert.deepEqual(t, v);
  const back = loadGame(JSON.stringify(s));
  assert.ok(back);
  assert.deepEqual(back.people.find(p => p.id === 'master').sentence, master.sentence);
  assert.equal(command(back, 'master', 'move', 'market').ok, false);
});

test('conservation: ticking through a trial with loot and a wreck keeps the ledger total exact', () => {
  const s = bench();
  s.families.rival.purse = 100;
  const c = mk(s, {found: ['choeHauler', 'choeCrafter'], loot: {item: 'paper', qty: 3}});
  s.ledger.produce(carryAddress(person(s, 'rival'), 'paper'), 3);
  filed(s, c);
  stand(s, 'master', 'gwana'); stand(s, 'rival', 'gwana');
  for (let t = 0; t < 4 * 64; t++) conservedTick(s);
  assert.ok(c.verdict);
  assert.equal(carried(s, person(s, 'porter')).paper, 3);
});
