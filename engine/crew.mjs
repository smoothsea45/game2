// 공방 공동 작업(핵심 모드, 사용자 2026-12-03): "한지 뜨기"는 한 사람이 4장을 혼자 만드는 일이 아니라 공방 일에 배정하는 것이다.
// 배정된 사람(가주·고용인)이 공방에서 'crew' 단계에 머무는 동안 초마다 자기 공수 속도만큼 공방의 공수를 쌓는다.
// 한 번 분량 공수(생산법 seconds × core.crewScale)가 차면 예약해 둔 재료를 쓰고 생산품이 선반에 오른다. 재료가 있으면 바로 다음 분량으로 이어 간다.
// 재료가 없으면 배정된 사람은 그 자리에서 기다리고(공수 쌓이지 않음), 닥이 들어오면 저절로 다시 시작한다. 빠져도 쌓인 공수·예약 재료는 공방에 남는다.
// 상태 s.crews = {공방 id: {recipe, effort, need, held}} (core 전용, 저장 v14 그대로: 없으면 빈 객체, full에 있으면 저장 거부).
import {places, activeScenario} from '../world.mjs';
import {recipes} from '../data/recipes.mjs';
import {address} from './ledger.mjs';
import {operationOf, wordsOf, chainOf, batchRecipe} from './buildings.mjs';
import {registerStep, note} from './steps.mjs';
import {craftSeconds} from './kin.mjs';
import {gainWork} from './growth.mjs';
import {workPace} from './event-layer.mjs';
import {workHours} from './time.mjs';
import {upgradeEffect} from './upgrades.mjs';

const EPS = 0.000001;
const ownerOf = (s, id) => s.properties[id]?.owner ?? null;
const cfg = () => activeScenario.core ?? {};
export const crewScale = () => cfg().crewScale ?? 4;
const rateTable = () => cfg().crewRate ?? {crafter: 1, head: .8, other: .6};
// 한 분량 공수. 공방(s, shop)을 알려 주면 개선(E-5 작업대)이 줄인다.
export const crewNeedOf = (recipe, s = null, shop = null) => recipes[recipe].seconds * crewScale() * (shop ? upgradeEffect(s, shop).need : 1);
const shelf = (s, shop, item) => address(ownerOf(s, shop), shop, 'shelf', item);
const reserved = (s, shop, item) => address(ownerOf(s, shop), shop, 'reserved', item);

// 이 사람이 1초에 쌓는 공수: 자리(장인 1 · 가주 0.8 · 그 밖 0.6) × 손재주(craftSeconds와 같은 보정) × 카드 지침(쉬게 0 · 밀어붙이기 1.5).
export function crewRate(s, p, shop) {
  const op = operationOf(s, shop);
  if (!op) return 0;
  const sec = recipes[op.recipe].seconds, t = rateTable();
  const base = p.job?.place === shop && p.job.as === 'crafter' ? t.crafter : p.head ? t.head : t.other;
  return base * (sec / craftSeconds(p, sec, s)) * workPace(s, p) * upgradeEffect(s, shop).rate;
}
export function crewOf(s, shop) {
  s.crews ??= {};
  return s.crews[shop] ??= {recipe: operationOf(s, shop).recipe, effort: 0, need: crewNeedOf(operationOf(s, shop).recipe, s, shop), held: false};
}
// 지금 그 공방 일에 배정된 사람(crew 단계에 있는 사람). 걸어가는 중인 사람은 빠진다.
export const crewMembers = (s, shop) => s.people.filter(p => { const st = p.plans[0]?.steps[p.plans[0].i]; return st?.kind === 'crew' && st.at === shop; });
export const inCrew = (s, p) => p.plans[0]?.action === 'produce' && p.plans[0].steps.some(st => st.kind === 'crew');
// 화면용 읽기(상태를 만들지 않는다).
export function crewView(s, shop) {
  const c = s.crews?.[shop], op = operationOf(s, shop);
  const need = c?.need ?? (op ? crewNeedOf(op.recipe, s, shop) : 0);
  const members = crewMembers(s, shop);
  return {effort: c?.effort ?? 0, need, held: c?.held ?? false, members: members.map(p => p.id),
    rate: members.reduce((n, p) => n + crewRate(s, p, shop), 0)};
}
function reserve(s, shop, c) {
  const inputs = Object.entries(recipes[c.recipe].inputs);
  if (!inputs.every(([item, qty]) => s.ledger.get(shelf(s, shop, item)) >= qty)) return false;
  for (const [item, qty] of inputs) s.ledger.move(shelf(s, shop, item), reserved(s, shop, item), qty);
  c.held = true; c.need = crewNeedOf(c.recipe, s, shop);
  return true;
}
function unreserve(s, shop, c) {
  for (const [item, qty] of Object.entries(recipes[c.recipe].inputs)) s.ledger.moveUpTo(reserved(s, shop, item), shelf(s, shop, item), qty);
  c.held = false; c.effort = 0;
}
function finish(s, shop, c) {
  const rec = recipes[c.recipe];
  for (const [item, qty] of Object.entries(rec.inputs)) s.ledger.consume(reserved(s, shop, item), qty);
  const [main, made] = Object.entries(rec.outputs)[0];
  for (const [item, qty] of Object.entries(rec.outputs)) s.ledger.produce(shelf(s, shop, item), qty);
  // AI 가문은 기록·집계를 남기지 않는다(옛 craftPlan의 noted와 같다).
  if (!s.families[ownerOf(s, shop)]?.ai) { s.counters.crafted += made; note(s, wordsOf(s, shop, 'noteCrafted', {name: '공방 일꾼들', made}, main)); }
  c.effort -= c.need; c.held = false;
  c.recipe = batchRecipe(s, shop);
  if (!reserve(s, shop, c)) c.effort = 0;
}

registerStep('crew', {
  wait: true,
  validate: step => typeof step.at === 'string' && Object.hasOwn(places, step.at) && typeof step.label === 'string' && step.label.length > 0,
  enter: () => false,
  // 끝나지 않는 대기 단계: 받은 시간을 전부 공방 공수로 쓴다. 공방을 잃으면(팔림·주인 바뀜) 끝난다.
  run(s, p, step, plan, left) {
    const shop = step.at, op = operationOf(s, shop);
    if (!op || ownerOf(s, shop) !== p.family) return {left, done: true};
    const c = crewOf(s, shop);
    if (!chainOf(s, shop).includes(c.recipe)) { if (c.held) unreserve(s, shop, c); c.recipe = op.recipe; c.effort = 0; c.need = crewNeedOf(c.recipe, s, shop); }
    // core 하루 리듬(E-1): 19:00 퇴근 ~ 06:00 일 시작. 밤에는 공수가 쌓이지 않는다.
    if (!workHours(s)) { p.status = '퇴근 · 아침 6시에 다시 일함'; return {left: 0, done: false}; }
    if (!c.held) {
      c.recipe = batchRecipe(s, shop);
      if (!reserve(s, shop, c)) { c.need = crewNeedOf(c.recipe, s, shop); p.status = '재료를 기다리는 중'; return {left: 0, done: false}; }
    }
    const rate = crewRate(s, p, shop);
    p.status = recipes[c.recipe].action ?? step.label;
    c.effort += left * rate;
    gainWork(p, left * Math.min(1, rate), s);
    while (c.held && c.effort >= c.need - EPS) finish(s, shop, c);
    return {left: 0, done: false};
  }
});

export {chainOf, batchRecipe};
export const freshCrews = () => ({});
export function validCrews(s, core) {
  if (!core) return s.crews === undefined;
  s.crews ??= {};
  if (typeof s.crews !== 'object' || Array.isArray(s.crews)) return false;
  return Object.entries(s.crews).every(([shop, c]) => Object.hasOwn(places, shop) && c && typeof c === 'object'
    && Object.keys(c).length === 4 && Object.hasOwn(recipes, c.recipe) && Number.isFinite(c.effort) && c.effort >= 0
    && Number.isFinite(c.need) && c.need > 0 && typeof c.held === 'boolean');
}
