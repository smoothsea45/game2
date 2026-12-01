// 4-2 소문: 완료 기준 대본(본 사람은 헐뜯은 쪽을, 들은 사람은 헐뜯긴 쪽을), 파동 시각, 저장·불러오기, 길 위 인물, 하루 한 번, 끝난 소문 16개, 원인 갈고리, 일지, 잘못된 문서.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, options, relationsView, tick} from '../simulation.mjs';
import {opinionOf, witnesses, forgetHolder} from '../engine/relations.mjs';
import {rumorTick, spread, slanderHeard} from '../engine/rumors.mjs';
import {payDay} from '../engine/payroll.mjs';
import {neighbors} from '../data/neighbors.mjs';
import {relations as rules} from '../data/relations.mjs';
import {nearMarket} from '../walkers.mjs';
import {doorstep} from '../world.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, r.message); };
const clone = s => JSON.parse(JSON.stringify(s));
const advanceTo = (s, time) => { while (s.time < time - 1e-9) tick(s, Math.min(0.5, time - s.time)); };
const SEEN = rules.kinds.slander.seen.actor, HEARD = rules.kinds.slander.heard.about;
const hanseongNb = neighbors.filter(n => n.town === 'hanseong'), yangjuNb = neighbors.filter(n => n.town === 'yangju');

// 가주가 시장에서 t=40초에 박 가문을 헐뜯기 시작해, 소문이 생기는 단계까지 돈다(그 단계의 시각이 rumor.at).
function slanderScript(charm = 3) {
  const s = fresh();
  person(s, 'master').abilities.charm = charm;
  for (const r of s.residents) r.born = s.year - 20;                 // 후보가 첫 새 날에 떠나지 않게(뽑기 흐름에 기대지 않는다)
  ok(s, 'master', 'move', 'market');
  advanceTo(s, 40);
  assert.equal(person(s, 'master').at, 'market');
  ok(s, 'master', 'slander', {family: 'rival'});
  for (let i = 0; i < 64 * 30 && s.rumors.length === 0; i++) tick(s, 1 / 64);
  assert.equal(s.rumors.length, 1);
  return s;
}

// ---- 완료 기준 대본 ------------------------------------------------------------------
test('slander at the Jongno market: only those who saw it think less of the slanderer, and nobody who saw it hears it again', () => {
  const s = slanderScript();
  const r = s.rumors[0];
  assert.equal(r.id, 'rum-0');
  assert.deepEqual([r.kind, r.actor, r.about, r.place, r.town, r.wave, r.heard], ['slander', 'player', 'rival', 'market', 'hanseong', 0, HEARD]);
  assert.ok(r.at >= 60 - 0.1 && r.at < 61, 'work takes 20 seconds from the start: ' + r.at);
  assert.equal(s.counters.rumors, 1);
  assert.equal(r.seen, r.known.length);
  const seen = new Set(r.known);
  assert.ok(seen.has('master'));
  for (const res of s.residents) assert.equal(seen.has(res.id), res.town === 'hanseong', res.id);
  for (const n of neighbors) assert.equal(seen.has(n.id), n.town === 'hanseong' && nearMarket(n.town, n.walker, r.at), n.id);
  assert.ok(hanseongNb.some(n => seen.has(n.id)) && hanseongNb.some(n => !seen.has(n.id)), 'the script time has both a neighbor who saw and one who did not');
  for (const id of ['apprentice', 'porter', 'rival', 'rivalCrafter', 'choe', 'choeCrafter']) assert.equal(seen.has(id), false, id);
  for (const id of seen) {
    assert.equal(opinionOf(s, id, 'player'), id === 'master' ? 0 : SEEN, id + ' sees the slanderer');
    assert.equal(opinionOf(s, id, 'rival'), 0, id + ' hears nothing yet');
  }
  for (const id of Object.keys(s.opinions)) assert.ok(seen.has(id), 'no one else has an opinion yet: ' + id);
});

test('sixty seconds later the rest of Hanseong lowers the slandered family; the people who saw are unchanged; Yangju waits for 240', () => {
  const s = slanderScript();
  const r = s.rumors[0], seen = new Set(r.known);
  advanceTo(s, r.at + 59);
  assert.equal(r.wave, 0);
  assert.equal(Object.values(s.opinions).filter(row => row.rival !== undefined).length, 0);
  advanceTo(s, r.at + 61);
  assert.equal(r.wave, 1);
  assert.ok(s.time < 255, 'before the next day: no decay yet');
  const hanseongHolders = [...s.people.filter(p => ['apprentice', 'porter'].includes(p.id)), ...hanseongNb].map(h => h.id).filter(id => !seen.has(id));
  assert.ok(hanseongHolders.length >= 3);
  for (const id of hanseongHolders) assert.equal(opinionOf(s, id, 'rival'), HEARD, id);
  for (const id of seen) assert.equal(opinionOf(s, id, 'rival'), 0, id + ' saw it and does not hear it again');
  for (const id of ['rival', 'rivalCrafter', 'rivalHauler']) assert.equal(opinionOf(s, id, 'rival'), 0, 'the slandered family does not learn its own opinion');
  for (const n of yangjuNb) assert.equal(opinionOf(s, n.id, 'rival'), 0);
  for (const id of ['res-4', 'res-5', 'res-6', 'res-7', 'choe', 'choeCrafter']) assert.equal(opinionOf(s, id, 'rival'), 0, id);
  assert.equal(opinionOf(s, 'master', 'rival'), 0);
  for (const id of seen) if (id !== 'master') assert.equal(opinionOf(s, id, 'player'), SEEN, 'the seen effect is untouched');
  assert.equal(new Set(r.known).size, r.known.length);
  assert.ok(hanseongHolders.every(id => r.known.includes(id)));
});

test('at 240 seconds the other town hears, once; the rumor ends, and the next day only decays what was already there', () => {
  const s = slanderScript();
  const r = s.rumors[0], seen = new Set(r.known);
  advanceTo(s, r.at + 239);
  assert.equal(r.wave, 1);
  for (const n of yangjuNb) assert.equal(opinionOf(s, n.id, 'rival'), 0);
  advanceTo(s, r.at + 241);
  assert.equal(r.wave, 3);
  assert.ok(s.time > 255, 'the day turned in between: earlier opinions decayed by one');
  for (const n of yangjuNb) assert.equal(opinionOf(s, n.id, 'rival'), HEARD, n.id);
  for (const id of ['res-4', 'res-5', 'res-6', 'res-7', 'choe', 'choeCrafter']) assert.equal(opinionOf(s, id, 'rival'), HEARD, id);
  for (const id of ['apprentice', 'porter', ...hanseongNb.map(n => n.id)].filter(id => !seen.has(id))) assert.equal(opinionOf(s, id, 'rival'), HEARD + 1, id + ' heard at +60, then decayed');
  for (const id of seen) {
    assert.equal(opinionOf(s, id, 'rival'), 0, id);
    if (id !== 'master') assert.equal(opinionOf(s, id, 'player'), SEEN + 1, id);
  }
  assert.equal(s.rumors.length, 1);
  const before = JSON.stringify(s.opinions);
  advanceTo(s, r.at + 300);
  assert.equal(JSON.stringify(s.opinions), before, 'a finished rumor never touches anyone again');
});

test('the heard effect grows with the slanderer\'s charm: heard - trunc(0.5(charm-3)), at least -1; the seen effect stays', () => {
  for (const [charm, heard] of [1, 3, 4, 5, 6, 10].map(c => [c, Math.min(-1, HEARD - Math.trunc(rules.slander.charm * (c - 3)))])) {
    const s = slanderScript(charm);
    assert.equal(slanderHeard(person(s, 'master')), heard);
    assert.equal(s.rumors[0].heard, heard, 'charm ' + charm);
    advanceTo(s, s.rumors[0].at + 61);
    assert.equal(opinionOf(s, 'apprentice', 'rival'), heard);
    assert.equal(opinionOf(s, 'res-0', 'player'), SEEN);
  }
  assert.equal(slanderHeard({abilities: {charm: 7}}), HEARD - Math.trunc(rules.slander.charm * 4));
  assert.equal(slanderHeard({abilities: {charm: -3}}), -1, 'cut at -1 so a slander always hears');
});

test('a save in the middle of a wave continues exactly like the uninterrupted game', () => {
  for (const offset of [30, 120]) {
    const a = slanderScript(), b = slanderScript();
    const at = a.rumors[0].at;
    advanceTo(a, at + offset); advanceTo(b, at + offset);
    const copy = loadGame(JSON.stringify(b));
    assert.ok(copy, 'saved at +' + offset);
    assert.equal(copy.rumors[0].wave, offset === 30 ? 0 : 1);
    advanceTo(a, at + 260); advanceTo(copy, at + 260);
    assert.equal(a.rumors[0].wave, 3);
    assert.deepEqual(copy.rumors, a.rumors);
    assert.deepEqual(copy.opinions, a.opinions);
    assert.equal(JSON.stringify(copy), JSON.stringify(a));
  }
});

test('a person on the road hears with the town they are walking to: not at 60 seconds toward Yangju, but at 240', () => {
  const s = fresh();
  Object.assign(person(s, 'porter'), {at: null, target: 'yangju'});            // 한성 → 양주 길 위
  Object.assign(person(s, 'choeHauler'), {at: null, target: 'market'});        // 양주 → 한성 길 위
  const r = spread(s, 'slander', {actor: 'rival', about: 'choe', place: 'market', heard: -8});
  s.time = r.at + 60; rumorTick(s);
  assert.equal(r.wave, 1);
  assert.equal(opinionOf(s, 'porter', 'choe'), 0, 'headed for Yangju: waits');
  assert.equal(opinionOf(s, 'apprentice', 'choe'), -8);
  s.time = r.at + 240; rumorTick(s);
  assert.equal(r.wave, 3);
  assert.equal(opinionOf(s, 'porter', 'choe'), -8, 'wave 2 reaches everyone left');
  assert.equal(opinionOf(s, 'choeHauler', 'choe'), 0, 'own family never has a cell');
  // 길 위 인물이 구경꾼이 되지 않는다: 서 있지 않은 인물은 본 사람이 아니다
  const t = fresh();
  Object.assign(person(t, 'porter'), {at: 'market', path: [{x: 1, z: 1}]});
  assert.equal(witnesses(t, 'market').includes('porter'), false);
});

test('a person who never has a town (no at, no target) hears only in wave 2', () => {
  const s = fresh();
  Object.assign(person(s, 'porter'), {at: null, target: null});
  const r = spread(s, 'slander', {actor: 'rival', about: 'choe', place: 'market', heard: -8});
  s.time = r.at + 60; rumorTick(s);
  assert.equal(opinionOf(s, 'porter', 'choe'), 0);
  s.time = r.at + 240; rumorTick(s);
  assert.equal(opinionOf(s, 'porter', 'choe'), -8);
});

test('both waves can come in one tick when time jumped; the saved wave is only 0, 1 or 3', () => {
  const s = fresh();
  const r = spread(s, 'slander', {actor: 'rival', about: 'player', place: 'market', heard: -8});
  s.time = r.at + 300; rumorTick(s);
  assert.equal(r.wave, 3);
  assert.equal(opinionOf(s, 'choe', 'player'), -8);
  assert.equal(opinionOf(s, 'nb-4', 'player'), -8);
  assert.equal(opinionOf(s, 'nb-0', 'player') + opinionOf(s, 'res-0', 'player') <= 0, true);
  assert.ok(s.rumors.every(x => [0, 1, 3].includes(x.wave)));
});

// ---- 하루 한 번 · 끝난 소문 16개 -------------------------------------------------------
test('the same family can slander once a day; the other days and the other targets follow the rule', () => {
  const s = slanderScript();
  const again = options(s, 'master').filter(o => o.id === 'slander');
  assert.equal(again.length, 3);
  assert.ok(again.every(o => !o.enabled && o.detail === '오늘은 이미 헐뜯었습니다.'));
  assert.equal(command(s, 'master', 'slander', {family: 'choe'}).ok, false);
  // 소문이 헐뜯은 날에 속한다: 다음 날 아침에는 다시 할 수 있다
  advanceTo(s, 255.5);
  assert.ok(options(s, 'master').filter(o => o.id === 'slander').every(o => o.enabled));
  // 가문 아이콘: 자기 가문은 대상이 아니고, 시장이 아닌 곳에서는 선택지가 없다
  assert.deepEqual(options(s, 'master').filter(o => o.id === 'slander').map(o => o.target.family).sort(), ['choe', 'han', 'rival']);
  ok(s, 'master', 'move', 'workshop');
  assert.equal(options(s, 'master').some(o => o.id === 'slander'), false);
});

test('slander is a work step that costs nothing and can be cancelled before it ends without a rumor', () => {
  const s = fresh();
  const purse = s.families.player.purse;
  ok(s, 'master', 'move', 'market');
  advanceTo(s, 20);
  ok(s, 'master', 'slander', {family: 'rival'});
  advanceTo(s, 30);
  assert.equal(s.rumors.length, 0);
  ok(s, 'master', 'cancel');
  advanceTo(s, 80);
  assert.equal(s.rumors.length, 0);
  assert.equal(s.families.player.purse, purse);
});

test('finished rumors keep only the latest sixteen, open ones are never dropped', () => {
  const s = fresh();
  for (let i = 0; i < 20; i++) { s.time = i; spread(s, 'wedding', {actor: 'player', place: 'market'}); }
  s.time = 19 + 300; rumorTick(s);
  assert.equal(s.rumors.length, 16);
  assert.deepEqual(s.rumors.map(r => r.id), Array.from({length: 16}, (_, i) => 'rum-' + (i + 4)));
  spread(s, 'wedding', {actor: 'player', place: 'market'});     // 열린 소문
  s.time += 300; rumorTick(s);
  assert.equal(s.rumors.length, 16);
  const open = spread(s, 'wedding', {actor: 'player', place: 'market'});
  rumorTick(s);
  assert.equal(s.rumors.length, 17, 'the open one is on top of sixteen finished ones');
  assert.equal(s.rumors.at(-1), open);
  assert.ok(loadGame(JSON.stringify(s)));
});

// ---- 원인 갈고리: 혼례 · 체불 이탈 ------------------------------------------------------
function marriage(town) {
  const s = fresh();
  const master = person(s, 'master'), r = s.residents.find(x => x.town === town && x.sex === 'f');
  const market = town === 'hanseong' ? 'market' : 'yangju';
  Object.assign(master, doorstep('master', market), {at: market, path: [], target: null});
  r.court = {by: 'master', progress: 100, last: 'talk'};
  s.families.player.purse = 500;
  return {s, r, market};
}
test('a wedding is a rumor at the bride\'s town market: the families see it kindly, the bride forgets her cells', () => {
  for (const town of ['hanseong', 'yangju']) {
    const {s, r, market} = marriage(town);
    s.opinions[r.id] = {rival: 3}; s.gifted[r.id] = {player: 0};
    s.rumors.push({id: 'rum-0', kind: 'wedding', actor: 'rival', about: null, place: market, town, at: 0, wave: 0, known: [r.id, 'master'], seen: 2, heard: 3});
    s.counters.rumors = 1;
    ok(s, 'master', 'wedding', {resident: r.id});
    assert.equal(s.rumors.length, 2);
    const w = s.rumors[1];
    assert.deepEqual([w.kind, w.actor, w.about, w.place, w.town], ['wedding', 'player', null, market, town]);
    assert.equal(w.known.includes(r.id), false, 'the bride is no longer a holder');
    assert.equal(s.rumors[0].known.includes(r.id), false, 'her id is removed from older rumors');
    assert.equal(s.rumors[0].known.includes('master'), true);
    assert.equal(Object.hasOwn(s.opinions, r.id), false);
    assert.equal(Object.hasOwn(s.gifted, r.id), false);
    for (const id of w.known) if (person(s, id)?.family !== 'player') assert.equal(opinionOf(s, id, 'player') > 0, true, id + ' is glad');
    assert.ok(s.log.some(l => l.text.includes('종로 시전') === (town === 'hanseong') && l.text.includes('우리 집안이 혼례를 올리는 것을 보았다')));
    assert.ok(loadGame(JSON.stringify(s)));
  }
});

function unpaid() {
  const s = fresh();
  ok(s, 'master', 'move', 'market');
  advanceTo(s, 20);
  ok(s, 'master', 'hire');
  return {s, h: person(s, 'hire-0')};
}
test('a worker who leaves over unpaid wages is a rumor at the job place; every trace of the worker is cleaned', () => {
  const {s, h} = unpaid();
  h.job = {place: 'workshop', as: 'crafter'};
  const place = h.job.place;
  s.opinions[h.id] = {rival: 4}; s.gifted[h.id] = {rival: 0};
  const old = spread(s, 'wedding', {actor: 'rival', place: 'market'});
  old.known.push(h.id);
  s.families.player.purse = 0;
  h.owed = h.wage * 2;
  payDay(s);
  assert.equal(s.people.includes(h), false, 'left');
  assert.equal(Object.hasOwn(s.opinions, h.id), false);
  assert.equal(Object.hasOwn(s.gifted, h.id), false);
  assert.equal(old.known.includes(h.id), false);
  const w = s.rumors.at(-1);
  assert.deepEqual([w.kind, w.actor, w.about, w.place], ['wageFlight', 'player', null, place]);
  for (const id of w.known) if (person(s, id)?.family !== 'player') assert.equal(opinionOf(s, id, 'player'), -8, id);
  assert.ok(loadGame(JSON.stringify(s)));
});

test('a carter who leaves over unpaid wages names the route\'s start as the place; no place at all means no rumor', () => {
  const {s, h} = unpaid();
  s.routes['route-0'] = {family: 'player', driver: h.id, from: 'workshop', to: 'market'};
  Object.assign(h, {job: {route: 'route-0', as: 'carter'}, at: 'home'});
  s.families.player.purse = 0; h.owed = h.wage * 2;
  payDay(s);
  assert.equal(s.rumors.at(-1).place, 'workshop');
  assert.equal(s.routes['route-0'].driver, null);
  // 직무 없음: 서 있던 곳, 그것도 없고 가는 곳도 없으면 소문 없음
  const {s: t, h: g} = unpaid();
  Object.assign(g, {at: null, target: null}); delete g.job;
  t.families.player.purse = 0; g.owed = g.wage * 3;
  payDay(t);
  assert.equal(t.people.includes(g), false);
  assert.equal(t.rumors.length, 0);
});

test('forgetHolder removes the id from every rumor\'s known list', () => {
  const s = fresh();
  const a = spread(s, 'wedding', {actor: 'rival', place: 'market'}), b = spread(s, 'wedding', {actor: 'choe', place: 'market'});
  assert.ok(a.known.includes('res-0') && b.known.includes('res-0'));
  forgetHolder(s, 'res-0');
  assert.equal(a.known.includes('res-0') || b.known.includes('res-0'), false);
});

// ---- 일지 · 화면용 읽기 -------------------------------------------------------------------
test('journal: the player sees what a member saw and the town rumor; others\' quarrels stay out of the log', () => {
  const s = fresh();
  ok(s, 'master', 'move', 'market');
  advanceTo(s, 12);
  spread(s, 'slander', {actor: 'rival', about: 'player', place: 'market', heard: -8});
  assert.equal(s.log[0].text, '윤서진이 종로 시전에서 박 가문이 우리 집안을 헐뜯는 것을 보았다.');
  spread(s, 'promiseBroken', {actor: 'player', place: 'market'});
  assert.equal(s.log[0].text, '윤서진이 종로 시전에서 우리 집안이 약속을 어기는 것을 보았다.');
  s.time += 60; rumorTick(s);
  assert.equal(s.log[0].text, "한성에 '윤 가문이 약속을 어겼다'는 소문이 돈다.");
  assert.equal(s.log[1].text, "한성에 '박 가문이 윤 가문을 헐뜯었다'는 소문이 돈다.");
  const n = s.log.length;
  spread(s, 'slander', {actor: 'rival', about: 'choe', place: 'market', heard: -8});
  s.time += 400; rumorTick(s);
  assert.equal(s.log.length, n, 'a quarrel between two other families is not in the player log');
  // 양주에서 일어난 일은 240초 뒤 한성 가주에게 닿는다
  const m = s.log.length;
  s.time += 1;
  spread(s, 'wageFlight', {actor: 'player', place: 'yangju'});
  const afterSeen = s.log.length;
  assert.equal(afterSeen, m, 'nobody of the player family was there');
  s.time += 60; rumorTick(s);
  assert.equal(s.log.length, m, 'wave 1 stays in Yangju: the head is in Hanseong');
  s.time += 200; rumorTick(s);
  assert.equal(s.log[0].text, "한성에 '윤 가문이 품삯을 떼먹었다'는 소문이 돈다.");
});

test('relationsView lists the rumors of a family: actor or about, newest first, with seen and heard counts', () => {
  const s = slanderScript();
  const r = s.rumors[0];
  const mine = relationsView(s, 'player').rumors, theirs = relationsView(s, 'rival').rumors, other = relationsView(s, 'choe').rumors;
  assert.equal(mine.length, 1); assert.equal(theirs.length, 1); assert.equal(other.length, 0);
  assert.deepEqual(mine[0], {id: 'rum-0', kind: 'slander', actor: 'player', about: 'rival', place: 'market', at: r.at, wave: 0, seen: r.known.length, heard: 0});
  advanceTo(s, r.at + 300);
  const done = relationsView(s, 'rival').rumors[0];
  assert.equal(done.wave, 3);
  assert.equal(done.seen, r.seen);
  assert.equal(done.heard, r.known.length - r.seen);
  assert.ok(done.heard > 8);
  spread(s, 'wedding', {actor: 'player', place: 'market'});
  assert.deepEqual(relationsView(s, 'player').rumors.map(x => x.id), ['rum-1', 'rum-0']);
});

// ---- 잘못된 rumors 문서 ------------------------------------------------------------------
test('loadGame accepts a good rumors document and rejects broken ones', () => {
  const s = slanderScript();
  advanceTo(s, s.rumors[0].at + 70);
  s.rumors.push({id: 'rum-1', kind: 'wedding', actor: 'rival', about: null, place: 'yangju', town: 'yangju', at: 1, wave: 3, known: ['nb-4'], seen: 1, heard: 3});
  s.counters.rumors = 2;
  assert.ok(loadGame(JSON.stringify(s)));
  const bad = {
    'extra key': r => { r.rumors[0].extra = 1; },
    'missing key': r => { delete r.rumors[0].seen; },
    'not an array': r => { r.rumors = {}; },
    'id format': r => { r.rumors[0].id = 'rumor-0'; },
    'id past the counter': r => { r.rumors[0].id = 'rum-5'; },
    'duplicate id': r => { r.rumors[1].id = 'rum-0'; },
    'unknown kind': r => { r.rumors[0].kind = 'praise'; },
    'unknown actor': r => { r.rumors[0].actor = 'nobody'; },
    'slander about itself': r => { r.rumors[0].about = r.rumors[0].actor; },
    'slander without about': r => { r.rumors[0].about = null; },
    'wedding with about': r => { r.rumors[1].about = 'rival'; },
    'unknown place': r => { r.rumors[0].place = 'moon'; },
    'town mismatch': r => { r.rumors[0].town = 'yangju'; },
    'time in the future': r => { r.rumors[0].at = r.time + 5; },
    'negative time': r => { r.rumors[0].at = -1; },
    'wave 2 is never saved': r => { r.rumors[0].wave = 2; },
    'wave 4': r => { r.rumors[0].wave = 4; },
    'known duplicate': r => { r.rumors[0].known.push(r.rumors[0].known[0]); },
    'known stranger': r => { r.rumors[0].known.push('stranger'); },
    'known not text': r => { r.rumors[0].known.push(7); },
    'seen negative': r => { r.rumors[0].seen = -1; },
    'seen fraction': r => { r.rumors[0].seen = 1.5; },
    'heard zero': r => { r.rumors[0].heard = 0; },
    'heard too big': r => { r.rumors[0].heard = 101; },
    'heard fraction': r => { r.rumors[0].heard = -1.5; },
    'too many finished': r => {
      for (let i = 2; i < 20; i++) r.rumors.push({...r.rumors[1], id: 'rum-' + i});
      r.counters.rumors = 20;
    }
  };
  for (const [name, edit] of Object.entries(bad)) {
    const raw = clone(s);
    edit(raw);
    assert.equal(loadGame(JSON.stringify(raw)), null, name);
  }
});

test('rules are tied to the data: kinds, near and far, keep, words', () => {
  assert.deepEqual(Object.keys(rules.kinds).sort(), ['appointed', 'ban', 'crime', 'denounce', 'promiseBroken', 'promiseKept', 'slander', 'verdict', 'wageFlight', 'wedding']);
  assert.equal(rules.rumor.near, 60); assert.equal(rules.rumor.far, 240); assert.equal(rules.rumor.keep, 16);
});
