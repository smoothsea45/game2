// 4.6-2 능력 8종·경험치·특성·저장 v11: 효과 함수, 짐 칸, 경험치 얻는 길, 올리기, AI 자동 배분, 체질과 수명, 출생.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, options, tick} from '../simulation.mjs';
import {aiPick, courtGain, craftSeconds, lifeDay, lifespanFor, tradeTotal, walkPace} from '../engine/kin.mjs';
import {gainWork, raiseCost} from '../engine/growth.mjs';
import {presentGain} from '../engine/relations.mjs';
import {slanderHeard} from '../engine/rumors.mjs';
import {slotsOf} from '../engine/pack.mjs';
import {assign, makePlan} from '../engine/steps.mjs';
import {int, next, pick} from '../engine/random.mjs';
import {abilityKeys, defaultAbilities, kin as rules, traitKeys} from '../data/kin.mjs';
import {goTo, ok, person} from './support/operating.mjs';

const withAb = (over = {}, traits = []) => ({abilities: {...defaultAbilities(), ...over}, traits});
const addKin = (s, id, over = {}, k = {}) => {
  const base = structuredClone(person(s, 'porter'));
  delete base.job; delete base.carry; delete base.doorOffset;
  s.counters.kin = Math.max(s.counters.kin, Number(id.slice(4)) + 1);
  s.people.push(Object.assign(base, {id, name: '식구', role: '가족', ...over, growth: {xp: 0, work: 0},
    kin: {born: 1580, sex: 'f', lifespan: 60, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: (k?.born ?? 1580) > 1584 ? 'wait' : 'in', ...k}}));
  return person(s, id);
};
const raise = (s, who, ability, id = 'master') => command(s, id, 'raiseAbility', {person: who, ability});

test('data: eight abilities, range 1 to 10, default all 3, five traits', () => {
  assert.deepEqual(abilityKeys, ['craft', 'trade', 'vigor', 'stamina', 'charm', 'insight', 'letters', 'martial']);
  assert.deepEqual(rules.abilityRange, {min: 1, max: 10, base: 3});
  assert.deepEqual(Object.values(defaultAbilities()), Array(8).fill(3));
  assert.deepEqual(traitKeys, ['sturdy', 'deft', 'swift', 'shrewd', 'bright']);
  assert.deepEqual(rules.xp, {workSeconds: 30, brightSeconds: 20, trade: 1, social: 1, school: 4, apprentice: 4, start: 6});
});

test('effects at 1, 3 and 10: 3 is the exact input, the others follow the table', () => {
  const at = (key, a) => withAb({[key]: a});
  for (const [fn, key, input] of [[craftSeconds, 'craft', 9], [tradeTotal, 'trade', 100], [walkPace, 'vigor', 2.55]]) assert.ok(Object.is(fn(at(key, 3), input), input), key);
  assert.ok(Math.abs(craftSeconds(at('craft', 10), 20) - 13) < 1e-9);     // 1 − 0.05 × 7
  assert.ok(Math.abs(craftSeconds(at('craft', 1), 20) - 22) < 1e-9);      // 1 + 0.1
  assert.equal(tradeTotal(at('trade', 10), 100), 121);                    // + floor(100 × 0.03 × 7)
  assert.equal(tradeTotal(at('trade', 1), 100), 94);
  assert.equal(tradeTotal(at('trade', 1), 0), 0);
  assert.ok(Math.abs(walkPace(at('vigor', 10), 2) - 2.42) < 1e-9);        // 1 + 0.03 × 7
  assert.ok(Math.abs(walkPace(at('vigor', 1), 2) - 1.88) < 1e-9);
  assert.equal(lifespanFor(60, 1), 58);
  assert.equal(lifespanFor(60, 3), 60);
  assert.equal(lifespanFor(60, 10), 67);
  assert.equal(courtGain(10, 10), 31);
  assert.equal(presentGain(at('insight', 10), null), 22);                 // 8 + 2 × 7
  assert.equal(presentGain(at('insight', 1), null), 4);
  assert.equal(slanderHeard(at('charm', 10)), -2 - 3);                    // trunc(0.5 × 7) = 3
  assert.equal(slanderHeard(at('charm', 1)), -1);                         // 위로 올라가면 −1로 자른다
  assert.equal(slanderHeard(at('charm', 3)), -2);
  assert.equal(slanderHeard(at('letters', 10)), -2);                      // 학식·무예는 효과가 없다
  assert.ok(Object.is(craftSeconds(at('martial', 10), 9), 9));
});

test('traits: deft, swift, shrewd apply after the ability bonus; sturdy and bright are read elsewhere', () => {
  assert.ok(Math.abs(craftSeconds(withAb({}, ['deft']), 10) - 9) < 1e-9);
  assert.ok(Math.abs(craftSeconds(withAb({craft: 5}, ['deft']), 10) - 8.1) < 1e-9);   // 10 × 0.9 × 0.9
  assert.ok(Math.abs(walkPace(withAb({}, ['swift']), 2) - 2.2) < 1e-9);
  assert.equal(tradeTotal(withAb({}, ['shrewd']), 100), 105);
  assert.equal(tradeTotal(withAb({trade: 5}, ['shrewd']), 100), 106 + Math.floor(106 * 0.05));
  assert.equal(tradeTotal(withAb({trade: 1}, ['shrewd']), 0), 0);
});

test('pack slots: 1 + floor((vigor − 3) / 2) + sturdy', () => {
  const slots = (vigor, traits = []) => slotsOf(withAb({vigor}, traits));
  assert.deepEqual([1, 3, 4, 5, 6, 7, 8, 9, 10].map(v => slots(v)), [1, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.deepEqual([3, 5, 7, 10].map(v => slots(v, ['sturdy'])), [2, 3, 4, 5]);
  assert.equal(slots(3, ['deft']), 1);
  assert.equal(slotsOf(person(fresh(), 'master')), 2);                    // 시나리오 가주: 힘 3 + 장골
});

test('work: 30 seconds of work is 1 xp (bright: 20); only family earns', () => {
  const s = fresh(), m = person(s, 'master'), helper = person(s, 'apprentice');
  const job = () => makePlan('x', [{kind: 'work', tag: 'x', seconds: 61, label: '일'}]);
  assign(s, m, job()); assign(s, helper, job());
  tick(s, 31);
  assert.equal(m.growth.xp, 6 + 1);
  assert.ok(Math.abs(m.growth.work - 1) < 0.1);
  tick(s, 31);
  assert.equal(m.growth.xp, 6 + 2);
  assert.deepEqual(helper.growth, {xp: 0, work: 0});
  const p = {kin: {}, growth: {xp: 0, work: 0}, traits: ['bright']};
  gainWork(p, 19.5); assert.deepEqual(p.growth, {xp: 0, work: 19.5});
  gainWork(p, 41); assert.equal(p.growth.xp, 3); assert.ok(Math.abs(p.growth.work - 0.5) < 1e-9);
  const q = {kin: {}, growth: {xp: 0, work: 0}, traits: []};
  gainWork(q, 90); assert.deepEqual(q.growth, {xp: 3, work: 0});
  gainWork({growth: {xp: 0, work: 0}}, 90);                               // kin이 없으면 쌓지 않는다
});

test('construction counts as work for a family member', () => {
  const s = fresh(), m = person(s, 'master');
  s.families.player.purse = 500;
  goTo(s, 'master', 'workshop');
  const cmd = options(s, 'master').find(o => o.id === 'commission' && o.enabled);
  assert.ok(cmd, 'an expansion option at the workshop');
  ok(s, 'master', 'commission', cmd.target);
  ok(s, 'master', 'helpBuild');
  const before = m.growth.xp;
  tick(s, 65);
  assert.ok(m.growth.xp >= before + 2, m.growth.xp + ' vs ' + before);
});

test('trade: one buy and one sell are 1 xp each (nothing bought or sold is nothing)', () => {
  const s = fresh(), m = person(s, 'master');
  goTo(s, 'master', 'market');
  const xp = m.growth.xp;
  ok(s, 'master', 'buy', {item: 'bark'});
  assert.equal(m.growth.xp, xp + 1);
  ok(s, 'master', 'sell', {item: 'bark'});
  assert.equal(m.growth.xp, xp + 2);
});

test('social: a courting talk is 1 xp once it lands', () => {
  const s = fresh(), m = person(s, 'master');
  goTo(s, 'master', 'market');
  const court = options(s, 'master').find(o => o.id === 'court' && o.enabled);
  assert.ok(court);
  ok(s, 'master', 'court', court.target);
  const xp = m.growth.xp;
  tick(s, 25);
  assert.equal(m.growth.xp, xp + 1);                                      // 덕담 20초 일은 30초 미만이라 일 경험치는 없다
  assert.ok(m.growth.work > 19 && m.growth.work < 21);
});

test('xp step: an immediate +amount for family only; the present plan ends with one', () => {
  const s = fresh(), m = person(s, 'master');
  assign(s, m, makePlan('x', [{kind: 'xp', amount: 2}]));
  assert.equal(m.growth.xp, 8);
  assign(s, person(s, 'apprentice'), makePlan('x', [{kind: 'xp', amount: 2}]));
  assert.equal(person(s, 'apprentice').growth.xp, 0);
});

test('apprentice: +4 xp and the chosen ability; a 50% roll for deft or shrewd, no roll if owned or two traits', () => {
  const run = (choice, seed, traits = []) => {
    const s = fresh(), kid = addKin(s, 'kin-0', {name: '아이', traits: [...traits]}, {born: 1586});
    s.rng = seed;
    ok(s, 'master', 'educate', {child: 'kin-0', kind: 'apprentice', choice});
    return {s, kid};
  };
  const seedFor = want => { for (let seed = 1; ; seed++) if (int({rng: seed}, 0, 1) === want) return seed; };
  const yes = seedFor(1), no = seedFor(0);
  let r = run('artisan', yes);
  assert.deepEqual(r.kid.traits, ['deft']);
  assert.equal(r.kid.growth.xp, 4);
  assert.equal(r.kid.abilities.craft, 4);
  assert.ok(r.s.log.some(l => l.text.includes('잰손')));
  assert.deepEqual(run('victualer', yes).kid.traits, ['shrewd']);
  r = run('artisan', no);
  assert.deepEqual(r.kid.traits, []);
  const after = {rng: no}; next(after);
  assert.equal(r.s.rng, after.rng);                                       // 한 번 뽑았다
  for (const traits of [['deft'], ['swift', 'bright']]) {
    r = run('artisan', yes, traits);
    assert.deepEqual(r.kid.traits, traits);
    assert.equal(r.s.rng, yes);                                           // 뽑지 않았다
  }
  assert.deepEqual(run('victualer', yes, ['deft']).kid.traits, ['deft', 'shrewd']);
});

test('raiseAbility: cost = current value, max 10, reasons, log, head only, own family only', () => {
  const s = fresh(), m = person(s, 'master');
  assert.equal([3, 9].map(raiseCost).join(), '3,9');
  const opts = options(s, 'master').filter(o => o.id === 'raiseAbility');
  assert.equal(opts.length, 8);                                           // 가족은 가주 한 명 × 8능력
  assert.ok(opts.every(o => o.enabled));                                  // 시작 경험치 6: 3 → 4(3)는 모두 가능
  m.growth.xp = 6;
  ok(s, 'master', 'raiseAbility', {person: 'master', ability: 'craft'});
  assert.equal(m.abilities.craft, 4);
  assert.equal(m.growth.xp, 3);
  assert.equal(s.log[0].text, '윤서진의 손재주가 4가 되었다.');
  const cheap = raise(s, 'master', 'craft');                              // 4가 필요한데 3
  assert.equal(cheap.ok, false);
  assert.equal(cheap.message, '경험치가 4 필요합니다.');
  assert.equal(options(s, 'master').find(o => o.id === 'raiseAbility' && o.target.ability === 'craft').enabled, false);
  assert.equal(m.growth.xp, 3);
  m.abilities.trade = 10; m.growth.xp = 50;
  assert.equal(raise(s, 'master', 'trade').message, '이미 최고입니다.');
  assert.equal(m.growth.xp, 50);
  assert.equal(raise(s, 'master', 'luck').ok, false);
  assert.equal(raise(s, 'rival', 'craft').ok, false);                     // 다른 가문
  assert.equal(raise(s, 'porter', 'craft').ok, false);                    // 가족이 아님
  const kid = addKin(s, 'kin-0', {name: '아이'}, {born: 1595});
  assert.equal(raise(s, 'kin-0', 'martial').message, '경험치가 3 필요합니다.');   // 경험치는 그 사람 것이다
  kid.growth.xp = 3;
  ok(s, 'master', 'raiseAbility', {person: 'kin-0', ability: 'martial'});
  assert.deepEqual([kid.abilities.martial, kid.growth.xp], [4, 0]);
  assert.equal(m.growth.xp, 50);
});

test('raiseAbility is not an action-bar button (the family panel + buttons use it)', async () => {
  const {sheetOnly} = await import('../action-bar.js');
  assert.ok(sheetOnly.has('raiseAbility'));
});

test('AI families spend all xp on a new day: building job → craft, head → trade, others → vigor, a maxed pick → the lowest', () => {
  const s = fresh(), rival = person(s, 'rival');
  rival.growth.xp = 10;                                                   // trade 3 → 4 (3), 4 → 5 (4): 3 left, 5 needed
  lifeDay(s);
  assert.deepEqual([rival.abilities.trade, rival.growth.xp], [5, 3]);
  const player = person(s, 'master');
  assert.equal(player.growth.xp, 6);                                      // 사람 가문은 손으로 쓴다
  const crafter = addKin(s, 'kin-0', {family: 'rival', job: {place: 'rival', as: 'crafter'}}, {born: 1590});
  const kid = addKin(s, 'kin-1', {family: 'rival'}, {born: 1590});
  crafter.growth.xp = 3; kid.growth.xp = 3;
  lifeDay(s);
  assert.deepEqual([crafter.abilities.craft, crafter.growth.xp], [4, 0]);
  assert.deepEqual([kid.abilities.vigor, kid.growth.xp], [4, 0]);
  assert.equal(aiPick({abilities: defaultAbilities(), job: {place: 'rival', as: 'crafter'}}), 'craft');
  assert.equal(aiPick({abilities: defaultAbilities(), head: true}), 'trade');
  assert.equal(aiPick({abilities: defaultAbilities()}), 'vigor');
  const head = {head: true, abilities: {...defaultAbilities(), trade: 10, craft: 2}};
  assert.equal(aiPick(head), 'craft');                                    // 셈이 최고 → 가장 낮은 능력
  assert.equal(aiPick({head: true, abilities: {...defaultAbilities(), trade: 10, vigor: 3, craft: 3, stamina: 1, martial: 1}}), 'stamina');   // 같으면 키 순서 먼저
  assert.equal(aiPick({abilities: Object.fromEntries(abilityKeys.map(k => [k, 10]))}), null);
  const rich = addKin(s, 'kin-2', {family: 'choe'}, {born: 1590});
  rich.growth.xp = 1000;
  lifeDay(s);
  assert.ok(Object.values(rich.abilities).every(v => v === 10));          // 힘이 최고가 되면 가장 낮은 능력으로 넘어가 모두 10이 된다
  assert.equal(rich.growth.xp, 1000 - 8 * (3 + 4 + 5 + 6 + 7 + 8 + 9));
});

test('stamina lengthens life: the death check uses lifespan + (stamina − 3) at that time', () => {
  const survives = stamina => {
    const s = fresh();
    person(s, 'rival').kin.lifespan = 38;                                 // 1566년생: 1604년 38세
    person(s, 'rival').abilities.stamina = stamina;
    lifeDay(s);
    return person(s, 'rival') !== undefined;
  };
  assert.equal(survives(3), false);
  assert.equal(survives(4), true);
  assert.equal(survives(1), false);
  const t = fresh();
  person(t, 'rival').kin.lifespan = 38; person(t, 'rival').abilities.stamina = 4;
  lifeDay(t);
  assert.equal(person(t, 'rival').kin.lifespan, 38);                      // 저장하는 값은 보정 전 기본 수명
  person(t, 'rival').abilities.stamina = 10;
  lifeDay(t);                                                             // 1608: 42세, 기본 38 + 7 = 45
  assert.ok(person(t, 'rival'));
  lifeDay(t);                                                             // 1612: 46세 ≥ 45
  assert.equal(person(t, 'rival'), undefined);
});

test('birth: abilities from the parents, a 25% roll for one trait, drawn right after the lifespan', () => {
  let withTrait = 0, without = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = fresh(), wife = addKin(s, 'kin-0', {name: '아내'}, {born: 1582, spouse: 'master'});
    person(s, 'master').kin.spouse = 'kin-0';
    wife.kin.expecting = true;
    s.rng = seed;
    const d = {rng: seed};
    for (let i = 0; i < 1 + 1 + abilityKeys.length + 1; i++) next(d);        // 성별, 이름, 능력 8, 수명
    const trait = int(d, 0, 3) === 0 ? [pick(d, traitKeys)] : [];
    lifeDay(s);
    const child = person(s, 'kin-1');
    assert.deepEqual(child.traits, trait, 'seed ' + seed);
    assert.deepEqual(child.growth, {xp: 0, work: 0});
    trait.length ? withTrait++ : without++;
  }
  assert.ok(withTrait > 0 && without > withTrait, withTrait + ' / ' + without);
});

test('save v11: xp, work seconds and traits round-trip through a mid-game save', () => {
  const s = fresh(), m = person(s, 'master');
  m.traits = ['swift', 'bright']; m.growth = {xp: 9, work: 13.25}; m.abilities.martial = 8;
  const copy = loadGame(JSON.stringify(s));
  assert.ok(copy);
  assert.deepEqual(person(copy, 'master').growth, {xp: 9, work: 13.25});
  assert.deepEqual(person(copy, 'master').traits, ['swift', 'bright']);
  assert.equal(person(copy, 'master').abilities.martial, 8);
  assert.equal(copy.version, 14);
  const bad = fn => { const r = JSON.parse(JSON.stringify(s)); fn(person(r, 'master')); return loadGame(JSON.stringify(r)); };
  assert.equal(bad(p => { p.traits = ['swift', 'swift']; }), null);
  assert.equal(bad(p => { p.growth.work = 30; }), null);
  assert.equal(bad(p => { p.abilities.craft = 11; }), null);
});
