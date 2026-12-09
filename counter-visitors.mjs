// 판매 칸 손님 걸음(core 화면만): engine/counter.mjs가 손님 번호 k를 받는 시각을 거꾸로 셈해, 손님이 길에서 걸어와
// 건물 앞에 서서 사고(stage 'buy') 반대쪽 길로 떠나는 자리를 낸다. DOM·Three 없음, 게임 상태는 읽기만 한다.
// 손님 k는 열린 시간 누적(openSeconds)이 k × 열린 하루 / V가 되는 순간에 판매 칸에 닿는다(counterTurn과 같은 식).
import {places} from './world.mjs';
import {visitsPerDay} from './engine/counter.mjs';
import {CORE_DAY, marketOpen, openPerDay, openSeconds} from './engine/time.mjs';

// 게임초(1×에서 실제 초): 길에서 걸어오기·고르며 서 있기·떠나기, 길 따라 오가는 거리(m).
export const VISIT = {walk: 6, stay: 4, road: 6};
const ease = u => u * u * (3 - 2 * u);
const frac = x => x - Math.floor(x);

// 건물 앞(모델 앞면, 지역 +z) 방향·길 방향·서는 깊이. 모델 없는 곳은 null.
export function counterFrame(id) {
  const p = places[id], m = p?.model;
  if (!m) return null;
  const s = Math.sin(m.rotation ?? 0), c = Math.cos(m.rotation ?? 0);
  const front = {x: s, z: c}, along = {x: c, z: -s};
  const doorDepth = (p.x - m.x) * front.x + (p.z - m.z) * front.z;
  const stand = Math.min(doorDepth - .4, m.depth / 2 + .7);
  return {x: m.x, z: m.z, width: m.width, front, along, doorDepth, stand};
}
const at = (f, lx, depth) => ({x: f.x + f.along.x * lx + f.front.x * depth, z: f.z + f.along.z * lx + f.front.z * depth});

// 한 손님의 자리. r = 판매 칸에 닿은 뒤 지난 게임초(음수면 걸어오는 중).
function placeOf(f, k, r) {
  const lx = (frac(k * .618) - .5) * f.width * .6, side = k % 2 ? 1 : -1;
  const stand = at(f, lx, f.stand), aisle = at(f, lx, f.doorDepth);
  const inFrom = at(f, lx + side * VISIT.road, f.doorDepth), outTo = at(f, lx - side * VISIT.road, f.doorDepth);
  const face = Math.atan2(-f.front.x, -f.front.z);
  if (r >= 0 && r < VISIT.stay) return {x: stand.x, z: stand.z, heading: face, walking: false, stage: 'buy'};
  // 길 → 통로 → 앞, 또는 앞 → 통로 → 길(두 토막)
  const going = r < 0, u = going ? (r + VISIT.walk) / VISIT.walk : (r - VISIT.stay) / VISIT.walk;
  const [a, b, c] = going ? [inFrom, aisle, stand] : [stand, aisle, outTo];
  const [p, q] = u < .5 ? [a, b] : [b, c], k2 = ease(u < .5 ? u * 2 : (u - .5) * 2);
  return {x: p.x + (q.x - p.x) * k2, z: p.z + (q.z - p.z) * k2, heading: Math.atan2(q.x - p.x, q.z - p.z), walking: true, stage: going ? 'in' : 'out'};
}

// 지금 보이는 손님 목록. bought: 산 손님 key('건물:k') 모음(화면이 판매 수가 늘 때 채운다) → 떠날 때 보따리를 든다.
export function counterVisitors(s, {bought = null} = {}) {
  if (s?.mode !== 'core') return [];
  const out = [], o = openSeconds(s.time), open = marketOpen(s);
  // 닫힌 뒤엔 열린 시간이 멈추므로, 이미 온 손님은 닫힌 뒤 흐른 시간만큼 마저 떠난다(새 손님은 없다).
  const day = ((s.time % CORE_DAY) + CORE_DAY) % CORE_DAY, closedFor = open ? 0 : Math.max(0, day - openPerDay);
  for (const [id, b] of Object.entries(s.buildings ?? {})) {
    if (!b.counter?.open || s.properties[id]?.owner !== 'player') continue;
    const f = counterFrame(id), V = visitsPerDay(id, s);
    if (!f || !(V > 0)) continue;
    const per = openPerDay / V, last = Math.floor(o * V / openPerDay);
    const lo = Math.max(1, Math.ceil((o + closedFor - VISIT.stay - VISIT.walk) / per)), hi = open ? Math.floor((o + VISIT.walk) / per) : last;
    for (let k = lo; k <= hi; k++) {
      const r = o - k * per + (k <= last ? closedFor : 0);
      if (r < -VISIT.walk || r > VISIT.stay + VISIT.walk) continue;
      const key = id + ':' + k, pos = placeOf(f, k, r);
      out.push({key, place: id, k, ...pos, bought: pos.stage === 'out' && Boolean(bought?.has(key))});
    }
  }
  return out;
}
// 지금까지 판매 칸에 닿은 마지막 손님 번호(화면이 산 손님을 표시할 때).
export const lastVisitor = (s, id) => Math.floor(openSeconds(s.time) * visitsPerDay(id, s) / openPerDay);
