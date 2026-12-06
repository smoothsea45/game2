// 핵심 모드 개선 나무·단 올리기(E-5). 데이터는 data/core-upgrades.mjs.
// 상태 s.upgrades = {장소 id: [산 개선 id…]}(core 전용, 저장 v14 그대로: 없으면 {}로 채움 · full에 있으면 저장 거부).
// 개선 효과는 읽는 쪽이 곱·합한다: crewRate(rate)·crewNeedOf(need)·매입 lot(lot)·counterCap(cap)·손님(visits)·열린 생산품(products).
import {places, doorstep} from '../world.mjs';
import {treeOf, upgradeWords} from '../data/core-upgrades.mjs';
import {coinWords} from './money.mjs';
import {fillText, josa, note} from './steps.mjs';
import {hire, hireWage, assignJob} from './payroll.mjs';
import {productsOf} from './buildings.mjs';
import {items} from '../data/items.mjs';

// 건물 유형마다 나무가 다르다(E-6 coreUpgrades.trees). 나무 없는 유형(좌판 등)은 개선이 없다.
const treeAt = (s, place) => treeOf(s?.buildings?.[place]?.type);
export const upgradeDef = (s, place, id) => { const t = treeAt(s, place); return t && Object.hasOwn(t.upgrades, id) ? t.upgrades[id] : null; };
export const maxTierAt = (s, place) => Object.keys(treeAt(s, place)?.tiers ?? {}).length;
const NONE = Object.freeze({rate: 1, need: 1, lot: 1, cap: 0, visits: 1, products: Object.freeze([])});
export const freshUpgrades = () => ({});
export const ownedUpgrades = (s, place) => s?.upgrades?.[place] ?? [];
export const hasUpgrade = (s, place, id) => ownedUpgrades(s, place).includes(id);

// 이 장소의 개선 효과 {rate, need, lot, cap, visits, products}. 개선이 없으면(full·경쟁 AI 포함) 항등 값.
export function upgradeEffect(s, place) {
  const owned = ownedUpgrades(s, place);
  if (!owned.length) return NONE;
  const out = {rate: 1, need: 1, lot: 1, cap: 0, visits: 1, products: []};
  for (const id of owned) {
    const e = upgradeDef(s, place, id)?.effect;
    if (!e) continue;
    if (e.rate) out.rate *= e.rate;
    if (e.need) out.need *= e.need;
    if (e.visits) out.visits *= e.visits;
    if (e.lot) out.lot = Math.max(out.lot, e.lot);
    if (e.cap) out.cap += e.cap;
    if (e.product) out.products.push(e.product);
  }
  return out;
}
// 매입 lot: 그 공방의 매입 단위 × 창고 개선.
export const lotAt = (s, place, lot) => lot * upgradeEffect(s, place).lot;

// ---- 읽기: 살 수 없는 까닭(null이면 살 수 있다) ---------------------------------------------
const nameOf = place => places[place].name;
export const tierName = (tier, type = 'paperShop') => treeOf(type)?.tiers[tier]?.name;
export function upgradeBlock(s, place, id) {
  const b = s.buildings?.[place], def = upgradeDef(s, place, id);
  if (!b || !def) return '살 수 없는 개선입니다.';
  if (hasUpgrade(s, place, id)) return '이미 들였습니다.';
  const tn = tierName(def.tier, b.type);
  if (b.level < def.tier) return tn + josa(tn, '이/가') + ' 되어야 합니다.';
  if (def.after && !hasUpgrade(s, place, def.after)) { const n = upgradeDef(s, place, def.after).name; return n + josa(n, '을/를') + ' 먼저 사야 합니다.'; }
  const purse = s.families[s.properties[place]?.owner]?.purse ?? 0;
  if (purse < def.cost) return coinWords(def.cost - purse) + ' 모자랍니다.';
  return null;
}
export function tierBlock(s, place) {
  const b = s.buildings?.[place];
  if (!b) return '증축할 수 없습니다.';
  if (!treeAt(s, place) || b.level >= maxTierAt(s, place)) return '더 증축할 수 없습니다.';
  if (b.works) return '공사 중입니다.';
  const next = treeAt(s, place).tiers[b.level + 1], star = s.renown?.star ?? 0;
  if (star < next.star) return '평판 별 ' + next.star + '이 필요합니다.';
  const purse = s.families[s.properties[place]?.owner]?.purse ?? 0, need = next.cost + hireWage(s);
  if (purse < need) return coinWords(need - purse) + ' 모자랍니다.';
  return null;
}

// ---- 행동 -------------------------------------------------------------------------------
const ownsShop = (s, p, place) => typeof place === 'string' && Object.hasOwn(s.buildings, place) && Boolean(treeAt(s, place)) && s.properties[place]?.owner === p.family;
export const shopsOf = (s, family) => Object.keys(s.buildings).filter(id => treeAt(s, id) && s.properties[id]?.owner === family && !s.families[family]?.ai);

export function buyUpgrade(s, p, place, id) {
  if (!ownsShop(s, p, place) || !upgradeDef(s, place, id)) return {ok: false, message: '자기 공방과 개선을 고르세요.'};
  const why = upgradeBlock(s, place, id);
  if (why) return {ok: false, message: why};
  const def = upgradeDef(s, place, id);
  s.families[p.family].purse -= def.cost;
  (s.upgrades[place] ??= []).push(id);
  let text = fillText(upgradeWords.bought, {place: nameOf(place), name: def.name, cost: def.cost});
  const made = def.effect.product && productsOf(s.buildings[place].type, s).find(([key]) => key === def.effect.product)?.[1];
  if (made) text += ' 이제 ' + items[made.sell.item].name + josa(items[made.sell.item].name, '을/를') + ' 만들 수 있다.';
  note(s, text);
  return {ok: true, message: def.name + josa(def.name, '을/를') + ' 들였습니다.'};
}

// 단 올리기: 별·돈이 닿으면 공사 없이 규모 + 1, 일꾼 하나를 들여 새 장인 자리에 세운다(일급은 보통대로 낸다).
export function raiseTier(s, p, place) {
  if (!ownsShop(s, p, place)) return {ok: false, message: '자기 공방을 고르세요.'};
  const why = tierBlock(s, place);
  if (why) return {ok: false, message: why};
  const b = s.buildings[place], next = treeAt(s, place).tiers[b.level + 1], purse = s.families[p.family];
  purse.purse -= next.cost;
  const got = hire(s, p);
  if (!got.ok) { purse.purse += next.cost; return got; }
  b.level += 1;
  const w = s.people[s.people.length - 1];
  Object.assign(w, doorstep(w.id, place), {at: place});
  assignJob(s, w, {place, as: 'crafter'});
  let text = fillText(upgradeWords.tierUp, {place: nameOf(place), cost: next.cost, name: next.name});
  const opened = productsOf(b.type, s).filter(([key, d]) => d.level === b.level && !Object.hasOwn(treeAt(s, place).productUnlock, key)).map(([, d]) => items[d.sell.item].name);
  if (opened.length) text += ' 이제 ' + opened.join('·') + '도 만들 수 있다.';
  note(s, text);
  return {ok: true, message: next.name + '(으)로 증축했습니다.'};
}

// ---- 저장 검증 ---------------------------------------------------------------------------------
export function validUpgrades(s, core) {
  if (!core) return s.upgrades === undefined;
  s.upgrades ??= {};
  if (!s.upgrades || typeof s.upgrades !== 'object' || Array.isArray(s.upgrades)) return false;
  return Object.entries(s.upgrades).every(([place, list]) => {
    const b = Object.hasOwn(places, place) ? s.buildings[place] : null;
    const tree = b ? treeOf(b.type) : null;
    if (!tree || !Array.isArray(list)) return false;
    return list.every((id, i) => typeof id === 'string' && Object.hasOwn(tree.upgrades, id) && !list.slice(0, i).includes(id)
      && tree.upgrades[id].tier <= b.level && (!tree.upgrades[id].after || list.slice(0, i).includes(tree.upgrades[id].after)));
  });
}
