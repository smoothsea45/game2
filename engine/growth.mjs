// 경험치(4.6-2). 가족(kin 있는 인물)만 쌓는다. 데이터만 불러온다(순환 방지).
// growth = {xp: 쓰지 않은 경험치(정수), work: 다음 1점까지 쌓인 일 초}
import {kin as rules} from '../data/kin.mjs';
import {coreAbilities} from '../data/core-abilities.mjs';

const EPS = 1e-9;
// full은 가족(kin)만. core(E-3)는 플레이어 가문 모든 사람(가주·도제·짐꾼·고용 일꾼)이 쌓는다.
export const coreGrower = (s, p) => s?.mode === 'core' && p?.family === 'player' && Boolean(p.growth);
const eligible = (p, s) => Boolean(p?.growth && (p.kin || coreGrower(s, p)));
export function gainXp(p, n, s = null) { if (eligible(p, s) && n > 0) p.growth.xp += n; }
// 일한 초를 쌓는다. 단위 초(총명이면 짧다)마다 xp +1.
export function gainWork(p, seconds, s = null) {
  if (!eligible(p, s) || !(seconds > 0)) return;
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

// ---- core 레벨업(E-3): 경험치는 쓰지 않고 누적만. 단계 L에 닿는 누적 경험치 = step × L(L+1)/2 (12, 36, 72, 120 …).
export const levelXp = L => coreAbilities.level.step * L * (L + 1) / 2;
export function levelOf(xp) {
  let L = 0;
  while (levelXp(L + 1) <= xp) L++;
  return L;
}
// 아직 고르지 않은 레벨업 수(core 플레이어 가문만, 아니면 0).
export const pendingLevels = (s, p) => (coreGrower(s, p) ? Math.max(0, levelOf(p.growth.xp) - (p.growth.level ?? 0)) : 0);
// 다음 단계에 닿는 누적 경험치(지금 경험치가 닿은 단계의 다음).
export const nextLevelXp = p => levelXp(levelOf(p?.growth?.xp ?? 0) + 1);
