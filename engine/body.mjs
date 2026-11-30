// 몸 상태: 기력(energy)·체력(health), 0~100 연속 실수. 다른 엔진 모듈을 불러오지 않는다(순환 방지).
//   노동(work·construct) 기력 -1/3초, 기력 0이면 체력도 -1/3초 · 걷기 기력 -1/12초
//   쉼(계획 없음) 기력 +1/6 체력 +1/12, 본가에서는 기력 +1/2 체력 +1/4 · 대기(waitFor·hold) 변화 없음
export const BODY_MAX = 100;
export const freshBody = () => ({energy: BODY_MAX, health: BODY_MAX});
export const tired = p => p.energy < 30;       // 작업 시간 x1.5
export const exhausted = p => p.energy < 1;    // 화면 숫자 0: 노동 행동을 받지 않는다
export const sick = p => p.health < 30;        // 중단·이동·해고·재배정 외 불가
export const validBody = p => [p.energy, p.health].every(n => Number.isFinite(n) && n >= 0 && n <= BODY_MAX);

const clamp = n => Math.min(BODY_MAX, Math.max(0, n));
// 한 시뮬레이션 단계(seconds)의 변화. 그 단계 시작 때의 현재 단계 종류로 판정한다.
export function bodyStep(s, p, seconds) {
  const plan = p.plans[0];
  if (!plan) {
    const home = p.at !== null && p.at === s.families[p.family]?.home;
    p.energy = clamp(p.energy + seconds * (home ? 1 / 2 : 1 / 6));
    p.health = clamp(p.health + seconds * (home ? 1 / 4 : 1 / 12));
    return;
  }
  const kind = plan.steps[plan.i]?.kind;
  if (kind === 'work' || kind === 'construct') {
    if (p.energy <= 0) p.health = clamp(p.health - seconds / 3);
    p.energy = clamp(p.energy - seconds / 3);
  } else if (kind === 'walk') {
    p.energy = clamp(p.energy - seconds / 12);
  }
}
