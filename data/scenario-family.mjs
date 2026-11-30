// 3-4 성능 측정용(L): 한지 시나리오 그대로, 플레이어 가문 집에 가족 12명(아이 5·여성 6)을 더한다. 측정 전용이라 저장하지 않는다.
import {scenario as hanji} from './scenario-hanji.mjs';
import {doorstep} from '../world.mjs';
import {defaultAbilities} from './kin.mjs';

const family = structuredClone(hanji);
family.id = 'family';
export const scenario = family;

export function prepare(s) {
  const home = s.families.player.home;
  for (let i = 0; i < 12; i++) {
    const id = 'kin-' + s.counters.kin++, female = i % 2 === 1, child = i < 5;
    s.people.push({id, name: (female ? '가족녀' : '가족남') + i, role: child ? '자녀' : '가족', family: 'player', look: female ? 'apprentice' : 'porter',
      abilities: defaultAbilities(), traits: [], growth: {xp: 0, work: 0},
      kin: {born: s.year - (child ? 4 + i : 20 + i), sex: female ? 'f' : 'm', lifespan: 70, spouse: null, parents: child ? ['윤서진', '가족녀'] : [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: child ? 'wait' : 'in'},
      health: 100, ...doorstep(id, home), at: home, target: null, heading: Math.PI / 4, path: [], status: '명령 대기', plans: []});
  }
  return s;
}
