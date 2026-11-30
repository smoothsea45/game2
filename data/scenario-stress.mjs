// 0-9 성능 측정용: 한지 시나리오에 공방 28곳과 직원 56명을 데이터로만 더해 인물 60명.
// 문은 모두 도로 위 좌표다(world.mjs roads). 건물 정면 방향 = (sin 회전, cos 회전).
import {scenario as hanji} from './scenario-hanji.mjs';
import {workshopCommand} from '../simulation.mjs';

const back = 4.8; // 문에서 건물 중심까지
const shops = [];
// 동쪽 큰길(z=0, x 23..89) 양옆 7곳씩
for (const x of [27, 34, 41, 48, 55, 62, 69]) shops.push([x, 0, -1], [x, 0, 1]);
// 북쪽 길(z=-10) 바깥, 남쪽 길(z=9) 바깥
for (const x of [-12.5, -5.5, 5.5, 12.5]) shops.push([x, -10, -1], [x, 9, 1]);
// 안쪽 구역: 큰길(z=0)에 문
shops.push([-13, 0, -1], [-3, 0, -1], [-12, 0, 1], [-4, 0, 1], [4, 0, 1], [12, 0, 1]);

const stress = structuredClone(hanji);
stress.id = 'stress';
stress.families.player.purse = 18 + shops.length * 9;
stress.stock = stress.stock.map(([addr, qty]) => [addr, addr === 'market:market:seller:bark' ? 12 + shops.length * 3 : qty]);
shops.forEach(([x, z, side], i) => {
  const id = 'ws' + String(i + 1).padStart(2, '0');
  stress.places[id] = {name: '한지 공방 ' + (i + 1), type: 'paperShop', owner: 'player', town: 'hanseong', trade: 'market',
    door: [x, z], model: [x, z + side * back, 6.2, 4.5, side < 0 ? 0 : Math.PI]};
  stress.people.push(
    {id: id + 'c', name: '도제' + (i + 1), role: '도제', family: 'player', start: id, look: 'apprentice', job: {place: id, as: 'crafter'}},
    {id: id + 'h', name: '짐꾼' + (i + 1), role: '짐꾼', family: 'player', start: id, look: 'porter', job: {place: id, as: 'hauler'}, carry: {paper: 4, bark: 3}});
  stress.stock.push(['player:' + id + ':shelf:bark', 4]);
});
export const scenario = stress;

// 측정 시작 상태: 모든 공방에 운영비를 맡기고 위임을 켠다.
export function delegateAll(s, budget = 9) {
  for (const id of Object.keys(s.mandates).filter(id => s.properties[id]?.owner === 'player')) {
    workshopCommand(s, 'fund', budget, id);
    workshopCommand(s, 'start', 0, id);
  }
  return s;
}
