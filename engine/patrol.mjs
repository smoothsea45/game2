// 포졸 순찰(7-2): 고을마다 1명이 정해진 길을 왕복한다. 위치는 s.time만의 함수(위상 0, 상태·저장 없음). 사건 순간과 AI 판정에서만 부른다.
import {law} from '../data/law.mjs';
import {distance} from '../world.mjs';

export const patrolIds = Object.keys(law.patrol.routes).map(town => 'patrol-' + town);
export const isPatrol = id => typeof id === 'string' && patrolIds.includes(id);
const lengthOf = path => path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);

// 그 고을 포졸의 시각 s.time 자리 {x, z, heading, walking}. 양 끝에서 rest초 쉰다.
export function patrolAt(s, town) {
  const path = law.patrol.routes[town], {speed, rest} = law.patrol;
  const len = lengthOf(path), leg = len / speed, cycle = 2 * (leg + rest), t = s.time % cycle;
  let d, forward;
  if (t < rest) { d = 0; forward = true; }
  else if (t < rest + leg) { d = (t - rest) * speed; forward = true; }
  else if (t < 2 * rest + leg) { d = len; forward = false; }
  else { d = len - (t - 2 * rest - leg) * speed; forward = false; }
  let at = d;
  for (let k = 1; k < path.length; k++) {
    const [ax, az] = path[k - 1], [bx, bz] = path[k], seg = Math.hypot(bx - ax, bz - az);
    if (at <= seg || k === path.length - 1) {
      const u = seg ? Math.min(1, at / seg) : 0, dx = bx - ax, dz = bz - az, sign = forward ? 1 : -1;
      return {x: ax + dx * u, z: az + dz * u, heading: Math.atan2(sign * dx, sign * dz), walking: d > 0 && d < len};
    }
    at -= seg;
  }
}
// pos 반경 radius 안의 포졸 id(고을 순서).
export function patrolsNear(s, pos, radius) {
  const out = [];
  for (const town of Object.keys(law.patrol.routes)) {
    if (distance(patrolAt(s, town), pos) <= radius) out.push('patrol-' + town);
  }
  return out;
}
