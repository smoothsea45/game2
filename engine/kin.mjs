// 인물·세대: 나이, 능력 효과, 새 날의 생애(lifeDay). 3-1은 연도 증가와 성장 기록만 한다.
// 능력 값 3은 기준이라 곱셈·덧셈을 하지 않는다(부동소수 결과까지 기존과 같게).
import {kin as rules} from '../data/kin.mjs';
import {josa, note} from './steps.mjs';

export const ageOf = (s, p) => s.year - p.kin.born;
export const ability = (p, key) => p?.abilities?.[key] ?? 3;

// 제작 work 초: 손재주 a → × (1 − 0.08(a−3))
export function craftSeconds(p, seconds) {
  const a = ability(p, 'craft');
  return a === 3 ? seconds : seconds * (1 - 0.08 * (a - 3));
}
// 판매 합계: 셈 a → + floor(합계 × 0.05(a−3)), 0 아래로 내려가지 않는다.
export function tradeTotal(p, total) {
  const a = ability(p, 'trade');
  return a === 3 ? total : Math.max(0, total + Math.floor(total * 0.05 * (a - 3)));
}
// 걷는 속도: 기력 a → × (1 + 0.05(a−3))
export function walkPace(p, pace) {
  const a = ability(p, 'vigor');
  return a === 3 ? pace : pace * (1 + 0.05 * (a - 3));
}
// 수명 보정(출생은 3-2): 기력 a → + 2(a−3)년
export function lifespanFor(base, vigor) { return vigor === 3 ? base : base + 2 * (vigor - 3); }
// 구혼 얻는 마음(구혼은 3-2): 말솜씨 a → + 5(a−3)
export function courtGain(base, charm) { return charm === 3 ? base : base + 5 * (charm - 3); }

// 새 날 첫 tick(일급 다음). 순서: 연도 → [사망] → [출생] → [혼처 후보] → 성장 기록.
export function lifeDay(s) {
  const before = s.year;
  s.year += s.settings.yearsPerDay;
  // 3-3: 사망 · 3-2: 출생 · 3-2: 혼처 후보 갱신
  for (const p of s.people) {
    if (!p.kin) continue;
    const was = before - p.kin.born, now = s.year - p.kin.born;
    if (was < rules.school && now >= rules.school) note(s, p.name + josa(p.name, '이/가') + ' 서당에 갈 나이가 되었다.');
    if (was < rules.apprentice && now >= rules.apprentice) note(s, p.name + josa(p.name, '이/가') + ' 도제를 배울 나이가 되었다.');
    if (was < rules.adult && now >= rules.adult) note(s, p.name + josa(p.name, '이/가') + ' 어른이 되었다.');
  }
}
