// 5-1 신분 바탕: 데이터, 건물 수 셈·상한, 정원, 납속, 혼인 상승, 서당 명성, rankView, 한성 관아.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, options, rankView, tick, familyView} from '../simulation.mjs';
import {ranks, fameGain} from '../data/ranks.mjs';
import {offices, appoint} from '../data/offices.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {places, roads} from '../world.mjs';
import {buildingCap, ownedBuildings, rankBar, rankOf, seatsOf} from '../engine/rank.mjs';
import {ruleBuy} from '../engine/ai.mjs';
import {finishWorks, startWorks} from '../engine/buildings.mjs';
import {seatsUsed} from '../engine/kin.mjs';
import {actions} from '../engine/actions.mjs';
import {scenario as built} from '../data/scenario-built.mjs';
import {scenario as family} from '../data/scenario-family.mjs';
import {scenario as stress} from '../data/scenario-stress.mjs';
import {scenario as hanji} from '../data/scenario-hanji.mjs';
import {doorstep} from '../world.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, r.message); return r; };
const opt = (s, id, name, target) => options(s, id).find(o => o.id === name && (target === undefined || JSON.stringify(o.target) === JSON.stringify(target)));
const stand = (s, id, place) => Object.assign(person(s, id), doorstep(id, place), {at: place, target: null, path: [], plans: []});
const goTo = (s, id, place) => {
  ok(s, id, 'move', place);
  for (let t = 0; t < 400 && person(s, id).at !== place; t += 0.25) tick(s, 0.25);
  assert.equal(person(s, id).at, place);
};
const addKin = (s, id, over = {}, k = {}) => {
  const base = structuredClone(person(s, 'porter'));
  delete base.job; delete base.carry; delete base.doorOffset;
  s.counters.kin = Math.max(s.counters.kin, Number(id.slice(4)) + 1);
  s.people.push(Object.assign(base, doorstep(id, base.at), {id, name: '식구' + id, role: '가족', family: 'player', ...over,
    kin: {born: 1580, sex: 'f', lifespan: 60, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: 'in', ...k}}));
  return person(s, id);
};
const lastLog = s => s.log[0].text;   // 일지는 새 줄이 맨 앞

test('data: four ranks with growing caps and seats, buy only above the bottom, fame only at the top', () => {
  assert.deepEqual(ranks.map(r => r.name), ['양인', '첩지', '향품', '사족']);
  assert.deepEqual(ranks.map(r => r.buildings), [2, 3, 4, 6]);
  assert.deepEqual(ranks.map(r => r.seats), [4, 4, 5, 6]);
  assert.equal(ranks[0].buy, undefined);
  assert.deepEqual(ranks.slice(1).map(r => r.buy.cost), [60, 150, 300]);
  assert.deepEqual(ranks.map(r => r.buy?.fame ?? 0), [0, 0, 0, 8]);
  assert.deepEqual(fameGain, {school: 1, term: 3});
  assert.deepEqual(Object.keys(offices), ['haengsu', 'pyeongsi', 'jwasu']);
  assert.deepEqual(appoint.first, {haengsu: 795, pyeongsi: 1155, jwasu: 1515});
  assert.ok(actions.napsok);
});

test('fresh: player 0, rival 1, choe 0, han 0, fame 0 in every scenario; rankView reads them', () => {
  for (const scn of [hanji, built, family, stress]) {
    const s = fresh(scn);
    assert.deepEqual(Object.fromEntries(Object.entries(s.families).map(([id, f]) => [id, [f.rank, f.fame]])),
      {player: [0, 0], rival: [1, 0], choe: [0, 0], han: [0, 0]}, scn.id);
    assert.equal(s.version, 14);
  }
  fresh(hanji);
  const s = fresh();
  assert.deepEqual(rankView(s, 'player'), {rank: 0, name: '양인', fame: 0, buildings: 1, cap: 2, seats: 4, next: {name: '첩지', cost: 60, fame: 0}});
  assert.equal(rankView(s, 'rival').name, '첩지');
  s.families.player.rank = 3;
  assert.equal(rankView(s, 'player').next, null);
});

test('ownedBuildings: operating or under construction only; home and bare lots are not counted', () => {
  const s = fresh();
  assert.equal(ownedBuildings(s, 'player'), 1);          // 한지 공방(본가 제외)
  s.properties.plot = {owner: 'player', acquiredAt: 0, rentDays: 0, asking: null};
  assert.equal(ownedBuildings(s, 'player'), 1);          // 빈 터 제외
  startWorks(s, 'plot', {type: 'brewery', level: 1}, 100);
  assert.equal(ownedBuildings(s, 'player'), 2);          // 공사 중 포함
  finishWorks(s, 'plot');
  assert.equal(ownedBuildings(s, 'player'), 2);
  assert.equal(ownedBuildings(s, 'rival'), 1);
  assert.equal(buildingCap(s, 'player'), 2);
  assert.equal(rankOf(s, 'rival').name, '첩지');
});

test('buyBuilding: bar after the calling check, option off and command refused', () => {
  const s = fresh();
  s.families.player.purse = 300;
  s.properties.plot = {owner: 'player', acquiredAt: 0, rentDays: 0, asking: null};
  startWorks(s, 'plot', {type: 'brewery', level: 1}, 100);   // 소유 둘 = 양인 상한
  goTo(s, 'master', 'weaver');
  const o = opt(s, 'master', 'buyBuilding');
  assert.equal(o.enabled, false);
  assert.equal(o.detail, '건물은 2채까지입니다(양인). 신분을 올리세요.');
  assert.equal(rankBar(s, 'player'), o.detail);
  const r = command(s, 'master', 'buyBuilding');
  assert.equal(r.ok, false); assert.equal(r.message, o.detail);
  assert.equal(s.properties.weaver.owner, null);
  s.families.player.rank = 1;
  assert.equal(opt(s, 'master', 'buyBuilding').enabled, true);
  ok(s, 'master', 'buyBuilding');
  assert.equal(s.properties.weaver.owner, 'player');
  // 계열이 다르면 계열 문구가 먼저
  const t = fresh();
  t.families.player.calling = 'victualer';
  goTo(t, 'master', 'weaver');
  assert.match(opt(t, 'master', 'buyBuilding').detail, /계열/);
});

test('commission: a new building on a lot is barred at the cap, expansion is not', () => {
  const s = fresh();
  s.families.player.purse = 500;
  s.properties.weaver = {owner: 'player', acquiredAt: 0, rentDays: 0, asking: null};   // 공방 + 베 짜는 집 = 2채
  s.properties.plot = {owner: 'player', acquiredAt: 0, rentDays: 0, asking: null};
  goTo(s, 'master', 'plot');
  const o = opt(s, 'master', 'commission', {type: 'paperShop'});
  assert.equal(o.enabled, false);
  assert.equal(o.detail, '건물은 2채까지입니다(양인). 신분을 올리세요.');
  assert.equal(command(s, 'master', 'commission', {type: 'paperShop'}).ok, false);
  assert.equal(s.buildings.plot.works, null);
  // 증축은 상한과 무관
  goTo(s, 'master', 'workshop');
  assert.equal(opt(s, 'master', 'commission', {expand: true}).enabled, true);
  ok(s, 'master', 'commission', {expand: true});
  assert.ok(s.buildings.workshop.works);
  s.families.player.rank = 1;
  goTo(s, 'master', 'plot');
  assert.equal(opt(s, 'master', 'commission', {type: 'paperShop'}).enabled, true);
});

test('AI ruleBuy skips a family at its cap', () => {
  const s = fresh();
  s.families.rival.purse = 500;
  assert.ok(ruleBuy(s, 'rival'), 'rank 1 has room for a second building');
  s.families.rival.goal = null;
  s.properties.plot = {owner: 'rival', acquiredAt: 0, rentDays: 0, asking: null};
  startWorks(s, 'plot', {type: 'paperShop', level: 1}, 100);
  s.families.rival.rank = 0;          // 상한 2, 소유 2(공방 + 공사 중 빈터)
  assert.equal(ownedBuildings(s, 'rival'), 2);
  assert.equal(ruleBuy(s, 'rival'), null);
  s.families.rival.rank = 1;
  assert.ok(ruleBuy(s, 'rival'));
});

test('seats: head-of-family seats follow the rank, texts show the rank seats', () => {
  const s = fresh();
  for (let i = 0; i < 3; i++) addKin(s, 'kin-' + i);
  addKin(s, 'kin-3', {}, {seat: 'wait'});
  assert.equal(seatsUsed(s, 'player'), 4);
  assert.equal(seatsOf(s, 'player'), 4);
  const o = opt(s, 'master', 'seatIn', {person: 'kin-3'});
  assert.equal(o.enabled, false); assert.match(o.detail, /정원이 찼습니다 \(4\/4\)/);
  s.families.player.rank = 2;
  assert.equal(seatsOf(s, 'player'), 5);
  const o2 = opt(s, 'master', 'seatIn', {person: 'kin-3'});
  assert.equal(o2.enabled, true); assert.match(o2.detail, /조작 가족 4\/5/);
  ok(s, 'master', 'seatIn', {person: 'kin-3'});
  assert.equal(seatsUsed(s, 'player'), 5);
  assert.equal(familyView(s, 'player').seats ?? 5, 5);
});

test('gwana: a public office place after the starting places (herbShop follows it, 7-1; yangjuGwana is last, 7-2); roads and doors are untouched', () => {
  const s = fresh();
  const ids = Object.keys(places);
  assert.equal(ids[ids.length - 3], 'gwana');
  assert.equal(ids[ids.length - 2], 'herbShop');
  assert.equal(ids[ids.length - 1], 'yangjuGwana');
  assert.equal(places.yangjuGwana.name, '양주 관아');
  assert.equal(s.buildings.yangjuGwana.type, 'office');
  assert.equal(s.properties.yangjuGwana, undefined);
  assert.equal(places.gwana.name, '한성 관아');
  assert.equal(s.buildings.gwana.type, 'office');
  assert.equal(s.properties.gwana, undefined);
  assert.equal(buildingTypes.office.operation, undefined);
  assert.deepEqual(buildingTypes.office.storage, []);
  assert.equal(roads.length, 8);
  assert.ok(roads.some(([a, b]) => a.z === 0 && b.z === 0 && a.x <= places.gwana.x && b.x >= places.gwana.x));   // 문은 한성 가운데 길 위
  assert.ok(loadGame(JSON.stringify(s)));
});

test('napsok: head at gwana only; off reasons in order; exec pays and raises one rank', () => {
  const s = fresh();
  assert.equal(opt(s, 'master', 'napsok'), undefined);        // 관아가 아니면 선택지 없음
  goTo(s, 'master', 'gwana');
  s.families.player.purse = 59;
  let o = opt(s, 'master', 'napsok');
  assert.equal(o.label, '납속 · 첩지');
  assert.equal(o.enabled, false); assert.equal(o.detail, '곡식이 모자랍니다.');
  assert.equal(command(s, 'master', 'napsok').ok, false);
  s.families.player.purse = 60;
  o = opt(s, 'master', 'napsok');
  assert.equal(o.enabled, true);
  assert.equal(o.detail, '곡식 60말을 바치고 첩지에 오릅니다.');
  ok(s, 'master', 'napsok');
  assert.equal(s.families.player.purse, 0);
  assert.equal(s.families.player.rank, 1);
  assert.equal(lastLog(s), '윤 가문이 곡식 60말을 바쳐 첩지가 되었다.');
  assert.deepEqual(s.rumors, []);
  // 명성 조건은 곡식보다 먼저, 맨 위는 가장 먼저
  s.families.player.rank = 2; s.families.player.purse = 10;
  o = opt(s, 'master', 'napsok');
  assert.equal(o.label, '납속 · 사족'); assert.equal(o.detail, '명성이 모자랍니다(0/8).');
  s.families.player.fame = 8;
  assert.equal(opt(s, 'master', 'napsok').detail, '곡식이 모자랍니다.');
  s.families.player.purse = 300;
  ok(s, 'master', 'napsok');
  assert.deepEqual([s.families.player.rank, s.families.player.purse], [3, 0]);
  o = opt(s, 'master', 'napsok');
  assert.equal(o.enabled, false); assert.equal(o.detail, '더 오를 신분이 없습니다.');
  assert.equal(command(s, 'master', 'napsok').ok, false);
  assert.ok(loadGame(JSON.stringify(s)));
  // 가주만
  const t = fresh();
  addKin(t, 'kin-0');
  stand(t, 'kin-0', 'gwana');
  assert.equal(opt(t, 'kin-0', 'napsok'), undefined);
});

// 박 가문(첩지) 아가씨와 혼례: 윤 가문이 한 칸 오른다.
function weddingSetup(fromRank) {
  const s = fresh();
  s.families.rival.rank = fromRank;
  stand(s, 'master', 'market');
  const q = addKin(s, 'kin-0', {name: '나린', family: 'rival'}, {born: 1584, sex: 'f', parents: ['a', 'b']});
  addKin(s, 'kin-1', {name: '맏이', family: 'rival'}, {born: 1570, sex: 'f', parents: ['a', 'b']});
  stand(s, 'kin-0', 'market'); stand(s, 'kin-1', 'rival');
  q.kin.court = {by: 'master', progress: 100, last: 'talk'};
  s.families.player.purse = 30;
  return {s, q};
}
test('marriage rise: one rank, never past the bride family; same or lower rank changes nothing', () => {
  const a = weddingSetup(1);
  ok(a.s, 'master', 'wedding', {person: a.q.id});
  assert.equal(a.s.families.player.rank, 1);
  assert.equal(lastLog(a.s), '혼맥으로 윤 가문이 첩지가 되었다.');
  const b = weddingSetup(3);
  ok(b.s, 'master', 'wedding', {person: b.q.id});
  assert.equal(b.s.families.player.rank, 1, '친정이 사족이어도 한 칸만');
  const c = weddingSetup(0);
  ok(c.s, 'master', 'wedding', {person: c.q.id});
  assert.equal(c.s.families.player.rank, 0);
  const d = weddingSetup(2);
  d.s.families.player.rank = 2;
  ok(d.s, 'master', 'wedding', {person: d.q.id});
  assert.equal(d.s.families.player.rank, 2, '같은 신분이면 오르지 않음');
  assert.ok(loadGame(JSON.stringify(a.s)));
  // 혼처 후보(마을 사람)와의 혼례는 신분이 변하지 않는다
  const e = fresh();
  const r = e.residents.find(x => x.sex === 'f' && x.town === 'hanseong');
  r.court = {by: 'master', progress: 100, last: 'talk'};
  stand(e, 'master', 'market');
  e.families.player.purse = 30;
  ok(e, 'master', 'wedding', {resident: r.id});
  assert.equal(e.families.player.rank, 0);
});

test('school gives the family fame +1 per schooled child', () => {
  const s = fresh();
  addKin(s, 'kin-0', {name: '아이'}, {born: 1590, sex: 'm', seat: 'wait'});
  addKin(s, 'kin-1', {name: '둘째'}, {born: 1590, sex: 'f', seat: 'wait'});
  s.families.player.purse = 30;
  ok(s, 'master', 'educate', {child: 'kin-0', kind: 'school'});
  assert.equal(s.families.player.fame, 1);
  assert.equal(command(s, 'master', 'educate', {child: 'kin-0', kind: 'school'}).ok, false);
  assert.equal(s.families.player.fame, 1);
  ok(s, 'master', 'educate', {child: 'kin-1', kind: 'school'});
  assert.equal(s.families.player.fame, 2);
  assert.equal(rankView(s, 'player').fame, 2);
  assert.ok(loadGame(JSON.stringify(s)));
});
