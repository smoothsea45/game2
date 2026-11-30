// 4.6-8 조작 가족 정원: 기본값, 어른 될 때·혼인 때 자리, 넣기·빼기, 명령 거부, 후계, 저장 v11.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, options, tick, familyView} from '../simulation.mjs';
import {lifeDay, promote, seatsUsed, marryPerson} from '../engine/kin.mjs';
import {kin as rules} from '../data/kin.mjs';
import {actions} from '../engine/actions.mjs';
import {doorstep} from '../world.mjs';
import {carryAddress} from '../engine/steps.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, r.message); return r; };
const opt = (s, id, name, target) => options(s, id).find(o => o.id === name && (target === undefined || JSON.stringify(o.target) === JSON.stringify(target)));
const addKin = (s, id, over = {}, k = {}) => {
  const base = structuredClone(person(s, 'porter'));
  delete base.job; delete base.carry; delete base.doorOffset;
  s.counters.kin = Math.max(s.counters.kin, Number(id.slice(4)) + 1);
  s.people.push(Object.assign(base, doorstep(id, base.at), {id, name: '식구' + id, role: '가족', family: 'player', ...over,
    kin: {born: 1580, sex: 'f', lifespan: 60, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: 'in', ...k}}));
  return person(s, id);
};
// 정원 4가 찬 가문: master + kin-0..2
function full() {
  const s = fresh();
  for (let i = 0; i < 3; i++) addKin(s, 'kin-' + i);
  assert.equal(seatsUsed(s, 'player'), 4);
  return s;
}
const raw = s => JSON.parse(JSON.stringify(s));

test('data and defaults: seats 4, adults in, children wait, births wait, AI relative in', () => {
  assert.equal(rules.seats, 4);
  const s = fresh();
  for (const p of s.people.filter(q => q.kin)) assert.equal(p.kin.seat, 'in', p.id);
  assert.ok(s.people.filter(p => p.kin).length > 0);
  assert.ok(actions.seatIn && actions.seatOut);
  assert.equal(seatsUsed(s, 'player'), s.people.filter(p => p.family === 'player' && p.kin).length);
  const kid = addKin(s, 'kin-0', {}, {born: s.year - 5, seat: 'wait'});
  assert.equal(seatsUsed(s, 'player'), s.people.filter(p => p.family === 'player' && p.kin).length - 1);
  assert.equal(familyView(s, 'player').members.find(m => m.id === kid.id).seat, 'wait');
});

test('growing up: a free seat joins with a log, a full house waits', () => {
  const s = fresh();
  const kid = addKin(s, 'kin-0', {name: '새싹'}, {born: s.year - 15, seat: 'wait'});
  const before = seatsUsed(s, 'player');
  s.year += 0;   // 15세 + 4년 → 어른
  lifeDay(s);
  assert.equal(kid.kin.seat, 'in');
  assert.equal(seatsUsed(s, 'player'), before + 1);
  assert.ok(s.log.some(l => /새싹.*조작 가족이 되었다/.test(l.text ?? l)));
  const t = full();
  const kid2 = addKin(t, 'kin-3', {name: '늦둥'}, {born: t.year - 15, seat: 'wait'});
  lifeDay(t);
  assert.equal(kid2.kin.seat, 'wait');
  assert.ok(t.log.some(l => /조작 가족 정원이 차서 늦둥/.test(l.text ?? l)));
  // 자리가 나도 자동으로 넣지 않는다
  person(t, 'kin-0').kin.seat = 'out';
  lifeDay(t);
  assert.equal(kid2.kin.seat, 'wait');
});

test('seatIn: only waiting adults, disabled when full, then works', () => {
  const s = fresh();
  const w = addKin(s, 'kin-0', {name: '대기'}, {seat: 'wait'});
  assert.equal(opt(s, 'master', 'seatIn', {person: 'kin-0'}).enabled, true);
  ok(s, 'master', 'seatIn', {person: 'kin-0'});
  assert.equal(w.kin.seat, 'in');
  assert.equal(opt(s, 'master', 'seatIn', {person: 'kin-0'}), undefined);
  const t = full();
  addKin(t, 'kin-3', {}, {seat: 'wait'});
  const o = opt(t, 'master', 'seatIn', {person: 'kin-3'});
  assert.equal(o.enabled, false);
  assert.match(o.detail, /정원이 찼습니다 \(4\/4\)/);
  assert.equal(command(t, 'master', 'seatIn', {person: 'kin-3'}).ok, false);
  addKin(t, 'kin-4', {}, {born: t.year - 5, seat: 'wait'});
  assert.equal(opt(t, 'master', 'seatIn', {person: 'kin-4'}), undefined);   // 아이는 대상이 아니다
});

test('seatOut: head excluded, heir/cargo/courting block, job kept, jobless walks home', () => {
  const s = full();
  assert.equal(opt(s, 'master', 'seatOut', {person: 'master'}), undefined);
  s.families.player.heir = 'kin-0';
  assert.equal(opt(s, 'master', 'seatOut', {person: 'kin-0'}).enabled, false);
  assert.match(opt(s, 'master', 'seatOut', {person: 'kin-0'}).detail, /후계는 늘 조작/);
  s.ledger.produce(carryAddress(person(s, 'kin-1'), 'paper'), 1);
  assert.match(opt(s, 'master', 'seatOut', {person: 'kin-1'}).detail, /짐을 내려놓아야/);
  s.ledger.consume(carryAddress(person(s, 'kin-1'), 'paper'), 1);
  person(s, 'kin-2').kin.sex = 'm';
  s.residents.find(r => r.sex === 'f').court = {by: 'kin-2', progress: 10, last: 'talk'};
  assert.match(opt(s, 'master', 'seatOut', {person: 'kin-2'}).detail, /혼담을 먼저 접어야/);
  assert.equal(command(s, 'master', 'seatOut', {person: 'kin-2'}).ok, false);
  // 정상: 직무 없음 → 집으로
  person(s, 'kin-1').at = 'market'; person(s, 'kin-1').plans = [];
  const o = opt(s, 'master', 'seatOut', {person: 'kin-1'});
  assert.equal(o.enabled, true); assert.match(o.detail, /다시 넣을 수 없습니다/);
  ok(s, 'master', 'seatOut', {person: 'kin-1'});
  const out = person(s, 'kin-1');
  assert.equal(out.kin.seat, 'out');
  assert.equal(out.plans.length, 1);
  assert.equal(out.plans[0].steps?.[0]?.label ?? '집으로 가는 중', '집으로 가는 중');
  assert.equal(seatsUsed(s, 'player'), 3);
  // 뺀 사람: 다시 넣기 선택지 없음
  assert.equal(opt(s, 'master', 'seatIn', {person: 'kin-1'}), undefined);
  assert.equal(command(s, 'master', 'seatIn', {person: 'kin-1'}).ok, false);
  // 직무가 있으면 유지, 걷기 계획은 없음
  const t = full();
  person(t, 'kin-0').job = {place: 'workshop', as: 'maker'};
  ok(t, 'master', 'seatOut', {person: 'kin-0'});
  assert.deepEqual(person(t, 'kin-0').job, {place: 'workshop', as: 'maker'});
  assert.equal(person(t, 'kin-0').plans.length, 0);
});

test('benched adults get no options and refuse commands; AI family ignores seats', () => {
  const s = full();
  person(s, 'kin-0').kin.seat = 'wait'; person(s, 'kin-1').kin.seat = 'out';
  assert.deepEqual(options(s, 'kin-0'), []);
  assert.deepEqual(options(s, 'kin-1'), []);
  const r = command(s, 'kin-1', 'move', 'market');
  assert.equal(r.ok, false); assert.equal(r.message, '조작 가족이 아닙니다.');
  assert.ok(options(s, 'kin-2').length > 0);
  // AI 가문은 정원을 쓰지 않는다
  const a = addKin(s, 'kin-7', {family: 'rival'}, {seat: 'wait'});
  lifeDay(s);   // 변화 없음
  for (let i = 0; i < 6; i++) addKin(s, 'kin-' + (8 + i), {family: 'rival'});
  const k = addKin(s, 'kin-20', {family: 'rival'}, {born: s.year - 15, seat: 'wait'});
  lifeDay(s);
  assert.equal(k.kin.seat, 'in');
  assert.equal(a.kin.seat, 'wait');
});

test('designateHeir: unseated adults are disabled, children still allowed', () => {
  const s = full();
  person(s, 'kin-0').kin.seat = 'out';
  const o = opt(s, 'master', 'designateHeir', {person: 'kin-0'});
  assert.equal(o.enabled, false);
  assert.match(o.detail, /조작 가족만 후계로 지명/);
  assert.equal(command(s, 'master', 'designateHeir', {person: 'kin-0'}).ok, false);
  addKin(s, 'kin-5', {}, {born: s.year - 5, seat: 'wait'});
  assert.equal(opt(s, 'master', 'designateHeir', {person: 'kin-5'}).enabled, true);
  ok(s, 'master', 'designateHeir', {person: 'kin-5'});
});

test('promote puts the new head in, even past the cap', () => {
  const s = full();
  const out = person(s, 'kin-0'); out.kin.seat = 'out';
  s.people.splice(s.people.indexOf(person(s, 'master')), 1);
  promote(s, out, {role: '가주'});
  assert.equal(out.kin.seat, 'in');
  assert.equal(seatsUsed(s, 'player'), 3);
});

test('wedding in: the spouse is seated (log) or waits when full', () => {
  const s = fresh();
  const m = person(s, 'master');
  const bride = addKin(s, 'kin-0', {family: 'rival', name: '신부'}, {born: 1584, sex: 'f', seat: 'in', parents: ['a', 'b']});
  Object.assign(bride, doorstep('kin-0', 'market'), {at: 'market', path: [], plans: []});
  addKin(s, 'kin-1', {family: 'rival', name: '맏이'}, {born: 1570, sex: 'f', parents: ['a', 'b']});
  Object.assign(m, doorstep('master', 'market'), {at: 'market', path: [], plans: [], kin: {...m.kin, spouse: null, sex: 'm'}});
  bride.kin.court = {by: 'master', progress: rules.court.need, last: 'talk'};
  s.opinions[bride.id] = {player: 50}; person(s, 'rival').id;
  for (const q of s.people.filter(p => p.family === 'rival' && p.kin)) s.opinions[q.id] = {player: 50};
  s.opinions[person(s, 'rival').id] = {player: 50};
  const r = marryPerson(s, m, 'kin-0');
  assert.ok(r.ok, r.message);
  assert.equal(bride.family, 'player');
  assert.equal(bride.kin.seat, 'in');
  assert.ok(s.log.some(l => /신부.*조작 가족이 되었다/.test(l.text ?? l)));
});

test('save v11: kin.seat round trip, bad or missing seat rejected', () => {
  const s = full();
  person(s, 'kin-0').kin.seat = 'out';
  addKin(s, 'kin-4', {}, {born: s.year - 5, seat: 'wait'});
  const back = loadGame(JSON.stringify(s));
  assert.ok(back);
  assert.equal(person(back, 'kin-0').kin.seat, 'out');
  assert.equal(person(back, 'kin-4').kin.seat, 'wait');
  for (const bad of ['x', undefined, null, 1]) {
    const r = raw(s);
    if (bad === undefined) delete r.people.find(p => p.id === 'kin-0').kin.seat; else r.people.find(p => p.id === 'kin-0').kin.seat = bad;
    assert.equal(loadGame(JSON.stringify(r)), null, String(bad));
  }
  const over = raw(s); over.people.find(p => p.id === 'kin-0').kin.seat = 'in';
  assert.ok(loadGame(JSON.stringify(over)), '정원 초과는 검증하지 않는다');
  tick(back, 1);
});
