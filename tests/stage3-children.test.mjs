// 3-2 자녀: 자녀 갖기(하루 한 번·확률), 출생·유전, 성장 기록, 교육, 성인 가족 명령.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, familyView, fresh, loadGame, options, tick, workshopCommand} from '../simulation.mjs';
import {chanceFor} from '../engine/kin.mjs';
import {next} from '../engine/random.mjs';
import {abilityKeys, kin as rules, traitKeys} from '../data/kin.mjs';
import {doorstep} from '../world.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, r.message); };
const opt = (s, id, name, target) => options(s, id).find(o => o.id === name && (target === undefined || o.target?.child === target.child && o.target?.kind === target.kind && o.target?.choice === target.choice));
const FIRST_DAY_END = 255, DAY = 360;
const addKin = (s, id, over, k) => {
  const base = structuredClone(person(s, 'porter'));
  delete base.job; delete base.carry; delete base.doorOffset;
  s.counters.kin = Math.max(s.counters.kin, Number(id.slice(4)) + 1);
  s.people.push(Object.assign(base, doorstep(id, base.at), {id, name: '식구', role: '가족', ...over,
    kin: {born: 1580, sex: 'f', lifespan: 60, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: (k?.born ?? 1580) > 1584 ? 'wait' : 'in', ...k}}));
  return person(s, id);
};
// 윤서진(20세) + 아내 kin-0(18세)가 집에 있다.
function couple(over = {}) {
  const s = fresh();
  const wife = addKin(s, 'kin-0', {name: '아내'}, {born: 1582, spouse: 'master', ...over});
  person(s, 'master').kin.spouse = 'kin-0';
  return {s, wife};
}
// 첫 뽑기가 (조건)을 만족하는 씨앗
const seedWhere = test => { for (let seed = 1; ; seed++) if (test(next({rng: seed}))) return seed; };

// ---- 자녀 갖기 -----------------------------------------------------------------------
test('seekChild: both at home with no plans; 30 seconds; tried once per day', () => {
  const {s, wife} = couple();
  s.rng = seedWhere(v => v >= 0.6);                          // 실패하는 씨앗
  const o = opt(s, 'master', 'seekChild');
  assert.equal(o.enabled, true);
  ok(s, 'master', 'seekChild');
  assert.equal(opt(s, 'master', 'seekChild').enabled, false);   // 시도 중(계획 있음)
  assert.equal(opt(s, 'kin-0', 'seekChild').enabled, false);    // 배우자는 상대가 쉬지 않으면 못 한다
  assert.equal(wife.plans.length, 0);                           // 배우자 계획은 따로 넣지 않는다
  tick(s, 29);
  assert.equal(wife.kin.triedDay, 0);
  tick(s, 2);
  assert.equal(wife.kin.triedDay, 1);
  assert.equal(wife.kin.expecting, false);
  const again = opt(s, 'master', 'seekChild');
  assert.equal(again.enabled, false);
  assert.equal(again.detail, '오늘은 이미 시도했습니다.');
  assert.equal(command(s, 'master', 'seekChild').ok, false);
  tick(s, FIRST_DAY_END);                                       // 다음 날
  assert.equal(opt(s, 'master', 'seekChild').enabled, true);
  assert.ok(loadGame(JSON.stringify(s)));
});

test('seekChild is off when a spouse is away, the wife is too old, or she is expecting', () => {
  const {s, wife} = couple();
  Object.assign(wife, doorstep('kin-0', 'market'), {at: 'market'});
  assert.equal(opt(s, 'master', 'seekChild').enabled, false);
  Object.assign(wife, doorstep('kin-0', 'home'), {at: 'home'});
  wife.kin.expecting = true;
  assert.equal(opt(s, 'master', 'seekChild').detail, '이미 아이를 가졌습니다.');
  wife.kin.expecting = false;
  wife.kin.born = 1560;                                           // 40세
  assert.equal(opt(s, 'master', 'seekChild').enabled, false);
  wife.kin.born = 1561;                                           // 39세
  assert.equal(opt(s, 'master', 'seekChild').enabled, true);
  assert.equal(opt(s, 'master', 'seekChild').enabled, true);
  assert.equal(opt(s, 'kin-0', 'seekChild').enabled, true);       // 아내 쪽에서도 같은 선택지
  const single = fresh();
  assert.equal(opt(single, 'master', 'seekChild'), undefined);
});

test('conceive uses one rng draw and the chance by the wife age (60% below 30, 35% below 40)', () => {
  assert.equal(chanceFor(16), 0.6);
  assert.equal(chanceFor(29), 0.6);
  assert.equal(chanceFor(30), 0.35);
  assert.equal(chanceFor(39), 0.35);
  assert.equal(chanceFor(40), 0);
  const win = seedWhere(v => v < 0.35), lose = seedWhere(v => v >= 0.6), between = seedWhere(v => v >= 0.35 && v < 0.6);
  for (const [seed, born, expecting] of [[win, 1582, true], [lose, 1582, false], [between, 1582, true], [between, 1565, false], [win, 1565, true]]) {
    const {s, wife} = couple({});
    wife.kin.born = born;                                         // 1600 - 1565 = 35세
    s.rng = seed;
    const draws = {rng: seed}; next(draws);
    ok(s, 'master', 'seekChild');
    tick(s, 31);
    assert.equal(wife.kin.expecting, expecting, seed + '/' + born);
    assert.equal(s.rng, draws.rng);                               // 정확히 한 번 뽑았다
    assert.ok(s.log.some(l => (expecting ? l.text.includes('아이를 가졌다') : l.text.includes('아이 소식'))));
  }
});

// ---- 출생·유전 -----------------------------------------------------------------------
function bornChild(father, mother, seed = 7) {
  const {s, wife} = couple();
  Object.assign(person(s, 'master').abilities, father);
  Object.assign(wife.abilities, mother);
  wife.kin.expecting = true;
  s.rng = seed;
  tick(s, FIRST_DAY_END + 1);
  return {s, wife, child: person(s, 'kin-1')};
}
test('a birth on the new day: age 0, at home, parents named, no plans, mother no longer expecting', () => {
  const {s, wife, child} = bornChild({}, {});
  assert.ok(child);
  assert.equal(s.year, 1604);
  assert.equal(child.kin.born, 1604);
  assert.equal(child.family, 'player');
  assert.equal(child.at, 'home');
  assert.deepEqual(child.plans, []);
  assert.deepEqual(child.kin.parents, ['윤서진', '아내']);
  assert.ok(['m', 'f'].includes(child.kin.sex));
  assert.ok(rules.names[child.kin.sex].includes(child.name));
  assert.equal(wife.kin.expecting, false);
  assert.equal(s.counters.kin, 2);
  assert.ok(s.log.some(l => l.text.includes(child.name) && l.text.includes('낳았다')));
  assert.ok(loadGame(JSON.stringify(s)));
});

const all = v => Object.fromEntries(abilityKeys.map(k => [k, v]));
test('abilities are round((mother + father) / 4) + 1 plus -1 to +1, kept within 1 to 10; lifespan is the base (stamina applies at death)', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const hi = bornChild(all(10), all(10), seed).child;
    assert.deepEqual(Object.keys(hi.abilities), abilityKeys);
    assert.ok(Object.values(hi.abilities).every(v => v >= 5 && v <= 7), JSON.stringify(hi.abilities));
    const lo = bornChild(all(1), all(1), seed).child;
    assert.ok(Object.values(lo.abilities).every(v => v >= 1 && v <= 3));
    const mid = bornChild({craft: 5, trade: 1}, {craft: 4, trade: 2}, seed).child;
    assert.ok(mid.abilities.craft >= 2 && mid.abilities.craft <= 4);         // round(9/4) + 1 = 3, ± 1
    assert.ok(mid.abilities.trade >= 1 && mid.abilities.trade <= 3);
    for (const c of [hi, lo, mid]) {
      assert.ok(c.kin.lifespan >= rules.lifespan.min && c.kin.lifespan <= rules.lifespan.min + rules.lifespan.span);
      assert.ok(c.traits.length <= 1 && c.traits.every(k => traitKeys.includes(k)));
      assert.deepEqual(c.growth, {xp: 0, work: 0});
    }
  }
});

test('same seed, same family: the same child; a different seed changes it', () => {
  const a = bornChild({}, {}, 11).child, b = bornChild({}, {}, 11).child;
  assert.deepEqual(a, b);
  const seen = new Set();
  for (let seed = 1; seed <= 12; seed++) { const c = bornChild({}, {}, seed).child; seen.add(c.name + c.kin.sex + c.kin.lifespan + JSON.stringify(c.abilities)); }
  assert.ok(seen.size > 3);
});

test('growth lines for the child appear at 8, 12 and 16 across the new days', () => {
  const {s, child} = bornChild({}, {});
  const lines = [];
  // 일지는 40줄까지만 남는다(한 가문이 는 뒤로는 하루에 줄이 더 쌓여 한 번에 DAY를 건너뛰면 아이의 줄이 밀려난다). 하루를 12조각으로 나눠 읽는다.
  for (let d = 0; d < 12 * 12; d++) {
    tick(s, DAY / 12);
    lines.push(...s.log.map(l => l.text).filter(t => t.startsWith(child.name)));
  }
  const texts = [...new Set(lines)];
  assert.ok(texts.some(t => t.includes('서당')));
  assert.ok(texts.some(t => t.includes('도제')));
  assert.ok(texts.some(t => t.includes('어른')));
});

test('the whole flow keeps the save valid: expecting, birth, and a minor with no options', () => {
  const {s, wife} = couple();
  s.rng = seedWhere(v => v < 0.35);
  ok(s, 'master', 'seekChild');
  tick(s, 31);
  assert.equal(wife.kin.expecting, true);
  assert.ok(loadGame(JSON.stringify(s)));
  tick(s, DAY);
  const child = person(s, 'kin-1');
  assert.ok(child);
  assert.deepEqual(options(s, child.id), []);
  assert.equal(command(s, child.id, 'move', 'market').ok, false);
  assert.ok(loadGame(JSON.stringify(s)));
});

// ---- 교육 -----------------------------------------------------------------------------
const school = id => ({child: id, kind: 'school'});
test('school: ages 8 to 11, grain 6, once, letters +1 and 4 xp (max 10)', () => {
  const s = fresh();
  const kid = addKin(s, 'kin-0', {name: '아이'}, {born: 1590, sex: 'm'});     // 10세
  kid.abilities.letters = 4;
  assert.equal(opt(s, 'master', 'educate', school('kin-0')).enabled, true);
  s.families.player.purse = 5;
  assert.equal(opt(s, 'master', 'educate', school('kin-0')).enabled, false);
  assert.equal(command(s, 'master', 'educate', school('kin-0')).ok, false);
  s.families.player.purse = 20;
  ok(s, 'master', 'educate', school('kin-0'));
  assert.equal(s.families.player.purse, 14);
  assert.equal(kid.kin.school, true);
  assert.equal(kid.abilities.letters, 5);
  assert.equal(kid.growth.xp, 4);
  assert.equal(kid.abilities.charm, 3);                                        // 말솜씨는 그대로
  assert.equal(opt(s, 'master', 'educate', school('kin-0')).enabled, false);   // 한 번뿐
  assert.equal(command(s, 'master', 'educate', school('kin-0')).ok, false);
  assert.equal(s.families.player.purse, 14);
  assert.ok(s.log[0].text.includes('서당'));
  kid.abilities.letters = 10; kid.kin.school = false;
  ok(s, 'master', 'educate', school('kin-0'));
  assert.equal(kid.abilities.letters, 10);                                     // 10을 넘지 않는다
  assert.ok(loadGame(JSON.stringify(s)));
});

test('apprentice: ages 12 to 15, needs an operating building, free, once, the chosen calling ability +1', () => {
  const s = fresh();
  const kid = addKin(s, 'kin-0', {name: '아이'}, {born: 1586, sex: 'f'});     // 14세
  const craft = {child: 'kin-0', kind: 'apprentice', choice: 'artisan'}, trade = {child: 'kin-0', kind: 'apprentice', choice: 'victualer'};
  assert.equal(opt(s, 'master', 'educate', craft).enabled, true);
  assert.equal(opt(s, 'master', 'educate', trade).enabled, true);
  assert.equal(opt(s, 'master', 'educate', school('kin-0')), undefined);       // 나이대가 아니다
  const purse = s.families.player.purse;
  ok(s, 'master', 'educate', trade);
  assert.equal(s.families.player.purse, purse);
  assert.equal(kid.abilities.trade, 4);
  assert.equal(kid.growth.xp, 4);
  assert.equal(kid.kin.calling, 'victualer');
  assert.equal(opt(s, 'master', 'educate', craft).enabled, false);
  assert.equal(command(s, 'master', 'educate', craft).ok, false);
  assert.equal(kid.abilities.craft, 3);
  assert.ok(loadGame(JSON.stringify(s)));
  // 운영 건물이 없으면 도제를 보낼 수 없다
  const t = fresh();
  addKin(t, 'kin-0', {name: '아이'}, {born: 1586, sex: 'f'});
  t.properties.workshop.owner = null;
  assert.equal(opt(t, 'master', 'educate', {child: 'kin-0', kind: 'apprentice', choice: 'artisan'}).enabled, false);
});

test('no education outside the age bands, and only the head can send a child', () => {
  const s = fresh();
  for (const [id, born] of [['kin-0', 1593], ['kin-1', 1584], ['kin-2', 1560]]) addKin(s, id, {name: '식구' + id}, {born, sex: 'm'});
  assert.equal(options(s, 'master').filter(o => o.id === 'educate').length, 0);   // 7세, 16세, 40세
  addKin(s, 'kin-3', {name: '서당아이'}, {born: 1591, sex: 'm'});
  assert.equal(options(s, 'master').filter(o => o.id === 'educate').length, 1);
  assert.equal(options(s, 'kin-1').filter(o => o.id === 'educate').length, 0);   // 가주가 아니면 못 한다
});

// ---- 성인 가족 ------------------------------------------------------------------------
test('adult family members can be commanded; head-only actions stay off; minors have no options', () => {
  const {s, wife} = couple();
  const ids = options(s, 'kin-0').map(o => o.id);
  assert.ok(ids.includes('seekChild'));
  assert.ok(ids.includes('buy') && ids.includes('pickUp') === false, '성인 가족도 사기는 한다(짐 거래)');
  for (const head of ['labor', 'hire', 'educate', 'startOpportunity']) assert.ok(!ids.includes(head), head);
  ok(s, 'kin-0', 'move', 'market');
  tick(s, 60);
  assert.equal(wife.at, 'market');
  assert.equal(command(s, 'kin-0', 'sell', {item: 'paper'}).ok, false);
  assert.equal(command(s, 'kin-0', 'labor').ok, false);
  const kid = addKin(s, 'kin-1', {name: '아이'}, {born: 1595, sex: 'm'});
  assert.deepEqual(options(s, kid.id), []);
  assert.equal(command(s, kid.id, 'move', 'market').ok, false);
  assert.equal(kid.plans.length, 0);
  assert.ok(loadGame(JSON.stringify(s)));
});

test('an adult family member takes an unpaid post: no wage, role renamed, the manager can use it', () => {
  const {s, wife} = couple();
  delete person(s, 'apprentice').job;                                              // 장인 자리를 비운다
  const o = opt(s, 'kin-0', 'assignJob');
  assert.ok(o && o.enabled);
  ok(s, 'kin-0', 'assignJob', o.target);
  assert.deepEqual(wife.job, {place: 'workshop', as: 'crafter'});
  assert.equal(wife.role, '장인');
  assert.equal(wife.wage, undefined);
  assert.equal(opt(s, 'kin-0', 'dismiss'), undefined);                              // 해고 대상이 아니다
  const purse = s.families.player.purse;
  tick(s, FIRST_DAY_END + 5);                                                       // 새 날 일급: 가족에게는 없다
  assert.equal(wife.owed, undefined);
  assert.ok(s.families.player.purse >= purse - 3 * 2);                                // 일꾼 일급(짐꾼·장인 아닌 둘)만 나갈 수 있다
  assert.ok(opt(s, 'kin-0', 'produce'));
  assert.ok(loadGame(JSON.stringify(s)));
  // 위임 관리인이 가족 직원에게 제작을 준다
  const m = couple();
  delete person(m.s, 'apprentice').job;
  ok(m.s, 'kin-0', 'assignJob', opt(m.s, 'kin-0', 'assignJob').target);
  workshopCommand(m.s, 'fund', 10); workshopCommand(m.s, 'start');
  tick(m.s, 5);
  assert.ok(m.wife.plans.length > 0 || m.s.counters.crafted > 0);
});

test('familyView lists the living family with spouse names, jobs, heir mark and lineage', () => {
  const {s} = couple();
  addKin(s, 'kin-1', {name: '아이'}, {born: 1595, sex: 'm', school: true});
  s.families.player.heir = 'kin-1';
  const v = familyView(s, 'player');
  assert.deepEqual(v.members.map(m => m.id), ['master', 'kin-0', 'kin-1']);
  const [head, wife, kid] = v.members;
  assert.deepEqual([head.head, head.spouse, head.age, head.adult, head.sex], [true, '아내', 20, true, 'm']);
  assert.deepEqual([wife.spouse, wife.age, wife.expecting, wife.heir], ['윤서진', 18, false, false]);
  assert.deepEqual([kid.age, kid.adult, kid.heir, kid.school, kid.calling, kid.natural], [5, false, true, true, null, null]);
  assert.deepEqual(head.abilities, {craft: 3, trade: 3, vigor: 3, stamina: 3, charm: 4, insight: 3, letters: 3, martial: 3});
  assert.deepEqual([head.traits, head.xp, kid.traits, kid.xp], [['sturdy'], 6, [], 0]);
  assert.deepEqual([v.heir, v.lineage, v.succession, v.extinct], ['kin-1', [], null, null]);
  assert.equal(familyView(s, 'rival').members.length, 1);
});
