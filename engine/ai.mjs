// AI 가문 행동 선택. families[id].ai 이름으로 등록한 함수가 계획 없는 인물에게 행동을 준다.
// 0단계는 경쟁 상인의 현재 순환만 옮긴다. 2단계 경쟁 AI가 여기에 붙는다.
import {startAction} from './actions.mjs';

export const ai = {
  // 계획이 없으면 팔 종이 꾸리기부터 한 순환을 시작한다. 이후 순환은 rivalCycle의 chain으로 끊김 없이 이어진다.
  paperRival(s, p) {
    if (p.plans.length === 0) startAction(s, p, 'rivalCycle', {seconds: 10, label: '팔 종이를 꾸리는 중'});
  }
};

export const isAiPerson = (s, p) => Boolean(ai[s.families[p.family]?.ai]);

export function runAi(s) {
  for (const p of s.people) ai[s.families[p.family]?.ai]?.(s, p);
}
