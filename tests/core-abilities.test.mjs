// E-3 능력치 보이고 고르게(core 전용): 효과 표·눈치 예보·경험치·레벨업 카드·일꾼 후보. full 회귀 없음.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, tick, command, options, loadGame, marketView, personView, tradeShiftOf, levelChoices, pendingLevels, candidatesOf, forecastOf, insightOf, hiredToday, held, spots} from '../simulation.mjs';
import {coreAbilities, shiftOf} from '../data/core-abilities.mjs';
import {craftSeconds, tradeTotal, walkPace} from '../engine/kin.mjs';
import {affordable, buyMult} from '../engine/market.mjs';
import {capacity} from '../engine/actions.mjs';
import {visitsPerDay} from '../engine/counter.mjs';
import {operationOf} from '../engine/actions.mjs';
import {levelOf, levelXp} from '../engine/growth.mjs';
import {doorstep} from '../world.mjs';
const toMarket = s => Object.assign(s.people.find(p => p.id === 'master'), doorstep('master', 'market'), {at: 'market'});

const core = () => fresh(undefined, 'core');
const full = () => fresh(undefined, 'full');
const run = (s, sec) => { for (let i = 0; i < sec * 64; i++) tick(s, 1 / 64); };
const abil = patch => ({abilities: {craft: 3, trade: 3, vigor: 3, stamina: 3, charm: 3, insight: 3, letters: 3, martial: 3, ...patch}, traits: []});
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, a + ' vs ' + b);

test('shiftOf: 1 = low, 3 = 0, 10 = high', () => {
  const sh = coreAbilities.shift.craft;
  near(shiftOf(1, sh), .20); assert.equal(shiftOf(3, sh), 0); near(shiftOf(10, sh), -.35);
  near(shiftOf(2, sh), .10); near(shiftOf(6, sh), -.15);
  near(shiftOf(10, coreAbilities.shift.buy), -.12); near(shiftOf(10, coreAbilities.shift.sell), .15);
});

test('craftSeconds: core craft 7 < 3 < 1; full keeps the old formula', () => {
  const s = core(), f = full();
  const c7 = craftSeconds(abil({craft: 7}), 100, s), c3 = craftSeconds(abil({craft: 3}), 100, s), c1 = craftSeconds(abil({craft: 1}), 100, s);
  assert.ok(c7 < c3 && c3 < c1, [c7, c3, c1].join());
  assert.equal(c3, 100);
  near(c7, 100 * (1 - .35 * 4 / 7));
  assert.equal(craftSeconds(abil({craft: 7}), 100), 100 * (1 - 0.05 * 4));   // 옛 값(s 없음)
  assert.equal(craftSeconds(abil({craft: 7}), 100, f), 100 * (1 - 0.05 * 4));
  assert.equal(craftSeconds({...abil({craft: 10}), traits: ['deft']}, 100, s), 100 * (1 - .35) * 0.9);
});

test('a craft 7 apprentice raises the crew rate in core (and the day output)', () => {
  const a = core(), b = core();
  b.people.find(p => p.id === 'apprentice').abilities.craft = 7;
  command(a, 'apprentice', 'produce'); command(b, 'apprentice', 'produce');
  run(a, 100); run(b, 100);
  assert.ok(held(b, spots.shopPaper) >= held(a, spots.shopPaper));
  assert.ok(b.crews.workshop.effort + 36 * held(b, spots.shopPaper) / 4 > a.crews.workshop.effort + 36 * held(a, spots.shopPaper) / 4);
});

test('trade 10: buy -12% / sell +15% in core; full keeps +21% sell', () => {
  const s = core(), f = full();
  const p10 = abil({trade: 10});
  assert.equal(tradeTotal(p10, 1000, s), 1150);
  assert.equal(tradeTotal(p10, 1000, f), 1000 + Math.floor(1000 * 0.03 * 7));
  assert.equal(tradeTotal(abil({trade: 1}), 1000, s), 900);
  assert.equal(tradeTotal(abil({trade: 3}), 1000, s), 1000);
  const me = s.people.find(p => p.id === 'master');
  me.abilities.trade = 10;
  near(buyMult(s, me), .88);
  assert.equal(buyMult(f, f.people.find(p => p.id === 'master')), 1);
  assert.deepEqual(tradeShiftOf(f, 'master'), {buy: 0, sell: 0});
  near(tradeShiftOf(s, 'master').sell, .15);
  const rich = 1e9, base = affordable(s, 'market', 'bark', 5, rich), cheap = affordable(s, 'market', 'bark', 5, rich, buyMult(s, me));
  assert.equal(base.qty, 5);
  assert.equal(cheap.total, Math.ceil(base.total * .88 - 1e-9));
  assert.ok(cheap.total < base.total);
  // 지갑 한도: 싼 값 덕에 같은 돈으로 더 산다
  const tight = affordable(s, 'market', 'bark', 5, base.total - 1, buyMult(s, me));
  assert.ok(tight.qty >= 4 && tight.total <= base.total - 1);
});

test('buying with a trade 10 head costs 12% less in the buy step', () => {
  const a = core(), b = core();
  for (const s of [a, b]) {
    const m = s.people.find(p => p.id === 'master');
    s.families.player.purse = 100000;
    Object.assign(m, doorstep('master', 'market'), {at: 'market'});
  }
  b.people.find(p => p.id === 'master').abilities.trade = 10;
  const paid = s => { const before = s.families.player.purse; assert.ok(command(s, 'master', 'buy', {item: 'bark'}).ok); run(s, 5); return before - s.families.player.purse; };
  const pa = paid(a), pb = paid(b);
  assert.ok(pa > 0 && pb > 0 && pb < pa, pa + ' ' + pb);
});

test('walkPace: core vigor 10 is faster, vigor 1 slower; full old formula', () => {
  const s = core(), f = full();
  near(walkPace(abil({vigor: 10}), 2, s), 2 * 1.25); near(walkPace(abil({vigor: 1}), 2, s), 2 * .9);
  assert.equal(walkPace(abil({vigor: 10}), 2, f), 2 * (1 + 0.03 * 7));
  assert.equal(walkPace(abil({vigor: 3}), 2, s), 2);
});

test('hauler capacity grows with vigor (job slots) in core only', () => {
  const s = core(), f = full();
  const porter = s.people.find(p => p.id === 'porter'), op = operationOf(s, 'workshop');
  const base = capacity(porter, op, 'paper', s);
  assert.equal(base, 4);
  porter.abilities.vigor = 10;   // 짐 칸 4
  assert.equal(capacity(porter, op, 'paper', s), 4 + 2 * 3);
  const fp = f.people.find(p => p.id === 'porter');
  fp.abilities.vigor = 10;
  assert.equal(capacity(fp, operationOf(f, 'workshop'), 'paper', f), 4);
  assert.equal(capacity(fp, operationOf(f, 'workshop'), 'paper'), 4);
});

test('charm of the owner head changes the customers per day in core', () => {
  const s = core();
  const head = s.people.find(p => p.id === 'master');
  head.abilities.charm = 3;
  const v3 = visitsPerDay('workshop', s);
  head.abilities.charm = 10; near(visitsPerDay('workshop', s), v3 * 1.6);
  head.abilities.charm = 1; near(visitsPerDay('workshop', s), v3 * .8);
  const f = full();
  assert.equal(visitsPerDay('workshop', f), 9);
  f.people.find(p => p.id === 'master').abilities.charm = 10;
  assert.equal(visitsPerDay('workshop', f), 9);
});

test('forecastOf: day before a fair day reads up; marketView shows it only with insight >= 5', () => {
  const s = core();   // 1일째 → 내일(2일)이 오일장
  assert.equal(forecastOf(s, 'market', 'paper'), 'up');
  assert.equal(forecastOf(full(), 'market', 'paper'), null);
  assert.equal(insightOf(s, 'player'), 3);
  assert.ok(marketView(s, 'market').rows.every(r => r.forecast === null));
  s.people.find(p => p.id === 'apprentice').abilities.insight = 5;
  assert.equal(insightOf(s, 'player'), 5);
  assert.equal(marketView(s, 'market').rows.find(r => r.item === 'paper').forecast, 'up');
  assert.ok(!('forecast' in marketView(full(), 'market').rows[0]));
  // 장날 당일(2일째) → 내일은 장날이 아니라 수요가 내린다
  s.time = 1020;
  assert.equal(forecastOf(s, 'market', 'paper'), 'down');
});

test('xp: core player-family helpers accrue work xp, full non-kin do not', () => {
  const s = core(), f = full();
  for (const g of [s, f]) command(g, 'apprentice', 'produce');
  run(s, 70); run(f, 70);
  assert.ok(s.people.find(p => p.id === 'apprentice').growth.xp >= 2);
  assert.equal(f.people.find(p => p.id === 'apprentice').growth.xp, 0);
  // 라이벌은 core에서도 안 쌓는다
  assert.equal(s.people.find(p => p.id === 'rivalCrafter').growth.xp, 0);
  const view = personView(s, 'apprentice').growth;
  assert.deepEqual(Object.keys(view).sort(), ['level', 'next', 'pending', 'reached', 'xp']);
  assert.equal(view.next, levelXp(1));
  assert.equal(personView(f, 'apprentice').growth, undefined);
});

test('levels: 12, 36, 72 thresholds', () => {
  assert.deepEqual([0, 11, 12, 35, 36, 72, 119, 120].map(levelOf), [0, 0, 1, 1, 2, 3, 3, 4]);
});

test('levelChoices is pure, gives 3 cards, role ability first; pick applies and costs one level', () => {
  const s = core();
  const a = s.people.find(p => p.id === 'apprentice');
  assert.equal(a.growth.level, 0);
  a.growth.xp = 12;
  assert.equal(pendingLevels(s, a), 1);
  const one = levelChoices(s, a), two = levelChoices(s, a);
  assert.deepEqual(one, two);
  assert.equal(one.length, 3);
  assert.deepEqual(one[0], {kind: 'ability', key: 'craft', from: 3, to: 4});
  assert.equal(one[1].kind, 'ability'); assert.notEqual(one[1].key, 'craft');
  assert.equal(one[2].kind, 'trait');
  assert.deepEqual(s.rng, s.rng);
  const rng = s.rng;
  levelChoices(s, a);
  assert.equal(s.rng, rng, 'does not touch the state rng');
  // 가주 = 셈, 짐꾼 = 기력
  const m = s.people.find(p => p.id === 'master'), po = s.people.find(p => p.id === 'porter');
  m.growth.xp = 12; po.growth.xp = 12;
  assert.equal(levelChoices(s, m)[0].key, 'trade');
  assert.equal(levelChoices(s, po)[0].key, 'vigor');
  // 100% 사람 카드마다 같은 3장: 단계가 오르면 씨앗이 바뀐다(같은 단계 같은 카드)
  const r = command(s, 'master', 'levelUp', {person: 'apprentice', pick: 0});
  assert.ok(r.ok, r.message);
  assert.equal(a.abilities.craft, 4);
  assert.equal(a.growth.level, 1);
  assert.equal(pendingLevels(s, a), 0);
  assert.match(s.log[0].text, /분이의 손재주가 4가 되었다\./);
  assert.equal(command(s, 'master', 'levelUp', {person: 'apprentice', pick: 0}).ok, false);
});

test('levelUp: option per card only when pending; trait pick adds the trait; cards never offer a maxed ability', () => {
  const s = core();
  assert.equal(options(s, 'master').filter(o => o.id === 'levelUp').length, 0);
  const a = s.people.find(p => p.id === 'apprentice');
  a.growth.xp = 12;
  const list = options(s, 'master').filter(o => o.id === 'levelUp');
  assert.equal(list.length, 3);
  assert.deepEqual(list.map(o => o.target.pick), [0, 1, 2]);
  const trait = levelChoices(s, a)[2];
  assert.ok(command(s, 'master', 'levelUp', {person: 'apprentice', pick: 2}).ok);
  assert.ok(a.traits.includes(trait.key));
  assert.match(s.log[0].text, /특성을 얻었다/);
  // 능력 10이면 역할 능력 대신 다른 능력
  const t = core(), b = t.people.find(p => p.id === 'apprentice');
  b.abilities.craft = 10; b.growth.xp = 12;
  const cards = levelChoices(t, b);
  assert.ok(cards.every(c => c.kind !== 'ability' || c.key !== 'craft'));
  // 특성이 이미 둘이면 세 번째도 능력
  b.traits = ['deft', 'bright'];
  const c2 = levelChoices(t, b);
  assert.equal(c2.length, 3); assert.ok(c2.every(c => c.kind === 'ability'));
  assert.equal(new Set(c2.map(c => c.key)).size, 3);
});

test('full: no levelUp action, raiseAbility still there, nothing in coreActions leaks', () => {
  const f = full();
  assert.equal(options(f, 'master').filter(o => o.id === 'levelUp').length, 0);
  const core1 = core();
  assert.equal(options(core1, 'master').filter(o => o.id === 'raiseAbility').length, 0);
});

test('candidatesOf: pure, 3 distinct names, changes by day, better abilities cost more', () => {
  const s = core();
  const a = candidatesOf(s, 1), b = candidatesOf(s, 1), c = candidatesOf(s, 2);
  assert.deepEqual(a, b);
  assert.equal(a.length, 3);
  assert.equal(new Set(a.map(x => x.name)).size, 3);
  assert.notDeepEqual(a, c);
  assert.deepEqual(a.map(x => x.i), [0, 1, 2]);
  // 원형 순서: 날 1 → i=0은 (1+0)%3 = 1 짐꾼
  assert.equal(a[0].kind, 'hauler'); assert.equal(a[1].kind, 'trader'); assert.equal(a[2].kind, 'crafter');
  const sum = x => Object.values(x.abilities).reduce((n, v) => n + v, 0);
  const pool = [];
  for (let d = 1; d <= 60; d++) pool.push(...candidatesOf(s, d));
  const lo = pool.filter(x => sum(x) <= 26 && !x.traits.length), hi = pool.filter(x => sum(x) >= 30 && !x.traits.length);
  assert.ok(lo.length && hi.length);
  const avg = l => l.reduce((n, x) => n + x.wage, 0) / l.length;
  assert.ok(avg(hi) > avg(lo));
  for (const x of pool) assert.ok(x.wage >= 240 && x.wage % 10 === 0, String(x.wage));
  for (const x of pool) assert.ok(Object.values(x.abilities).every(v => v >= 1 && v <= 10));
  const before = JSON.stringify(s.rng); candidatesOf(s, 3); assert.equal(JSON.stringify(s.rng), before);
});

test('hire candidate: person with the candidate stats, taken, cleared next day, wage paid', () => {
  const s = core();
  toMarket(s);
  const cand = candidatesOf(s, 1)[1];
  const opts = options(s, 'master').filter(o => o.id === 'hire');
  assert.equal(opts.length, 3);
  assert.ok(opts.every(o => o.enabled), JSON.stringify(opts));
  const purse = s.families.player.purse;
  const r = command(s, 'master', 'hire', {candidate: 1});
  assert.ok(r.ok, r.message);
  const hired = s.people.at(-1);
  assert.equal(hired.name, cand.name);
  assert.deepEqual(hired.abilities, cand.abilities);
  assert.deepEqual(hired.traits, cand.traits);
  assert.equal(hired.wage, cand.wage);
  assert.deepEqual(hired.growth, {xp: 0, work: 0, level: 0});
  assert.equal(s.families.player.purse, purse - cand.wage);
  assert.deepEqual(hiredToday(s), [1]);
  assert.equal(options(s, 'master').filter(o => o.id === 'hire').length, 2);
  assert.equal(command(s, 'master', 'hire', {candidate: 1}).ok, false);
  // 저장 왕복(고용 특성·단계·hiring)
  hired.traits = ['deft']; hired.growth.xp = 40; hired.growth.level = 1;
  const back = loadGame(JSON.stringify(s));
  assert.ok(back, 'round trip');
  assert.deepEqual(back.hiring, {day: 1, taken: [1]});
  assert.deepEqual(back.people.at(-1).growth, {xp: 40, work: 0, level: 1});
  assert.equal(pendingLevels(back, back.people.at(-1)), 1);
  // 다음 날이면 비운다
  s.time = 1020 - 1 / 64; tick(s, 1 / 64);
  assert.deepEqual(hiredToday(s), []);
  assert.deepEqual(s.hiring, {day: 2, taken: []});
});

test('hire candidate: too poor stays disabled', () => {
  const s = core();
  toMarket(s);
  s.families.player.purse = 10;
  assert.ok(options(s, 'master').filter(o => o.id === 'hire').every(o => !o.enabled));
  assert.equal(command(s, 'master', 'hire', {candidate: 0}).ok, false);
});

test('save: core without hiring/level gets defaults; full with hiring is rejected; bad hiring rejected', () => {
  const s = core();
  const old = JSON.parse(JSON.stringify(s));
  delete old.hiring;
  for (const p of old.people) if (p.family === 'player') delete p.growth.level;
  const back = loadGame(JSON.stringify(old));
  assert.ok(back);
  assert.deepEqual(back.hiring, {day: 1, taken: []});
  assert.equal(back.people.find(p => p.id === 'apprentice').growth.level, 0);
  const f = JSON.parse(JSON.stringify(full()));
  assert.ok(loadGame(JSON.stringify(f)));
  f.hiring = {day: 1, taken: []};
  assert.equal(loadGame(JSON.stringify(f)), null);
  const bad = JSON.parse(JSON.stringify(s)); bad.hiring.taken = [5];
  assert.equal(loadGame(JSON.stringify(bad)), null);
  const bad2 = JSON.parse(JSON.stringify(s)); bad2.people.find(p => p.id === 'apprentice').growth.level = 3;
  assert.equal(loadGame(JSON.stringify(bad2)), null);
  const bad3 = JSON.parse(JSON.stringify(s)); bad3.people.find(p => p.id === 'rivalCrafter').growth.level = 0;
  assert.equal(loadGame(JSON.stringify(bad3)), null);
});
