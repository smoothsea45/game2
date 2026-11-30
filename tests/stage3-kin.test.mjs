// 3-1 인물 바탕: 연도·나이·성장 기록·능력 효과·난수·가주 id 독립(opportunity).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {scenario as hanji} from '../data/scenario-hanji.mjs';
import {command, fresh, loadGame, personView, setYearsPerDay, tick} from '../simulation.mjs';
import {opportunityView as opportunityViewOf} from '../opportunity.mjs';
import {ageOf, courtGain, craftSeconds, lifeDay, lifespanFor, tradeTotal, walkPace} from '../engine/kin.mjs';
import {int, next, pick, seedOf} from '../engine/random.mjs';
import {kin as rules} from '../data/kin.mjs';
import {recipes} from '../data/recipes.mjs';
import {doorstep} from '../world.mjs';
import {headOf} from '../engine/steps.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, r.message); };
const FIRST_DAY_END = 255, DAY = 360;   // 새 날은 255초, 615초, ...
const setAbility = (s, id, key, v) => { person(s, id).abilities[key] = v; };
const addKin = (s, id, over, k) => {
  const base = structuredClone(person(s, 'porter'));
  delete base.job; delete base.carry; delete base.doorOffset;
  s.counters.kin = Math.max(s.counters.kin, Number(id.slice(4)) + 1);
  s.people.push(Object.assign(base, doorstep(id, base.at), {id, name: '꼬마', role: '가족', ...over,
    kin: {born: 1600, sex: 'm', lifespan: 60, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: (k?.born ?? 1580) > 1584 ? 'wait' : 'in', ...k}}));
  return person(s, id);
};

// ---- 연도와 나이 ----------------------------------------------------------------
test('the year starts at 1600 and grows by yearsPerDay on every new day', () => {
  const s = fresh();
  assert.equal(s.year, 1600);
  assert.deepEqual(s.settings, {yearsPerDay: 4});
  tick(s, FIRST_DAY_END - 1);
  assert.equal(s.year, 1600);
  tick(s, 2);
  assert.equal(s.year, 1604);
  tick(s, DAY);
  assert.equal(s.year, 1608);
});

test('setYearsPerDay applies from the next new day; bad values are refused', () => {
  const s = fresh();
  tick(s, FIRST_DAY_END + 1);
  assert.equal(s.year, 1604);
  const r = setYearsPerDay(s, 1);
  assert.equal(r.ok, true);
  assert.equal(typeof r.message, 'string');
  assert.equal(s.year, 1604);                      // 지금은 그대로
  tick(s, DAY);
  assert.equal(s.year, 1605);
  setYearsPerDay(s, 2);
  tick(s, DAY);
  assert.equal(s.year, 1607);
  for (const bad of [0, 3, 8, -1, 1.5, '4', null, undefined]) {
    const before = s.settings.yearsPerDay;
    const res = setYearsPerDay(s, bad);
    assert.equal(res.ok, false, String(bad));
    assert.equal(typeof res.message, 'string');
    assert.equal(s.settings.yearsPerDay, before);
  }
  assert.ok(loadGame(JSON.stringify(s)));
});

test('age is the year minus the birth year', () => {
  const s = fresh();
  assert.equal(ageOf(s, person(s, 'master')), 20);
  assert.equal(ageOf(s, person(s, 'rival')), 34);
  assert.equal(ageOf(s, person(s, 'choe')), 28);
  tick(s, FIRST_DAY_END + 1);
  assert.equal(ageOf(s, person(s, 'master')), 24);
});

// ---- 성장 기록 ------------------------------------------------------------------
for (const years of [1, 2, 4]) {
  test('growth lines appear once each at 8, 12 and 16 with ' + years + ' year(s) per day', () => {
    const s = fresh();
    setYearsPerDay(s, years);
    addKin(s, 'kin-0', {name: '꼬마'});          // 0세로 시작
    const lines = [];
    for (let day = 0; day < 20; day++) {
      const known = s.log.length;
      lifeDay(s);
      lines.push(...s.log.slice(0, s.log.length - known).filter(l => l.text.includes('꼬마')).map(l => l.text));
      if (ageOf(s, person(s, 'kin-0')) >= 20) break;
      s.log.length = Math.min(s.log.length, 40);
    }
    assert.equal(lines.length, 3, lines.join(' | '));
    assert.ok(lines[0].includes('서당') && lines[1].includes('도제') && lines[2].includes('어른'));
  });
}

test('growth lines come from the daily tick, and adults get none', () => {
  const s = fresh();
  addKin(s, 'kin-0', {name: '꼬마'}, {born: 1595});          // 5세 → 첫 날 9세
  tick(s, FIRST_DAY_END + 1);
  assert.equal(s.log.filter(l => l.text.includes('꼬마')).length, 1);
  assert.ok(s.log.find(l => l.text.includes('꼬마')).text.includes('서당'));
  assert.equal(s.log.filter(l => /서당|도제|어른/.test(l.text) && !l.text.includes('꼬마')).length, 0);   // 가주들은 기록 없음
});

// ---- 능력 효과 ------------------------------------------------------------------
test('ability value 3 changes nothing: the helpers return the input exactly', () => {
  const p = {abilities: {craft: 3, trade: 3, vigor: 3, stamina: 3, charm: 3, insight: 3, letters: 3, martial: 3}, traits: []};
  assert.ok(Object.is(craftSeconds(p, 9), 9));
  assert.ok(Object.is(walkPace(p, 2.55), 2.55));
  assert.ok(Object.is(walkPace(p, 1.85), 1.85));
  assert.ok(Object.is(tradeTotal(p, 17), 17));
  assert.equal(lifespanFor(60, 3), 60);
  assert.equal(courtGain(10, 3), 10);
  assert.ok(Object.is(craftSeconds({}, 9), 9));        // 능력이 없는 값도 3으로 본다
});

test('craft 5 brews faster than craft 3 in the same time', () => {
  const seconds = recipes.hanji.seconds;
  const make = a => {
    const s = fresh();
    setAbility(s, 'apprentice', 'craft', a);
    s.ledger.produce('player:workshop:shelf:bark', 12);
    ok(s, 'apprentice', 'produceMax');
    return s;
  };
  const s3 = make(3), s5 = make(5), s1 = make(1);
  const dur = s => personView(s, 'apprentice');
  for (const s of [s3, s5, s1]) tick(s, 3);
  assert.equal(dur(s3).duration, seconds);
  assert.ok(Math.abs(dur(s5).duration - seconds * 0.9) < 1e-9);
  assert.ok(Math.abs(dur(s1).duration - seconds * 1.1) < 1e-9);
  // 같은 시간에 더 많이 만든다: 약 1/0.84 = 1.19배
  for (const s of [s3, s5, s1]) tick(s, 70);
  assert.ok(s5.counters.crafted > s3.counters.crafted && s3.counters.crafted > s1.counters.crafted,
    [s5, s3, s1].map(s => s.counters.crafted).join(' > '));
  assert.ok(s5.counters.crafted / s3.counters.crafted >= 1.1);
});

test('trade 5 head adds floor(3%·2) of the sale total; trade 1 subtracts; 3 is unchanged', () => {
  const sell = a => {
    const s = fresh();
    setAbility(s, 'master', 'trade', a);
    s.ledger.produce('player:market:stall:paper', 40);
    ok(s, 'master', 'move', 'market');
    for (let t = 0; t < 200 && person(s, 'master').at !== 'market'; t += 0.5) tick(s, 0.5);
    const purse = s.families.player.purse;
    ok(s, 'master', 'pickUp', {holder: 'stall', item: 'paper'});
    ok(s, 'master', 'sell', {item: 'paper'});
    return s.families.player.purse - purse;
  };
  const base = sell(3);
  assert.ok(base > 10);
  assert.equal(sell(5), base + Math.floor(base * 0.06));
  assert.equal(sell(4), base + Math.floor(base * 0.03));
  assert.equal(sell(1), base + Math.floor(base * -0.06));
  assert.ok(sell(1) < base && sell(5) > base);
  assert.equal(tradeTotal({abilities: {trade: 1}}, 0), 0);
  assert.equal(tradeTotal({abilities: {trade: 1}}, 3), 3 + Math.floor(-0.3));   // 3 + (-1) = 2
});

test('vigor 5 walks faster; vigor 3 walks as before', () => {
  const arrival = a => {
    const s = fresh();
    setAbility(s, 'master', 'vigor', a);
    ok(s, 'master', 'move', 'market');
    let steps = 0;
    while (person(s, 'master').at !== 'market') { tick(s, 1 / 16); steps++; }
    return steps / 16;
  };
  const t3 = arrival(3), t5 = arrival(5), t1 = arrival(1);
  assert.ok(Math.abs(t3 / t5 - 1.06) < 0.02, t3 + ' / ' + t5);
  assert.ok(Math.abs(t3 / t1 - 0.94) < 0.02, t3 + ' / ' + t1);
});

test('lifespanFor and courtGain follow the ability table', () => {
  assert.equal(lifespanFor(60, 5), 62);
  assert.equal(lifespanFor(60, 1), 58);
  assert.equal(lifespanFor(60, 10), 67);
  assert.equal(courtGain(10, 5), 16);
  assert.equal(courtGain(10, 1), 4);
});

// ---- 데이터 검사 ----------------------------------------------------------------
test('kin data: ages are ordered, chances are probabilities, names and court numbers are valid', () => {
  assert.ok(rules.school < rules.apprentice && rules.apprentice < rules.adult);
  assert.ok(rules.lifespan.min > rules.adult && rules.lifespan.span > 0);
  assert.ok(rules.fertile.min >= rules.adult && rules.fertile.min < rules.fertile.max);
  let last = rules.fertile.min;
  for (const [age, chance] of rules.fertile.chance) { assert.ok(age > last); assert.ok(chance >= 0 && chance <= 1); last = age; }
  for (const sex of ['m', 'f']) {
    assert.equal(rules.names[sex].length, 8);
    assert.ok(rules.names[sex].every(n => typeof n === 'string' && n.length > 0));
    assert.equal(new Set(rules.names[sex]).size, 8);
  }
  const c = rules.court;
  for (const n of [c.need, c.taste, rules.wedding.cost, ...Object.values(c.ways).flatMap(w => [w.seconds, w.gain])]) assert.ok(n > 0);
  assert.equal(c.repeat, undefined);
  assert.ok(rules.residents.age[0] >= rules.adult && rules.residents.age[0] < rules.residents.age[1] && rules.residents.leaveAt > rules.residents.age[1]);
});

// ---- 난수 -----------------------------------------------------------------------
test('rng is deterministic: same seed, same sequence; the state lives in s.rng', () => {
  const a = {rng: 12345}, b = {rng: 12345}, c = {rng: 12346};
  const seqA = Array.from({length: 20}, () => next(a)), seqB = Array.from({length: 20}, () => next(b));
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, Array.from({length: 20}, () => next(c)));
  assert.ok(seqA.every(v => v >= 0 && v < 1));
  assert.ok(Number.isInteger(a.rng) && a.rng >= 0 && a.rng <= 0xFFFFFFFF);
  const r = {rng: 7};
  const values = Array.from({length: 300}, () => int(r, 2, 4));
  assert.ok([2, 3, 4].every(v => values.includes(v)) && values.every(v => v >= 2 && v <= 4));
  const list = ['가', '나', '다'];
  assert.ok(Array.from({length: 50}, () => pick(r, list)).every(v => list.includes(v)));
});

test('the fresh seed is the default or the scenario seed; draws survive save and load', () => {
  assert.equal(seedOf({}), 0x5eed1600 >>> 0);
  assert.equal(seedOf(hanji), 0x5eed1600 >>> 0);
  assert.equal(seedOf({seed: 42}), 42);
  assert.equal(seedOf({seed: -1}), 0xFFFFFFFF);
  const scn = structuredClone(hanji);
  scn.id = 'seeded'; scn.seed = 99;
  assert.equal(seedOf(scn), 99);
  const s = fresh();
  for (let i = 0; i < 5; i++) next(s);
  const loaded = loadGame(JSON.stringify(s));
  assert.equal(loaded.rng, s.rng);
  assert.deepEqual(Array.from({length: 10}, () => next(loaded)), Array.from({length: 10}, () => next(s)));
  // 같은 씨앗이면 후보 생성(fresh)도 같다
  assert.deepEqual(fresh().residents, fresh().residents);
});

// ---- 새 필드 ------------------------------------------------------------------
test('fresh state: abilities, family fields and counters', () => {
  const s = fresh();
  assert.equal(s.version, 14);
  assert.equal(s.residents.length, 8);                 // 고을 2곳 × perTown(4), 3-2부터 fresh가 채운다
  assert.equal(s.counters.kin, 0);
  assert.equal(s.counters.residents, 8);
  const all3 = {craft: 3, trade: 3, vigor: 3, stamina: 3, charm: 3, insight: 3, letters: 3, martial: 3};
  for (const p of s.people) {
    assert.deepEqual(p.abilities, p.id === 'master' ? {...all3, charm: 4} : p.id === 'han' ? {...all3, letters: 5} : all3, p.id);   // 7-1: 한유겸은 학식 5(선비)
    assert.deepEqual(p.traits, p.id === 'master' ? ['sturdy'] : [], p.id);
    assert.deepEqual(p.growth, {xp: p.id === 'master' ? 6 : 0, work: 0}, p.id);
  }
  for (const [id, home] of [['player', 'home'], ['rival', 'rival'], ['choe', 'tavern'], ['han', 'herbShop']]) {
    const f = s.families[id];
    assert.deepEqual([f.home, f.heir, f.lineage, f.succession, f.extinct], [home, null, [], null, null]);
  }
  assert.equal(person(s, 'rival').kin.born, 1566);
  assert.equal(person(s, 'rival').kin.sex, 'm');
});

test('hired workers get all-3 abilities', () => {
  const s = fresh();
  s.families.player.purse = 50;
  ok(s, 'master', 'move', 'market');
  for (let t = 0; t < 200 && person(s, 'master').at !== 'market'; t += 0.5) tick(s, 0.5);
  ok(s, 'master', 'hire');
  assert.deepEqual(person(s, 'hire-0').abilities, {craft: 3, trade: 3, vigor: 3, stamina: 3, charm: 3, insight: 3, letters: 3, martial: 3});
  assert.deepEqual([person(s, 'hire-0').traits, person(s, 'hire-0').growth], [[], {xp: 0, work: 0}]);
  assert.ok(loadGame(JSON.stringify(s)));
});

// ---- 가주 id 독립 -----------------------------------------------------------------
test('the appointment event follows the head, not the id "master"', () => {
  const s = fresh();
  const heir = addKin(s, 'kin-0', {name: '새가주', head: true, family: 'player', role: '가주'}, {born: 1578});
  person(s, 'master').head = false;
  assert.equal(headOf(s, 'player').id, 'kin-0');
  assert.ok(loadGame(JSON.stringify(s)));
  // 옛 가주는 약속 사건 선택지가 없고 명령도 거부된다
  assert.deepEqual(command(s, 'master', 'startOpportunity').ok, false);
  ok(s, 'kin-0', 'startOpportunity');
  ok(s, 'kin-0', 'move', 'plot');
  for (let t = 0; t < 200 && heir.at !== 'plot'; t += 0.5) tick(s, 0.5);
  assert.equal(heir.at, 'plot');
  ok(s, 'kin-0', 'claimPlot');
  assert.equal(s.events.yangjuAppointment.queued, 'plot');
  tick(s, 100);
  assert.equal(s.properties.plot.owner, 'player');
  assert.equal(opportunityViewOf(s).landOwner, 'kin-0');
  assert.ok(s.log.some(l => l.text.includes('새가주') && l.text.includes('양주 빈터')));
});

test('the head can meet the client when the head is not "master"', () => {
  const s = fresh();
  const heir = addKin(s, 'kin-0', {name: '새가주', head: true, family: 'player', role: '가주'}, {born: 1578});
  person(s, 'master').head = false;
  ok(s, 'kin-0', 'startOpportunity');
  ok(s, 'kin-0', 'move', 'market');
  for (let t = 0; t < 200 && heir.at !== 'market'; t += 0.5) tick(s, 0.5);
  ok(s, 'kin-0', 'meetClient');
  assert.equal(s.events.yangjuAppointment.queued, 'meeting');
  tick(s, 60);
  assert.equal(s.events.yangjuAppointment.met, true);
  assert.equal(s.families.player.premiums.market.paper, 1);
  assert.ok(s.log.some(l => l.text.includes('새가주') && l.text.includes('납품 약속')));
});

test('a state with no head (extinct family) does not crash the appointment event', () => {
  const s = fresh();
  ok(s, 'master', 'startOpportunity');
  ok(s, 'master', 'move', 'plot');
  for (let t = 0; t < 200 && person(s, 'master').at !== 'plot'; t += 0.5) tick(s, 0.5);
  ok(s, 'master', 'claimPlot');
  assert.equal(s.events.yangjuAppointment.queued, 'plot');
  person(s, 'master').head = false;
  s.families.player.extinct = s.time;
  tick(s, 100);
  assert.equal(s.events.yangjuAppointment.queued, null);
});
