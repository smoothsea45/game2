// 3-3 사망과 상속: 예고·사망 처리, 후계 지명, 승계 대기, 기본 순서, 단절, AI 승계·먼 친척, 약속 사건, 저장, AI 생애 규칙.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chooseSuccessor, command, familyView, fresh, headOf, loadGame, options, tick} from '../simulation.mjs';
import {defaultHeirOrder, lifeDay, nextHeir} from '../engine/kin.mjs';
import {setAiTrace} from '../engine/ai.mjs';
import {validOpportunity} from '../opportunity.mjs';
import {abilityKeys, kin as rules} from '../data/kin.mjs';
import {doorstep} from '../world.mjs';
import {address} from '../engine/ledger.mjs';
import {conservedTick} from './support/conserved.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const DAY1 = 255, DAY = 360;
const logs = s => s.log.map(l => l.text);
const has = (s, text) => logs(s).includes(text);
const addKin = (s, id, over, k) => {
  const base = structuredClone(person(s, 'porter'));
  delete base.job; delete base.carry; delete base.doorOffset;
  s.counters.kin = Math.max(s.counters.kin, Number(id.slice(4)) + 1);
  s.people.push(Object.assign(base, doorstep(id, base.at), {id, name: '식구', role: '가족', family: 'player', ...over,
    kin: {born: 1580, sex: 'f', lifespan: 60, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: (k?.born ?? 1580) > 1584 ? 'wait' : 'in', ...k}}));
  return person(s, id);
};
// 첫 새 날(255초, 1604년)에 윤서진(24세)이 죽도록 수명을 맞춘다.
const dieOnDay2 = (s, id = 'master') => { person(s, id).kin.lifespan = 24; };
const roundTrip = s => { const text = JSON.stringify(s), back = loadGame(text); assert.ok(back, 'save accepted'); assert.equal(JSON.stringify(back), text); return back; };

// ---- 예고·사망 처리 ----------------------------------------------------------------
test('an elder gets a notice one turn before dying, then dies and joins the lineage', () => {
  const s = fresh();
  const elder = addKin(s, 'kin-0', {name: '어르신'}, {born: 1580, lifespan: 26});
  tick(s, DAY1);                                                 // 1604년, 24세: 쇠했다(예고)
  assert.ok(has(s, '어르신이 기력이 쇠했다.'));
  assert.ok(person(s, 'kin-0'));
  assert.equal(logs(s).filter(t => t.includes('기력이 쇠했다')).length, 1);
  tick(s, DAY);                                                  // 1608년, 28세: 죽는다
  assert.equal(person(s, 'kin-0'), undefined);
  assert.ok(has(s, '어르신이 28세로 세상을 떠났다.'));
  assert.deepEqual(s.families.player.lineage, [{name: '어르신', born: 1580, died: 1608, head: false}]);
  assert.equal(logs(s).filter(t => t.includes('기력이 쇠했다')).length, 1);
  assert.equal(elder.plans.length, 0);
  roundTrip(s);
});

test('the notice also fires with 1 year per turn, and nothing happens before the age', () => {
  const s = fresh();
  s.settings.yearsPerDay = 1;
  addKin(s, 'kin-0', {name: '어르신'}, {born: 1580, lifespan: 22});   // 1601: 21세, 1602: 22세 사망
  tick(s, DAY1);
  assert.equal(logs(s).filter(t => t.includes('기력이 쇠했다')).length, 1);   // L-1 = 21 <= 21 < 22
  assert.ok(person(s, 'kin-0'));
  tick(s, DAY);
  assert.equal(person(s, 'kin-0'), undefined);
});

test('death undoes plans, shelves the cargo, keeps the grain totals, frees the suitor candidate and the heir mark', () => {
  const s = fresh();
  addKin(s, 'kin-0', {name: '총각', at: 'market'}, {born: 1580, sex: 'm', lifespan: 24});
  const man = person(s, 'kin-0');
  Object.assign(man, doorstep('kin-0', 'market'), {at: 'market'});
  s.families.player.heir = 'kin-0';
  const girl = s.residents.find(r => r.sex === 'f' && r.town === 'hanseong');
  girl.court = {by: 'kin-0', progress: 30, last: 'talk'};
  tick(s, 250);
  const purse = s.families.player.purse;
  assert.ok(command(s, 'kin-0', 'gift', {resident: girl.id}).ok);       // 선물값 3말을 먼저 낸다
  assert.equal(s.families.player.purse, purse - 3);
  s.ledger.produce(address('player', '', 'kin-0', 'paper'), 3);            // 짐을 들고 있다
  const mine = () => s.ledger.entries({owner: 'player'}).reduce((a, e) => a + e.quantity, 0);
  const before = mine(), shelf = () => s.ledger.entries({owner: 'player', role: 'shelf', item: 'paper'}).reduce((a, e) => a + e.quantity, 0);
  const shelved = shelf();
  tick(s, 6);                                                           // 255초에 새 날: 죽는다(선물 계획은 아직 끝나지 않음)
  assert.equal(person(s, 'kin-0'), undefined);
  assert.equal(s.families.player.purse, purse);                         // 선물값을 돌려받았다
  assert.equal(girl.court, null);                                       // 죽은 구혼자의 후보는 풀린다
  assert.equal(s.families.player.heir, null);
  assert.equal(mine(), before);                                         // 총량 보존
  assert.equal(shelf(), shelved + 3);                                   // 짐은 선반으로
  assert.equal(s.ledger.get(address('player', '', 'kin-0', 'paper')), 0);
  assert.ok(has(s, '총각이 24세로 세상을 떠났다.'));
  roundTrip(s);
});

test('a dead person is removed from jobs and the lineage keeps only the latest 16', () => {
  const s = fresh();
  const worker = addKin(s, 'kin-0', {name: '일손', job: {place: 'workshop', as: 'crafter'}}, {born: 1580, lifespan: 24});
  delete person(s, 'apprentice').job;
  s.families.player.lineage = Array.from({length: 16}, (_, i) => ({name: '조상' + i, born: 1500, died: 1550, head: false}));
  void worker;
  tick(s, DAY1);
  const lineage = s.families.player.lineage;
  assert.equal(lineage.length, 16);
  assert.equal(lineage[0].name, '조상1');
  assert.equal(lineage[15].name, '일손');
  assert.equal(s.people.filter(p => p.job?.place === 'workshop' && p.job.as === 'crafter').length, 0);
});

test('a dead spouse frees the survivor (spouse = null)', () => {
  const s = fresh();
  const wife = addKin(s, 'kin-0', {name: '아내'}, {born: 1582, spouse: 'master'});
  person(s, 'master').kin.spouse = 'kin-0';
  dieOnDay2(s);
  tick(s, DAY1);
  assert.equal(wife.kin.spouse, null);
  roundTrip(s);
});

// ---- 후계 지명 -----------------------------------------------------------------------
test('designateHeir lists every living family member except the head; the named heir is shown', () => {
  const s = fresh();
  addKin(s, 'kin-0', {name: '아들'}, {born: 1590, sex: 'm', parents: ['윤서진', '아내']});    // 미성년(10세)도 지명할 수 있다
  addKin(s, 'kin-1', {name: '아내'}, {born: 1582, spouse: 'master'});
  person(s, 'master').kin.spouse = 'kin-1';
  const list = options(s, 'master').filter(o => o.id === 'designateHeir');
  assert.deepEqual(list.map(o => o.target.person), ['kin-0', 'kin-1']);
  assert.deepEqual(list.map(o => o.label), ['아들 후계 지명', '아내 후계 지명']);
  assert.ok(list.every(o => o.enabled));
  assert.equal(options(s, 'kin-1').some(o => o.id === 'designateHeir'), false);        // 가주만
  assert.ok(command(s, 'master', 'designateHeir', {person: 'kin-0'}).ok);
  assert.equal(s.families.player.heir, 'kin-0');
  assert.equal(options(s, 'master').find(o => o.id === 'designateHeir' && o.target.person === 'kin-0').enabled, false);
  assert.equal(command(s, 'master', 'designateHeir', {person: 'kin-0'}).ok, false);
  assert.equal(command(s, 'master', 'designateHeir', {person: 'porter'}).ok, false);
  assert.equal(familyView(s, 'player').heir, 'kin-0');
  assert.equal(familyView(s, 'player').members.find(m => m.id === 'kin-0').heir, true);
  assert.equal(familyView(s, 'player').nextHeir, 'kin-1');                              // 미성년이라 기본 순서(배우자)
  roundTrip(s);
});

test('a named adult heir takes over at once; the new head inherits the role, portrait and choices', () => {
  const s = fresh();
  addKin(s, 'kin-0', {name: '아들', job: {place: 'workshop', as: 'hauler'}, wage: undefined}, {born: 1584, sex: 'm', parents: ['윤서진', '아내']});
  delete person(s, 'porter').job;
  addKin(s, 'kin-1', {name: '둘째'}, {born: 1583, sex: 'f', parents: ['윤서진', '아내']});
  s.families.player.heir = 'kin-0';
  assert.equal(nextHeir(s, 'player'), 'kin-0');
  dieOnDay2(s);
  tick(s, DAY1);
  const heir = person(s, 'kin-0');
  assert.equal(person(s, 'master'), undefined);
  assert.equal(headOf(s, 'player'), heir);
  assert.deepEqual([heir.head, heir.role, heir.portrait, heir.job], [true, '가주', 'head', undefined]);
  assert.equal(s.families.player.heir, null);
  assert.equal(s.families.player.succession, null);
  assert.equal(s.speed, 1);
  assert.ok(has(s, '아들이 윤 가문의 새 가주가 되었다.'));
  assert.ok(has(s, '윤서진이 24세로 세상을 떠났다.'));
  assert.ok(options(s, 'kin-0').some(o => o.id === 'startOpportunity' && o.enabled));
  assert.ok(options(s, 'kin-0').some(o => o.id === 'buy'));
  assert.deepEqual(s.families.player.lineage.map(l => [l.name, l.head]), [['윤서진', true]]);
  roundTrip(s);
});

test('a named heir who is still a minor does not count: the default order decides', () => {
  const s = fresh();
  addKin(s, 'kin-0', {name: '막내'}, {born: 1595, sex: 'm', parents: ['윤서진', '아내']});    // 1604년 9세
  addKin(s, 'kin-1', {name: '맏이'}, {born: 1584, sex: 'm', parents: ['윤서진', '아내']});
  s.families.player.heir = 'kin-0';
  assert.equal(nextHeir(s, 'player'), 'kin-1');
  dieOnDay2(s);
  tick(s, DAY1);
  assert.deepEqual(s.families.player.succession, {candidates: ['kin-1']});
  assert.equal(s.families.player.heir, 'kin-0');                       // 아직 미성년인 지명은 남는다
});

// ---- 승계 대기 ---------------------------------------------------------------------
function waiting() {
  const s = fresh();
  addKin(s, 'kin-0', {name: '맏이'}, {born: 1584, sex: 'm', parents: ['윤서진', '아내']});
  addKin(s, 'kin-1', {name: '둘째'}, {born: 1586, sex: 'f', parents: ['윤서진', '아내']});
  dieOnDay2(s);
  tick(s, 250);
  tick(s, 10);                                                         // 255초 새 날에 가주가 죽는다
  return s;
}
test('with candidates and no named heir the player family waits: speed 0, commands closed, the day is finished', () => {
  const s = waiting();
  assert.deepEqual(s.families.player.succession, {candidates: ['kin-0', 'kin-1']});
  assert.equal(s.speed, 0);
  assert.equal(headOf(s, 'player'), undefined);
  assert.ok(has(s, '윤 가문이 새 가주를 기다린다.'));
  assert.ok(s.time >= DAY1 && s.time < DAY1 + 0.05);                   // 그 단계까지만 돌았다
  assert.equal(s.timeRemainder, 0);
  const time = s.time;
  tick(s, 5);
  assert.equal(s.time, time);
  for (const id of ['kin-0', 'kin-1', 'apprentice', 'porter']) {
    assert.deepEqual(options(s, id), []);
    assert.deepEqual(command(s, id, 'move', 'market'), {ok: false, message: '새 가주를 정해야 합니다.'});
  }
  assert.equal(command(s, 'rival', 'move', 'market').ok, false);
  assert.deepEqual(familyView(s, 'player').succession, {candidates: ['kin-0', 'kin-1']});
  roundTrip(s);                                                        // 대기 중에도 저장·불러오기
});

test('chooseSuccessor promotes a candidate, resumes the clock and rejects strangers', () => {
  const s = waiting();
  assert.equal(chooseSuccessor(s, 'porter').ok, false);
  assert.equal(chooseSuccessor(s, 'nobody').ok, false);
  assert.equal(chooseSuccessor(fresh(), 'kin-0').ok, false);
  assert.equal(s.speed, 0);
  const r = chooseSuccessor(s, 'kin-1');
  assert.ok(r.ok);
  assert.equal(s.speed, 1);
  assert.equal(s.families.player.succession, null);
  const heir = person(s, 'kin-1');
  assert.deepEqual([heir.head, heir.role, heir.portrait], [true, '가주', 'head']);
  assert.ok(has(s, '둘째가 윤 가문의 새 가주가 되었다.'));
  assert.equal(chooseSuccessor(s, 'kin-0').ok, false);                 // 이미 정해졌다
  const time = s.time;
  tick(s, 3);
  assert.ok(s.time > time);
  assert.ok(options(s, 'kin-1').length > 0);
  assert.equal(command(s, 'kin-0', 'move', 'market').ok, true);        // 맏이는 이제 성인 가족으로 명령할 수 있다
  roundTrip(s);
});

test('a single candidate still waits for the player to choose', () => {
  const s = fresh();
  addKin(s, 'kin-0', {name: '맏이'}, {born: 1584, sex: 'm', parents: ['윤서진', '아내']});
  dieOnDay2(s);
  tick(s, DAY1);
  assert.deepEqual(s.families.player.succession, {candidates: ['kin-0']});
  assert.equal(s.speed, 0);
});

test('a head who dies on a higher game speed still stops the clock at the boundary step', () => {
  const s = fresh();
  s.speed = 4;
  addKin(s, 'kin-0', {name: '맏이'}, {born: 1584, sex: 'm', parents: ['윤서진', '아내']});
  dieOnDay2(s);
  tick(s, 400);
  assert.equal(s.speed, 0);
  assert.ok(s.time < DAY1 + 0.05);
  chooseSuccessor(s, 'kin-0');
  assert.equal(s.speed, 1);                                            // 재개는 항상 보통 속도
});

// ---- 기본 순서 -----------------------------------------------------------------------
test('default order: children of the house by age, then the spouse, then other adults by age', () => {
  const s = fresh();
  addKin(s, 'kin-0', {name: '배우자'}, {born: 1581, spouse: 'master'});
  person(s, 'master').kin.spouse = 'kin-0';
  addKin(s, 'kin-1', {name: '아랫아이'}, {born: 1586, sex: 'm', parents: ['윤서진', '배우자']});
  addKin(s, 'kin-2', {name: '윗아이'}, {born: 1584, sex: 'f', parents: ['윤서진', '배우자']});
  addKin(s, 'kin-3', {name: '아저씨'}, {born: 1570, sex: 'm'});
  addKin(s, 'kin-4', {name: '조카'}, {born: 1585, sex: 'm'});
  addKin(s, 'kin-5', {name: '어린이'}, {born: 1595, sex: 'm', parents: ['윤서진', '배우자']});
  assert.equal(nextHeir(s, 'player'), 'kin-2');
  dieOnDay2(s);
  tick(s, DAY1);
  assert.deepEqual(s.families.player.succession.candidates, ['kin-2', 'kin-1', 'kin-0', 'kin-3', 'kin-4']);
  assert.deepEqual(defaultHeirOrder(s, 'player', {kin: {spouse: 'kin-0'}}), ['kin-2', 'kin-1', 'kin-0', 'kin-3', 'kin-4']);
});

test('equal ages keep the people order', () => {
  const s = fresh();
  addKin(s, 'kin-0', {name: '쌍둥이1'}, {born: 1584, sex: 'm', parents: ['윤서진', '아내']});
  addKin(s, 'kin-1', {name: '쌍둥이2'}, {born: 1584, sex: 'f', parents: ['윤서진', '아내']});
  assert.deepEqual(defaultHeirOrder(s, 'player', person(s, 'master')), ['kin-0', 'kin-1']);
});

// ---- 단절 ---------------------------------------------------------------------------
test('a player head with no adult family ends the house; commands are closed and time keeps running', () => {
  const s = fresh();
  dieOnDay2(s);
  tick(s, DAY1);
  assert.equal(s.families.player.extinct, s.time);
  assert.ok(Number.isFinite(s.families.player.extinct));
  assert.equal(s.families.player.succession, null);
  assert.equal(s.speed, 1);
  assert.ok(has(s, '윤 가문의 대가 끊겼다.'));
  assert.equal(headOf(s, 'player'), undefined);
  assert.deepEqual(options(s, 'apprentice'), []);
  assert.deepEqual(command(s, 'porter', 'haul'), {ok: false, message: '가문의 대가 끊겼습니다.'});
  const time = s.time;
  tick(s, 10);
  assert.ok(s.time > time + 9);                                       // 단절 뒤에도 tick은 돈다
  assert.equal(familyView(s, 'player').extinct, s.families.player.extinct);
  roundTrip(s);
  tick(s, 400);                                                       // 이벤트·AI도 오류 없이 이어진다
  assert.ok(s.time > 650);
});

test('only minors left also ends the house', () => {
  const s = fresh();
  addKin(s, 'kin-0', {name: '어린이'}, {born: 1596, sex: 'm', parents: ['윤서진', '아내']});    // 1604년 8세
  dieOnDay2(s);
  tick(s, DAY1);
  assert.ok(s.families.player.extinct !== null);
  assert.ok(person(s, 'kin-0'));
  assert.deepEqual(command(s, 'kin-0', 'move', 'market'), {ok: false, message: '가문의 대가 끊겼습니다.'});
  roundTrip(s);
});

// ---- AI 승계 ----------------------------------------------------------------------------
function addRivalKin(s, id, over, k) {
  const p = addKin(s, id, {family: 'rival', name: over?.name ?? '박집안', ...over}, k);
  Object.assign(p, doorstep(id, 'rival'), {at: 'rival'});
  return p;
}
test('an AI house crowns the first of the default order at once, keeping the old head role', () => {
  const s = fresh();
  addRivalKin(s, 'kin-0', {name: '박아들'}, {born: 1584, sex: 'm', parents: ['박만길', '아내']});
  addRivalKin(s, 'kin-1', {name: '박딸'}, {born: 1586, sex: 'f', parents: ['박만길', '아내']});
  person(s, 'rival').kin.lifespan = 38;                              // 1604년 38세
  tick(s, DAY1);
  assert.equal(person(s, 'rival'), undefined);
  assert.equal(headOf(s, 'rival'), person(s, 'kin-0'));
  assert.equal(person(s, 'kin-0').role, '경쟁 상인');
  assert.equal(s.families.rival.succession, null);
  assert.equal(s.speed, 1);
  assert.ok(has(s, '박만길이 38세로 세상을 떠났다.'));
  assert.ok(has(s, '박아들이 박 가문의 새 가주가 되었다.'));
  assert.equal(person(s, 'kin-0').portrait, undefined);
  roundTrip(s);
});

test('an AI house without adult family gets a distant relative: male, 30, all 3s, no traits, drawn name then lifespan', () => {
  const s = fresh();
  addRivalKin(s, 'kin-0', {name: '박꼬마'}, {born: 1598, sex: 'm', parents: ['박만길', '아내']});
  person(s, 'rival').kin.lifespan = 38;
  const draws = structuredClone(s.rng);
  tick(s, DAY1);
  const head = headOf(s, 'rival');
  assert.ok(head && head.id === 'kin-1');
  assert.ok(rules.names.m.includes(head.name));
  assert.deepEqual(head.kin, {born: 1574, sex: 'm', lifespan: head.kin.lifespan, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: 'in'});
  assert.ok(head.kin.lifespan >= rules.lifespan.min && head.kin.lifespan <= rules.lifespan.min + rules.lifespan.span);
  assert.deepEqual(head.abilities, Object.fromEntries(abilityKeys.map(k => [k, 3])));
  assert.deepEqual([head.traits, head.growth], [[], {xp: 0, work: 0}]);
  assert.equal(head.role, '경쟁 상인');
  assert.equal(head.at, 'rival');
  assert.equal(head.family, 'rival');
  assert.equal(s.families.rival.extinct, null);
  assert.ok(has(s, '먼 친척 ' + head.name + (head.name.endsWith('이슬재') ? '가' : /[가-힣]/.test(head.name) && (head.name.charCodeAt(head.name.length - 1) - 0xAC00) % 28 ? '이' : '가') + ' 박 가문을 이었다.'));
  assert.ok(person(s, 'kin-0'));                                      // 미성년 아이는 그대로
  assert.notEqual(s.rng, draws);
  roundTrip(s);
});

test('both a player head and an AI head dying on the same day are each handled', () => {
  const s = fresh();
  addKin(s, 'kin-0', {name: '맏이'}, {born: 1584, sex: 'm', parents: ['윤서진', '아내']});
  addRivalKin(s, 'kin-1', {name: '박아들'}, {born: 1584, sex: 'm', parents: ['박만길', '아내']});
  dieOnDay2(s);
  person(s, 'rival').kin.lifespan = 38;
  tick(s, DAY1);
  assert.equal(s.speed, 0);
  assert.equal(headOf(s, 'rival').id, 'kin-1');
  assert.deepEqual(s.families.player.succession, {candidates: ['kin-0']});
});

// ---- 약속 사건 ---------------------------------------------------------------------------
test('after the succession the appointment event works for the new player head', () => {
  const s = fresh();
  addKin(s, 'kin-0', {name: '아들'}, {born: 1584, sex: 'm', parents: ['윤서진', '아내']});
  s.families.player.heir = 'kin-0';
  person(s, 'master').kin.lifespan = 1;
  tick(s, 1);
  lifeDay(s);                                                         // 가주 사망·승계를 지금 일으킨다
  assert.equal(headOf(s, 'player').id, 'kin-0');
  assert.deepEqual(options(s, 'master'), []);
  assert.ok(options(s, 'kin-0').some(o => o.id === 'startOpportunity'));
  const r = command(s, 'kin-0', 'startOpportunity');
  assert.ok(r.ok, r.message);
  const o = s.events.yangjuAppointment;
  assert.equal(o.detour, true);
  assert.ok(validOpportunity(s, o));
  roundTrip(s);
  // 새 가주가 빈터 접수에 닿는다
  assert.equal(command(s, 'kin-0', 'move', 'plot').ok, true);
  tick(s, 40);
  assert.equal(person(s, 'kin-0').at, 'plot');
  assert.equal(command(s, 'kin-0', 'claimPlot').ok, true);               // 접수 시각 전이라 현장에서 기다린다
  tick(s, 16);
  assert.equal(s.properties.plot.owner, 'player');
  assert.ok(has(s, '아들이 윤 가문 명의로 양주 빈터 문서를 받았다. 매입 대금 12말.'));
  roundTrip(s);
});

test('the rival head dying mid-detour ends the detour; the event stays valid and the save loads', () => {
  const s = fresh();
  addRivalKin(s, 'kin-0', {name: '박아들'}, {born: 1584, sex: 'm', parents: ['박만길', '아내']});
  assert.ok(command(s, 'master', 'startOpportunity').ok);
  tick(s, 2);
  const o = s.events.yangjuAppointment;
  assert.equal(o.detour, true);
  assert.ok(person(s, 'rival').plans.some(p => p.action === 'rivalPlotDetour'));
  person(s, 'rival').kin.lifespan = 1;
  lifeDay(s);
  assert.equal(headOf(s, 'rival').id, 'kin-0');
  assert.equal(o.detour, true);                                       // 아직 한 tick 전: 접수 문서는 맞지 않지만
  assert.equal(validOpportunity(s, o), false);
  tick(s, 1);
  assert.equal(o.detour, false);
  assert.equal(o.readyAt, null);
  assert.ok(validOpportunity(s, o));
  roundTrip(s);
  tick(s, 100);                                                       // 사건이 끝까지 오류 없이 이어진다
  assert.ok(validOpportunity(s, o));
  roundTrip(s);
});

test('without any rival head the detour cannot start and the opportunity is still valid', () => {
  const s = fresh();
  person(s, 'rival').head = false;                                    // 가주 없는 박 가문(단절 상태 근사)
  assert.ok(command(s, 'master', 'startOpportunity').ok);
  const o = s.events.yangjuAppointment;
  assert.equal(o.detour, false);
  assert.ok(validOpportunity(s, o));
  tick(s, 100);
  assert.ok(validOpportunity(s, o));
});

// ---- 불러오기 --------------------------------------------------------------------------
test('loadGame accepts a save where a scenario head has died, and rejects the same hole for a non-kin person', () => {
  const s = waiting();
  const text = JSON.stringify(s);
  assert.ok(loadGame(text));
  const raw = JSON.parse(text);
  raw.people = raw.people.filter(p => p.id !== 'apprentice');
  assert.equal(loadGame(JSON.stringify(raw)), null);                  // 시나리오 직원은 있어야 한다
  const both = JSON.parse(text);
  both.families.player.extinct = 5;                                   // 대기와 단절을 함께 가질 수 없다
  assert.equal(loadGame(JSON.stringify(both)), null);
});

test('a played-out succession survives a round trip and ticks on identically', () => {
  const a = waiting();
  chooseSuccessor(a, 'kin-0');
  tick(a, 20);
  const b = roundTrip(a);
  tick(a, 30); tick(b, 30);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test('the grain totals stay conserved across deaths, successions and births', () => {
  const s = fresh();
  addKin(s, 'kin-0', {name: '맏이'}, {born: 1584, sex: 'm', parents: ['윤서진', '아내']});
  dieOnDay2(s);
  person(s, 'porter').carry = {paper: 4, bark: 3};
  tick(s, 254.5);
  for (let i = 0; i < 128; i++) conservedTick(s);                        // 255초 새 날의 사망·승계 대기를 가로지른다
  assert.equal(s.speed, 0);
  chooseSuccessor(s, 'kin-0');
  for (let i = 0; i < 128; i++) conservedTick(s);
});

// ---- AI 생애 규칙 ------------------------------------------------------------------------
function lifeRun(s, until, max = 3000) {
  const seen = [];
  setAiTrace(e => seen.push(e));
  try {
    for (let i = 0; i < max && !until(); i++) tick(s, 1);
  } finally { setAiTrace(null); }
  return seen;
}
const lateAi = () => { const s = fresh(); s.time = 700; s.families.rival.purse = 200; return s; };

test('life rule 1: an unmarried AI head courts a resident and marries; the goal is saved with its person', () => {
  const s = lateAi();
  let saved = false;
  const seen = lifeRun(s, () => {
    const g = s.families.rival.goal;
    if (!saved && g?.action === 'court') {
      saved = true;
      assert.equal(g.person, 'rival');
      assert.ok(Object.keys(g.target).length === 1 && g.target.resident.startsWith('res-'));
      assert.ok(loadGame(JSON.stringify(s)));
      const bad = JSON.parse(JSON.stringify(s));
      bad.families.rival.goal.person = 'master';                      // 다른 가문 사람
      assert.equal(loadGame(JSON.stringify(bad)), null);
      const worse = JSON.parse(JSON.stringify(s));
      worse.families.rival.goal.target = null;
      assert.equal(loadGame(JSON.stringify(worse)), null);
    }
    return person(s, 'rival').kin.spouse !== null;
  });
  assert.ok(saved);
  const head = person(s, 'rival'), wife = person(s, head.kin.spouse);
  assert.equal(wife.family, 'rival');
  assert.equal(wife.kin.sex, 'f');
  assert.equal(wife.kin.spouse, 'rival');
  assert.ok(seen.some(e => e.family === 'rival' && e.rule === 'life' && e.text.startsWith('구혼 goal')));
  assert.ok(has(s, head.name + (head.name === '박만길' ? '과' : '와') + ' ' + wife.name + (/[가-힣]/.test(wife.name) && (wife.name.charCodeAt(wife.name.length - 1) - 0xAC00) % 28 ? '이' : '가') + ' 혼례를 올렸다. 곡식 12말.'));
});

test('life rules are checked only on whole seconds and only from 615 s', () => {
  const s = fresh();
  s.families.rival.purse = 200;
  const seen = lifeRun(s, () => s.time >= 600, 700);
  assert.equal(seen.filter(e => e.rule === 'life').length, 0);
  assert.equal(s.families.rival.goal?.action === 'court', false);
});

test('life rule 2: a married AI couple at home tries for a child', () => {
  const s = lateAi();
  const wife = addRivalKin(s, 'kin-0', {name: '박아내'}, {born: 1580, sex: 'f', spouse: 'rival'});
  person(s, 'rival').kin.spouse = 'kin-0';
  assert.equal(s.families.rival.home, 'rival');
  const seen = lifeRun(s, () => wife.kin.triedDay > 0, 2000);
  assert.ok(wife.kin.triedDay > 0);
  assert.ok(seen.some(e => e.rule === 'life' && e.text.startsWith('자녀 goal')));
  assert.ok(seen.some(e => e.rule === 0 && e.text.startsWith('goal seekChild')));
  assert.equal(s.families.rival.goal?.action === 'seekChild', false);
});

test('life rule 2 stops at the child limit and the family cap', () => {
  const s = lateAi();
  const wife = addRivalKin(s, 'kin-0', {name: '박아내'}, {born: 1580, sex: 'f', spouse: 'rival'});
  person(s, 'rival').kin.spouse = 'kin-0';
  for (let i = 1; i <= rules.ai.children; i++) addRivalKin(s, 'kin-' + i, {name: '아이' + i}, {born: 1599, sex: 'm', parents: ['박만길', '박아내']});
  const seen = lifeRun(s, () => false, 20);
  assert.equal(seen.some(e => e.rule === 'life' && e.text.startsWith('자녀 goal')), false);
  assert.equal(wife.kin.triedDay, 0);
});

test('life rule 3: an idle unmarried adult kin fills an empty post before anyone is hired, unpaid', () => {
  const s = fresh();
  addRivalKin(s, 'kin-0', {name: '박맏이'}, {born: 1584, sex: 'm', parents: ['박만길', '아내']});     // 후계감
  addRivalKin(s, 'kin-1', {name: '박동생'}, {born: 1586, sex: 'm', parents: ['박만길', '아내']});
  s.families.rival.purse = 200;
  delete person(s, 'rivalHauler').job;                              // 짐꾼 자리가 빈다
  s.time = 613;
  const hired = s.counters.hired;
  tick(s, 3);                                                       // 615초 새 날 아침 판단
  const kid = person(s, 'kin-1');
  assert.deepEqual(kid.job, {place: 'rival', as: 'hauler'});
  assert.equal(kid.role, '짐꾼');
  assert.equal(kid.wage, undefined);
  assert.equal(person(s, 'kin-0').job, undefined);                  // 후계감은 일하지 않는다
  assert.equal(s.counters.hired, hired);
  assert.equal(s.families.rival.goal?.action === 'hire', false);
  assert.ok(loadGame(JSON.stringify(s)));
});

test('life rule 4: an AI head sends a school-age child to school and an apprentice-age child to craft', () => {
  const s = lateAi();
  const young = addRivalKin(s, 'kin-0', {name: '박아가'}, {born: 1591, sex: 'm', parents: ['박만길', '아내']});     // 9세
  const teen = addRivalKin(s, 'kin-1', {name: '박소년'}, {born: 1587, sex: 'm', parents: ['박만길', '아내']});     // 13세
  s.year = 1600;
  const letters = young.abilities.letters, craft = teen.abilities.craft;
  const seen = lifeRun(s, () => young.kin.school && teen.kin.calling !== null, 30);
  assert.equal(young.kin.school, true);
  assert.equal(young.abilities.letters, letters + 1);
  assert.equal(teen.kin.calling, 'artisan');
  assert.equal(teen.abilities.craft, craft + 1);
  assert.ok(seen.some(e => e.rule === 'life' && e.text.startsWith('교육: 박아가')));
});

test('life rule 4 waits for the purse', () => {
  const s = lateAi();
  const young = addRivalKin(s, 'kin-0', {name: '박아가'}, {born: 1591, sex: 'm', parents: ['박만길', '아내']});
  s.families.rival.purse = rules.educate.school.cost + 9;
  lifeRun(s, () => false, 3);
  assert.equal(young.kin.school, false);
});

test('no AI house goes extinct or exceeds the family cap in a 24-day run', () => {
  const s = fresh();
  let most = 0;
  for (let i = 0; i < 24 * 360 / 2; i++) {
    tick(s, 2);
    for (const f of ['rival', 'choe']) most = Math.max(most, s.people.filter(p => p.family === f && p.kin).length);
  }
  assert.equal(s.families.rival.extinct, null);
  assert.equal(s.families.choe.extinct, null);
  assert.ok(headOf(s, 'rival') && headOf(s, 'choe'));
  assert.ok(most <= rules.ai.familyCap);
  roundTrip(s);
});

