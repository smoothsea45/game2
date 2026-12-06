// 핵심 모드 평판 별(C-6). 상태 s.renown(core 전용, full에는 칸이 없다):
//   {star, sold, mark, streak}
//   star: 지금까지 오른 별 1~5(내려가지 않는다) · sold: 평판으로 바꾼 판 장수(counters.sold 기준)
//   mark: 오늘 07:00의 counters.sold(하루 판 장수 셈) · streak: 하루 regular.min장 이상 판 날이 이어진 수
// 점수는 s.families.player.fame. 별이 오르면 해금 하나(data/renown.mjs unlocks). bigOrder·jangji는 조회만(unlocked),
// expand·cart는 오르는 순간 한 번 바꾼다(공방 규모·도제, 짐꾼 짐 칸).
import {renown as rules, renownWords} from '../data/renown.mjs';
import {doorstep} from '../world.mjs';
import {fillText, isCount, note} from './steps.mjs';
import {hire, hireWage, assignJob} from './payroll.mjs';
import {labor} from '../data/labor.mjs';

const PLAYER = 'player';
const MAX = rules.stars.length;
export const freshRenown = () => ({star: 1, sold: 0, mark: 0, streak: 0});
// 점수 → 별(1~5)
export const starOf = fame => rules.stars.reduce((n, need, i) => (fame >= need ? i + 1 : n), 1);
export const unlockStar = key => Number(Object.keys(rules.unlocks).find(star => rules.unlocks[star] === key) ?? Infinity);
// 이 해금이 열렸는가(core가 아니면 늘 false)
export const unlocked = (s, key) => (s.renown?.star ?? 0) >= unlockStar(key);

const fame = s => s.families[PLAYER].fame;
const addFame = (s, n) => { s.families[PLAYER].fame += n; };

// tick(core만): 판 장수 → 점수, 새 날이면 단골 셈, 그리고 별 확인.
export function renownTick(s, newDay) {
  const r = s.renown;
  while (s.counters.sold - r.sold >= rules.perSale) { r.sold += rules.perSale; addFame(s, 1); }
  if (newDay) {
    const today = s.counters.sold - r.mark;
    r.mark = s.counters.sold;
    r.streak = today >= rules.regular.min ? r.streak + 1 : 0;
    if (r.streak >= rules.regular.days) { addFame(s, rules.regular.fame); note(s, fillText(renownWords.regular, {days: r.streak})); }
  }
  climb(s);
}
// 점수가 닿은 별까지 하나씩 올린다(해금을 차례로).
export function climb(s) {
  const r = s.renown;
  while (r.star < MAX && fame(s) >= rules.stars[r.star]) {
    r.star += 1;
    note(s, fillText(renownWords.star, {star: r.star}));
    grant(s, rules.unlocks[r.star]);
  }
}
function grant(s, key) {
  if (key === 'expand') return expand(s);
  if (key === 'cart') {
    const p = s.people.find(q => q.id === rules.cart.person && q.family === PLAYER);
    if (p) p.carry = {...(p.carry ?? {}), ...rules.cart.carry};
  }
}
// 공방 증축: 규모를 올리고(공사 없이) 일꾼 하나를 들여 공방 앞에서 바로 장인 자리에 세운다. 첫날 일급은 평판이 낸다.
function expand(s) {
  const b = s.buildings.workshop, head = s.people.find(p => p.family === PLAYER && p.head === true);
  if (!b || !head) return;
  if (!b.works && b.level < rules.expand.level) b.level = rules.expand.level;
  const wage = hireWage(s);
  s.families[PLAYER].purse += wage;
  const got = hire(s, head);
  if (!got.ok) { s.families[PLAYER].purse -= wage; return; }
  const p = s.people[s.people.length - 1];
  Object.assign(p, doorstep(p.id, 'workshop'), {at: 'workshop'});
  assignJob(s, p, {place: 'workshop', as: rules.expand.as});
  s.renown.helper = p.id;
}

// 화면용: 별·점수·다음 별·다음 해금.
export function renownView(s) {
  const r = s.renown;
  if (!r) return null;
  const next = r.star < MAX ? rules.stars[r.star] : null;
  return {star: r.star, max: MAX, fame: fame(s), next, toNext: next === null ? 0 : Math.max(0, next - fame(s)),
    from: rules.stars[r.star - 1], nextUnlock: r.star < MAX ? rules.unlocks[r.star + 1] : null, goal: r.star >= MAX, streak: r.streak,
    soldToNext: rules.perSale - (s.counters.sold - r.sold)};
}

// 핵심 모드: 칸이 없으면 기본값(지금 점수에 맞춘 별, 해금 바꿈 없이). full 모드에 칸이 있으면 잘못된 저장.
export function validRenown(s, core) {
  if (!core) return s.renown === undefined;
  if (s.renown === undefined) { s.renown = {...freshRenown(), star: starOf(fame(s)), sold: s.counters.sold, mark: s.counters.sold}; return true; }
  const r = s.renown, keys = Object.keys(r);
  const base = ['star', 'sold', 'mark', 'streak'];
  return keys.every(k => base.includes(k) || k === 'helper') && base.every(k => Object.hasOwn(r, k))
    && Number.isInteger(r.star) && r.star >= 1 && r.star <= MAX && isCount(r.sold) && isCount(r.mark) && isCount(r.streak)
    && r.sold <= s.counters.sold && r.mark <= s.counters.sold && (r.helper === undefined || typeof r.helper === 'string');
}
