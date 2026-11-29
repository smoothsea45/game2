// 시뮬레이션 조립: fresh, loadGame, tick, command, options.
// 규칙은 engine/ 모듈과 data/*.mjs에 있고, 여기서는 시나리오에서 상태를 만들고 순서를 맞춘다.
import {scenario} from './data/scenario-hanji.mjs';
import {items} from './data/items.mjs';
import {markets} from './data/markets.mjs';
import {places, finitePoint, doorstep, validTravel} from './world.mjs';
import {freshProperties, settlePlotRent, validProperties} from './estate.mjs';
import {Ledger, address} from './engine/ledger.mjs';
import {clock, currentStep, eventHooks, interruptible, isCount, marketPrice, note, personHolds, progress, validPlan, cargoCount, carried}
  from './engine/steps.mjs';
import {actions, startAction} from './engine/actions.mjs';
import {changeMandate, freshMandates, runMandates, validMandates, workshopStatus as mandateStatus} from './engine/manager.mjs';
import {isAiPerson, runAi} from './engine/ai.mjs';
import './opportunity.mjs';
export {places, roads, districtName} from './world.mjs';
export {clock};

export const people = Object.fromEntries(scenario.people.map(p => [p.id, {name: p.name, role: p.role}]));
export const price = (s, market = 'market') => marketPrice(s, market, 'paper');
const SIMULATION_STEP = 1 / 64;
const personOrder = scenario.people.map(p => p.id);

// ---- 장부 ----------------------------------------------------------------
// owner는 가문이거나 시장·관아, 장소가 있으면 그 장소의 보관 역할, 장소가 비면 role은 인물 id.
function ledgerRule(s) {
  return a => {
    if (!Object.hasOwn(s.families, a.owner) && !['market', 'office'].includes(a.owner)) return false;
    if (!Object.hasOwn(items, a.item)) return false;
    if (a.place === '') return s.people.some(p => p.id === a.role);
    return Object.hasOwn(places, a.place) && places[a.place].storageRoles.includes(a.role);
  };
}
// validate 콜백은 저장에 들어가지 않게(그리고 상태 비교에 끼지 않게) 열거되지 않는 속성으로 둔다.
function makeLedger(s, rows = {}) {
  const validate = ledgerRule(s);
  const ledger = Ledger.fromObject(rows, {validate});
  Object.defineProperty(ledger, 'validate', {value: validate, enumerable: false, writable: true, configurable: true});
  return ledger;
}

// ---- 호환 값(8절) ---------------------------------------------------------
// 화면과 테스트가 읽는 값. 열거되지 않는 계산 속성이라 저장에는 들어가지 않는다.
const legacyHolders = {
  workshop:['workshop', 'shelf'], 'workshop:reserved':['workshop', 'reserved'], market:['market', 'seller'],
  marketPickup:['market', 'pickup'], porter:['', 'porter'], stall:['market', 'stall'],
  rivalShop:['rival', 'shelf'], rival:['', 'rival'], office:['market', 'office']
};
function decorate(s) {
  const define = (target, key, get, set) => Object.defineProperty(target, key, {get, set, configurable: true, enumerable: false});
  const stock = (place, role, item, owner = 'player') => () => s.ledger.get(address(owner, place, role, item));
  define(s, 'agents', () => s.people);
  define(s, 'grain', () => s.families.player.purse, v => { s.families.player.purse = v; });
  define(s, 'bark', stock('workshop', 'shelf', 'bark'));
  define(s, 'paper', stock('workshop', 'shelf', 'paper'));
  define(s, 'stock', stock('market', 'stall', 'paper'));
  define(s, 'supply', stock('market', 'seller', 'paper', 'market'));
  define(s, 'workshop', () => s.mandates.workshop);
  define(s, 'opportunity', () => s.events.yangjuAppointment);
  for (const key of Object.keys(s.counters)) define(s, key, () => s.counters[key], v => { s.counters[key] = v; });
  const event = s.events.yangjuAppointment;
  if (event) define(event, 'rivalPurse', () => s.families.rival.purse, v => { s.families.rival.purse = v; });
  for (const p of s.people) {
    const plan = () => p.plans[0], step = () => currentStep(p);
    define(p, 'task', () => step()?.tag ?? 'idle');
    define(p, 'mode', () => step()?.kind === 'walk' ? 'walk' : step()?.kind === 'work' ? 'work' : 'idle');
    define(p, 'action', () => step() ? (step().label ?? p.status) : p.status);
    define(p, 'remaining', () => step()?.kind === 'work' ? plan().remaining : 0);
    define(p, 'duration', () => step()?.kind === 'work' ? plan().duration : 0);
    define(p, 'cargo', () => cargoCount(s, p));
    define(p, 'cargoItem', () => Object.keys(carried(s, p))[0] ?? null);
    // 남은 제작 횟수: 진행 중 1회 포함. 제작자가 아니면 0.
    define(p, 'batchesLeft', () => plan() ? plan().steps.slice(plan().i).filter(x => x.kind === 'work' && x.tag === 'craft').length : 0);
  }
  return s;
}
export function inventoryAt(s, owner, holder, item) {
  const legacy = legacyHolders[holder];
  if (!legacy) return 0;
  return s.ledger.entries({owner, place: legacy[0], role: legacy[1], item}).reduce((sum, row) => sum + row.quantity, 0);
}
const oldRow = e => ({owner: e.owner, placeId: e.place || null, holder: e.role, item: e.item, quantity: e.quantity});
export const inventoryRows = s => s.ledger.entries().map(oldRow);
export function holdingsAtPlace(s, placeId) {
  return Object.hasOwn(places, placeId) ? s.ledger.entries({place: placeId}).map(oldRow) : [];
}
export const workshopStatus = (s, id = 'workshop') => mandateStatus(s, id);

// ---- 새 게임 ----------------------------------------------------------------
function freshPerson(def) {
  const p = {id: def.id, name: def.name, role: def.role, family: def.family, look: def.look};
  for (const key of ['portrait', 'head', 'job', 'carry', 'doorOffset']) if (def[key] !== undefined) p[key] = structuredClone(def[key]);
  return Object.assign(p, doorstep(def.id, def.start), {at: def.start, target: null, heading: Math.PI / 4, path: [], status: '명령 대기', plans: []});
}
function freshFamilies() {
  const families = {};
  for (const [id, def] of Object.entries(scenario.families)) {
    const premiums = {};
    for (const [market, rules] of Object.entries(markets)) {
      premiums[market] = Object.fromEntries(Object.entries(rules).filter(([, rule]) => rule?.base !== undefined).map(([item]) => [item, 0]));
    }
    families[id] = {name: def.name, purse: def.purse, ...(def.ai ? {ai: def.ai} : {}), premiums};
  }
  return families;
}
export function fresh() {
  const s = {version: 5, time: 0, timeRemainder: 0, speed: 1, families: freshFamilies(), mandates: freshMandates(),
    properties: freshProperties(), ledger: null, people: scenario.people.map(freshPerson),
    counters: {sold: 0, crafted: 0, delivered: 0, rivalSales: 0, contractDay: 0}, events: {},
    log: [{time: 0, text: '한성의 새벽 장이 섰다. 오늘 첫 한지를 지어 내다 팔자.'}]};
  s.ledger = makeLedger(s);
  for (const [addr, qty] of scenario.stock) s.ledger.produce(addr, qty);
  for (const name of scenario.events) s.events[name] = eventHooks[name].fresh(s);
  decorate(s);
  runAi(s);
  return s;
}

// ---- 불러오기 (구조만 검사) -------------------------------------------------
const knownPlace = id => id === null || (typeof id === 'string' && Object.hasOwn(places, id));
const str = v => typeof v === 'string' && v.length > 0;
function validFamilies(s) {
  const ids = Object.keys(scenario.families), f = s.families;
  if (!f || typeof f !== 'object' || Object.keys(f).length !== ids.length || !ids.every(id => Object.hasOwn(f, id))) return false;
  return ids.every(id => {
    const fam = f[id];
    if (!fam || !str(fam.name) || !isCount(fam.purse) || fam.ai !== scenario.families[id].ai) return false;
    return Object.entries(markets).every(([market, rules]) => Object.entries(rules).filter(([, rule]) => rule?.base !== undefined)
      .every(([item]) => isCount(fam.premiums?.[market]?.[item])));
  });
}
function validPerson(s, p) {
  const def = scenario.people.find(d => d.id === p?.id);
  if (!def || p.family !== def.family || ![p.name, p.role, p.look].every(str) || !Object.hasOwn(s.families, p.family)) return false;
  if (p.head !== undefined && typeof p.head !== 'boolean') return false;
  if (p.portrait !== undefined && !str(p.portrait)) return false;
  if (p.doorOffset !== undefined && !Number.isFinite(p.doorOffset)) return false;
  if (p.job !== undefined && !(knownPlace(p.job?.place) && p.job.place !== null && str(p.job.as))) return false;
  if (p.carry !== undefined && !(p.carry && typeof p.carry === 'object' && Object.entries(p.carry).every(([item, n]) => Object.hasOwn(items, item) && isCount(n)))) return false;
  return Number.isFinite(p.heading) && str(p.status) && knownPlace(p.at) && knownPlace(p.target) && Array.isArray(p.path) && Array.isArray(p.plans);
}
const validLog = log => Array.isArray(log) && log.every(v => v && Number.isFinite(v.time) && typeof v.text === 'string');
export function loadGame(text) {
  try {
    const s = JSON.parse(text);
    if (s?.version !== 5 || !Number.isFinite(s.time) || s.time < 0 || ![0, 1, 2, 4].includes(s.speed)
      || !Number.isFinite(s.timeRemainder) || s.timeRemainder < 0 || s.timeRemainder >= SIMULATION_STEP
      || !validLog(s.log) || !validFamilies(s)) return null;
    if (!Array.isArray(s.people) || s.people.length !== personOrder.length || !s.people.every(p => validPerson(s, p))
      || new Set(s.people.map(p => p.id)).size !== personOrder.length) return null;
    s.people.sort((a, b) => personOrder.indexOf(a.id) - personOrder.indexOf(b.id));
    s.ledger = makeLedger(s, s.ledger);
    const counterKeys = ['sold', 'crafted', 'delivered', 'rivalSales', 'contractDay'];
    if (!s.counters || Object.keys(s.counters).length !== counterKeys.length || !counterKeys.every(k => isCount(s.counters[k]))) return null;
    if (!validMandates(s) || !validProperties(s)) return null;
    if (!s.people.every(p => p.plans.every(plan => validPlan(plan, s)))) return null;
    if (!s.events || Object.keys(s.events).length !== scenario.events.length || !scenario.events.every(name => Object.hasOwn(s.events, name))) return null;
    decorate(s);
    if (!s.people.every(p => validTravel(p) && personHolds(p))) return null;
    if (!scenario.events.every(name => eventHooks[name].validate(s, s.events[name]))) return null;
    return s;
  } catch { return null; }
}

// ---- tick -------------------------------------------------------------------
// 한 단계마다: 시장 소모·날 바뀜 입고 -> 사건 -> 토지 사용료 -> 인물(시나리오 순서) -> 관리인 -> AI
function marketTurn(s, oldTime, oldDay) {
  const newDay = clock(s).day !== oldDay;
  for (const [market, rules] of Object.entries(markets)) {
    for (const [item, rule] of Object.entries(rules)) {
      const seller = address('market', market, 'seller', item);
      if (rule?.decayEvery && Math.floor(oldTime / rule.decayEvery) < Math.floor(s.time / rule.decayEvery) && s.ledger.get(seller) > 0) {
        s.ledger.consume(seller, 1);
      }
    }
  }
  if (!newDay) return;
  for (const [market, rules] of Object.entries(markets)) {
    for (const [item, rule] of Object.entries(rules)) {
      if (!rule?.restockDaily) continue;
      const seller = address('market', market, 'seller', item);
      const arriving = Math.min(rule.restockDaily, rule.cap - s.ledger.get(seller));
      if (arriving > 0) s.ledger.produce(seller, arriving);
    }
  }
}
export function tick(s, seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0 || s.speed === 0) return;
  // Browser frames supply scaled seconds. Bank the partial step so a slower
  // screen, a speed change or a reload cannot move the next settlement.
  const accruedSteps = (s.timeRemainder + seconds) / SIMULATION_STEP;
  const nearest = Math.round(accruedSteps);
  const tolerance = 32 * Number.EPSILON * Math.max(1, accruedSteps);
  const aligned = nearest > 0 && Math.abs(accruedSteps - nearest) <= tolerance ? nearest : accruedSteps;
  const steps = Math.floor(aligned);
  s.timeRemainder = (aligned - steps) * SIMULATION_STEP;
  for (let step = 0; step < steps; step++) {
    const oldTime = s.time, oldDay = clock(s).day;
    s.time += SIMULATION_STEP;
    marketTurn(s, oldTime, oldDay);
    for (const name of Object.keys(s.events)) eventHooks[name]?.tick?.(s);
    settlePlotRent(s, note);
    for (const p of s.people) progress(s, p, SIMULATION_STEP);
    runMandates(s);
    runAi(s);
  }
}

// ---- 명령·선택지 --------------------------------------------------------------
const result = (ok, message) => ({ok, message});
const personOf = (s, id) => s.people.find(p => p.id === id);
export function options(s, id) {
  const p = personOf(s, id);
  if (!p || isAiPerson(s, p)) return [];
  const make = (name, choice) => ({id: name, ...choice});
  const out = [];
  const cancel = actions.cancel.option(s, p);
  if (cancel) out.push(make('cancel', cancel));
  for (const name of Object.keys(s.events)) out.push(...(eventHooks[name]?.options?.(s, p) ?? []));
  for (const [name, action] of Object.entries(actions)) {
    if (name === 'cancel' || !action.option || !action.who?.(p, s)) continue;
    const choice = action.option(s, p);
    if (choice) out.push(make(name, choice));
  }
  return out;
}
export function workshopCommand(s, cmd, amount = 5, id = 'workshop') {
  const response = changeMandate(s, cmd, amount, id);
  if (response.ok) note(s, response.message);
  return response;
}
// 직원에게 직접 지시하면 그 직원 건물의 위임만 멈춘다.
function manualControl(s, p) {
  const mandate = p.job && s.mandates[p.job.place];
  if (mandate?.enabled) {
    mandate.enabled = false; mandate.manualPause = true;
    note(s, '직원에게 직접 지시해 공방 운영 위임을 멈췄다.');
  }
}
export function command(s, id, cmd, target) {
  const p = personOf(s, id);
  if (!p || isAiPerson(s, p)) return result(false, '경쟁 상인은 자기 가문의 지시를 따릅니다.');
  if (cmd === 'move') {
    if (!interruptible(p)) return result(false, '맡은 작업을 마친 뒤 이동할 수 있습니다.');
    const named = typeof target === 'string';
    if (named ? !Object.hasOwn(places, target) : !finitePoint(target)) return result(false, '길이나 건물을 선택하세요.');
    manualControl(s, p);
    startAction(s, p, 'move', {target: named ? target : {x: target.x, z: target.z}});
    return result(true, named ? places[target].name + ' 이동 지시' : '이동 지시');
  }
  for (const name of Object.keys(s.events)) {
    const response = eventHooks[name]?.command?.(s, p, cmd, target);
    if (response) return response;
  }
  const option = options(s, id).find(o => o.id === cmd);
  if (!option?.enabled) return result(false, option ? option.detail : '이 인물에게 맞는 명령을 선택하세요.');
  manualControl(s, p);
  const action = actions[cmd];
  if (action.exec) return action.exec(s, p);
  startAction(s, p, cmd);
  return result(true, option.label + ' · ' + (p.mode === 'idle' ? '완료' : '지시함'));
}
