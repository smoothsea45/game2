// 사건 보정 층 읽기(7-2): 시장·걷기가 매 단계 부르는 잎 모듈. 활성 사건이 없으면 곧바로 기본값. (engine/events.mjs가 다시 내보낸다)
import {events} from '../data/events.mjs';
import {towns} from '../data/towns.mjs';

const reaches = (a, market) => a.town === null || towns[a.town].markets.includes(market);
const live = (a, time) => a.from <= time && time < a.until;
function layer(s, market, key, item, fold, base) {
  let v = base;
  for (const a of s.incidents.active) {
    const m = live(a, s.time) && reaches(a, market) ? events[a.key].effect[key]?.[item] : undefined;
    if (m !== undefined) v = fold(v, m);
  }
  return v;
}
export const baseShift = (s, market, item) => (s.incidents?.active.length ? layer(s, market, 'base', item, (v, m) => v + m, 0) : 0);
export const restockScale = (s, market, item) => (s.incidents?.active.length ? layer(s, market, 'restock', item, (v, m) => v * m, 1) : 1);
export const needScale = (s, market, item) => (s.incidents?.active.length ? layer(s, market, 'need', item, (v, m) => v * m, 1) : 1);
// AI 위임 매입 lot 배수(7-3): 값 오름 사건(흉년)이 그 시장·물품에 살아 있으면 aiLot, 아니면 1.
export function lotScale(s, market, item) {
  if (!s.incidents?.active.length) return 1;
  let v = 1;
  for (const a of s.incidents.active) {
    const e = events[a.key].effect;
    if (e.aiLot !== undefined && e.base?.[item] > 0 && live(a, s.time) && reaches(a, market)) v *= e.aiLot;
  }
  return v;
}
export function paceScale(s) {
  if (!s.incidents.active.length) return 1;
  let v = 1;
  for (const a of s.incidents.active) if (live(a, s.time) && events[a.key].effect.pace) v *= events[a.key].effect.pace;
  return v;
}

