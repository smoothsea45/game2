// 4-1 호감: 범위·0 칸 삭제·자기 가문 무시·감쇠·평판 평균·판매 보정·구혼 보정·선물 하루 한 번·취향·본 사람·이웃.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, neighborsAt, options, relationsView, tick} from '../simulation.mjs';
import {addOpinion, decayDay, forgetHolder, opinionOf, presentGain, reputation, witnesses, neighborHere} from '../engine/relations.mjs';
import {applyCourt, courtPoints, lifeDay} from '../engine/kin.mjs';
import {kinds} from '../engine/steps.mjs';
import {address} from '../engine/ledger.mjs';
import {neighbors} from '../data/neighbors.mjs';
import {walkers} from '../data/walkers.mjs';
import {relations as rules} from '../data/relations.mjs';
import {nearMarket} from '../walkers.mjs';
import {places} from '../world.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, r.message); };
const hanseong = neighbors.filter(n => n.town === 'hanseong'), yangju = neighbors.filter(n => n.town === 'yangju');
const advance = (s, seconds) => { for (let t = 0; t < seconds - 1e-9; t += 0.5) tick(s, 0.5); };
function masterAtMarket() {
  const s = fresh();
  ok(s, 'master', 'move', 'market');
  for (let t = 0; t < 120 && person(s, 'master').at !== 'market'; t += 0.5) tick(s, 0.5);
  assert.equal(person(s, 'master').at, 'market');
  return s;
}
// 그 이웃이 장터 문 가까이 올 때까지 시간을 보낸다(가주는 시장에 서 있다).
function untilHere(s, id) {
  const n = neighbors.find(x => x.id === id);
  for (let t = 0; t < 300 && !neighborHere(s, n); t += 0.5) tick(s, 0.5);
  assert.ok(neighborHere(s, n), id + ' near the market');
}

// ---- 이웃·장소 데이터 ----------------------------------------------------------
test('neighbors: four per town, paired with the walker paths, unique names, both tastes', () => {
  assert.equal(hanseong.length, 4);
  assert.equal(yangju.length, 4);
  for (const n of neighbors) assert.ok(walkers[n.town][n.walker], n.id);
  for (const town of Object.keys(walkers)) assert.deepEqual(neighbors.filter(n => n.town === town).map(n => n.walker), walkers[town].map((_, i) => i));
  assert.equal(new Set(neighbors.map(n => n.id)).size, neighbors.length);
  assert.equal(new Set(neighbors.map(n => n.name)).size, neighbors.length);
  for (const town of ['hanseong', 'yangju']) assert.deepEqual([...new Set(neighbors.filter(n => n.town === town).map(n => n.taste))].sort(), ['gift', 'talk']);
});

test('every scenario place names its town', () => {
  const s = fresh();
  for (const id of Object.keys(places)) assert.ok(['hanseong', 'yangju'].includes(places[id].town), id);
  assert.equal(places.market.town, 'hanseong');
  assert.equal(places.yangju.town, 'yangju');
  assert.equal(places.tavern.town, 'yangju');
  assert.equal(s.opinions && Object.keys(s.opinions).length, 0);
});

test('nearMarket: pure, true only while the walker is within the radius of the market door', () => {
  assert.equal(nearMarket('hanseong', 0, 0), false);                  // 집 쪽 끝에서 쉬는 중
  assert.equal(nearMarket('hanseong', 0, 50), true);                  // 장터 쪽 끝에서 쉬는 중
  assert.equal(nearMarket('hanseong', 0, 50), nearMarket('hanseong', 0, 50));
  assert.equal(nearMarket('hanseong', 9, 50), false);                 // 없는 주민
  assert.equal(nearMarket('nowhere', 0, 50), false);
  const door = places.market;
  for (let t = 0; t < 400; t += 7) assert.equal(nearMarket('hanseong', 1, t), nearMarket('hanseong', 1, t));
  assert.ok(Math.hypot(16 - door.x, 3 - door.z) <= rules.witnessRadius);
});

// ---- addOpinion · decayDay ---------------------------------------------------------
test('addOpinion clamps to -100..100, deletes a zero cell and an empty holder row, ignores the holder\'s own family', () => {
  const s = fresh();
  assert.equal(opinionOf(s, 'nb-0', 'player'), 0);
  assert.equal(addOpinion(s, 'nb-0', 'player', 60), 60);
  assert.equal(addOpinion(s, 'nb-0', 'player', 60), 100);
  assert.equal(addOpinion(s, 'nb-0', 'player', -500), -100);
  assert.equal(addOpinion(s, 'nb-0', 'rival', 5), 5);
  assert.deepEqual(s.opinions['nb-0'], {player: -100, rival: 5});
  addOpinion(s, 'nb-0', 'player', 100);
  assert.deepEqual(s.opinions['nb-0'], {rival: 5});
  addOpinion(s, 'nb-0', 'rival', -5);
  assert.equal(Object.hasOwn(s.opinions, 'nb-0'), false);
  addOpinion(s, 'nb-0', 'player', 0);
  assert.deepEqual(s.opinions, {});
  assert.equal(addOpinion(s, 'master', 'player', 10), 0);              // 자기 가문은 칸이 없다
  assert.equal(addOpinion(s, 'rival', 'rival', 10), 0);
  assert.deepEqual(s.opinions, {});
  assert.equal(addOpinion(s, 'master', 'rival', 10), 10);
});

test('decayDay: |v| shrinks by max(1, trunc(|v|/10)) toward 0, and a cell that reaches 0 is deleted', () => {
  const s = fresh();
  for (const [v, want] of [[100, 90], [-100, -90], [37, 34], [-37, -34], [10, 9], [9, 8], [1, 0], [-1, 0], [19, 18], [20, 18]]) {
    addOpinion(s, 'nb-1', 'player', v - opinionOf(s, 'nb-1', 'player'));
    decayDay(s);
    assert.equal(opinionOf(s, 'nb-1', 'player'), want, v + ' -> ' + want);
    addOpinion(s, 'nb-1', 'player', -opinionOf(s, 'nb-1', 'player'));
  }
  addOpinion(s, 'nb-2', 'player', 1);
  addOpinion(s, 'nb-2', 'rival', -30);
  decayDay(s);
  assert.deepEqual(s.opinions, {'nb-2': {rival: -27}});
});

test('decay runs once per new day in tick, after the life day', () => {
  const s = fresh();
  addOpinion(s, 'nb-0', 'player', 50);
  const day = Math.floor((7 * 60 + Math.floor(s.time * 4)) / 1440);
  while (Math.floor((7 * 60 + Math.floor(s.time * 4)) / 1440) === day) tick(s, 1);
  assert.equal(opinionOf(s, 'nb-0', 'player'), 45);
  advance(s, 100);
  assert.equal(opinionOf(s, 'nb-0', 'player'), 45);
});

// ---- 평판 -----------------------------------------------------------------------------
test('reputation: truncated mean of the town\'s four neighbors and its suitors, per family and per town', () => {
  const s = fresh();
  assert.equal(reputation(s, 'hanseong', 'player'), 0);
  const here = s.residents.filter(r => r.town === 'hanseong');
  assert.equal(here.length, 4);
  for (const n of hanseong) addOpinion(s, n.id, 'player', 10);       // 합 40
  addOpinion(s, here[0].id, 'player', 5);                            // 합 45 / 8 = 5.6 -> 5
  assert.equal(reputation(s, 'hanseong', 'player'), 5);
  assert.equal(reputation(s, 'yangju', 'player'), 0);
  assert.equal(reputation(s, 'hanseong', 'rival'), 0);
  for (const n of hanseong) addOpinion(s, n.id, 'rival', -3);
  assert.equal(reputation(s, 'hanseong', 'rival'), Math.trunc(-12 / 8));   // -12 / 8 = -1.5 -> -1
  assert.equal(reputation(s, 'hanseong', 'choe'), 0);
});

test('a sale gets + trunc(total x reputation / 1000) after the trade bonus; reputation 0 leaves it untouched; never below 0', () => {
  const sell = rep => {
    const s = fresh();
    for (const n of hanseong) addOpinion(s, n.id, 'player', rep);
    for (const r of s.residents.filter(r => r.town === 'hanseong')) addOpinion(s, r.id, 'player', rep);
    assert.equal(reputation(s, 'hanseong', 'player'), rep);
    const from = address('player', 'market', 'stall', 'paper');
    s.ledger.produce(from, 5);
    const plan = {vars: {}};
    kinds.sell.run(s, person(s, 'master'), {kind: 'sell', market: 'market', item: 'paper', from, all: true, family: 'player', text: '팔았다'}, plan);
    return plan.vars.total;
  };
  const base = sell(0);
  assert.ok(base > 0);
  assert.equal(sell(100), base + Math.trunc(base * 100 / 1000));
  assert.equal(sell(-100), base + Math.trunc(base * -100 / 1000));
  assert.equal(sell(7), base + Math.trunc(base * 7 / 1000));
  assert.ok(sell(100) > base && sell(-100) < base);
  // 다른 고을 평판은 영향이 없다
  const s = fresh();
  for (const n of yangju) addOpinion(s, n.id, 'player', 100);
  const from = address('player', 'market', 'stall', 'paper');
  s.ledger.produce(from, 5);
  const plan = {vars: {}};
  kinds.sell.run(s, person(s, 'master'), {kind: 'sell', market: 'market', item: 'paper', from, all: true, family: 'player', text: '팔았다'}, plan);
  assert.equal(plan.vars.total, base);
});

// ---- 구혼 보정 -----------------------------------------------------------------------
test('courtship: candidate opinion adds trunc(opinion / 10) to the gain (min 1); a courtship gift raises opinion by 4', () => {
  const s = fresh();
  const master = person(s, 'master'), r = s.residents.find(x => x.town === 'hanseong' && x.sex === 'f');
  const plain = courtPoints(master, r, 'talk', s);
  assert.equal(courtPoints(master, r, 'talk'), plain);
  addOpinion(s, r.id, 'player', 35);
  assert.equal(courtPoints(master, r, 'talk', s), plain + 3);
  addOpinion(s, r.id, 'player', -30);                                // 5 -> 0
  assert.equal(courtPoints(master, r, 'talk', s), plain);
  addOpinion(s, r.id, 'player', -95);                                // -90
  assert.equal(courtPoints(master, r, 'talk', s), Math.max(1, plain - 9));
  addOpinion(s, r.id, 'player', 0);
  const q = fresh(), rq = q.residents.find(x => x.town === 'hanseong' && x.sex === 'f'), mq = person(q, 'master');
  applyCourt(q, mq, {resident: rq.id, how: 'talk'});
  assert.equal(opinionOf(q, rq.id, 'player'), 0);                    // 덕담은 호감을 올리지 않는다
  applyCourt(q, mq, {resident: rq.id, how: 'gift'});
  assert.equal(opinionOf(q, rq.id, 'player'), rules.courtGift);
});

// ---- 선물 -------------------------------------------------------------------------------
test('presentGain: 8 + 2(insight - 3), doubled for a gift-loving neighbor, at least 1; charm no longer counts', () => {
  assert.equal(presentGain({abilities: {insight: 3}}, 'talk'), 8);
  assert.equal(presentGain({abilities: {insight: 4}}, null), 10);
  assert.equal(presentGain({abilities: {insight: 4}}, 'gift'), 20);
  assert.equal(presentGain({abilities: {insight: 1}}, null), 4);
  assert.equal(presentGain({abilities: {insight: 5}}, 'gift'), 24);
  assert.equal(presentGain({abilities: {insight: 10}}, null), 22);
  assert.equal(presentGain({abilities: {charm: 10}}, null), 8);
  assert.equal(presentGain({}, 'gift'), 16);
});

test('present: 10 seconds, grain 3 from the family purse, opinion + gain, taste doubles, once per holder per family per day', () => {
  const s = masterAtMarket();
  const gifty = neighbors.find(n => n.town === 'hanseong' && n.taste === 'gift'), talky = neighbors.find(n => n.town === 'hanseong' && n.taste === 'talk');
  s.families.player.purse = 30;
  untilHere(s, gifty.id);
  assert.ok(options(s, 'master').some(o => o.id === 'present' && o.target.holder === gifty.id));
  const purse = s.families.player.purse;
  ok(s, 'master', 'present', {holder: gifty.id});
  assert.equal(s.families.player.purse, purse - 3);
  advance(s, 9);
  assert.equal(opinionOf(s, gifty.id, 'player'), 0);
  advance(s, 1.5);
  assert.equal(opinionOf(s, gifty.id, 'player'), 16);                // (8 + 2 x (3 - 3)) x 2
  assert.equal(person(s, 'master').growth.xp, 7);                    // 선물 한 번 경험치 +1(시작 6)
  assert.equal(s.gifted[gifty.id].player, 1);
  const again = options(s, 'master').find(o => o.id === 'present' && o.target.holder === gifty.id);
  if (again) {                                                       // 아직 장터 문 가까이 있으면 보이되 막혀 있다
    assert.equal(again.enabled, false);
    assert.equal(command(s, 'master', 'present', {holder: gifty.id}).ok, false);
  }
  // 취향이 대화인 이웃은 두 배가 아니다
  untilHere(s, talky.id);
  ok(s, 'master', 'present', {holder: talky.id});
  advance(s, 11);
  assert.equal(opinionOf(s, talky.id, 'player'), 8);
  assert.equal(s.families.player.purse, purse - 6);
  // 다음 날은 다시 할 수 있다
  s.time += 360; tick(s, 0.5);
  assert.ok(s.time > 0);
  untilHere(s, gifty.id);
  const next = options(s, 'master').find(o => o.id === 'present' && o.target.holder === gifty.id);
  assert.ok(next?.enabled);
});

test('present: nothing to give with an empty purse; a far neighbor is not a target; another family\'s person at the same place is', () => {
  const s = masterAtMarket();
  s.families.player.purse = 2;
  untilHere(s, 'nb-0');
  const poor = options(s, 'master').find(o => o.id === 'present' && o.target.holder === 'nb-0');
  assert.equal(poor.enabled, false);
  assert.equal(command(s, 'master', 'present', {holder: 'nb-0'}).ok, false);
  s.families.player.purse = 20;
  const far = neighbors.filter(n => n.town === 'hanseong' && !neighborHere(s, n)).map(n => n.id);
  for (const id of far) assert.equal(options(s, 'master').some(o => o.id === 'present' && o.target.holder === id), false, id);
  assert.equal(options(s, 'master').some(o => o.id === 'present' && o.target.holder.startsWith('nb-') && yangju.some(n => n.id === o.target.holder)), false);
  const rival = person(s, 'rival');
  Object.assign(rival, {at: 'market', path: [], target: null});
  assert.ok(options(s, 'master').some(o => o.id === 'present' && o.target.holder === 'rival' && o.enabled));
  rival.at = 'rival';
  assert.equal(options(s, 'master').some(o => o.id === 'present' && o.target.holder === 'rival'), false);
});

test('present: only the head and adult family may give; candidates are never present targets', () => {
  const s = masterAtMarket();
  assert.deepEqual(options(s, 'apprentice').filter(o => o.id === 'present'), []);
  for (const r of s.residents) assert.equal(options(s, 'master').some(o => o.id === 'present' && o.target.holder === r.id), false);
});

// ---- 본 사람 --------------------------------------------------------------------------
test('witnesses: people standing at the place; at a market also the town\'s suitors and the neighbors near the gate', () => {
  const s = masterAtMarket();
  const near = neighbors.filter(n => n.town === 'hanseong' && neighborHere(s, n)).map(n => n.id);
  const list = witnesses(s, 'market');
  assert.ok(list.includes('master'));
  for (const r of s.residents) assert.equal(list.includes(r.id), r.town === 'hanseong', r.id);
  for (const n of neighbors) assert.equal(list.includes(n.id), near.includes(n.id), n.id);
  assert.equal(witnesses(s, 'market', ['master']).includes('master'), false);
  const home = witnesses(s, 'home');
  assert.equal(home.some(id => id.startsWith('res-') || id.startsWith('nb-')), false);
  assert.deepEqual(home.sort(), s.people.filter(p => p.at === 'home' && p.path.length === 0).map(p => p.id).sort());
  const walking = person(s, 'porter');
  walking.at = 'market'; walking.path = [{x: 0, z: 0}];
  assert.equal(witnesses(s, 'market').includes('porter'), false);
  assert.ok(witnesses(s, 'yangju').every(id => !id.startsWith('res-') || s.residents.find(r => r.id === id).town === 'yangju'));
});

test('witnesses is deterministic: the same time gives the same list', () => {
  const a = masterAtMarket(), b = masterAtMarket();
  assert.deepEqual(witnesses(a, 'market'), witnesses(b, 'market'));
});

// ---- holder 정리 ------------------------------------------------------------------------
test('a candidate who marries loses opinions and gifts', () => {
  const s = masterAtMarket();
  const r = s.residents.find(x => x.town === 'hanseong' && x.sex === 'f');
  addOpinion(s, r.id, 'player', 12); s.gifted[r.id] = {player: 1};
  r.court = {by: 'master', progress: 100, last: 'talk'};
  s.families.player.purse = 20;
  ok(s, 'master', 'wedding', {resident: r.id});
  assert.equal(Object.hasOwn(s.opinions, r.id) || Object.hasOwn(s.gifted, r.id), false);
});

test('a holder that dies or leaves as a candidate loses its opinions and gifts; others are kept', () => {
  const s = fresh();
  addOpinion(s, 'rival', 'player', 8); s.gifted.rival = {player: 1};
  addOpinion(s, 'nb-0', 'player', 8); s.gifted['nb-0'] = {player: 1};
  const old = s.residents.find(r => r.town === 'hanseong');
  addOpinion(s, old.id, 'player', 9); s.gifted[old.id] = {player: 1};
  old.born = s.year - 40;                                            // 떠날 나이, 구혼 중이 아님
  person(s, 'rival').kin.lifespan = 10;                              // 곧 죽는다
  lifeDay(s);
  assert.equal(s.people.some(p => p.id === 'rival'), false);
  assert.equal(Object.hasOwn(s.opinions, 'rival') || Object.hasOwn(s.gifted, 'rival'), false);
  assert.equal(Object.hasOwn(s.opinions, old.id) || Object.hasOwn(s.gifted, old.id), false);
  assert.ok(!s.residents.some(r => r.id === old.id));
  assert.deepEqual(s.opinions['nb-0'], {player: 8});
  assert.deepEqual(s.gifted['nb-0'], {player: 1});
  forgetHolder(s, 'nb-0');
  assert.equal(Object.hasOwn(s.opinions, 'nb-0'), false);
});

// ---- 읽기 ----------------------------------------------------------------------------------
test('relationsView and neighborsAt read opinions without changing the state', () => {
  const s = masterAtMarket();
  addOpinion(s, 'nb-0', 'player', 20); addOpinion(s, 'nb-4', 'player', -10); addOpinion(s, 'rival', 'player', 3);
  const text = JSON.stringify(s);
  const view = relationsView(s, 'player');
  assert.deepEqual(view.reputation, {hanseong: 2, yangju: -1});
  assert.deepEqual(view.rumors, []);
  assert.equal(view.holders.filter(h => h.kind === 'neighbor').length, 8);
  assert.equal(view.holders.filter(h => h.kind === 'suitor').length, 8);
  assert.deepEqual(view.holders.filter(h => h.kind === 'head').map(h => h.id).sort(), ['choe', 'han', 'rival']);
  assert.equal(view.holders.find(h => h.id === 'rival').opinion, 3);
  assert.equal(view.holders.find(h => h.id === 'nb-0').opinion, 20);
  const here = neighborsAt(s, 'market');
  assert.deepEqual(here.map(n => n.id), hanseong.map(n => n.id));
  assert.equal(here[0].opinion, 20);
  assert.equal(typeof here[0].here, 'boolean');
  assert.deepEqual(neighborsAt(s, 'yangju').map(n => n.id), yangju.map(n => n.id));
  assert.equal(neighborsAt(s, 'yangju')[0].opinion, -10);
  assert.deepEqual(neighborsAt(s, 'home'), []);
  assert.equal(JSON.stringify(s), text);
});

test('opinions survive a save and keep decaying identically after loading', () => {
  const s = fresh();
  addOpinion(s, 'nb-0', 'player', 40); addOpinion(s, 'nb-5', 'rival', -25); s.gifted['nb-0'] = {player: 1};
  const loaded = loadGame(JSON.stringify(s));
  assert.ok(loaded);
  assert.deepEqual(loaded.opinions, s.opinions);
  advance(s, 400); advance(loaded, 400);
  assert.equal(JSON.stringify(loaded), JSON.stringify(s));
  assert.ok(opinionOf(s, 'nb-0', 'player') < 40);
});
