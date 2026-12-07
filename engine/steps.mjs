// 단계(step) 종류 등록부와 실행기.
// 계획(plan)은 전부 데이터다. 클로저를 저장하지 않으므로 저장·불러오기가 그대로 된다.
//   plan = {action, steps:[...], i, remaining, duration, args, undo:[...], vars:{}, done?, cancel?}
//   step = {kind, tag?, label?, ...인자}
// 종류마다 {wait, validate(step,s), ...} 를 등록한다.
//   wait:false(즉시) -> run(s,p,step,plan) 이 undefined | {end:문구} | {chain:{action,args}} 를 돌려준다.
//   wait:true(대기)  -> enter(s,p,step,plan)이 true면 이미 충족, run(s,p,step,plan,left)이 {left,done}을 돌려준다.
import {places, distance, doorstep, doorAtGround, streetPoint, route, finitePoint} from '../world.mjs';
import {markets} from '../data/markets.mjs';
import {items} from '../data/items.mjs';
import {carts} from '../data/vehicles.mjs';
import {address} from './ledger.mjs';
import {affordable, bid, buyMult, stockOf} from './market.mjs';
import {buildingOf, finishWorks, startWorks} from './buildings.mjs';
import {applyCourt, tryConceive, tradeTotal, walkPace} from './kin.mjs';
import {sick} from './body.mjs';
import {gainWork, gainXp} from './growth.mjs';
import {courtWays, kin as kinRules} from '../data/kin.mjs';
import {slandered, slanderHeard, spread} from './rumors.mjs';
import {addOpinion, giftedToday, markGifted, neighborOf, reputation, townOfMarket} from './relations.mjs';
import {relations as relationRules} from '../data/relations.mjs';
import {banBar} from './offices.mjs';
import {paceScale, workPace} from './event-layer.mjs';
import {clockAt} from './time.mjs';
import {coinText} from './money.mjs';
import {mandateFee} from '../data/core-economy.mjs';

const EPS = 0.000001;
export const isCount = n => Number.isSafeInteger(n) && n >= 0;
const text = v => typeof v === 'string' && v.length > 0;

// ---- 시계·시세·기록 ------------------------------------------------------
// full 1게임초 = 4분, core 1게임초 = 1분(E-1, engine/time.mjs). {time}만 넘기면 full 시계다(core 화면은 mode를 함께 넘긴다).
export const clock = s => clockAt(s.time, s?.mode === 'core');
// 가문의 가주: 그 가문 인물 중 head가 true인 사람
export const headOf = (s, family) => s.people.find(p => p.family === family && p.head === true);
export function premiumOf(s, family, market, item) {
  return s.families[family]?.premiums?.[market]?.[item] ?? 0;
}
export function note(s, line) {
  s.log.unshift({time: s.time, text: s.mode === 'core' ? coinText(line) : line});
  if (s.log.length > 40) s.log.length = 40;
}

// ---- 문구 틀: {name} {name|이/가} 처럼 받침에 따라 조사를 붙인다 -----------------
const josaForms = {'이/가': ['이', '가'], '은/는': ['은', '는'], '을/를': ['을', '를'], '와/과': ['과', '와'], '으로/로': ['으로', '로']};
export function josa(word, pair) {
  const forms = josaForms[pair];
  if (!forms) return '';
  const code = String(word).charCodeAt(String(word).length - 1) - 0xAC00;
  return code >= 0 && code < 11172 && code % 28 !== 0 ? forms[0] : forms[1];
}
export function fillText(template, vars) {
  return template.replace(/\{(\w+)(?:\|([^}]+))?\}/g, (whole, key, pair) => {
    if (!Object.hasOwn(vars, key)) return whole;
    const value = String(vars[key]);
    return pair ? value + josa(value, pair) : value;
  });
}
function textVars(s, p, plan) {
  const arrival = p.at ? places[p.at].name + ' 도착' : '길에서 대기';
  return {name: p.name, role: p.role, arrival, ...(plan?.vars ?? {})};
}

// ---- 인물이 든 짐 ---------------------------------------------------------
export const carryAddress = (p, item) => address(p.family, '', p.id, item);
// 화면·테스트가 읽는 인물 현황(저장에 없는 계산 값). 인물 객체는 건드리지 않는다.
export function personView(s, p) {
  const plan = p.plans[0], step = currentStep(p);
  // 공방 공동 작업(engine/crew.mjs): 재료를 예약해 공수를 쌓는 동안만 일하는 몸짓, 진행은 공방 공수(혼자 것이 아니라 함께 쌓는 양).
  const crew = step?.kind === 'crew' ? s.crews?.[step.at] : null, crewing = Boolean(crew?.held);
  const working = step?.kind === 'work' || crewing;
  return {
    task: step?.tag ?? 'idle',
    mode: step?.kind === 'walk' ? 'walk' : working ? 'work' : 'idle',
    action: step?.kind === 'crew' ? p.status : step ? (step.label ?? p.status) : p.status,
    remaining: crewing ? Math.max(0, crew.need - crew.effort) : working ? plan.remaining : 0,
    duration: crewing ? crew.need : working ? plan.duration : 0,
    cargo: cargoCount(s, p),
    cargoItem: Object.keys(carried(s, p))[0] ?? null,
    health: Math.floor(p.health), sick: sick(p),
    // 남은 제작 횟수: 진행 중 1회 포함. 제작자가 아니면 0.
    batchesLeft: plan ? plan.steps.slice(plan.i).filter(x => x.kind === 'work' && x.tag === 'craft').length : 0
  };
}
export function carried(s, p) {
  const out = {}, held = s.ledger.heldBy(p.family, p.id);
  if (!held) return out;
  for (const item of Object.keys(items)) {
    const n = held.get(item);
    if (n) out[item] = n;
  }
  return out;
}
export const cargoCount = (s, p) => Object.values(carried(s, p)).reduce((a, b) => a + b, 0);

// ---- 등록부 -------------------------------------------------------------
export const kinds = {};
export function registerStep(name, def) {
  if (kinds[name]) throw new Error('Step kind already registered: ' + name);
  kinds[name] = def;
}
// 사건 모듈의 갈고리: {fresh, options, command, tick, signal, validate}
export const eventHooks = {};
export function registerEvent(name, hooks) { eventHooks[name] = hooks; }
// 행동 등록부는 actions.mjs가 채운다(chain 단계가 행동 이름으로 계획을 만든다).
let planner = null;
export function bindPlanner(fn) { planner = fn; }
// 헐뜯기가 소문을 낸 직후 매리 사건을 기록하는 갈고리(crime.mjs가 채운다).
let slanderCase = null;
export function bindSlanderCase(fn) { slanderCase = fn; }

export function makePlan(action, steps, extra = {}) {
  return {action, steps, i: 0, remaining: 0, duration: 0, args: {}, undo: [], vars: {}, ...extra};
}
export const currentStep = p => p.plans[0]?.steps[p.plans[0].i];
export const interruptible = p => p.plans.length === 0 || currentStep(p)?.interruptible === true;

// ---- 실행기 -------------------------------------------------------------
// 계획 교체(명령·관리인 배정): 첫 대기 단계까지 즉시 실행한다.
export function assign(s, p, plan) {
  p.plans = [plan];
  begin(s, p);
}
// 끼어들기(사건): 맨 위에 쌓는다.
export function pushPlan(s, p, plan) {
  p.plans.unshift(plan);
  begin(s, p);
}
// 끼어든 계획을 걷어내고, 맨 위가 바뀌면 재개한다(규칙 4).
export function dropPlan(s, p, action, options = {}) {
  const k = p.plans.findIndex(plan => plan.action === action);
  if (k < 0) return false;
  p.plans.splice(k, 1);
  if (k === 0) resume(s, p, options);
  return true;
}

// 맨 위 계획의 현재 단계를 (다시) 시작한다. 즉시 단계는 실행하고 대기 단계에서 멈춘다.
export function begin(s, p) {
  for (;;) {
    const plan = p.plans[0];
    if (!plan) return;
    const step = plan.steps[plan.i];
    if (!step) { endPlan(s, p); return; }
    const kind = kinds[step.kind];
    if (kind.wait) {
      if (kind.enter?.(s, p, step, plan)) { plan.i++; continue; }
      return;
    }
    const result = kind.run(s, p, step, plan) ?? {};
    if (result.chain) { p.plans[0] = planner(result.chain.action, s, p, result.chain.args); continue; }
    if (result.end !== undefined) { plan.done = result.end; endPlan(s, p); return; }
    plan.i++;
  }
}
function endPlan(s, p) {
  const plan = p.plans.shift();
  if (plan.done !== undefined) p.status = fillText(plan.done, textVars(s, p, plan));
  resume(s, p);
}
// 규칙 4. 현재 단계가 walk면 지금 위치에서 경로를 다시 잡고, 장소(at)가 있는 work인데 그곳에 없으면
// 걷기를 앞에 끼운다. 남은 시간은 그대로. 문구는 옵션으로 받는다.
//   options = {relabel:{걷기tag:문구}, workLabel:문구, back:{tag,label}}
export function resume(s, p, options = {}) {
  const plan = p.plans[0];
  if (!plan) return;
  const step = plan.steps[plan.i];
  if (step?.kind === 'walk' && options.relabel?.[step.tag] !== undefined) step.label = options.relabel[step.tag];
  if (step?.kind === 'construct' && step.at && p.at !== step.at) {
    plan.steps.splice(plan.i, 0, {kind: 'walk', to: step.at, tag: options.back?.tag ?? 'back', label: options.back?.label ?? '일터로 돌아가는 중'});
  }
  if (step?.kind === 'work') {
    step.resumed = true;
    if (options.workLabel !== undefined) step.label = options.workLabel;
    if (step.at && p.at !== step.at) {
      plan.steps.splice(plan.i, 0, {kind: 'walk', to: step.at, tag: options.back?.tag ?? 'back', label: options.back?.label ?? '일터로 돌아가는 중'});
    }
  }
  begin(s, p);
}
// 한 인물을 seconds만큼 진행한다. 단계가 끝나면 남은 시간으로 다음 단계를 잇는다(규칙 3).
export function progress(s, p, seconds) {
  let left = seconds;
  while (left > EPS) {
    const plan = p.plans[0];
    if (!plan) return;
    const result = kinds[plan.steps[plan.i].kind].run(s, p, plan.steps[plan.i], plan, left);
    left = result.left;
    if (!result.done) return;
    plan.i++;
    begin(s, p);
  }
}
// 취소용 undo 단계를 즉시 실행한다.
export function runUndo(s, p, plan) {
  for (const step of plan.undo) kinds[step.kind].run(s, p, step, plan);
}

// ---- 단계 종류 ----------------------------------------------------------
const knownPlace = id => typeof id === 'string' && Object.hasOwn(places, id);
function validAddress(s, addr) {
  if (addr === null) return true;
  try { s.ledger.check(addr); return true; } catch { return false; }
}
const optionalBool = v => v === undefined || typeof v === 'boolean';

registerStep('walk', {
  wait: true,
  validate: step => text(step.tag) && text(step.label) && (typeof step.to === 'string' ? knownPlace(step.to) : finitePoint(step.to)) && optionalBool(step.interruptible),
  // go()와 같다: 시작 때 at=null, 점 목표는 문 앞이면 장소로 바꾼다.
  enter(s, p, step) {
    const placeId = typeof step.to === 'string' ? step.to : doorAtGround(p.id, step.to);
    const to = placeId ? doorstep(p.id, placeId) : streetPoint(step.to);
    Object.assign(p, {at: null, target: placeId, path: route(p, to)});
    return false;
  },
  run(s, p, step, plan, left) {
    while (left > EPS) {
      const next = p.path[0];
      if (!next) { p.at = p.target; p.target = null; return {left, done: true}; }
      const length = distance(p, next);
      const loaded = cargoCount(s, p) > 0;
      const pace = paceScale(s) * walkPace(p, p.job?.as === 'carter' ? carts[s.routes[p.job.route].kind].pace[loaded ? 'loaded' : 'empty'] : loaded ? 1.85 : 2.55, s);
      if (length > 0.0001) p.heading = Math.atan2(next.x - p.x, next.z - p.z);
      const reach = pace * left;
      if (length <= reach) {
        p.x = next.x; p.z = next.z; p.path.shift(); left -= length / pace;
      } else {
        p.x += (next.x - p.x) * reach / length; p.z += (next.z - p.z) * reach / length;
        return {left: 0, done: false};
      }
    }
    return {left, done: false};
  }
});

// 호위꾼이 사람을 따라간다(6단계). 스스로 끝나지 않는 대기 단계: 대상이 s.people에서 사라지면 끝난다.
// 매 progress마다 대상 뒤 2m까지 걷기 속도 × 1.2 이하로 길을 따라 걷는다(길 위 좌표를 지키려고 길찾기 지점 plan.vars.way를 쓴다).
// 대상이 장소에 서 있으면(경로 없음, at 있음) 자기 문 앞까지 걸어가 그 at으로 맞춘다.
const FOLLOW = {gap: 2, pace: 1.2, redo: 0.5};
registerStep('follow', {
  wait: true,
  validate: step => text(step.tag) && text(step.label) && text(step.person) && optionalBool(step.interruptible),
  run(s, p, step, plan, left) {
    const t = s.people.find(q => q.id === step.person);
    if (!t) return {left, done: true};
    const standing = t.at !== null && t.path.length === 0;
    const goal = standing ? doorstep(p.id, t.at) : {x: t.x, z: t.z};
    const stopAt = standing ? 0 : FOLLOW.gap;
    const vars = plan.vars;
    if (!vars.way || !vars.goal || distance(vars.goal, goal) > FOLLOW.redo) {
      if (distance(p, goal) <= stopAt + 0.0001 && (!standing || distance(p, goal) < 0.0005)) vars.way = [];
      else vars.way = route(p, goal);
      vars.goal = {x: goal.x, z: goal.z};
    }
    const remaining = () => vars.way.reduce((sum, pt, i) => sum + distance(i ? vars.way[i - 1] : p, pt), 0);
    let reach = walkPace(p, 2.55, s) * paceScale(s) * FOLLOW.pace * left;
    while (reach > EPS && vars.way.length && remaining() > stopAt + 0.0001) {
      if (p.at !== null) { p.at = null; p.target = null; }
      const next = vars.way[0], length = distance(p, next), room = Math.min(reach, remaining() - stopAt);
      if (length > 0.0001) p.heading = Math.atan2(next.x - p.x, next.z - p.z);
      if (length <= room) { p.x = next.x; p.z = next.z; vars.way.shift(); reach -= length; }
      else { p.x += (next.x - p.x) * room / length; p.z += (next.z - p.z) * room / length; reach = 0; }
    }
    if (standing && vars.way.length === 0 && distance(p, goal) < 0.0005 && p.at !== t.at) Object.assign(p, {at: t.at, target: null, path: []});
    return {left: 0, done: false};
  }
});

registerStep('work', {
  wait: true,
  validate: step => text(step.tag) && text(step.label) && Number.isFinite(step.seconds) && step.seconds > 0
    && (step.at === undefined || knownPlace(step.at)) && optionalBool(step.resumed),
  // 재개된 단계는 멈출 때의 remaining·duration을 그대로 쓴다.
  enter(s, p, step, plan) {
    if (step.resumed) delete step.resumed;
    else { plan.remaining = step.seconds; plan.duration = step.seconds; }
    return false;
  },
  run(s, p, step, plan, left) {
    const k = workPace(s, p);   // 카드 도제 지침(C-5): 쉬게 0 · 밀어붙이기 1.5, 보통 1
    if (k !== 1) {
      const used = Math.min(left * k, plan.remaining);
      plan.remaining -= used; left = k > 0 ? left - used / k : 0;
      if (left < EPS) left = 0;
      gainWork(p, used, s);
      if (plan.remaining <= EPS) { plan.remaining = 0; return {left, done: true}; }
      return {left, done: false};
    }
    const used = Math.min(left, plan.remaining);
    plan.remaining -= used; left -= used;
    gainWork(p, used, s);
    if (plan.remaining <= EPS) { plan.remaining = 0; return {left, done: true}; }
    return {left, done: false};
  },
  holds: (step, p) => step.at === undefined || p.at === step.at
});

// 공사 현장에서 일한다. 현장에 있는 동안 works.left(초)가 줄고, 0이 되면 finishWorks 후 끝난다.
// 같은 tick에 여럿이면 인물 순서대로 깎는다. 공사가 없으면(시작 때든 도중이든) 바로 끝난다.
registerStep('construct', {
  wait: true,
  validate: step => text(step.tag) && text(step.label) && knownPlace(step.at),
  enter: (s, p, step) => !buildingOf(s, step.at)?.works,
  run(s, p, step, plan, left) {
    const b = buildingOf(s, step.at);
    if (!b?.works) return {left, done: true};
    const used = Math.min(left, b.works.left);
    b.works.left -= used;
    gainWork(p, used, s);
    if (b.works.left <= EPS) finishWorks(s, step.at);
    return {left: left - used, done: !b.works};
  },
  holds: (step, p) => p.at === step.at
});

registerStep('waitFor', {
  wait: true,
  validate: (step, s) => text(step.tag) && text(step.label) && step.stock !== null && validAddress(s, step.stock)
    && isCount(step.min) && step.min > 0 && optionalBool(step.interruptible),
  enter: (s, p, step) => s.ledger.get(step.stock) >= step.min,
  run: (s, p, step, plan, left) => ({left, done: s.ledger.get(step.stock) >= step.min})
});

// 스스로 끝나지 않는다. 사건 코드가 계획을 걷어낼 때까지 기다린다.
registerStep('hold', {
  wait: true,
  validate: step => text(step.tag) && text(step.label) && (step.at === undefined || knownPlace(step.at)) && optionalBool(step.interruptible),
  run: (s, p, step, plan, left) => ({left, done: false}),
  holds: (step, p) => step.at === undefined || p.at === step.at
});

// 즉시 장부 이동. qty(정확히) | max(가진 만큼 한도) | all(전부). null 끝점은 생산·소비.
// 옮긴 수량은 plan.vars.moved. ifNone이 있고 0개를 옮겼으면 계획을 그 문구로 끝낸다.
registerStep('move', {
  wait: false,
  validate: (step, s) => validAddress(s, step.from) && validAddress(s, step.to) && (step.from !== null || step.to !== null)
    && [step.qty !== undefined, step.max !== undefined, step.all === true].filter(Boolean).length === 1
    && [step.qty, step.max].every(v => v === undefined || isCount(v))
    && (step.ifNone === undefined || text(step.ifNone)),
  run(s, p, step, plan) {
    let n;
    if (step.qty !== undefined) n = step.qty;
    else if (step.from === null) n = step.max ?? 0;
    else n = step.all ? s.ledger.get(step.from) : Math.min(step.max, s.ledger.get(step.from));
    s.ledger.move(step.from, step.to, n);
    plan.vars.moved = n;
    if (n === 0 && step.ifNone !== undefined) return {end: step.ifNone};
  }
});

function walletOf(s, ref) {
  const [kind, id] = ref.split(':');
  if (kind === 'purse' && s.families[id]) return {get: () => s.families[id].purse, set: v => { s.families[id].purse = v; }};
  if (kind === 'budget' && s.mandates[id]) return {get: () => s.mandates[id].budget, set: v => { s.mandates[id].budget = v; }, book: s.mandates[id]};
  if (kind === 'route' && Object.hasOwn(s.routes ?? {}, id)) return {get: () => s.routes[id].budget, set: v => { s.routes[id].budget = v; }, book: s.routes[id]};
  return null;
}
// 즉시 지갑 이동. from/to: null | 'purse:가문' | 'budget:건물' | 'route:노선'. 운영비에서 나가면 그 장부(위임·노선)의 spent도 더한다.
registerStep('pay', {
  wait: false,
  validate: (step, s) => isCount(step.amount) && [step.from, step.to].every(r => r === null || (typeof r === 'string' && walletOf(s, r)))
    && (step.from !== null || step.to !== null),
  run(s, p, step) {
    if (step.from !== null) {
      const from = walletOf(s, step.from);
      if (from.get() < step.amount) throw new Error('Insufficient funds');
      from.set(from.get() - step.amount);
      if (from.book) from.book.spent += step.amount;
    }
    if (step.to !== null) { const to = walletOf(s, step.to); to.set(to.get() + step.amount); }
  }
});

// 시장에 판다. 수량 = min(max, 가진 수량). 한 개씩 차례로 값을 매긴다(팔수록 시세가 내려간다):
// i번째 값 = 재고가 (현재 + i)일 때 bid + 가문 premiums(premium:false면 bid만). total = 실제 합.
// 대금은 family 지갑으로, 팔린 물품은 시장 상인(seller)에게로 간다. counter가 있으면 집계에 더하고,
// shop이 있으면 그 건물 mandates[shop].income에, route가 있으면 노선 income·plan.vars.tripIncome에 대금을 더하고, mandate가 있으면 그 위임의 sales·lastSale을 갱신한다.
// text 변수: qty unit(평균 내림, 0개면 판매 전 값) total oldPrice price.
registerStep('sell', {
  wait: false,
  validate: (step, s) => Object.hasOwn(markets, step.market) && Object.hasOwn(items, step.item) && step.from !== null
    && validAddress(s, step.from) && Object.hasOwn(s.families, step.family)
    && ((step.max === undefined) !== (step.all === undefined)) && (step.max === undefined || isCount(step.max))
    && optionalBool(step.premium) && (step.counter === undefined || text(step.counter))
    && (step.mandate === undefined || Object.hasOwn(s.mandates, step.mandate))
    && (step.shop === undefined || Object.hasOwn(s.mandates, step.shop))
    && (step.route === undefined || Object.hasOwn(s.routes, step.route)) && text(step.text),
  run(s, p, step, plan) {
    // 금난전(5단계): 다른 가문이 금한 시장·물품이면 팔지 않는다(재고 그대로, 일지 한 줄). AI 가문은 기록하지 않는다.
    const banned = banBar(s, step.family, step.market, step.item);
    if (banned) {
      Object.assign(plan.vars, {qty: 0, unit: 0, total: 0, oldPrice: bid(s, step.market, step.item), price: bid(s, step.market, step.item)});
      if (!s.families[step.family].ai) note(s, banned.replace('팔 수 없습니다.', '팔지 못했다.'));
      return;
    }
    const have = s.ledger.get(step.from);
    const count = step.all ? have : Math.min(step.max, have);
    const oldPrice = bid(s, step.market, step.item);
    const premium = step.premium === false ? 0 : premiumOf(s, step.family, step.market, step.item);
    const stock = stockOf(s, step.market, step.item);
    let total = 0;
    for (let i = 0; i < count; i++) total += bid(s, step.market, step.item, stock + i) + premium;
    total = tradeTotal(p, total, s);   // 셈 능력 보정(3이면 그대로)
    const rep = reputation(s, townOfMarket(step.market), step.family);   // 고을 평판 보정(0이면 계산 생략)
    if (rep !== 0) total = Math.max(0, total + Math.trunc(total * rep / relationRules.reputation.price));
    // E-9b: core 위임 판매(step.mandate, 플레이어 가문)는 대금에서 관리 수수료를 떼고(사라짐) 나머지만 받는다.
    const fee = s.mode === 'core' && step.mandate !== undefined && !s.families[step.family].ai ? Math.round(total * mandateFee) : 0;
    total -= fee;
    const unitPrice = count ? Math.floor(total / count) : oldPrice + premium;
    s.ledger.move(step.from, address('market', step.market, 'seller', step.item), count);
    if (step.counter) s.counters[step.counter] += count;
    s.families[step.family].purse += total;
    if (count > 0) gainXp(p, kinRules.xp.trade, s);
    Object.assign(plan.vars, {qty: count, unit: unitPrice, total, fee, oldPrice, price: bid(s, step.market, step.item)});
    if (!(step.route && count === 0)) note(s, fillText(step.text, textVars(s, p, plan)) + (fee > 0 ? ' (수수료 곡식 ' + fee + '말)' : ''));
    if (step.shop) s.mandates[step.shop].income += total;
    if (step.route) {
      s.routes[step.route].income += total;
      plan.vars.tripIncome = (plan.vars.tripIncome ?? 0) + total;
    }
    if (step.mandate) {
      const mandate = s.mandates[step.mandate];
      mandate.sales++;
      mandate.lastSale = {time: s.time, quantity: count, unitPrice, total};
    }
  }
});

// 시장에서 산다. 실행 순간 한 개씩 차례로 ask를 치르며 qty개(재고 한도)를 사되, wallet이 모자라면 살 수 있는 만큼만(0이면 0).
// route가 있으면 routes[route].spent에 지불액을 더하고 plan.vars.loaded(처음 실은 수)를 정한다. ifNone이 있고 0개를 샀으면 계획을 그 문구로 끝낸다.
// 물품은 시장 상인(seller)에게서 to로 온다. shop이 있으면 mandates[shop].spent에 지불액을 직접 더한다(pay 단계의 spent 규칙을 쓰지 않는다).
// plan.vars에 qty·total. text가 있으면 기록한다.
registerStep('buy', {
  wait: false,
  validate: (step, s) => Object.hasOwn(markets, step.market) && Object.hasOwn(items, step.item) && isCount(step.qty)
    && step.to !== null && validAddress(s, step.to) && typeof step.wallet === 'string' && Boolean(walletOf(s, step.wallet))
    && (step.shop === undefined || Object.hasOwn(s.mandates, step.shop)) && (step.route === undefined || Object.hasOwn(s.routes, step.route))
    && (step.text === undefined || text(step.text)) && (step.ifNone === undefined || text(step.ifNone)),
  run(s, p, step, plan) {
    const wallet = walletOf(s, step.wallet);
    const {qty, total} = affordable(s, step.market, step.item, step.qty, wallet.get(), buyMult(s, p));
    s.ledger.move(address('market', step.market, 'seller', step.item), step.to, qty);
    wallet.set(wallet.get() - total);
    if (qty > 0) gainXp(p, kinRules.xp.trade, s);
    if (step.shop) s.mandates[step.shop].spent += total;
    if (step.route) {
      s.routes[step.route].spent += total;
      plan.vars.loaded ??= qty;
    }
    Object.assign(plan.vars, {qty, total});
    if (qty === 0 && step.ifNone !== undefined) return {end: step.ifNone};
    if (step.text && !(step.route && qty === 0)) note(s, fillText(step.text, textVars(s, p, plan)));
  }
});

// 즉시: 공사 시작(works 설정). to = {type, level}, labor = 노동초.
registerStep('startWorks', {
  wait: false,
  validate: step => knownPlace(step.place) && step.to && typeof step.to.type === 'string' && Number.isSafeInteger(step.to.level)
    && step.to.level >= 1 && Number.isFinite(step.labor) && step.labor > 0,
  run: (s, p, step) => startWorks(s, step.place, step.to, step.labor)
});
// 즉시: 문서 주인·취득 시각 설정. 사용료 일수는 0부터 센다.
registerStep('transfer', {
  wait: false,
  validate: (step, s) => knownPlace(step.place) && Object.hasOwn(s.families, step.family),
  run(s, p, step) { Object.assign(s.properties[step.place], {owner: step.family, acquiredAt: s.time, rentDays: 0, asking: null}); delete s.properties[step.place].seller; }
});
// 즉시: 건물 투자액 증가.
registerStep('invest', {
  wait: false,
  validate: step => knownPlace(step.place) && isCount(step.amount),
  run: (s, p, step) => { s.buildings[step.place].invested += step.amount; }
});

// 집계 증가. by는 수 또는 'moved'(직전 move가 옮긴 수량).
registerStep('count', {
  wait: false,
  validate: (step, s) => Object.hasOwn(s.counters, step.key) && (isCount(step.by) || step.by === 'moved'),
  run(s, p, step, plan) { s.counters[step.key] += step.by === 'moved' ? plan.vars.moved : step.by; }
});

registerStep('note', {
  wait: false,
  validate: step => text(step.text),
  run(s, p, step, plan) { note(s, fillText(step.text, textVars(s, p, plan))); }
});

// 집계 값 지정. value는 수 또는 'today'(오늘 날짜).
registerStep('set', {
  wait: false,
  validate: (step, s) => Object.hasOwn(s.counters, step.key) && (isCount(step.value) || step.value === 'today'),
  run(s, p, step) { s.counters[step.key] = step.value === 'today' ? clock(s).day : step.value; }
});

// 현재 계획을 다른 행동의 계획으로 바꾸고 같은 tick의 남은 시간으로 이어간다.
registerStep('chain', {
  wait: false,
  validate: step => text(step.action) && (step.args === undefined || (step.args && typeof step.args === 'object')),
  run: (s, p, step) => ({chain: {action: step.action, args: step.args ?? {}}})
});

// 사건 갈고리 호출: eventHooks[event].signal(s, person, name)
registerStep('signal', {
  wait: false,
  validate: step => text(step.event) && text(step.name),
  run(s, p, step) { eventHooks[step.event]?.signal?.(s, p, step.name); }
});

// 즉시: 혼담 한 번의 마음 얻기(how: courtWays 중 하나, 상대는 resident 또는 person 중 하나). rng 없음.
registerStep('courtGain', {
  wait: false,
  validate: step => courtWays.includes(step.how) && (text(step.resident) !== text(step.person)),
  run(s, p, step) { applyCourt(s, p, step); }
});
// 즉시: 경험치 amount를 얻는다(가족만).
registerStep('xp', {
  wait: false,
  validate: step => isCount(step.amount) && step.amount > 0,
  run: (s, p, step) => gainXp(p, step.amount, s)
});
// 즉시: 선물 효과. holder(사람·이웃)의 호감을 gain만큼 올린다. 같은 holder에게 같은 가문은 하루 한 번(이미 했으면 헛걸음).
registerStep('opinion', {
  wait: false,
  validate: (step, s) => text(step.holder) && isCount(step.gain) && step.gain > 0
    && (neighborOf(step.holder) !== null || s.people.some(q => q.id === step.holder)),
  run(s, p, step) {
    const day = clock(s).day, who = neighborOf(step.holder) ?? s.people.find(q => q.id === step.holder);
    if (!who || who.family === p.family || giftedToday(s, step.holder, p.family, day)) return;
    markGifted(s, step.holder, p.family, day);
    addOpinion(s, step.holder, p.family, step.gain);
    note(s, p.name + josa(p.name, '이/가') + ' ' + who.name + '에게 선물을 건넸다.');
  }
});
// 즉시: 소문 만들기(what: 소문 종류, 4-2는 헐뜯기만 계획에서 쓴다). 헐뜯기는 같은 가문이 오늘 이미 했으면 헛걸음.
registerStep('rumor', {
  wait: false,
  validate: (step, s) => text(step.what) && Object.hasOwn(relationRules.kinds, step.what)
    && (step.what !== 'slander' || (Object.hasOwn(s.families, step.about) && !s.families[step.about].extinct)),
  run(s, p, step) {
    if (step.what === 'slander') {
      if (slandered(s, p.family, clock(s).day)) return;
      spread(s, 'slander', {actor: p.family, about: step.about, place: p.at, heard: slanderHeard(p)});
      slanderCase?.(s, p, step.about);
    } else spread(s, step.what, {actor: p.family, about: step.about ?? null, place: p.at});
  }
});
// 즉시: 아이 갖기 시도. rng 한 번(engine/kin.mjs).
registerStep('conceive', {
  wait: false,
  validate: () => true,
  run(s, p) { tryConceive(s, p); }
});

// ---- 불러오기 검사용 -----------------------------------------------------
export function validPlan(plan, s) {
  if (!plan || typeof plan !== 'object' || !text(plan.action) || !Array.isArray(plan.steps) || plan.steps.length === 0) return false;
  if (!Number.isSafeInteger(plan.i) || plan.i < 0 || plan.i >= plan.steps.length) return false;
  if (![plan.remaining, plan.duration].every(n => Number.isFinite(n) && n >= 0) || plan.remaining > plan.duration) return false;
  if (!plan.args || typeof plan.args !== 'object' || !plan.vars || typeof plan.vars !== 'object' || !Array.isArray(plan.undo)) return false;
  if (plan.done !== undefined && typeof plan.done !== 'string') return false;
  const ok = list => list.every(step => step && Object.hasOwn(kinds, step.kind) && kinds[step.kind].validate(step, s));
  if (!ok(plan.steps) || !ok(plan.undo) || plan.undo.some(step => kinds[step.kind].wait)) return false;
  return kinds[plan.steps[plan.i].kind].wait;
}
// 사람의 위치와 현재 단계가 어긋나지 않는지(작업 장소 등).
export function personHolds(p) {
  const step = currentStep(p);
  return !step || !kinds[step.kind].holds || kinds[step.kind].holds(step, p);
}
