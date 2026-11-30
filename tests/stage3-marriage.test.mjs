// 3-2 혼인: 혼처 후보 생성·갱신, 구혼(얻는 마음·취향·반복·한 구혼자), 혼례, 조건, 저장 왕복.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, options, residentsAt, tick} from '../simulation.mjs';
import {courtGain, lifeDay} from '../engine/kin.mjs';
import {towns} from '../data/towns.mjs';
import {abilityKeys, kin as rules} from '../data/kin.mjs';
import {doorstep} from '../world.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, r.message); };
const opt = (s, id, name, target) => options(s, id).find(o => o.id === name && (target === undefined || o.target?.resident === target));
const stand = (s, id, place) => Object.assign(person(s, id), doorstep(id, place), {at: place, target: null, path: [], plans: []});
const addKin = (s, id, over, k) => {
  const base = structuredClone(person(s, 'porter'));
  delete base.job; delete base.carry; delete base.doorOffset;
  s.counters.kin = Math.max(s.counters.kin, Number(id.slice(4)) + 1);
  s.people.push(Object.assign(base, doorstep(id, base.at), {id, name: '식구', role: '가족', ...over,
    kin: {born: 1580, sex: 'f', lifespan: 60, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: (k?.born ?? 1580) > 1584 ? 'wait' : 'in', ...k}}));
  return person(s, id);
};
const ageOf = (s, r) => s.year - r.born;
// 가주가 한성 시장에서 후보 res-N에게 how를 한 번 한다(남자 가주 → 여자 후보를 쓴다).
const actionOf = {talk: 'court', letter: 'letter', gift: 'gift', feast: 'feast'};
const courtOnce = (s, how, id) => { ok(s, 'master', actionOf[how], {resident: id}); tick(s, rules.court.ways[how].seconds + 0.5); };
const firstWoman = s => s.residents.find(r => r.town === 'hanseong' && r.sex === 'f');
const sameResidents = (a, b) => JSON.stringify(a.residents) === JSON.stringify(b.residents);

// ---- 후보 생성·갱신 ---------------------------------------------------------------
test('fresh makes perTown residents per town, half each sex, aged 16 to 28, abilities 2 to 4 (eight of them)', () => {
  const s = fresh();
  assert.equal(s.residents.length, Object.keys(towns).length * rules.residents.perTown);
  for (const town of Object.keys(towns)) {
    const here = s.residents.filter(r => r.town === town);
    assert.equal(here.length, rules.residents.perTown);
    assert.equal(here.filter(r => r.sex === 'm').length, here.length / 2);
  }
  s.residents.forEach((r, i) => {
    assert.equal(r.id, 'res-' + i);
    const age = ageOf(s, r);
    assert.ok(age >= 16 && age <= 28, r.id);
    assert.deepEqual(Object.keys(r.abilities), abilityKeys);
    assert.ok(Object.values(r.abilities).every(v => v >= 2 && v <= 4));
    assert.ok(['talk', 'gift'].includes(r.taste));
    assert.ok(rules.names[r.sex].includes(r.name));
    assert.equal(r.court, null);
  });
  assert.equal(s.counters.residents, 8);
  assert.ok(loadGame(JSON.stringify(s)));
});

test('residents are the same for the same seed and the places list them without the taste', () => {
  assert.ok(sameResidents(fresh(), fresh()));
  const s = fresh();
  const here = residentsAt(s, 'market');
  assert.equal(here.length, 4);
  assert.ok(here.every(r => !('taste' in r) && r.progress === 0 && r.courted === false && r.suitor === null));
  assert.equal(residentsAt(s, 'yangju').length, 4);
  assert.equal(residentsAt(s, 'home').length, 0);
});

test('a new day sends residents over the leaving age away, keeps courted ones, and refills the town', () => {
  const s = fresh();
  const old = s.residents[0], kept = s.residents[1];
  old.born = s.year + 4 - rules.residents.leaveAt;      // 새 날에 정확히 leaveAt
  kept.born = old.born;
  kept.court = {by: 'master', progress: 10, last: 'talk'};
  lifeDay(s);
  assert.ok(!s.residents.includes(old) && s.residents.some(r => r.id === kept.id));
  assert.ok(!s.residents.some(r => r.id === old.id));
  for (const town of Object.keys(towns)) assert.equal(s.residents.filter(r => r.town === town).length, rules.residents.perTown);
  assert.ok(s.counters.residents > 8);
  assert.ok(s.residents.every(r => s.year - r.born < rules.residents.leaveAt || r.court));
  assert.ok(loadGame(JSON.stringify(s)));
});

// ---- 구혼 ---------------------------------------------------------------------------
test('court gain: 10 + 3(charm - 3), x2 for the taste; the same way twice in a row is refused', () => {
  const s = fresh();
  stand(s, 'master', 'market');
  const r = firstWoman(s);
  r.taste = 'gift';
  courtOnce(s, 'talk', r.id);                              // 윤서진 말솜씨 4 → 13
  assert.deepEqual(r.court, {by: 'master', progress: 13, last: 'talk'});
  assert.equal(opt(s, 'master', 'court', r.id).enabled, false);   // 같은 방법 연속 금지
  assert.equal(command(s, 'master', 'court', {resident: r.id}).ok, false);
  s.families.player.purse = 10;
  courtOnce(s, 'gift', r.id);                              // 취향 일치: (18 + 3) x 2 = 42, 예물값 3
  assert.equal(r.court.progress, 55);
  assert.equal(s.families.player.purse, 7);
  courtOnce(s, 'talk', r.id);                              // 다른 방법 뒤에는 다시 된다
  assert.equal(r.court.progress, 68);
  assert.ok(s.log.some(l => l.text.includes(r.name + '에게')));
});

test('court gain minimum is 1 and the talk is not tasted when taste differs', () => {
  const s = fresh();
  stand(s, 'master', 'market');
  person(s, 'master').abilities.charm = 1;                 // 10 - 6 = 4
  assert.equal(courtGain(10, -3), 1);                       // 10 - 18 → 최소 1
  const r = firstWoman(s);
  r.taste = 'gift';
  courtOnce(s, 'talk', r.id);
  assert.equal(r.court.progress, 4);
});

test('gift costs 3 up front and cancelling returns it; it is off when the purse is short', () => {
  const s = fresh();
  stand(s, 'master', 'market');
  const r = firstWoman(s);
  ok(s, 'master', 'gift', {resident: r.id});
  assert.equal(s.families.player.purse, 15);
  ok(s, 'master', 'cancel');
  assert.equal(s.families.player.purse, 18);
  assert.equal(r.court, null);
  s.families.player.purse = 2;
  assert.equal(opt(s, 'master', 'gift', r.id).enabled, false);
  assert.equal(command(s, 'master', 'gift', {resident: r.id}).ok, false);
  assert.equal(opt(s, 'master', 'court', r.id).enabled, true);
});

test('only one suitor per resident: another person sees it switched off with a reason', () => {
  const s = fresh();
  stand(s, 'master', 'market');
  const w = firstWoman(s);
  const brother = addKin(s, 'kin-0', {name: '아우'}, {sex: 'm'});
  stand(s, 'kin-0', 'market');
  courtOnce(s, 'talk', w.id);
  const o = opt(s, 'kin-0', 'court', w.id);
  assert.equal(o.enabled, false);
  assert.equal(o.detail, '다른 집안과 혼담 중');
  assert.equal(command(s, 'kin-0', 'gift', {resident: w.id}).ok, false);
  assert.equal(w.court.by, 'master');
  assert.equal(brother.plans.length, 0);
  assert.equal(opt(s, 'master', 'court', w.id).enabled, false);          // 같은 방법 연속 금지
  assert.equal(opt(s, 'master', 'letter', w.id).enabled, true);
  // 동시에 시작해도 먼저 끝난 사람이 구혼자가 된다
  const u = s.residents.find(r => r.town === 'hanseong' && r.sex === 'f' && r !== w);
  u.taste = 'gift';
  ok(s, 'master', 'court', {resident: u.id});
  ok(s, 'kin-0', 'court', {resident: u.id});
  tick(s, 21);
  assert.equal(u.court.by, 'master');
  assert.equal(u.court.progress, 13);
});

test('conditions: same sex, minors, married people, wrong place', () => {
  const s = fresh();
  stand(s, 'master', 'market');
  const men = s.residents.filter(r => r.town === 'hanseong' && r.sex === 'm');
  assert.ok(men.every(r => !opt(s, 'master', 'court', r.id)));        // 같은 성별은 선택지 없음
  assert.equal(command(s, 'master', 'court', {resident: men[0].id}).ok, false);
  const w = firstWoman(s);
  // 시장이 아니면 선택지 없음
  stand(s, 'master', 'home');
  assert.equal(opt(s, 'master', 'court'), undefined);
  assert.equal(command(s, 'master', 'court', {resident: w.id}).ok, false);
  // 양주 후보는 한성 시장에서 못 한다
  stand(s, 'master', 'market');
  const far = s.residents.find(r => r.town === 'yangju' && r.sex === 'f');
  assert.equal(opt(s, 'master', 'court', far.id), undefined);
  // 미성년 가족은 선택지 자체가 없다
  const kid = addKin(s, 'kin-0', {name: '꼬마'}, {sex: 'm', born: 1594});
  stand(s, 'kin-0', 'market');
  assert.deepEqual(options(s, 'kin-0'), []);
  assert.equal(command(s, 'kin-0', 'court', {resident: w.id}).ok, false);
  assert.equal(kid.plans.length, 0);
  // 이미 혼인한 가족도 구혼 못 한다
  const wife = addKin(s, 'kin-1', {name: '아내'}, {born: 1582, spouse: 'master'});
  person(s, 'master').kin.spouse = 'kin-1';
  assert.equal(opt(s, 'master', 'court'), undefined);
  assert.equal(wife.kin.spouse, 'master');
});

// ---- 혼례 -----------------------------------------------------------------------------
test('wedding: needs the full heart, the cost and the market; the bride joins the family and walks home', () => {
  const s = fresh();
  stand(s, 'master', 'market');
  const r = firstWoman(s);
  courtOnce(s, 'talk', r.id);
  assert.equal(opt(s, 'master', 'wedding', r.id), undefined);              // 아직 마음이 모자란다
  assert.equal(command(s, 'master', 'wedding', {resident: r.id}).ok, false);
  r.court.progress = rules.court.need;
  s.families.player.purse = rules.wedding.cost - 1;
  assert.equal(opt(s, 'master', 'wedding', r.id).enabled, false);
  assert.equal(command(s, 'master', 'wedding', {resident: r.id}).ok, false);
  s.families.player.purse = 30;
  const before = s.rng, count = s.residents.length;
  ok(s, 'master', 'wedding', {resident: r.id});
  assert.equal(s.families.player.purse, 30 - rules.wedding.cost);
  assert.equal(s.residents.length, count - 1);
  assert.ok(!s.residents.some(x => x.id === r.id));
  const bride = person(s, 'kin-0');
  assert.equal(bride.name, r.name);
  assert.equal(bride.family, 'player');
  assert.deepEqual(bride.abilities, r.abilities);
  assert.equal(bride.kin.sex, 'f');
  assert.equal(bride.kin.born, r.born);
  assert.equal(bride.kin.spouse, 'master');
  assert.equal(person(s, 'master').kin.spouse, 'kin-0');
  assert.ok(bride.kin.lifespan >= rules.lifespan.min && bride.kin.lifespan <= rules.lifespan.min + rules.lifespan.span);   // 체질 보정 전 기본 수명
  assert.deepEqual([bride.traits, bride.growth], [[], {xp: 0, work: 0}]);
  assert.notEqual(s.rng, before);
  assert.equal(s.counters.kin, 1);
  assert.equal(bride.plans[0].steps[0].to, 'home');                         // 가문 home으로 걷기 시작
  assert.ok(s.log.slice(0, 2).some(l => l.text.includes('혼례')));
  tick(s, 60);
  assert.equal(bride.at, 'home');
  assert.ok(loadGame(JSON.stringify(s)));
});

test('a wedding folds other courtships of the same suitor and nobody else can take the resident', () => {
  const s = fresh();
  stand(s, 'master', 'market');
  const [a, b] = s.residents.filter(r => r.town === 'hanseong' && r.sex === 'f');
  courtOnce(s, 'talk', a.id);
  courtOnce(s, 'talk', b.id);
  a.court.progress = rules.court.need;
  s.families.player.purse = 30;
  ok(s, 'master', 'wedding', {resident: a.id});
  assert.equal(b.court, null);
  assert.ok(loadGame(JSON.stringify(s)));
});

test('courting state survives save and load; a bad court owner is refused', () => {
  const s = fresh();
  stand(s, 'master', 'market');
  const r = firstWoman(s);
  courtOnce(s, 'talk', r.id);
  const back = loadGame(JSON.stringify(s));
  assert.deepEqual(back.residents, s.residents);
  // 중간(작업 중)에도 저장된다
  ok(s, 'master', 'letter', {resident: r.id});
  tick(s, 5);
  const mid = loadGame(JSON.stringify(s));
  assert.ok(mid);
  tick(mid, 21); tick(s, 21);
  assert.deepEqual(mid.residents, s.residents);
  const bad = JSON.parse(JSON.stringify(s));
  bad.residents.find(x => x.id === r.id).court.by = 'porter';
  assert.equal(loadGame(JSON.stringify(bad)), null);
});
