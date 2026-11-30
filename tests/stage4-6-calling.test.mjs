// 4.6-3 계열: 열린 계열·업종 배정, 계열 밖 매입·신축·증축 제한, 도제 = 계열 선택, 타고난 계열, AI 규칙, 승계, 저장.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chooseSuccessor, command, familyView, fresh, loadGame, options, tick} from '../simulation.mjs';
import {naturalCalling} from '../engine/kin.mjs';
import {ruleBuy, setAiTrace} from '../engine/ai.mjs';
import {startWorks, finishWorks} from '../engine/buildings.mjs';
import {opportunityView} from '../opportunity.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {callingKeys, callingOfType, callings, openCallings, traitRules} from '../data/kin.mjs';
import {doorstep} from '../world.mjs';
import {goTo, ok, person, running} from './support/operating.mjs';

const find = (s, id, cmd, target) => options(s, id).filter(o => o.id === cmd).find(o => !target || JSON.stringify(o.target) === JSON.stringify(target));
const addKin = (s, id, over = {}, k = {}, family = 'player') => {
  const base = structuredClone(person(s, 'porter'));
  delete base.job; delete base.carry; delete base.doorOffset;
  s.counters.kin = Math.max(s.counters.kin, Number(id.slice(4)) + 1);
  s.people.push(Object.assign(base, doorstep(id, base.at), {id, name: '식구', role: '가족', family, ...over, growth: {xp: 0, work: 0},
    kin: {born: 1580, sex: 'f', lifespan: 60, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: (k?.born ?? 1580) > 1584 ? 'wait' : 'in', ...k}}));
  return person(s, id);
};
const ownedPlot = () => {
  const s = fresh();
  ok(s, 'master', 'startOpportunity');
  goTo(s, 'master', 'plot');
  ok(s, 'master', 'claimPlot');
  tick(s, opportunityView(s).opensAt - s.time + 7);
  assert.equal(s.properties.plot.owner, 'player');
  return s;
};
const roundTrip = s => { const text = JSON.stringify(s), back = loadGame(text); assert.ok(back, 'save accepted'); assert.equal(JSON.stringify(back), text); return back; };
const edit = (s, fn) => { const raw = JSON.parse(JSON.stringify(s)); fn(raw); return loadGame(JSON.stringify(raw)); };

// ---- 데이터 ----------------------------------------------------------------------------
test('data: four callings, open ones are those with a building type (all four since 7-1), types are assigned', () => {
  assert.deepEqual(callingKeys, ['artisan', 'victualer', 'scholar', 'rogue']);
  assert.deepEqual(callingKeys.map(k => callings[k].name), ['장인', '숙수', '선비', '무뢰']);
  assert.deepEqual(callingKeys.map(k => callings[k].ability), ['craft', 'trade', 'letters', 'martial']);
  assert.deepEqual(callingKeys.map(k => callings[k].trait), ['deft', 'shrewd', null, null]);
  assert.deepEqual(openCallings(), ['artisan', 'victualer', 'scholar', 'rogue']);
  assert.deepEqual(['paperShop', 'clothShop', 'brewery', 'riceCake', 'apothecary', 'scribe', 'guardHouse'].map(callingOfType), ['artisan', 'artisan', 'victualer', 'victualer', 'scholar', 'scholar', 'rogue']);
  for (const t of ['home', 'market', 'countryMarket', 'lot']) assert.equal(buildingTypes[t].calling, undefined);
  assert.equal(traitRules.apprentice, undefined);
});

test('scenario: families start with their calling, heads carry the same one', () => {
  const s = fresh();
  assert.deepEqual(['player', 'rival', 'choe'].map(f => s.families[f].calling), ['artisan', 'artisan', 'victualer']);
  assert.deepEqual(['master', 'rival', 'choe'].map(id => person(s, id).kin.calling), ['artisan', 'artisan', 'victualer']);
  assert.equal(familyView(s, 'player').calling, 'artisan');
  assert.deepEqual(familyView(s, 'player').members[0].natural, null);
});

// ---- 매입·신축·증축 제한 -------------------------------------------------------------------
test('buyBuilding: a building outside the family calling is shown but off, and exec refuses it', () => {
  const s = fresh();
  s.families.player.calling = 'victualer';
  s.families.player.purse = 200;
  goTo(s, 'master', 'weaver');
  const o = find(s, 'master', 'buyBuilding');
  assert.equal(o.enabled, false);
  assert.equal(o.detail, '장인 계열 건물입니다. 가문 계열(숙수)만 살 수 있습니다.');
  const r = command(s, 'master', 'buyBuilding');
  assert.equal(r.ok, false);
  assert.equal(r.message, o.detail);
  assert.equal(s.properties.weaver.owner, null);
  s.families.player.calling = 'artisan';
  assert.equal(find(s, 'master', 'buyBuilding').enabled, true);
  ok(s, 'master', 'buyBuilding');
  assert.equal(s.properties.weaver.owner, 'player');
});

test('buyBuilding: the message names the building calling and the family calling', () => {
  const s = fresh();
  s.families.player.purse = 200;
  s.families.player.calling = 'scholar';
  goTo(s, 'master', 'weaver');
  assert.equal(find(s, 'master', 'buyBuilding').detail, '장인 계열 건물입니다. 가문 계열(선비)만 살 수 있습니다.');
});

test('a lot (no operation) can be bought whatever the calling', () => {
  const s = fresh();
  s.families.player.calling = 'rogue';
  ok(s, 'master', 'startOpportunity');
  goTo(s, 'master', 'plot');
  ok(s, 'master', 'claimPlot');
  tick(s, opportunityView(s).opensAt - s.time + 7);
  assert.equal(s.properties.plot.owner, 'player');
});

test('commission: every buildable type is listed, the other calling is off with the reason, exec refuses', () => {
  const s = ownedPlot();
  s.families.player.purse = 500;
  const list = options(s, 'master').filter(o => o.id === 'commission');
  assert.deepEqual(list.map(o => [o.target.type, o.enabled]), [['paperShop', true], ['clothShop', true], ['brewery', false], ['riceCake', false], ['apothecary', false], ['scribe', false], ['guardHouse', false]]);
  assert.equal(list[2].detail, '숙수 계열 건물입니다. 가문 계열(장인)만 살 수 있습니다.');
  const r = command(s, 'master', 'commission', {type: 'brewery'});
  assert.deepEqual([r.ok, r.message], [false, list[2].detail]);
  assert.equal(s.buildings.plot.works, null);
  s.families.player.calling = 'victualer';
  const list2 = options(s, 'master').filter(o => o.id === 'commission');
  assert.deepEqual(list2.map(o => [o.target.type, o.enabled]), [['paperShop', false], ['clothShop', false], ['brewery', true], ['riceCake', true], ['apothecary', false], ['scribe', false], ['guardHouse', false]]);
  ok(s, 'master', 'commission', {type: 'brewery'});
  assert.ok(s.buildings.plot.works);
});

test('expansion is off outside the calling; a held building outside it keeps running', () => {
  const s = ownedPlot();
  s.families.player.purse = 500;
  startWorks(s, 'plot', {type: 'brewery', level: 1}, 1); finishWorks(s, 'plot');
  const o = find(s, 'master', 'commission', {expand: true});
  assert.equal(o.enabled, false);
  assert.equal(o.detail, '계열 밖 건물은 증축할 수 없습니다.');
  const r = command(s, 'master', 'commission', {expand: true});
  assert.deepEqual([r.ok, r.message], [false, '계열 밖 건물은 증축할 수 없습니다.']);
  s.families.player.calling = 'victualer';
  assert.equal(find(s, 'master', 'commission', {expand: true}).enabled, true);
  ok(s, 'master', 'commission', {expand: true});
});

test('a building outside the calling keeps producing after the family calling changes', () => {
  const {s, id} = running('brewery');
  s.families.player.calling = 'artisan';
  const before = s.mandates[id].sales;
  for (let t = 0; t < 360; t += 1) tick(s, 1);
  assert.ok(s.mandates[id].sales > before || s.mandates[id].income > 0, 'sold or earned');
  // 본가 공방(한지)은 숙수 가문이 되어도 계속 생산한다
  const t = fresh();
  t.families.player.calling = 'victualer';
  ok(t, 'apprentice', 'produce');
  tick(t, 60);
  assert.ok(person(t, 'apprentice').plans.length > 0 || t.log.some(l => l.text.includes('한지')));
});

// ---- 도제 -------------------------------------------------------------------------------
test('apprentice: one choice per open calling, labels and details, ability +1, +2 when natural', () => {
  const s = fresh();
  const kid = addKin(s, 'kin-0', {name: '아이'}, {born: 1586});
  const list = options(s, 'master').filter(o => o.id === 'educate');
  assert.deepEqual(list.map(o => o.target), ['artisan', 'victualer', 'scholar', 'rogue'].map(choice => ({child: 'kin-0', kind: 'apprentice', choice})));
  assert.deepEqual(list.map(o => o.label), ['아이 도제 · 장인', '아이 도제 · 숙수', '아이 도제 · 선비', '아이 도제 · 무뢰']);
  assert.deepEqual(list.map(o => o.detail), ['손재주 +1 · 경험치 4', '셈 +1 · 경험치 4', '학식 +1 · 경험치 4', '무예 +1 · 경험치 4']);
  kid.kin.natural = 'victualer';
  assert.equal(find(s, 'master', 'educate', {child: 'kin-0', kind: 'apprentice', choice: 'victualer'}).detail, '셈 +2 (타고난 계열) · 경험치 4');
  assert.equal(find(s, 'master', 'educate', {child: 'kin-0', kind: 'apprentice', choice: 'artisan'}).detail, '손재주 +1 · 경험치 4');
  assert.equal(command(s, 'master', 'educate', {child: 'kin-0', kind: 'apprentice', choice: 'farm'}).ok, false);   // 없는 계열
  ok(s, 'master', 'educate', {child: 'kin-0', kind: 'apprentice', choice: 'victualer'});
  assert.deepEqual([kid.abilities.trade, kid.abilities.craft, kid.growth.xp, kid.kin.calling], [5, 3, 4, 'victualer']);
  assert.ok(s.log.some(l => l.text === '아이가 숙수 도제로 들어 셈이 늘었다.'));
  assert.equal(command(s, 'master', 'educate', {child: 'kin-0', kind: 'apprentice', choice: 'artisan'}).ok, false);
  roundTrip(s);
});

test('apprentice: natural bonus stops at 10, a non-natural calling gets +1 only, trait roll as before', () => {
  const s = fresh();
  const kid = addKin(s, 'kin-0', {name: '아이', abilities: {craft: 9, trade: 3, vigor: 3, stamina: 3, charm: 3, insight: 3, letters: 3, martial: 3}}, {born: 1586, natural: 'artisan'});
  ok(s, 'master', 'educate', {child: 'kin-0', kind: 'apprentice', choice: 'artisan'});
  assert.equal(kid.abilities.craft, 10);
  const t = fresh();
  const k2 = addKin(t, 'kin-0', {name: '아이'}, {born: 1586, natural: 'artisan'});
  ok(t, 'master', 'educate', {child: 'kin-0', kind: 'apprentice', choice: 'victualer'});
  assert.deepEqual([k2.abilities.trade, k2.abilities.craft, k2.kin.calling], [4, 3, 'victualer']);
  assert.ok(k2.traits.length <= 1 && k2.traits.every(x => x === 'shrewd'));
});

// ---- 타고난 계열 --------------------------------------------------------------------------
test('naturalCalling: the single highest representative ability, a tie is null', () => {
  const ab = (o = {}) => ({craft: 3, trade: 3, vigor: 3, stamina: 3, charm: 3, insight: 3, letters: 3, martial: 3, ...o});
  assert.equal(naturalCalling(ab({craft: 4})), 'artisan');
  assert.equal(naturalCalling(ab({trade: 5, craft: 4})), 'victualer');
  assert.equal(naturalCalling(ab({letters: 6})), 'scholar');
  assert.equal(naturalCalling(ab({martial: 2, craft: 2, trade: 2, letters: 2})), null);
  assert.equal(naturalCalling(ab()), null);
  assert.equal(naturalCalling(ab({craft: 7, letters: 7})), null);
  assert.equal(naturalCalling(ab({vigor: 10})), null);   // 대표 능력이 아니면 보지 않는다
});

test('birth: natural comes from the born abilities without any extra draw; spouses and relatives have none', () => {
  const born = (father, mother, seed) => {
    const s = fresh();
    const wife = addKin(s, 'kin-0', {name: '아내'}, {born: 1582, spouse: 'master'});
    person(s, 'master').kin.spouse = 'kin-0';
    Object.assign(person(s, 'master').abilities, father); Object.assign(wife.abilities, mother);
    wife.kin.expecting = true;
    s.rng = seed;
    tick(s, 256);
    return person(s, 'kin-1');
  };
  for (const seed of [3, 7, 11, 19]) {
    const kid = born({}, {}, seed);
    assert.equal(kid.kin.calling, null);
    assert.equal(kid.kin.natural, naturalCalling(kid.abilities));
  }
  const kid = born({craft: 10}, {craft: 10}, 7);
  assert.equal(kid.kin.natural, 'artisan');
  const kid2 = born({martial: 10}, {martial: 10}, 7);
  assert.equal(kid2.kin.natural, 'rogue');
});

// ---- AI --------------------------------------------------------------------------------
function lifeRun(s, until, max = 3000) {
  const seen = [];
  setAiTrace(e => seen.push(e));
  try { for (let i = 0; i < max && !until(); i++) tick(s, 1); } finally { setAiTrace(null); }
  return seen;
}
const lateAi = () => { const s = fresh(); s.time = 700; s.families.rival.purse = 200; return s; };
const teenCalling = (famCalling, natural) => {
  const s = lateAi();
  s.families.rival.calling = famCalling;
  const teen = addKin(s, 'kin-0', {name: '박소년'}, {born: 1587, sex: 'm', parents: ['박만길', '아내'], natural}, 'rival');
  Object.assign(teen, doorstep('kin-0', 'rival'), {at: 'rival'});
  s.year = 1600;
  lifeRun(s, () => teen.kin.calling !== null, 30);
  return teen.kin.calling;
};
test('AI apprentice choice: the family calling when open, else the natural one when open, else the first open', () => {
  assert.equal(teenCalling('artisan', 'victualer'), 'artisan');
  assert.equal(teenCalling('victualer', null), 'victualer');
  // 7-1부터 네 계열이 모두 열려 있어 가문 계열을 그대로 따른다(타고난 계열·첫 열린 계열로 돌아가는 가지는 데이터로는 닿지 않는다).
  assert.equal(teenCalling('scholar', 'victualer'), 'scholar');
  assert.equal(teenCalling('scholar', 'rogue'), 'scholar');
  assert.equal(teenCalling('rogue', null), 'rogue');
});

test('AI ruleBuy skips buildings outside the family calling (choe does not buy the weaver, rival does)', () => {
  const s = fresh();
  s.families.rival.purse = s.families.choe.purse = 500;
  assert.equal(ruleBuy(s, 'choe'), null);
  assert.equal(s.families.choe.goal, null);
  assert.equal(ruleBuy(s, 'rival'), '매입 goal: 베 짜는 집 70말');
  assert.deepEqual([s.families.rival.goal.action, s.families.rival.goal.at], ['buyBuilding', 'weaver']);
  s.families.choe.calling = 'artisan';
  assert.equal(ruleBuy(s, 'choe'), '매입 goal: 베 짜는 집 70말');
});

// ---- 승계 ------------------------------------------------------------------------------
test('succession: the new head calling becomes the family calling; none keeps it; the same changes nothing', () => {
  const run = calling => {
    const s = fresh();
    person(s, 'master').kin.lifespan = 24;
    addKin(s, 'kin-0', {name: '맏이'}, {born: 1584, sex: 'm', calling});
    tick(s, 255);
    assert.equal(s.speed, 0);
    assert.ok(chooseSuccessor(s, 'kin-0').ok);
    return s;
  };
  const v = run('victualer');
  assert.equal(v.families.player.calling, 'victualer');
  assert.ok(v.log.some(l => l.text === '윤 가문의 가업이 숙수로 바뀌었다.'));
  roundTrip(v);
  const none = run(null);
  assert.equal(none.families.player.calling, 'artisan');
  assert.ok(!none.log.some(l => l.text.includes('가업이')));
  const same = run('artisan');
  assert.equal(same.families.player.calling, 'artisan');
  assert.ok(!same.log.some(l => l.text.includes('가업이')));
  // 계열이 바뀌어도 가진 한지 공방은 그대로 운영한다
  assert.equal(v.properties.workshop.owner, 'player');
});

// ---- 저장 v11 ----------------------------------------------------------------------------
test('save v11: calling and natural round trip; bad values and a bad family calling are refused', () => {
  const s = fresh();
  addKin(s, 'kin-0', {name: '아이'}, {born: 1586, calling: 'victualer', natural: 'rogue'});
  const back = roundTrip(s);
  assert.deepEqual([person(back, 'kin-0').kin.calling, person(back, 'kin-0').kin.natural], ['victualer', 'rogue']);
  const bad = fn => assert.equal(edit(s, raw => fn(raw.people.find(p => p.id === 'kin-0').kin)), null);
  assert.ok(edit(s, raw => { raw.people.find(p => p.id === 'kin-0').kin.calling = 'scholar'; }));   // 7-1: 선비 업종이 생겨 도제 계열이 될 수 있다
  bad(k => { k.calling = 'farm'; });
  bad(k => { k.natural = 'farm'; });
  bad(k => { k.natural = 7; });
  bad(k => { delete k.calling; });
  bad(k => { delete k.natural; });
  bad(k => { k.trade = null; });
  assert.ok(edit(s, raw => { raw.people.find(p => p.id === 'kin-0').kin.natural = 'scholar'; }));
  assert.equal(edit(s, raw => { raw.families.player.calling = 'farm'; }), null);
  assert.equal(edit(s, raw => { delete raw.families.player.calling; }), null);
  assert.equal(edit(s, raw => { raw.families.choe.calling = null; }), null);
  assert.ok(edit(s, raw => { raw.families.player.calling = 'rogue'; }));
});
