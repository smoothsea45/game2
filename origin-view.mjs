// 핵심 모드 출신 화면의 순수 뷰(E-6): 카드 4장 + 잠긴 카드 2장, 보너스 3점 나누기, 시작 옵션. DOM 없음, 게임 상태를 만들지 않는다.
import {origins, lockedOrigins, originIds, originScenario, BONUS_POINTS, ABILITY_BASE, ABILITY_MAX} from './data/core-origins.mjs';
import {coinWords} from './engine/money.mjs';
import {coreAbilityName} from './data/core-abilities.mjs';
import {buildingIcon} from './icons.js';
import {shopArt, originHeadPortrait} from './art.mjs';

export const abilityOrder = ['craft', 'trade', 'vigor', 'stamina', 'charm', 'insight', 'letters', 'martial'];
export {BONUS_POINTS, ABILITY_MAX};
export const NAME_MAX = 6;

const headOf = id => originScenario(id).people.find(p => p.head && p.id === 'master');
const baseOf = (id, key) => origins[id].abilities[key] ?? ABILITY_BASE;

// 출신 카드(origins 순서) — 가주 초상·시작 건물 그림·시작 돈·첫 목표·능력 8개(기본값, 보너스 전).
export function originCards() {
  return originIds.map(id => {
    const o = origins[id], head = headOf(id);
    return {id, name: o.name, line: o.line, portrait: originHeadPortrait(id, 'm'), headName: head.name,
      shop: {type: o.shop.type, name: o.shop.name, icon: buildingIcon(o.shop.type), art: shopArt(o.shop.type, 1)},
      purse: o.purse, purseText: coinWords(o.purse), goal: o.goal,
      abilities: abilityOrder.map(key => ({key, name: coreAbilityName[key], value: baseOf(id, key), origin: key in o.abilities}))};
  });
}
// 잠긴 카드(보이기만).
export const lockedCards = () => Object.entries(lockedOrigins).map(([id, o]) => ({id, name: o.name, unlock: o.unlock, locked: true}));

export const defaultName = id => headOf(id).name;
export const spent = bonus => Object.values(bonus ?? {}).reduce((a, b) => a + b, 0);
export const remaining = bonus => BONUS_POINTS - spent(bonus);

// 보너스를 합친 능력 줄: canUp(남은 점수 있고 최대 미만) · canDown(이 능력에 올린 점이 있음).
export function bonusRows(id, bonus = {}) {
  const left = remaining(bonus);
  return abilityOrder.map(key => {
    const base = baseOf(id, key), pts = bonus[key] ?? 0;
    return {key, name: coreAbilityName[key], base, pts, value: base + pts, origin: key in origins[id].abilities,
      canUp: left > 0 && base + pts < ABILITY_MAX, canDown: pts > 0};
  });
}
// +1 / −1: 새 bonus 객체(안 되면 그대로).
export function adjust(id, bonus = {}, key, delta) {
  const row = bonusRows(id, bonus).find(r => r.key === key);
  if (!row || (delta > 0 && !row.canUp) || (delta < 0 && !row.canDown)) return bonus;
  const next = {...bonus, [key]: row.pts + delta};
  if (!next[key]) delete next[key];
  return next;
}
export const cleanName = text => String(text ?? '').trim().slice(0, NAME_MAX);

// fresh(undefined, 'core', 옵션)에 넣을 값. 이름이 비면 시나리오 가주 이름.
export function startOptions(id, {name, sex = 'm', bonus = {}} = {}) {
  return {origin: id, head: {name: cleanName(name) || defaultName(id), sex: sex === 'f' ? 'f' : 'm', bonus: {...bonus}}};
}
