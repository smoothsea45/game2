// 장식 주민: 고을마다 집 ↔ 장터 왕복. 위치는 게임 시각만으로 정해지고 상태에는 없다(저장 안 함, 클릭 안 됨).
import {walkers} from './data/walkers.mjs';
import {towns} from './data/towns.mjs';
import {relations} from './data/relations.mjs';
import {places} from './world.mjs';

const SPEED = 1.1;   // m/s
const REST = 8;      // 양 끝에서 쉬는 초
const lengthOf = path => path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);

// 길(점 목록)을 오가는 한 사람의 시각 seconds의 자리. i는 위상 어긋남용.
export function walkerAt(path, seconds, i = 0) {
  const len = lengthOf(path), leg = len / SPEED, cycle = 2 * (leg + REST);
  const t = (seconds + i * 23.7) % cycle;
  let d, forward;
  if (t < REST) { d = 0; forward = true; }
  else if (t < REST + leg) { d = (t - REST) * SPEED; forward = true; }
  else if (t < 2 * REST + leg) { d = len; forward = false; }
  else { d = len - (t - 2 * REST - leg) * SPEED; forward = false; }
  let at = d;
  for (let k = 1; k < path.length; k++) {
    const [ax, az] = path[k - 1], [bx, bz] = path[k], seg = Math.hypot(bx - ax, bz - az);
    if (at <= seg || k === path.length - 1) {
      const u = seg ? Math.min(1, at / seg) : 0, dx = bx - ax, dz = bz - az;
      const sign = forward ? 1 : -1;
      return {x: ax + dx * u, z: az + dz * u, heading: Math.atan2(sign * dx, sign * dz),
        walking: d > 0 && d < len};
    }
    at -= seg;
  }
}

// 모든 고을의 주민 길 목록(고을 순서, 고을마다 data/walkers.mjs). count가 작으면 고을마다 앞에서부터 균등하게 자른다.
export function walkerPaths(count = Infinity) {
  const perTown = Object.values(walkers);
  const per = Number.isFinite(count) ? Math.floor(count / perTown.length) : Infinity;
  return perTown.flatMap(list => list.slice(0, per));
}

// walkerPaths와 같은 선택에 고을·고을 안 번호·전체 번호(위상)를 붙인 목록. 낮은 화질로 일부만 그려도 위상은 nearMarket과 같은 전체 번호다.
export function walkerList(count = Infinity) {
  const per = Number.isFinite(count) ? Math.floor(count / Object.keys(walkers).length) : Infinity;
  let flat = 0;
  const out = [];
  for (const [town, list] of Object.entries(walkers)) {
    list.forEach((path, i) => { if (i < per) out.push({town, i, flat: flat + i, path}); });
    flat += list.length;
  }
  return out;
}

// 이웃 장식 주민 i(고을 안 번호)의 시각 time 위치 {x, z}. 위상은 scene.js와 같이 모든 고을을 이은 번호(고을 순서)를 쓴다. 없으면 null.
export function walkerPoint(town, i, time) {
  const list = walkers[town];
  if (!list?.[i]) return null;
  let flat = i;
  for (const t of Object.keys(walkers)) { if (t === town) break; flat += walkers[t].length; }
  const w = walkerAt(list[i], time, flat);
  return {x: w.x, z: w.z};
}
// 이웃 장식 주민 i(고을 안 번호)가 시각 time에 그 고을 장터 문에서 radius(m) 안인가. 순수 함수: 상태·난수를 쓰지 않는다.
// 위상은 scene.js와 같이 모든 고을을 이은 번호(고을 순서)를 쓰므로 화면의 주민과 같은 사람이다(낮은 화질 장면은 일부만 그린다).
export function nearMarket(town, i, time, radius = relations.witnessRadius) {
  const w = walkerPoint(town, i, time);
  if (!w) return false;
  const door = places[towns[town].markets[0]];
  return Math.hypot(w.x - door.x, w.z - door.z) <= radius;
}
