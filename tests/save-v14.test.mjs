// 저장 v14(7-1 뼈대): version 14, guide·incidents 기본값과 검사, counters incidents·burned, 호위패 lend·직원 job(house·lent) 검사, v13 이하 거부.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, loadGame, tick} from '../simulation.mjs';
import {finishWorks, startWorks} from '../engine/buildings.mjs';
import {hire} from '../engine/payroll.mjs';
import {person} from './support/operating.mjs';

const edit = (s, fn) => { const raw = JSON.parse(JSON.stringify(s)); fn(raw); return loadGame(JSON.stringify(raw)); };
const roundTrip = s => { const text = JSON.stringify(s), back = loadGame(text); assert.ok(back, 'save accepted'); assert.equal(JSON.stringify(back), text); return back; };

// 한성 베 짜는 집 자리를 호위패로 바꿔 플레이어에게 주고, 호위꾼 하나를 고용한다(job {place, as:'guard', house}).
function withHouse() {
  const s = fresh();
  s.families.player.purse = 200;
  s.properties.weaver = {owner: 'player', acquiredAt: 0, rentDays: 0, asking: null};
  Object.assign(s.buildings.weaver, {type: 'lot', product: null, counter: null});
  delete s.mandates.weaver;
  startWorks(s, 'weaver', {type: 'guardHouse', level: 1}, 1); finishWorks(s, 'weaver');
  assert.ok(hire(s, person(s, 'master'), true, 'weaver').ok);
  return s;
}

test('fresh: version 14, guide and incidents start empty, counters incidents and burned are 0, the fourth family exists', () => {
  const s = fresh();
  assert.equal(s.version, 14);
  assert.deepEqual(s.guide, {chapter: 0, done: [], off: false, seen: []});
  assert.deepEqual(s.incidents, {active: [], last: 0, history: [], fire: null});
  assert.deepEqual(s.events, {yangjuAppointment: s.events.yangjuAppointment}, 'the old opportunity events keep their name');
  assert.equal(s.counters.incidents, 0);
  assert.equal(s.counters.burned, 0);
  assert.deepEqual(Object.keys(s.families), ['player', 'rival', 'choe', 'han']);
  roundTrip(s);
  tick(s, 5);
  roundTrip(s);
});

test('v13 and older are refused, so is a future version, and a v13-shaped document without the new fields', () => {
  const s = fresh();
  for (const v of [13, 12, 11, 5, 15]) assert.equal(edit(s, r => { r.version = v; }), null, 'version ' + v);
  assert.equal(edit(s, r => { delete r.guide; }), null);
  assert.equal(edit(s, r => { delete r.incidents; }), null);
  assert.equal(edit(s, r => { delete r.counters.incidents; }), null);
  assert.equal(edit(s, r => { delete r.counters.burned; }), null);
  assert.equal(edit(s, r => { r.counters.burned = -1; }), null);
  assert.equal(edit(s, r => { delete r.families.han; }), null, 'the scenario family list is checked');
});

test('guide: exact keys, chapter 0..11 integer, done chapter keys (7-4) and seen unique strings, off boolean', () => {
  const s = fresh();
  const ok = fn => assert.ok(edit(s, fn));
  ok(r => { r.guide = {chapter: 11, done: ['first', 'heir'], off: true, seen: ['panel']}; });
  const bad = (name, fn) => assert.equal(edit(s, fn), null, name);
  bad('extra key', r => { r.guide.extra = 1; });
  bad('missing key', r => { delete r.guide.seen; });
  bad('chapter 12', r => { r.guide.chapter = 12; });
  bad('unknown chapter key', r => { r.guide.done = ['first', 'a']; });
  bad('chapter -1', r => { r.guide.chapter = -1; });
  bad('chapter fraction', r => { r.guide.chapter = 1.5; });
  bad('chapter string', r => { r.guide.chapter = '1'; });
  bad('done duplicate', r => { r.guide.done = ['first', 'first']; });
  bad('done not strings', r => { r.guide.done = [1]; });
  bad('done empty string', r => { r.guide.done = ['']; });
  bad('done not array', r => { r.guide.done = {}; });
  bad('off not boolean', r => { r.guide.off = 1; });
  bad('seen duplicate', r => { r.guide.seen = ['p', 'p']; });
  bad('seen not strings', r => { r.guide.seen = [null]; });
  bad('guide null', r => { r.guide = null; });
});

test('incidents: active entries {key, town, from, until > from}, last >= 0, history at most 16 of {key, day}', () => {
  const s = fresh();
  const entry = {key: 'plague', town: 'hanseong', from: 10, until: 730};   // 7-2: 종류·고을·기간(days×360)이 데이터와 맞아야 한다
  assert.ok(edit(s, r => { r.incidents = {active: [entry], last: 2, history: [{key: 'fire', day: 1}]}; }));
  const bad = (name, fn) => assert.equal(edit(s, fn), null, name);
  bad('extra key', r => { r.incidents.extra = 1; });
  bad('active not array', r => { r.incidents.active = {}; });
  bad('entry extra key', r => { r.incidents.active = [{...entry, target: 'x'}]; });
  bad('entry key not string', r => { r.incidents.active = [{...entry, key: 1}]; });
  bad('entry town number', r => { r.incidents.active = [{...entry, town: 3}]; });
  bad('entry from fraction', r => { r.incidents.active = [{...entry, from: 1.5}]; });
  bad('entry until equal', r => { r.incidents.active = [{...entry, until: entry.from}]; });
  bad('entry until before', r => { r.incidents.active = [{...entry, until: 5}]; });
  bad('last negative', r => { r.incidents.last = -1; });
  bad('last fraction', r => { r.incidents.last = 0.5; });
  bad('history too long', r => { r.incidents.history = Array.from({length: 17}, (_, i) => ({key: 'fire', day: i})); });
  assert.ok(edit(s, r => { r.incidents.history = Array.from({length: 16}, (_, i) => ({key: 'fire', day: i + 1})); }));
  bad('history entry extra', r => { r.incidents.history = [{key: 'fire', day: 1, x: 1}]; });
  bad('history day string', r => { r.incidents.history = [{key: 'fire', day: '1'}]; });
});

test('guard house: lend must be a boolean on a guard house and absent elsewhere; the switch round-trips', () => {
  const s = withHouse();
  assert.equal(s.buildings.weaver.lend, false);
  roundTrip(s);
  s.buildings.weaver.lend = true;
  const back = roundTrip(s);
  assert.equal(back.buildings.weaver.lend, true);
  const bad = (name, fn) => assert.equal(edit(s, fn), null, name);
  bad('lend missing', r => { delete r.buildings.weaver.lend; });
  bad('lend not boolean', r => { r.buildings.weaver.lend = 1; });
  bad('lend on another building', r => { r.buildings.workshop.lend = true; });
  bad('lend on a lot', r => { r.buildings.plot.lend = false; });
  // 호위패가 아닌 건물로 바뀌었는데 lend가 남아도 거부
  bad('stale lend after a type change', r => { Object.assign(r.buildings.weaver, {type: 'clothShop', product: 'weave', counter: {open: false, day: 1, served: 0, missed: 0}}); r.mandates.weaver = r.mandates.workshop; });
});

test('house guard job: house must be a guard house, keys exact, escort may keep a house; lent needs a real other family and an integer time', () => {
  const s = withHouse();
  const g = person(s, 'hire-0');
  assert.deepEqual(g.job, {place: 'weaver', as: 'guard', house: 'weaver'});
  roundTrip(s);
  const jobOf = (r, fn) => fn(r.people.find(p => p.id === 'hire-0'));
  const bad = (name, fn) => assert.equal(edit(s, r => jobOf(r, fn)), null, name);
  const good = (name, fn) => assert.ok(edit(s, r => jobOf(r, fn)), name);
  good('posted to another building', p => { p.job = {place: 'workshop', as: 'guard', house: 'weaver'}; });
  good('escort with house', p => { p.job = {as: 'escort', person: 'master', house: 'weaver'}; });
  good('lent', p => { p.job = {place: 'tavern', as: 'guard', house: 'weaver', lent: {family: 'choe', until: 900}}; });
  bad('house not a guard house', p => { p.job.house = 'workshop'; });
  bad('house unknown', p => { p.job.house = 'nowhere'; });
  bad('house number', p => { p.job.house = 4; });
  bad('house on a crafter job', p => { p.job = {place: 'workshop', as: 'crafter', house: 'weaver'}; });
  bad('extra key', p => { p.job.extra = 1; });
  bad('escort extra key', p => { p.job = {as: 'escort', person: 'master', house: 'weaver', extra: 1}; });
  bad('lent without house', p => { p.job = {place: 'tavern', as: 'guard', lent: {family: 'choe', until: 900}}; });
  bad('lent on an escort', p => { p.job = {as: 'escort', person: 'master', house: 'weaver', lent: {family: 'choe', until: 900}}; });
  bad('lent family unknown', p => { p.job = {place: 'tavern', as: 'guard', house: 'weaver', lent: {family: 'nobody', until: 900}}; });
  bad('lent to the own family', p => { p.job = {place: 'tavern', as: 'guard', house: 'weaver', lent: {family: 'player', until: 900}}; });
  bad('lent until fraction', p => { p.job = {place: 'tavern', as: 'guard', house: 'weaver', lent: {family: 'choe', until: 900.5}}; });
  bad('lent extra key', p => { p.job = {place: 'tavern', as: 'guard', house: 'weaver', lent: {family: 'choe', until: 900, x: 1}}; });
  bad('lent missing until', p => { p.job = {place: 'tavern', as: 'guard', house: 'weaver', lent: {family: 'choe'}}; });
});
