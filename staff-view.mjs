// 고용인 메뉴(가족이 아닌 내 일꾼)의 순수 뷰: 일터·지금 하는 일·인물별 짐 칸. DOM 없음, 상태는 읽기만 한다.
import {personView, places, hiddenItem} from './simulation.mjs';
import {portraitKeyOf} from './art.mjs';
import {carried} from './engine/steps.mjs';
import {operationOf} from './engine/buildings.mjs';
import {items} from './data/items.mjs';

const JOB = {crafter: '장인 일', hauler: '나르기', seller: '판매', guard: '호위'};
// 짐 칸: 들 수 있는 물품마다 칸 수(cap)와 든 수(qty). 짐꾼은 자기 한도(p.carry) 또는 일터 운영 한도, 나머지는 지금 든 것만.
export function packOf(game, p) {
  const have = carried(game, p);
  const op = p.job ? operationOf(game, p.job.place) : null;
  const caps = p.carry ?? (p.job?.as === 'hauler' ? op?.carry : null) ?? {};
  const keys = [...new Set([...Object.keys(caps).filter(k => caps[k] > 0 && !hiddenItem(game, k)), ...Object.keys(have)])];
  return keys.map(item => ({item, name: items[item].name, unit: items[item].unit, qty: have[item] ?? 0, cap: caps[item] ?? 0}));
}
export function staffView(game, family = 'player') {
  return game.people.filter(p => p.family === family && !p.kin && p.sentence?.grade !== 'exile').map(p => {
    const v = personView(game, p);
    return {id: p.id, name: p.name, role: p.role, portrait: portraitKeyOf(p),
      work: p.job ? (places[p.job.place]?.name ?? '') + ' · ' + (JOB[p.job.as] ?? p.job.as) : '일터 없음',
      where: p.at ? places[p.at]?.name ?? '' : '길 위', action: v.action, mode: v.mode,
      progress: v.mode === 'work' && v.duration > 0 ? 1 - v.remaining / v.duration : null,
      wage: p.wage ?? null, owed: p.owed ?? 0, pack: packOf(game, p)};
  });
}
