// 빈터 짓기(E-7, docs/CORE2.md 6·12-2절): core 빈터(시나리오 core.lots, world.mjs useScenario가 core에서 빈터로 바꾼 장소)를 사서
// 개선 나무가 있는 업종(지물·양조·떡)의 1단을 공사 없이 바로 짓고, 장인·짐꾼 한 명씩 들여 그 건물에 세운다(바로 위임할 수 있다).
// 값 = 빈터 값(lots[id].price, 이미 내 땅이면 0) + 1단 값(나무 tiers[1].cost) + 일급 2명분. 지은 건물의 개선·공동 작업·위임은 장소 키로 따로 돈다.
import {places, doorstep} from '../world.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {treeOf, treeTypes} from '../data/core-upgrades.mjs';
import {coreLots, isCore, isCoreLot} from './mode.mjs';
import {baseProduct, newCounter, newMandate, operationOf} from './buildings.mjs';
import {hire, hireWage, assignJob} from './payroll.mjs';
import {coinWords} from './money.mjs';
import {josa, note} from './steps.mjs';

export const buildTypes = treeTypes;   // 지을 수 있는 업종(개선 나무가 있는 유형)
export const BUILD_HANDS = ['crafter', 'hauler'];
export const lotIds = () => Object.keys(coreLots()).filter(id => Object.hasOwn(places, id) && places[id].lot);
const ownerOf = (s, id) => s.properties?.[id]?.owner ?? null;
// 아직 비어 있는 빈터(주인 없음 또는 플레이어 땅이고 건물이 없음).
export const openLots = (s, family = 'player') => (isCore(s) ? lotIds().filter(id => s.buildings[id]?.type === 'lot' && [null, family].includes(ownerOf(s, id))) : []);
// 플레이어가 빈터에 지은 건물.
export const builtLots = (s, family = 'player') => (isCore(s) ? lotIds().filter(id => s.buildings[id]?.type !== 'lot' && ownerOf(s, id) === family) : []);
// 주 공방(E-7): 시작 건물(workshop)이 생산 건물이면 그것, 아니면(상인 좌판) 처음 지은 빈터 건물. 없으면 null.
export const mainShop = s => (operationOf(s, 'workshop') ? 'workshop' : builtLots(s).find(id => operationOf(s, id)) ?? null);
export const typeName = type => treeOf(type)?.tiers[1]?.name ?? buildingTypes[type]?.name ?? type;

// 값 {lot, build, wages, total}(푼).
export function buildCost(s, place, type) {
  const lot = ownerOf(s, place) === null ? coreLots()[place]?.price ?? 0 : 0, build = treeOf(type)?.tiers[1]?.cost ?? 0, wages = BUILD_HANDS.length * hireWage(s);
  return {lot, build, wages, total: lot + build + wages};
}
// 가장 싼 짓기 값(빈 빈터 × 업종). 빈 빈터가 없으면 null.
export function cheapestBuild(s, family = 'player') {
  let best = null;
  for (const place of openLots(s, family)) for (const type of buildTypes) { const c = buildCost(s, place, type); if (!best || c.total < best.total) best = {place, type, ...c}; }
  return best;
}
// 지을 수 없는 까닭(null이면 지을 수 있다).
export function buildBlock(s, place, type, family = 'player') {
  if (!isCore(s)) return '핵심 모드에서만 지을 수 있습니다.';
  if (!isCoreLot(place) || !Object.hasOwn(places, place) || !places[place].lot) return '빈터가 아닙니다.';
  if (s.buildings[place]?.type !== 'lot') return '이미 건물이 섰습니다.';
  if (![null, family].includes(ownerOf(s, place))) return '남의 땅입니다.';
  if (!buildTypes.includes(type)) return '지을 수 없는 업종입니다.';
  const purse = s.families[family]?.purse ?? 0, {total} = buildCost(s, place, type);
  if (purse < total) return coinWords(total - purse) + ' 모자랍니다.';
  return null;
}

// 짓기: 땅 문서 받기 → 1단 건물 → 위임 장부 → 장인·짐꾼 들이기 → 이름 바꾸기 → 기록.
export function buildShop(s, p, place, type) {
  const why = buildBlock(s, place, type, p.family);
  if (why) return {ok: false, message: why};
  const cost = buildCost(s, place, type), fam = s.families[p.family], lotName = places[place].name;
  fam.purse -= cost.lot + cost.build;
  s.properties[place] = {owner: p.family, acquiredAt: s.time, rentDays: 0, asking: null};
  Object.assign(s.buildings[place], {type, level: 1, invested: cost.lot + cost.build, works: null, product: baseProduct(type, s), counter: newCounter()});
  s.mandates[place] ??= newMandate();
  syncLotNames(s);
  for (const as of BUILD_HANDS) {
    const got = hire(s, p);
    if (!got.ok) break;   // 값을 미리 셌으므로 일어나지 않는다
    const w = s.people[s.people.length - 1];
    Object.assign(w, doorstep(w.id, place), {at: place});
    assignJob(s, w, {place, as});
  }
  const name = typeName(type);
  note(s, lotName + '에 ' + name + josa(name, '을/를') + ' 지었다(' + places[place].name + '). 땅값·공사비 ' + coinWords(cost.lot + cost.build) + ', 장인·짐꾼을 들였다.');
  return {ok: true, message: places[place].name + josa(places[place].name, '을/를') + ' 지었습니다.'};
}

// 빈터 장소 이름을 상태에 맞춘다: 비었으면 빈터 이름, 지었으면 "앞말 + 업종"(종로 주막). places는 시나리오 표라 불러오기·새 판마다 다시 맞춘다.
export function syncLotNames(s) {
  const lots = coreLots();
  for (const id of lotIds()) {
    const b = s.buildings?.[id];
    places[id].name = !b || b.type === 'lot' ? lots[id].name : lots[id].prefix + ' ' + typeName(b.type);
  }
}
