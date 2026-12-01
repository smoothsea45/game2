// 7-2 사건: 결정적 뽑기(s.rng 불변) · 615초 전 무사건 · 효과(흉년·풍년·사신·장마·역병·화재) · 끝나면 정확히 원상 · 저장 왕복·검사 · eventsView · 좌수 장세 감면.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, tick} from '../simulation.mjs';
import {eventsView} from '../simulation.mjs';
import {events, eventRules} from '../data/events.mjs';
import {markets} from '../data/markets.mjs';
import {towns} from '../data/towns.mjs';
import {bid, dailyDemand, demandDue, marketTurn, stockOf} from '../engine/market.mjs';
import {eventTick, paceScale} from '../engine/events.mjs';
import {address} from '../engine/ledger.mjs';
import {townOfPerson} from '../engine/relations.mjs';
import {goTo, person} from './support/operating.mjs';
import {conservedTick} from './support/conserved.mjs';

const DAY = 360, startOf = day => DAY * (day - 1) - 105;
// 사건 상태를 직접 넣는다(그 뒤로 새 사건이 안 뽑히게 last를 크게).
const inject = (s, key, town = null, from = s.time) => {
  s.incidents.active.push({key, town, from, until: from + events[key].days * DAY});
  s.incidents.last = 1e6;
};

test('같은 시나리오는 같은 사건을 뽑고 s.rng는 그대로다', () => {
  const run = () => { const s = fresh(); for (let i = 0; i < 12 * DAY; i++) tick(s, 1); return s; };
  const a = run(), b = run();
  assert.deepEqual(a.incidents, b.incidents);
  assert.deepEqual(a.counters, b.counters);
  assert.ok(a.counters.incidents > 0, '12일 동안 사건이 한 번은 난다');
  // eventTick만 날마다 불러 s.rng가 변하지 않는지 본다
  const s = fresh(), rng = s.rng;
  for (let day = 3; day <= 60; day++) { s.time = startOf(day); eventTick(s, s.time - 1 / 64, true); }
  assert.equal(s.rng, rng);
  assert.ok(s.counters.incidents > 5);
});

test('3일째(615초) 전에는 사건이 없다', () => {
  const s = fresh();
  for (let i = 0; i < 614; i++) tick(s, 1);
  assert.equal(s.counters.incidents, 0);
  assert.deepEqual(s.incidents, {active: [], last: 0, history: []});
});

test('흉년: 쌀 값 +2·입고 절반 / 풍년: 쌀 값 −1·입고 1.5배', () => {
  const s = fresh();
  const b0 = bid(s, 'market', 'rice'), rule = markets.market.rice;
  s.ledger.consume(address('market', 'market', 'seller', 'rice'), stockOf(s, 'market', 'rice'));
  const restock = () => { const before = stockOf(s, 'market', 'rice'); marketTurn(s, s.time, true); const got = stockOf(s, 'market', 'rice') - before; s.ledger.consume(address('market', 'market', 'seller', 'rice'), got); return got; };
  assert.equal(restock(), rule.restockDaily);
  inject(s, 'famine');
  assert.equal(bid(s, 'market', 'rice'), b0 + 2);
  assert.equal(restock(), Math.floor(rule.restockDaily * 0.5));
  s.incidents.active = [];
  inject(s, 'harvest');
  assert.equal(bid(s, 'market', 'rice'), b0 - 1);
  assert.equal(restock(), Math.floor(rule.restockDaily * 1.5));
  assert.equal(bid(s, 'yangju', 'rice'), bid(s, 'yangju', 'rice'));   // 모든 고을
});

test('사신 행차: 한성 문양지 수요 2배, 양주는 그대로', () => {
  const s = fresh();
  const h0 = dailyDemand('market', 'patternPaper', s), y0 = dailyDemand('yangju', 'paper', s);
  inject(s, 'envoy', 'hanseong');
  assert.equal(dailyDemand('market', 'patternPaper', s), h0 * 2);
  assert.equal(dailyDemand('yangju', 'paper', s), y0);
  assert.equal(dailyDemand('market', 'patternPaper'), h0);   // s 없으면 원본
});

test('역병: 그 고을 사람 체력 4초마다 −2, 최저 1, 다른 고을은 무사', () => {
  const s = fresh();
  const inHan = s.people.filter(p => townOfPerson(p) === 'hanseong'), inYang = s.people.filter(p => townOfPerson(p) === 'yangju');
  assert.ok(inHan.length > 0);
  // 한 사람을 양주로 옮겨 놓는다
  const mover = inHan[0]; mover.at = 'yangju'; inYang.push(mover); inHan.shift();
  assert.equal(townOfPerson(mover), 'yangju');
  inject(s, 'plague', 'hanseong');
  s.time = 4;
  for (const p of s.people) p.health = 50;
  inHan[1].health = 1.5;
  eventTick(s, 3.9, false);
  for (const p of inHan) assert.equal(p.health, p === inHan[1] ? 1 : 48);
  assert.equal(mover.health, 50);
  eventTick(s, 4.1, false);   // 같은 4초 구간 안: 변화 없음
  assert.equal(inHan[0].health, 48);
  assert.equal(dailyDemand('market', 'decoction', s), dailyDemand('market', 'decoction') * 3);
});

test('장마: 걸음 0.7배', () => {
  const moved = rain => {
    const s = fresh();
    if (rain) inject(s, 'monsoon');
    assert.equal(paceScale(s), rain ? 0.7 : 1);
    const p = person(s, 'master'), x0 = p.x, z0 = p.z;
    assert.ok(command(s, 'master', 'move', 'market').ok);
    for (let i = 0; i < 40; i++) tick(s, 0.05);
    return Math.hypot(p.x - x0, p.z - z0);
  };
  assert.ok(Math.abs(moved(true) / moved(false) - 0.7) < 0.02);
});

test('사건이 끝나면 값·수요·속도가 사건 전과 정확히 같다', () => {
  const s = fresh();
  const snap = () => ({bid: Object.keys(markets).flatMap(m => Object.keys(markets[m]).map(i => bid(s, m, i))),
    need: Object.keys(markets).flatMap(m => Object.keys(markets[m]).map(i => dailyDemand(m, i, s))),
    due: demandDue('market', 'rice', 10, 0, 100, s), pace: paceScale(s)});
  const before = snap();
  for (const key of ['famine', 'harvest', 'plague', 'envoy', 'monsoon']) {
    s.incidents.active = [];
    inject(s, key, events[key].town === true ? 'yangju' : events[key].town ?? null, 0);
    s.time = events[key].days * DAY - 1;
    assert.notDeepEqual(snap(), before, key);
    s.time = events[key].days * DAY;   // until
    assert.deepEqual(snap(), before, key + ' 끝(시각만 지나도 정확히 같다)');
    eventTick(s, s.time - 1 / 64, true);
    assert.equal(s.incidents.active.length, 0);
    assert.deepEqual(snap(), before, key + ' 해제');
    s.time = 0;
  }
});

// 화재만 나오게 가중치를 잠시 바꾼다.
function withFireOnly(fn) {
  const saved = Object.fromEntries(Object.entries(events).map(([k, e]) => [k, e.weight])), chance = eventRules.chance;
  for (const [k, e] of Object.entries(events)) e.weight = k === 'fire' ? [1, 1, 1, 1] : [0, 0, 0, 0];
  eventRules.chance = 1;
  try { return fn(); } finally { for (const [k, e] of Object.entries(events)) e.weight = saved[k]; eventRules.chance = chance; }
}
const drainShelves = s => { for (const [key, n] of [...s.ledger.rows]) if (key.includes(':shelf:')) s.ledger.consume(key, n); };

test('화재: 선반 절반(내림) 소실, 지킴 호위꾼이 있으면 1/4, burned = 장부 감소', () => {
  for (const guarded of [false, true]) {
    const s = fresh();
    drainShelves(s);
    s.ledger.produce(address('player', 'workshop', 'shelf', 'paper'), 11);
    s.ledger.produce(address('player', 'workshop', 'shelf', 'bark'), 7);
    if (guarded) {
      const g = structuredClone(person(s, 'porter'));
      Object.assign(g, {id: 'guard-1', job: {as: 'guard', place: 'workshop'}, health: 100});
      s.people.push(g);
    }
    const total = s.ledger.totals();
    s.time = startOf(5);
    withFireOnly(() => eventTick(s, s.time - 1 / 64, true));
    const share = guarded ? 0.25 : 0.5;
    assert.equal(s.ledger.get(address('player', 'workshop', 'shelf', 'paper')), 11 - Math.floor(11 * share));
    assert.equal(s.ledger.get(address('player', 'workshop', 'shelf', 'bark')), 7 - Math.floor(7 * share));
    assert.equal(s.counters.burned, Math.floor(11 * share) + Math.floor(7 * share));
    const after = s.ledger.totals();
    assert.equal(Object.keys(total).reduce((a, k) => a + total[k] - (after[k] ?? 0), 0), s.counters.burned);
    assert.equal(s.counters.incidents, 1);
    assert.deepEqual(s.incidents.history, [{key: 'fire', day: 5}]);
    assert.equal(s.incidents.active.length, 0);
    assert.equal(s.incidents.last, 5);
  }
  // 선반이 모두 비면 불만 나고 소실 없음
  const s = fresh(); drainShelves(s); s.time = startOf(5);
  withFireOnly(() => eventTick(s, s.time - 1 / 64, true));
  assert.equal(s.counters.burned, 0);
  assert.equal(s.counters.incidents, 1);
});

test('총량 검사 도구가 화재 소실을 소비로 센다', () => {
  const s = fresh();
  s.time = startOf(5) - 1 / 64;
  s.incidents.last = 0;
  withFireOnly(() => conservedTick(s, 1 / 64));
  assert.equal(s.counters.incidents, 1);
});

// 사건 시각이 맞는 3일째 첫 순간(저장 검사는 시각과 다른 상태의 짝도 본다)
const atDay3 = () => { const s = fresh(); for (let i = 0; i < 615; i++) tick(s, 1); return s; };

test('저장 왕복: 활성 사건 상태가 그대로 이어진다', () => {
  const s = atDay3();
  inject(s, 'plague', 'hanseong', startOf(3));
  s.incidents.last = 4; s.incidents.history.push({key: 'plague', day: 3});
  const saved = JSON.stringify(s), a = loadGame(saved);
  assert.ok(a, '저장 허용');
  assert.equal(JSON.stringify(a), saved);
  for (let i = 0; i < 20; i++) { tick(s, 1); tick(a, 1); }
  assert.equal(JSON.stringify(a), JSON.stringify(s));
});

test('저장 검사: 잘못된 사건 상태는 거부한다', () => {
  const base = atDay3();
  inject(base, 'plague', 'hanseong', startOf(3));
  base.incidents.last = 4;
  assert.ok(loadGame(JSON.stringify(base)));
  const bad = change => { const s = structuredClone(base); change(s); return loadGame(JSON.stringify(s)); };
  assert.equal(bad(s => { s.incidents.active[0].key = 'dragon'; }), null, '키 없음');
  assert.equal(bad(s => { s.incidents.active[0].key = 'fire'; }), null, '화재는 active에 안 든다');
  assert.equal(bad(s => { s.incidents.active[0].until += 1; }), null, 'until 틀림');
  assert.equal(bad(s => { s.incidents.active[0].town = null; }), null, '역병은 고을이 있다');
  assert.equal(bad(s => { s.incidents.active[0].town = 'nowhere'; }), null, '고을 없음');
  assert.equal(bad(s => { s.incidents.active[0] = {key: 'envoy', town: 'yangju', from: 615, until: 975}; }), null, '사신은 한성만');
  assert.equal(bad(s => { s.incidents.active[0] = {key: 'famine', town: 'hanseong', from: 615, until: 615 + 720}; }), null, '흉년은 모든 고을');
  assert.equal(bad(s => { s.incidents.active.push({...s.incidents.active[0]}); }), null, '둘 이상');
  assert.equal(bad(s => { s.incidents.history.push({key: 'dragon', day: 3}); }), null, 'history 키');
  assert.equal(bad(s => { s.incidents.history.push({key: 'fire', day: 0}); }), null, 'history 날');
  assert.equal(bad(s => { s.incidents.history = Array.from({length: 17}, () => ({key: 'fire', day: 3})); }), null, 'history 길이');
  assert.equal(bad(s => { s.incidents.last = 99; }), null, 'last가 너무 앞선 날');
});

test('eventsView 모양', () => {
  const s = fresh();
  assert.deepEqual(eventsView(s), {active: [], history: []});
  s.time = startOf(5) + 10;
  inject(s, 'plague', 'yangju', startOf(5));
  s.incidents.history.push({key: 'fire', day: 3}, {key: 'plague', day: 5});
  const v = eventsView(s);
  assert.equal(v.active.length, 1);
  assert.deepEqual(v.active[0], {key: 'plague', name: '역병', town: 'yangju', townName: towns.yangju.name, from: startOf(5), until: startOf(5) + 2 * DAY, daysLeft: 2, line: '체력이 조금씩 줄어듦 · 탕약·환약 수요 3배'});
  assert.deepEqual(v.history, [{key: 'plague', name: '역병', day: 5}, {key: 'fire', name: '화재', day: 3}]);
});

test('좌수 장세 감면: 그 시장·물품 값 +1(고시와 겹쳐도 +1)', () => {
  const s = fresh();
  const b0 = bid(s, 'yangju', 'paper'), other = bid(s, 'market', 'paper');
  s.edicts.push({kind: 'toll', office: 'jwasu', family: 'rival', market: 'yangju', item: 'paper', day: 1});
  assert.equal(bid(s, 'yangju', 'paper'), b0 + 1);
  assert.equal(bid(s, 'market', 'paper'), other);
  assert.equal(bid(s, 'yangju', 'paper', 0), markets.yangju.paper.base + 1);
  s.edicts.push({kind: 'fixPrice', office: 'panyun', family: 'rival', market: 'yangju', item: 'paper', day: 1});
  assert.equal(bid(s, 'yangju', 'paper'), markets.yangju.paper.base + 1);
});

test('화재 장소 기록: incidents.fire가 탄 건물, 저장 왕복, 필드 없는 저장도 읽힘', () => {
  const s = fresh();
  assert.equal(s.incidents.fire, null);
  drainShelves(s);
  s.ledger.produce(address('player', 'workshop', 'shelf', 'paper'), 11);
  s.time = startOf(5);
  withFireOnly(() => eventTick(s, s.time - 1 / 64, true));
  assert.deepEqual(s.incidents.fire, {place: 'workshop', time: s.time});
  const back = loadGame(JSON.stringify(s));
  assert.deepEqual(back.incidents.fire, s.incidents.fire);
  // 불탈 선반이 없으면(fireNone) 기록하지 않는다
  const t = fresh(); drainShelves(t); t.time = startOf(5);
  withFireOnly(() => eventTick(t, t.time - 1 / 64, true));
  assert.equal(t.incidents.fire, null);
  // 필드 없는 옛 저장 · 잘못된 값 · 없는 터
  const raw = JSON.parse(JSON.stringify(fresh())); delete raw.incidents.fire;
  assert.equal(loadGame(JSON.stringify(raw)).incidents.fire, null);
  raw.incidents.fire = {place: 'nowhere', time: 3};
  assert.equal(loadGame(JSON.stringify(raw)).incidents.fire, null);
  raw.incidents.fire = 'x';
  assert.equal(loadGame(JSON.stringify(raw)).incidents.fire, null);
});
