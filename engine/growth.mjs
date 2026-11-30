// 경험치(4.6-2). 가족(kin 있는 인물)만 쌓는다. 데이터만 불러온다(순환 방지).
// growth = {xp: 쓰지 않은 경험치(정수), work: 다음 1점까지 쌓인 일 초}
import {kin as rules} from '../data/kin.mjs';

const EPS = 1e-9;
const eligible = p => Boolean(p?.kin && p.growth);
export function gainXp(p, n) { if (eligible(p) && n > 0) p.growth.xp += n; }
// 일한 초를 쌓는다. 단위 초(총명이면 짧다)마다 xp +1.
export function gainWork(p, seconds) {
  if (!eligible(p) || !(seconds > 0)) return;
  const unit = p.traits?.includes('bright') ? rules.xp.brightSeconds : rules.xp.workSeconds;
  p.growth.work += seconds;
  while (p.growth.work >= unit - EPS) { p.growth.work = Math.max(0, p.growth.work - unit); p.growth.xp++; }
}
// 능력 a → a+1 비용 = a. 꺼진 이유(없으면 null).
export const raiseCost = a => a;
export function raiseBlock(p, key) {
  const a = p.abilities[key];
  if (a >= rules.abilityRange.max) return '이미 최고입니다.';
  const need = raiseCost(a);
  return (p.growth?.xp ?? 0) < need ? '경험치가 ' + need + ' 필요합니다.' : null;
}
export function raiseAbility(p, key) {
  p.growth.xp -= raiseCost(p.abilities[key]);
  p.abilities[key]++;
}
