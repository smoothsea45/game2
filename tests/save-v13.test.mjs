// 저장 v13(6-1) 검사: cases·counters.cases·counters.trials·sentence 검사, 호위 직무(escort) 왕복. 7-1부터 버전은 14라 v13 이하는 거부한다(save-v14.test.mjs).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, tick} from '../simulation.mjs';
import {assaultRoll} from '../engine/crime.mjs';
import {doorstep} from '../world.mjs';
import {ok, person} from './support/operating.mjs';

const edit = (s, fn) => { const raw = JSON.parse(JSON.stringify(s)); fn(raw); return loadGame(JSON.stringify(raw)); };
const roundTrip = s => { const text = JSON.stringify(s), back = loadGame(text); assert.ok(back, 'save accepted'); assert.equal(JSON.stringify(back), text); return back; };
const stand = (s, id, place, offset) => {
  const p = person(s, id);
  if (offset !== undefined) p.doorOffset = offset;
  return Object.assign(p, doorstep(id, place), {at: place, target: null, path: [], plans: [], status: '명령 대기'});
};
// 시전 문 앞에서 벌어진 구타 사건 하나(본 사람 있음)가 든 상태.
function withCase() {
  const s = fresh();
  s.time = 700;
  stand(s, 'master', 'market', 0);
  stand(s, 'rivalHauler', 'market', 1.3);
  delete person(s, 'rivalHauler').job;
  stand(s, 'choeHauler', 'market', 0.6);
  delete person(s, 'choeHauler').job;
  while (assaultRoll(s) >= 0.5) s.counters.cases++;
  ok(s, 'master', 'beat', {person: 'rivalHauler'});
  for (let t = 0; t < 5; t += 0.25) tick(s, 0.25);
  assert.equal(s.cases.length, 1);
  return s;
}
const mark = (s, fn) => { fn(s.cases[0]); return s; };

test('fresh: version 14, empty cases, counters cases and trials start at 0; v12 and older are not read', () => {
  const s = fresh();
  assert.equal(s.version, 14);
  assert.deepEqual(s.cases, []);
  assert.deepEqual([s.counters.cases, s.counters.trials], [0, 0]);
  roundTrip(s);
  assert.equal(edit(s, r => { r.version = 12; }), null);
  assert.equal(edit(s, r => { r.version = 11; }), null);
  assert.equal(edit(s, r => { r.version = 15; }), null);
  assert.equal(edit(s, r => { r.version = 13; }), null);
  assert.equal(edit(s, r => { delete r.cases; }), null);
  assert.equal(edit(s, r => { r.cases = {}; }), null);
  assert.equal(edit(s, r => { delete r.counters.cases; }), null);
  assert.equal(edit(s, r => { delete r.counters.trials; }), null);
  assert.equal(edit(s, r => { r.counters.trials = -1; }), null);
});

test('a game with a case, its crime rumor and the opinions round-trips identically and keeps ticking the same', () => {
  const s = withCase();
  assert.ok(s.cases[0].seen.length > 0);
  assert.ok(s.rumors.some(r => r.kind === 'crime'));
  const back = roundTrip(s);
  for (let t = 0; t < 60; t += 0.5) { tick(s, 0.5); tick(back, 0.5); }
  assert.equal(JSON.stringify(back), JSON.stringify(s));
});

test('a filled case (inspected, suit, verdict) and a sentence on a person round-trip', () => {
  const s = withCase();
  const c = s.cases[0];
  Object.assign(c, {inspected: 12, suit: {plaintiff: 'rivalHauler', accused: 'master', filed: 710, trial: 1170},
    verdict: {at: 1170, guilty: true, dismissed: false, score: 8, parts: {witness: 4, caught: 0, loot: 4, plea: 0}, grade: 'cane30', against: 'master', falseAccuser: false, pending: 1200, paid: false},
    asked: 2, stay: 1155});
  Object.assign(c, {loot: {item: 'paper', qty: 3}});
  s.counters.trials = 1;
  person(s, 'master').sentence = {grade: 'labor', until: s.time + 700, place: 'gwana'};
  roundTrip(s);
});

const okVerdict = {at: 1, guilty: true, dismissed: false, score: 4, parts: {witness: 4, caught: 0, loot: 0, plea: 0}, grade: 'cane30', against: 'master', falseAccuser: false, pending: null, paid: false};
test('bad cases are refused: ids, counters, crime, shape, families, lists, numbers', () => {
  const s = withCase();
  assert.ok(loadGame(JSON.stringify(s)));
  const bad = (name, fn) => assert.equal(edit(s, r => fn(r.cases[0], r)), null, name);
  bad('id not a case id', c => { c.id = 'rum-0'; });
  bad('id beyond counter', (c, r) => { r.counters.cases = Number(c.id.slice(5)); });
  bad('duplicate id', (c, r) => { r.cases.push(structuredClone(c)); r.counters.cases += 1; });
  bad('crime', c => { c.crime = 'arson'; });
  bad('crime false', c => { c.crime = 'false'; });
  bad('time in the future', (c, r) => { c.at = r.time + 5; });
  bad('town', c => { c.town = 'nowhere'; });
  bad('place', c => { c.place = 'castle'; });
  bad('pos', c => { c.pos = {x: 'a', z: 0}; });
  bad('culprit', c => { c.culprit = ''; });
  bad('victim', c => { c.victim = 5; });
  bad('family', c => { c.family = 'ghost'; });
  bad('victim family', c => { c.victimFamily = 'ghost'; });
  bad('building', c => { c.building = 'castle'; });
  bad('harm fraction', c => { c.harm = 1.5; });
  bad('harm negative', c => { c.harm = -1; });
  bad('loot zero', c => { c.loot = {item: 'paper', qty: 0}; });
  bad('loot item', c => { c.loot = {item: 'gold', qty: 1}; });
  bad('ruined shape', c => { c.ruined = {item: 'paper'}; });
  bad('caught', c => { c.caught = 'yes'; });
  bad('seen duplicate', c => { c.seen = ['res-0', 'res-0']; });
  bad('found duplicate', c => { c.found = ['rivalCrafter', 'rivalCrafter']; });
  bad('found not in seen and not victim family', c => { c.found = ['master']; });
  bad('extra key', c => { c.note = 'x'; });
  bad('missing key', c => { delete c.verdict; });
  bad('inspected', c => { c.inspected = -3; });
  bad('suit trial not after filed', c => { c.suit = {plaintiff: 'a', accused: 'b', filed: 800, trial: 800}; });
  bad('suit fraction', c => { c.suit = {plaintiff: 'a', accused: 'b', filed: 800.5, trial: 900}; });
  bad('suit missing accused', c => { c.suit = {plaintiff: 'a', filed: 800, trial: 900}; });
  bad('verdict grade', c => { c.verdict = {...okVerdict, grade: 'beheaded'}; });
  bad('verdict shape', c => { c.verdict = 'guilty'; });
  bad('verdict old shape', c => { c.verdict = {at: 1, guilty: true, score: 4, parts: {witness: 4, caught: 0, loot: 0, plea: 0}, grade: 'cane30', against: 'master', falseAccuser: false}; });
  bad('verdict extra key', c => { c.verdict = {...okVerdict, note: 1}; });
  bad('verdict flag type', c => { c.verdict = {...okVerdict, paid: 0}; });
  bad('verdict parts', c => { c.verdict = {...okVerdict, parts: {witness: 4}}; });
  bad('verdict pending', c => { c.verdict = {...okVerdict, pending: 'soon'}; });
  bad('asked', c => { c.asked = -1; });
  bad('stay', c => { c.stay = 'later'; });
  assert.ok(edit(s, r => { r.cases[0].verdict = {...okVerdict, grade: null, guilty: false, against: null}; }), 'an acquittal has no grade');
  assert.ok(edit(s, r => { Object.assign(r.cases[0], {asked: 2, stay: 1155}); }));
  assert.ok(edit(s, r => { r.cases[0].found = ['gone-person']; }), 'a witness who has left stays valid');
  assert.ok(edit(s, r => { r.cases[0].found = ['rivalCrafter']; }));
  assert.ok(edit(s, r => { r.cases[0].suit = {plaintiff: 'a', accused: 'b', filed: 701, trial: 702}; }));
});

test('sentence: needs grade key, until after now, a known place or null', () => {
  const s = fresh();
  s.time = 700;
  const sentence = v => edit(s, r => { r.people.find(p => p.id === 'porter').sentence = v; });
  assert.ok(sentence({grade: 'labor', until: 900, place: 'gwana'}));
  assert.ok(sentence({grade: 'exile', until: 900, place: null}));
  assert.equal(sentence({grade: 'hanging', until: 900, place: 'gwana'}), null);
  assert.equal(sentence({grade: 'labor', until: 700, place: 'gwana'}), null);
  assert.equal(sentence({grade: 'labor', until: 900, place: 'castle'}), null);
  assert.equal(sentence({grade: 'labor', until: 900}), null);
  assert.equal(sentence({grade: 'labor', until: 900, place: 'gwana', extra: 1}), null);
});

test('escort job {as, person}: round-trips mid-follow; shape is checked; a head cannot be an escort', () => {
  const s = fresh();
  s.time = 700;
  stand(s, 'master', 'home', 0);
  ok(s, 'porter', 'assignJob', {person: 'master', as: 'escort'});
  for (let t = 0; t < 5; t += 0.25) tick(s, 0.25);
  assert.equal(person(s, 'porter').plans[0].steps[0].kind, 'follow');
  const back = roundTrip(s);
  assert.deepEqual(back.people.find(p => p.id === 'porter').job, {as: 'escort', person: 'master'});
  const job = v => edit(s, r => { r.people.find(p => p.id === 'porter').job = v; });
  assert.ok(job({as: 'escort', person: 'master'}));
  assert.equal(job({as: 'escort'}), null);
  assert.equal(job({as: 'escort', person: ''}), null);
  assert.equal(job({as: 'escort', person: 'master', place: 'home'}), null);
  assert.equal(edit(s, r => { r.people.find(p => p.id === 'master').job = {as: 'escort', person: 'porter'}; }), null);
  assert.ok(job({place: 'workshop', as: 'guard'}));
});
