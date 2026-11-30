// 1-6 장면 측정용: 한지 시나리오 그대로, 시작 상태만 prepare가 규칙 경로로 만든다.
// 양주 빈터에 술도가 완공·규모 2, 베 짜는 집은 플레이어 소유.
import {scenario as hanji} from './scenario-hanji.mjs';
import {command, tick} from '../simulation.mjs';
import {opportunityView} from '../opportunity.mjs';
import {finishWorks} from '../engine/buildings.mjs';

const built = structuredClone(hanji);
built.id = 'built';
export const scenario = built;

function must(s, cmd, target) {
  const r = command(s, 'master', cmd, target);
  if (!r.ok) throw new Error(cmd + ': ' + r.message);
}
function goTo(s, place) {
  must(s, 'move', place);
  const master = s.people.find(p => p.id === 'master');
  for (let t = 0; t < 400 && master.at !== place; t += 0.25) tick(s, 0.25);
  if (master.at !== place) throw new Error('도착하지 못함: ' + place);
}
// fresh(scenario)로 만든 상태를 받아 측정 시작 상태로 만든다. 지갑이 모자라면 곡식을 더한다.
export function prepare(s) {
  must(s, 'startOpportunity');
  goTo(s, 'plot');
  must(s, 'claimPlot');
  tick(s, opportunityView(s).opensAt - s.time + 7);
  s.families.player.purse += 200;
  s.families.player.rank = 1;   // 측정 준비: 건물 셋(5-1 건물 수 상한)
  s.families.player.calling = 'victualer';   // 측정 준비: 술도가는 숙수 계열만 짓는다
  must(s, 'commission', {type: 'brewery'});
  finishWorks(s, 'plot');
  must(s, 'commission', {expand: true});
  finishWorks(s, 'plot');
  s.families.player.calling = 'artisan';
  goTo(s, 'weaver');
  s.families.player.purse += 100;
  must(s, 'buyBuilding');
  return s;
}
