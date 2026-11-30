// 몸 상태: 체력(health) 0~100 연속 실수. 다른 엔진 모듈을 불러오지 않는다(순환 방지).
// 지금은 줄이는 규칙이 없다(나중 전투·질병용). 쉼(계획 없음)에서만 +1/12초, 본가에서는 +1/4초.
export const BODY_MAX = 100;
export const freshBody = () => ({health: BODY_MAX});
export const sick = p => p.health < 30;        // 중단·이동·해고·재배정 외 불가
export const validBody = p => Number.isFinite(p.health) && p.health >= 0 && p.health <= BODY_MAX;

export function bodyStep(s, p, seconds) {
  if (p.plans.length) return;
  const home = p.at !== null && p.at === s.families[p.family]?.home;
  p.health = Math.min(BODY_MAX, p.health + seconds * (home ? 1 / 4 : 1 / 12));
}
