// 5-2 관직: 빈자리·첫 낙점 시각, 지원(자격·꺼짐 순서·천거인), 출석, 점수·찬반, 삼망, 낙점 결정성,
// 임기 만료·사망·사직, seatOut·wedding 막기, 권한 2종(금난전·물가 고시)과 효과 지점, 완료 기준 대본.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, edictsAt, fresh, loadGame, officesView, options, tick} from '../simulation.mjs';
import {appoint, offices} from '../data/offices.mjs';
import {markets} from '../data/markets.mjs';
import {doorstep} from '../world.mjs';
import {actions, startAction} from '../engine/actions.mjs';
import {nextAppointment, officeTick, scoreOf, sponsorOf} from '../engine/offices.mjs';
import {ask, bid, stockOf} from '../engine/market.mjs';
import {address} from '../engine/ledger.mjs';
import {carried, carryAddress, clock} from '../engine/steps.mjs';
import {lifeDay, personWeddingBlock} from '../engine/kin.mjs';
import {runRoutes, changeRoute} from '../engine/trade.mjs';
import {runMandates} from '../engine/manager.mjs';
import {counterAddress, counterTurn, setCounterOpen} from '../engine/counter.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, id + ' ' + cmd + ': ' + r.message); return r; };
const opt = (s, id, name, target) => options(s, id).find(o => o.id === name && (target === undefined || JSON.stringify(o.target) === JSON.stringify(target)));
const stand = (s, id, place) => Object.assign(person(s, id), doorstep(id, place), {at: place, target: null, path: [], plans: [], status: '명령 대기'});
const lastLog = s => s.log[0].text;   // 일지는 새 줄이 맨 앞
const logs = s => s.log.map(l => l.text);
const until = (s, t) => { while (s.time < t) tick(s, 0.25); };
const like = (s, family, value, ids = ['nb-0', 'nb-1', 'nb-2', 'nb-3']) => { for (const id of ids) (s.opinions[id] ??= {})[family] = value; };
const addKin = (s, id, over = {}, k = {}) => {
  const base = structuredClone(person(s, 'porter'));
  delete base.job; delete base.carry; delete base.doorOffset;
  s.counters.kin = Math.max(s.counters.kin, Number(id.slice(4)) + 1);
  s.people.push(Object.assign(base, doorstep(id, base.at), {id, name: '식구' + id, role: '가족', family: 'player', ...over,
    kin: {born: 1580, sex: 'f', lifespan: 60, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: 'in', ...k}}));
  return person(s, id);
};
// 플레이어가 행수 자격(첩지)과 천거인을 갖추고 종로 시전에 서 있다.
function ready(s = fresh(), {fame = 0} = {}) {
  s.families.player.rank = 1;
  s.families.player.fame = fame;
  like(s, 'player', 30);
  stand(s, 'master', 'market');
  return s;
}
const seat = (s, id, holder) => Object.assign(s.offices[id], {holder, outsider: null, since: Math.floor(s.time), until: Math.floor(s.time) + offices[id].term, next: null, applicants: []});

test('fresh: all three seats vacant with first appointments at 12:00 on days 3, 4 and 5; nextAppointment keeps lead', () => {
  const s = fresh();
  for (const [id, r] of Object.entries(s.offices)) {
    assert.deepEqual(r, {holder: null, outsider: null, since: null, until: null, next: appoint.first[id], applicants: [], used: null, last: null});
  }
  assert.deepEqual(s.edicts, []);
  assert.equal(nextAppointment(795), 795 + 360);            // 180초 넘게 지난 첫 12:00
  assert.equal(nextAppointment(600), 795);
  assert.equal(nextAppointment(616), 1155);
  const v = officesView(s);
  assert.deepEqual(v.map(o => [o.id, o.holder, o.next, o.applicants.length, o.usedToday]), [['haengsu', null, 795, 0, false], ['pyeongsi', null, 1155, 0, false], ['jwasu', null, 1515, 0, false]]);
  assert.deepEqual(v.map(o => [o.powerName, o.rankName, o.letters]), [['금난전', '첩지', 0], ['물가 고시', '향품', 4], ['장세 감면', '첩지', 0]]);
});

test('apply: refusal order rank → letters → office → same family → sponsor; sponsor is the warmest neighbor, ties by order', () => {
  const s = fresh();
  stand(s, 'master', 'market');
  assert.equal(opt(s, 'master', 'apply').detail, '첩지 이상만 지원할 수 있습니다.');
  s.families.player.rank = 1;
  assert.equal(opt(s, 'master', 'apply').detail, '천거해 줄 사람이 없습니다(이웃 호감 20 이상).');
  assert.equal(command(s, 'master', 'apply', {office: 'haengsu'}).ok, false);
  like(s, 'player', 25, ['nb-1', 'nb-3']);
  like(s, 'player', 19, ['nb-0']);
  assert.equal(sponsorOf(s, 'hanseong', 'player').id, 'nb-1');   // 동점은 이웃 순서
  like(s, 'player', 40, ['nb-2']);
  assert.equal(sponsorOf(s, 'hanseong', 'player').id, 'nb-2');
  const o = opt(s, 'master', 'apply', {office: 'haengsu'});
  assert.ok(o.enabled);
  assert.equal(o.label, '시전 행수 지원');
  assert.equal(o.detail, '천거 막돌 · 낙점 3일째 12:00');
  ok(s, 'master', 'apply', {office: 'haengsu'});
  assert.equal(lastLog(s), '윤서진이 시전 행수에 지원했다. 천거: 막돌.');
  assert.deepEqual(s.offices.haengsu.applicants, [{person: 'master', sponsor: 'nb-2'}]);
  const kid = addKin(s, 'kin-9', {name: '윤하늘'});
  stand(s, kid.id, 'market');
  assert.equal(opt(s, kid.id, 'apply').detail, '윤서진이 이미 지원했습니다.');
  // 평시서(관아): 향품 미만 → 신분, 향품이면 학식
  stand(s, 'master', 'gwana');
  assert.equal(opt(s, 'master', 'apply', {office: 'pyeongsi'}).detail, '향품 이상만 지원할 수 있습니다.');
  s.families.player.rank = 2;
  assert.equal(opt(s, 'master', 'apply', {office: 'pyeongsi'}).detail, '학식 4 이상이어야 합니다.');
  person(s, 'master').abilities.letters = 4;
  seat(s, 'haengsu', 'master');
  assert.equal(opt(s, 'master', 'apply', {office: 'pyeongsi'}).detail, '이미 관직에 있습니다.');
  // 다른 장소에는 지원 선택지가 없다
  stand(s, 'master', 'home');
  assert.equal(opt(s, 'master', 'apply'), undefined);
});

test('score: base 3 + trunc(opinion sum / 10) + 2(letters − 3) + fame over neighbors, other office holders and other heads; yes/no at ±10', () => {
  const s = ready(fresh(), {fame: 2});
  like(s, 'player', 25, ['nb-0', 'nb-1']);
  like(s, 'player', -12, ['nb-2']);
  like(s, 'player', 0, ['nb-3']);
  (s.opinions.rival ??= {}).player = 14;       // 박 가주
  (s.opinions.choe ??= {}).player = -5;        // 최 가주
  (s.opinions.porter ??= {}).player = 50;      // 같은 가문 사람은 세지 않는다(addOpinion도 막지만 발언자에서 빠진다)
  person(s, 'master').abilities.letters = 5;
  // 기본 3, 합 = 25 + 25 − 12 + 0 + 14 − 5 = 47 → 4, 발언 몫 상한 3(7-3), 학식 +4, 명성 +2
  assert.deepEqual(scoreOf(s, 'haengsu', person(s, 'master')), {score: 12, yes: 3, no: 1});
  // 다른 관직 재직자(박 가문 일꾼)도 발언한다
  seat(s, 'pyeongsi', 'rivalCrafter');
  (s.opinions.rivalCrafter ??= {}).player = 30;
  assert.deepEqual(scoreOf(s, 'haengsu', person(s, 'master')), {score: 12, yes: 4, no: 1});   // 합 77 → 7이지만 상한 3
  (s.opinions.rivalCrafter ??= {}).player = -50;      // 합 −3 → 0: 상한 아래에선 그대로 센다
  assert.deepEqual(scoreOf(s, 'haengsu', person(s, 'master')), {score: 9, yes: 3, no: 2});
});

test('appointment: absent applicants drop out with a line, outsiders fill the shortlist, the draw is one-off and leaves s.rng alone', () => {
  const s = ready();
  ok(s, 'master', 'apply', {office: 'haengsu'});
  stand(s, 'master', 'home');
  until(s, 795);
  const r = s.offices.haengsu;
  assert.ok(logs(s).includes('윤서진이 낙점 자리에 없어 후보에서 빠졌다.'));
  assert.deepEqual(r.last.list.map(e => [e.person, e.name, e.score]), [[null, '한 진사', 3], [null, '이 생원', 3], [null, '정 첨지', 3]]);
  assert.equal(r.holder, null);
  assert.equal(r.outsider, r.last.list[r.last.chosen].name);
  assert.equal(r.since, 795);
  assert.equal(r.until, 795 + 720);
  assert.equal(s.counters.appointments, 1);
  assert.ok(logs(s).some(t => t.startsWith('시전 행수에 ' + r.outsider) && t.endsWith(' 낙점되었다.')));
  // officeTick만 돌려 s.rng 불변·결정성 확인
  const a = ready(), b = loadGame(JSON.stringify(a));
  ok(a, 'master', 'apply', {office: 'haengsu'});
  ok(b, 'master', 'apply', {office: 'haengsu'});
  for (const x of [a, b]) { x.time = 795; officeTick(x); }
  assert.equal(a.rng, b.rng);
  assert.equal(a.rng, fresh().rng);
  assert.deepEqual(a.offices, b.offices);
  assert.deepEqual(a.offices.haengsu.last.list.map(e => e.name), ['윤서진', '한 진사', '이 생원']);
});

test('appointment: a present favourite wins, gets the rumor and the term; expiry gives fame +3 and a next date', () => {
  const s = ready(fresh(), {fame: 1000});
  ok(s, 'master', 'apply', {office: 'haengsu'});
  until(s, 795);
  const r = s.offices.haengsu;
  assert.equal(r.holder, 'master');
  assert.equal(r.last.list[r.last.chosen].person, 'master');
  assert.ok(logs(s).includes('윤서진이 시전 행수에 낙점되었다. 임명: 시전 도중.'));
  assert.ok(s.rumors.some(x => x.kind === 'appointed' && x.actor === 'player' && x.place === 'market'));
  assert.deepEqual(officesView(s)[0].holder, {id: 'master', name: '윤서진', family: 'player'});
  until(s, r.until);
  assert.equal(r.holder, null);
  assert.equal(s.families.player.fame, 1003);
  assert.ok(logs(s).includes('윤서진이 시전 행수 임기를 마쳤다.'));
  assert.ok(r.next > s.time && r.next === nextAppointment(1515));
  assert.ok(loadGame(JSON.stringify(s)));
});

test('death vacates the seat without fame and clears applications; resign is instant anywhere', () => {
  const s = ready();
  const kid = addKin(s, 'kin-9', {name: '윤하늘'}, {born: 1540, lifespan: 40});
  seat(s, 'haengsu', kid.id);
  s.offices.pyeongsi.applicants.push({person: 'master', sponsor: 'nb-0'});
  lifeDay(s);
  assert.equal(person(s, kid.id), undefined);
  assert.equal(s.offices.haengsu.holder, null);
  assert.equal(s.offices.haengsu.next, nextAppointment(s.time));
  assert.equal(s.families.player.fame, 0);
  // 지원자 사망
  const t = ready();
  const k2 = addKin(t, 'kin-8', {name: '윤바다'}, {born: 1540, lifespan: 40});
  t.offices.haengsu.applicants.push({person: k2.id, sponsor: 'nb-0'});
  lifeDay(t);
  assert.deepEqual(t.offices.haengsu.applicants, []);
  // 사직
  const u = ready();
  seat(u, 'haengsu', 'master');
  stand(u, 'master', 'home');
  const o = opt(u, 'master', 'resign');
  assert.deepEqual([o.label, o.enabled], ['행수 사직', true]);
  ok(u, 'master', 'resign', {office: 'haengsu'});
  assert.equal(lastLog(u), '윤서진이 시전 행수에서 물러났다.');
  assert.equal(u.offices.haengsu.holder, null);
  assert.equal(u.families.player.fame, 0);
  assert.equal(opt(u, 'master', 'resign'), undefined);
  assert.equal(command(u, 'master', 'resign', {office: 'haengsu'}).message, '관직에 있지 않습니다.');
});

test('an office holder cannot be seated out nor marry into another family', () => {
  const s = ready();
  const kid = addKin(s, 'kin-9', {name: '윤하늘'});
  seat(s, 'haengsu', kid.id);
  const o = opt(s, 'master', 'seatOut', {person: kid.id});
  assert.deepEqual([o.enabled, o.detail], [false, '관직에 있는 사람은 뺄 수 없습니다.']);
  seat(s, 'haengsu', 'rivalCrafter');
  person(s, 'rivalCrafter').kin = {born: 1580, sex: 'f', lifespan: 60, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: 'in'};
  assert.equal(personWeddingBlock(s, person(s, 'master'), person(s, 'rivalCrafter')), '관직을 내려놓아야 합니다.');
});

// 완료 기준 대본: 행수 낙점 → 금난전 → 박 가문 손 판매 꺼짐·위임 판매 안 됨·수레 판매 안 됨·판매 칸은 됨 → 새 날 풀림 → 하루 한 번 → 사직 뒤 선택지 없음·command 거부.
// 중간에 저장·불러오기한 쪽도 같은 결과여야 한다.
function script(s, {reload}) {
  const step = reload ? (x => loadGame(JSON.stringify(x))) : (x => x);
  ok(s, 'master', 'apply', {office: 'haengsu'});
  s = step(s);
  until(s, 795);
  assert.equal(s.offices.haengsu.holder, 'master');
  s = step(s);
  const ban = opt(s, 'master', 'ban', {item: 'paper'});
  assert.deepEqual([ban.label, ban.enabled, ban.detail], ['한지 금난전', true, '오늘 종로 시전에서 다른 가문의 한지 판매를 막습니다.']);
  ok(s, 'master', 'ban', {item: 'paper'});
  const {day} = clock(s);
  assert.deepEqual(s.edicts, [{kind: 'ban', office: 'haengsu', family: 'player', market: 'market', item: 'paper', day}]);
  assert.equal(lastLog(s), '시전 행수 윤서진이 오늘 종로 시전의 한지 난전을 금했다.');
  assert.ok(s.rumors.some(x => x.kind === 'ban' && x.actor === 'player'));
  assert.deepEqual(edictsAt(s, 'market'), [{item: 'paper', kind: 'ban', family: 'player'}]);
  s = step(s);
  // 하루 한 번
  assert.equal(opt(s, 'master', 'ban', {item: 'cloth'}).enabled, false);
  assert.equal(command(s, 'master', 'ban', {item: 'cloth'}).message, '오늘은 이미 금난전을 했습니다.');
  // 박 가문: 손 판매 꺼짐, sell 단계는 팔지 않음
  const rival = person(s, 'rival');
  stand(s, 'rival', 'market');
  s.ledger.produce(carryAddress(rival, 'paper'), 3);
  const hand = actions.sell.option(s, rival).find(o => o.target.item === 'paper');
  assert.deepEqual([hand.enabled, hand.detail], [false, '금난전: 오늘 종로 시전에서 한지를 팔 수 없습니다.']);
  const purse = s.families.rival.purse, market = stockOf(s, 'market', 'paper');
  startAction(s, rival, 'sell', {item: 'paper'});
  assert.equal(carried(s, rival).paper, 3);
  assert.equal(s.families.rival.purse, purse);
  assert.equal(stockOf(s, 'market', 'paper'), market);
  // 위임 매대 판매: 관리인이 시키지 않고, 직접 시켜도 팔지 않는다
  const hauler = person(s, 'rivalHauler'), stall = address('rival', 'market', 'stall', 'paper');
  stand(s, 'rivalHauler', 'market');
  s.ledger.produce(stall, 4);
  runMandates(s);
  assert.notEqual(hauler.plans[0]?.action, 'sell');
  hauler.plans = [];
  startAction(s, hauler, 'stallSell', {shop: 'rival', mandate: 'rival'});
  assert.equal(s.ledger.get(stall), 4);
  assert.equal(s.families.rival.purse, purse);
  // 수레: 금한 시장으로는 운행을 시작하지 않는다(AI가 이미 세운 수레꾼을 쓴다)
  hauler.plans = [];
  const route = s.routes['route-2'];
  const carter = person(s, route.driver);
  assert.ok(carter, 'AI hired a carter by now');
  carter.plans = [];
  assert.ok(changeRoute(s, 'route-2', 'goods', {from: 'yangju', to: 'market', item: 'paper', qty: 2}, 'rival').ok);
  route.enabled = true;
  s.ledger.produce(carryAddress(carter, 'paper'), 2);
  runRoutes(s);
  assert.equal(carter.plans.length, 0);
  // 그래도 운행하면 팔지 않고 짐이 남는다
  startAction(s, carter, 'tradeRun', {route: 'route-2'});
  for (let i = 0; i < 2000 && carter.plans.length; i++) tick(s, 0.25);
  assert.equal(carter.plans.length, 0);
  assert.equal(carried(s, carter).paper, 2);
  assert.equal(route.income, 0);
  s.routes['route-2'].enabled = false;
  // 판매 칸(손님 직판)은 막지 않는다
  setCounterOpen(s, 'rival', true);
  s.ledger.produce(counterAddress(s, 'rival', 'paper'), 6);
  const served = s.buildings.rival.counter.served;
  for (let t = 0; t < 120; t += 0.5) { const old = s.time; s.time += 0.5; counterTurn(s, old); }
  assert.ok(s.buildings.rival.counter.served > served);
  // 금한 가문 자신은 팔 수 있다
  s.ledger.produce(carryAddress(person(s, 'master'), 'paper'), 1);
  assert.equal(opt(s, 'master', 'sell', {item: 'paper'}).enabled, true);
  // 새 날: 풀림, 다시 쓸 수 있음
  const nextDay = (day) * 360 - 105 + 1;   // 다음 날 07:00 직후
  until(s, nextDay);
  assert.deepEqual(s.edicts, []);
  assert.equal(actions.sell.option(s, person(s, 'rival')).find(o => o.target.item === 'paper')?.detail.startsWith('금난전'), false);
  stand(s, 'master', 'market');
  assert.equal(opt(s, 'master', 'ban', {item: 'paper'}).enabled, true);
  // 사직 뒤 선택지 없음·command 거부
  ok(s, 'master', 'resign', {office: 'haengsu'});
  assert.equal(opt(s, 'master', 'ban'), undefined);
  assert.equal(command(s, 'master', 'ban', {item: 'paper'}).message, '관직에 있지 않습니다.');
  return s;
}
test('completion script: appointed headman bans paper for one day, every rival selling path but the counter stops, then resign', () => {
  const a = script(ready(fresh(), {fame: 1000}), {reload: false});
  const b = script(ready(fresh(), {fame: 1000}), {reload: true});
  assert.equal(JSON.stringify(a.offices), JSON.stringify(b.offices));
  assert.equal(a.families.rival.purse, b.families.rival.purse);
  assert.ok(loadGame(JSON.stringify(a)));
});

test('fixPrice: the market pays base for that item all day, ask = base + spread, gone the next day; only at the office', () => {
  const s = fresh();
  s.families.player.rank = 2;
  seat(s, 'pyeongsi', 'master');
  stand(s, 'master', 'market');
  assert.equal(opt(s, 'master', 'fixPrice'), undefined);
  assert.equal(command(s, 'master', 'fixPrice', {market: 'yangju', item: 'rice'}).message, '한성 관아에 서 있어야 합니다.');
  stand(s, 'master', 'gwana');
  s.ledger.produce(address('market', 'yangju', 'seller', 'rice'), 40);
  const rule = markets.yangju.rice, before = bid(s, 'yangju', 'rice');
  assert.notEqual(before, rule.base);
  const o = opt(s, 'master', 'fixPrice', {market: 'yangju', item: 'rice'});
  assert.deepEqual([o.label, o.enabled], ['양주 장터 쌀 고시', true]);
  ok(s, 'master', 'fixPrice', {market: 'yangju', item: 'rice'});
  assert.equal(lastLog(s), '평시서 관원 윤서진이 오늘 양주 장터 쌀값을 고시했다.');
  assert.equal(bid(s, 'yangju', 'rice'), rule.base);
  assert.equal(bid(s, 'yangju', 'rice', 999), rule.base);
  assert.equal(ask(s, 'yangju', 'rice'), rule.base + rule.spread);
  assert.notEqual(bid(s, 'market', 'rice', 999), markets.market.rice.base);   // 다른 시장은 그대로
  assert.equal(s.rumors.length, 0);
  assert.equal(opt(s, 'master', 'fixPrice', {market: 'market', item: 'paper'}).enabled, false);
  until(s, 360 - 105 + 1);
  assert.deepEqual(s.edicts, []);
  assert.notEqual(bid(s, 'yangju', 'rice', 999), rule.base);
});
