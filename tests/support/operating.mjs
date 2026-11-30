// 운영 건물 측정 도우미(1단계 균형 기준, 2단계 균형 기준이 같이 쓴다).
import assert from 'node:assert/strict';
import {command, fresh, tick, workshopCommand} from '../../simulation.mjs';
import {finishWorks, operationOf, startWorks} from '../../engine/buildings.mjs';
import {bid, quoteBuy} from '../../engine/market.mjs';
import {buildingTypes} from '../../data/buildings.mjs';
import {markets} from '../../data/markets.mjs';
import {labor} from '../../data/labor.mjs';
import {places} from '../../world.mjs';

export const DAY = 1440 / 4; // 하루 = 360초
export const person = (s, id) => s.people.find(p => p.id === id);
export const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, id + ' ' + cmd + ': ' + r.message); return r; };
export const goTo = (s, id, place) => {
  ok(s, id, 'move', place);
  for (let t = 0; t < 400 && person(s, id).at !== place; t += 0.25) tick(s, 0.25);
  assert.equal(person(s, id).at, place);
};
export const profitOf = m => m.income - m.spent - m.wages;
export const hired = s => s.people.filter(p => p.id.startsWith('hire-'));

// 운영 건물 하나: 술도가(양주 빈터에 지은 상태) 또는 베 짜는 집(매입). 규모, 고용 인원을 정원대로 배정하고 위임한다.
export function running(kind, level = 1, s = fresh()) {
  s.families.player.purse = 500;
  s.families.player.rank = 1;   // 시험 준비: 건물 셋(공방·술도가·베 짜는 집)을 가진다(5-1 건물 수 상한)
  const id = kind === 'brewery' ? 'plot' : 'weaver';
  if (kind === 'brewery') {
    s.properties.plot = {owner: 'player', acquiredAt: 0, rentDays: 0, asking: null};
    startWorks(s, 'plot', {type: 'brewery', level: 1}, 1); finishWorks(s, 'plot');
  } else {
    goTo(s, 'master', 'weaver'); ok(s, 'master', 'buyBuilding');
  }
  if (level === 2) { startWorks(s, id, {type: s.buildings[id].type, level: 2}, 1); finishWorks(s, id); }
  goTo(s, 'master', labor.hireAt);
  const staff = Object.entries(buildingTypes[s.buildings[id].type].levels[level - 1].staff).flatMap(([as, n]) => Array(n).fill(as));
  const first = hired(s).length;
  for (const as of staff) ok(s, 'master', 'hire');
  staff.forEach((as, i) => ok(s, 'hire-' + (first + i), 'assignJob', {place: id, as}));
  workshopCommand(s, 'fund', 40, id); workshopCommand(s, 'start', 0, id);
  return {s, id};
}
// 운영비가 모자라면 채우며(운영비 충분) days일 돌린다. 하루마다 운영 이익 증가분과 시세가 min에 붙은 비율을 잰다.
export function operate(s, ids, days) {
  const priced = [...new Set(ids.map(id => places[id].trade + ':' + operationOf(s, id).sell.item))];
  const atMin = Object.fromEntries(priced.map(k => [k, 0]));
  const daily = Object.fromEntries(ids.map(id => [id, []])), last = Object.fromEntries(ids.map(id => [id, profitOf(s.mandates[id])]));
  let steps = 0;
  for (let day = 0; day < days; day++) {
    for (let t = 0; t < DAY; t += 0.5) {
      tick(s, 0.5); steps++;
      for (const k of priced) {
        const [market, item] = k.split(':');
        if (bid(s, market, item) === markets[market][item].min) atMin[k]++;
      }
      for (const id of ids) {
        const buy = buildingTypes[s.buildings[id].type].operation.buy;
        if (s.mandates[id].budget < quoteBuy(s, places[id].trade, buy.item, buy.lot)) workshopCommand(s, 'fund', 20, id);
      }
    }
    for (const id of ids) { const now = profitOf(s.mandates[id]); daily[id].push(now - last[id]); last[id] = now; }
  }
  return {daily, minShare: Object.fromEntries(priced.map(k => [k, atMin[k] / steps]))};
}
