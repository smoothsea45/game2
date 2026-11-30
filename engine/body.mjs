// 몸 상태: 체력(health) 0~100 연속 실수. 다른 엔진 모듈을 불러오지 않는다(순환 방지).
// 줄이는 규칙은 hurt 하나(6단계 공작·형벌)이고 최저 1이라 죽지 않는다. 쉼(계획 없음)에서만 +1/12초, 본가에서는 +1/4초.
export const BODY_MAX = 100;
export const freshBody = () => ({health: BODY_MAX});
export const sick = p => p.health < 30;        // 중단·이동·해고·재배정 외 불가
export const exiled = p => p.sentence?.place === null;   // 유배 중(화면 밖): 본 사람·선물·공작 대상에서 빠진다(6-2)
export const validBody = p => Number.isFinite(p.health) && p.health >= 0 && p.health <= BODY_MAX;
// 체력을 n만큼 줄인다(최저 1). 실제로 잃은 만큼을 돌려준다.
export function hurt(p, n) {
  const before = p.health;
  p.health = Math.max(1, p.health - n);
  return before - p.health;
}

export function bodyStep(s, p, seconds) {
  if (p.plans.length) return;
  const home = p.at !== null && p.at === s.families[p.family]?.home;
  p.health = Math.min(BODY_MAX, p.health + seconds * (home ? 1 / 4 : 1 / 12));
}
