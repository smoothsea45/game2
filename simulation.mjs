// 시뮬레이션 조립: fresh, loadGame, tick, command, options.
// 규칙은 engine/ 모듈과 data/*.mjs에 있고, 여기서는 시나리오에서 상태를 만들고 순서를 맞춘다.
import {scenario as hanji} from './data/scenario-hanji.mjs';
import {items} from './data/items.mjs';
import {markets} from './data/markets.mjs';
import {places, finitePoint, doorstep, validTravel, useScenario, activeScenario as scenario} from './world.mjs';
import {freshProperties, settlePlotRent, validProperties} from './estate.mjs';
import {Ledger, address} from './engine/ledger.mjs';
import {freshBuildings, typeOf, validBuildings} from './engine/buildings.mjs';
import {clock, eventHooks, headOf, interruptible, isCount, note, personHolds, personView as viewOf, progress, validPlan}
  from './engine/steps.mjs';
import {actions, startAction} from './engine/actions.mjs';
import {changeMandate, freshMandates, runMandates, validMandates, workshopStatus as mandateStatus} from './engine/manager.mjs';
import {payDay} from './engine/payroll.mjs';
import {changeRoute, runRoutes, validRoutes} from './engine/trade.mjs';
import {bid, marketTurn} from './engine/market.mjs';
import {isAiPerson, runAi} from './engine/ai.mjs';
import './opportunity.mjs';
export {places, roads, districtName} from './world.mjs';
export {clock, headOf};

export const price = (s, market = 'market') => bid(s, market, 'paper');
const SIMULATION_STEP = 1 / 64;
// 시나리오 등록부. 저장에는 시나리오 id만 남고, 불러올 때 여기서 찾는다.
const scenarios = {[hanji.id]: hanji};
export function registerScenario(scn) {
  if (scenarios[scn.id] && scenarios[scn.id] !== scn) throw new Error('Scenario id already registered: ' + scn.id);
  scenarios[scn.id] = scn;
}

// ---- 장부 ----------------------------------------------------------------
// owner는 가문이거나 시장·관아, 장소가 있으면 그 장소의 보관 역할, 장소가 비면 role은 인물 id.
function ledgerRule(s) {
  return a => {
    if (!Object.hasOwn(s.families, a.owner) && !['market', 'office'].includes(a.owner)) return false;
    if (!Object.hasOwn(items, a.item)) return false;
    if (a.place === '') return s.people.some(p => p.id === a.role);
    // 보관 칸은 그 장소의 현재 업종이 정한다. 클로저는 s.buildings를 그때그때 읽는다.
    return Boolean(typeOf(s, a.place)?.storage.includes(a.role));
  };
}
// validate 콜백은 저장에 들어가지 않게(그리고 상태 비교에 끼지 않게) 열거되지 않는 속성으로 둔다.
function makeLedger(s, rows = {}) {
  const validate = ledgerRule(s);
  const ledger = Ledger.fromObject(rows, {validate});
  Object.defineProperty(ledger, 'validate', {value: validate, enumerable: false, writable: true, configurable: true});
  return ledger;
}

// ---- 읽기 함수 -------------------------------------------------------------
// 화면과 테스트가 읽는 계산 값. 상태 객체에는 아무것도 붙이지 않는다.
export function personView(s, who) {
  const p = typeof who === 'string' ? s.people.find(q => q.id === who) : who;
  return p ? viewOf(s, p) : null;
}
// 화면이 쓰는 재고 묶음(장부 주소 조건). 합계는 held로 읽는다.
export const spots = {
  shopBark: {owner: 'player', place: 'workshop', role: 'shelf', item: 'bark'},
  shopPaper: {owner: 'player', place: 'workshop', role: 'shelf', item: 'paper'},
  reservedBark: {owner: 'player', place: 'workshop', role: 'reserved', item: 'bark'},
  stallPaper: {owner: 'player', place: 'market', role: 'stall', item: 'paper'},
  pickupBark: {owner: 'player', place: 'market', role: 'pickup', item: 'bark'},
  marketBark: {owner: 'market', place: 'market', role: 'seller', item: 'bark'},
  marketPaper: {owner: 'market', place: 'market', role: 'seller', item: 'paper'}
};
// 인물이 든 짐: 장부 주소 `owner::<인물id>:item`
export const carrying = (owner, personId, item) => ({owner, place: '', role: personId, item});
export const held = (s, spot) => s.ledger.entries(spot).reduce((sum, row) => sum + row.quantity, 0);
const rowOf = e => ({owner: e.owner, placeId: e.place || null, holder: e.role, item: e.item, quantity: e.quantity});
export function holdingsAtPlace(s, placeId) {
  return Object.hasOwn(places, placeId) ? s.ledger.entries({place: placeId}).map(rowOf) : [];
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
    families[id] = {name: def.name, purse: def.purse, ...(def.ai ? {ai: def.ai} : {}), premiums, ...(def.ai ? {goal: null} : {})};
  }
  return families;
}
export function fresh(scn = hanji) {
  registerScenario(scn);
  useScenario(scn);
  const s = {version: 7, scenario: scn.id, time: 0, timeRemainder: 0, speed: 1, families: freshFamilies(), buildings: freshBuildings(), mandates: null,
    properties: freshProperties(), ledger: null, people: scenario.people.map(freshPerson),
    routes: {}, counters: {sold: 0, crafted: 0, delivered: 0, contractDay: 0, hired: 0, routes: 0}, events: {},
    log: [{time: 0, text: '한성의 새벽 장이 섰다. 오늘 첫 한지를 지어 내다 팔자.'}]};
  s.mandates = freshMandates(s);
  s.ledger = makeLedger(s);
  for (const [addr, qty] of scenario.stock) s.ledger.produce(addr, qty);
  for (const name of scenario.events) s.events[name] = eventHooks[name].fresh(s);
  runAi(s, act);
  return s;
}

// ---- 불러오기 (구조만 검사) -------------------------------------------------
const knownPlace = id => id === null || (typeof id === 'string' && Object.hasOwn(places, id));
const str = v => typeof v === 'string' && v.length > 0;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
function validGoal(g) {
  if (g === null) return true;
  if (!isObj(g) || Object.keys(g).length !== 3 || !['action', 'target', 'at'].every(k => Object.hasOwn(g, k))) return false;
  if (typeof g.action !== 'string' || !Object.hasOwn(actions, g.action) || !knownPlace(g.at) || g.at === null) return false;
  if (g.action !== 'hire') return g.target === null;
  const t = g.target;
  if (t === null) return true;
  if (!isObj(t)) return false;
  const keys = Object.keys(t);
  return (keys.length === 1 && keys[0] === 'route' && str(t.route)) || (keys.length === 2 && str(t.place) && str(t.as) && Object.hasOwn(places, t.place));
}
function validFamilies(s) {
  const ids = Object.keys(scenario.families), f = s.families;
  if (!f || typeof f !== 'object' || Object.keys(f).length !== ids.length || !ids.every(id => Object.hasOwn(f, id))) return false;
  return ids.every(id => {
    const fam = f[id];
    if (!fam || !str(fam.name) || !isCount(fam.purse) || fam.ai !== scenario.families[id].ai) return false;
    // goal: AI 가문만 가진다. null 또는 {action(등록된 행동), target, at(알려진 장소)}
    if (fam.ai ? !validGoal(fam.goal) : Object.hasOwn(fam, 'goal')) return false;
    return Object.entries(markets).every(([market, rules]) => Object.entries(rules).filter(([, rule]) => rule?.base !== undefined)
      .every(([item]) => isCount(fam.premiums?.[market]?.[item])));
  });
}
// 고용 인물 id: hire-N (N = 고용 순번). 시나리오 인물이 아니면 이 꼴이어야 한다.
const hireIndex = id => { const m = typeof id === 'string' ? /^hire-(0|[1-9]\d*)$/.exec(id) : null; return m ? Number(m[1]) : null; };
// 직무: 건물에 묶인 {place, as} 또는 수레꾼 {route, as:'carter'}(가주는 수레꾼이 될 수 없다)
function validJob(p) {
  const job = p.job;
  if (!job || typeof job !== 'object') return false;
  if (job.route === undefined) return knownPlace(job.place) && job.place !== null && str(job.as);
  return Object.keys(job).length === 2 && str(job.route) && job.as === 'carter' && p.head !== true;
}
function validPerson(s, p) {
  const def = scenario.people.find(d => d.id === p?.id);
  if (def) {
    if (p.family !== def.family || p.wage !== undefined || p.owed !== undefined) return false;
    if (p.head !== undefined && typeof p.head !== 'boolean') return false;
  } else {
    const n = hireIndex(p?.id);
    if (n === null || !isCount(s.counters?.hired) || n >= s.counters.hired || !Object.hasOwn(s.families, p.family) || p.head !== undefined) return false;
    if (!Number.isSafeInteger(p.wage) || p.wage <= 0 || !isCount(p.owed)) return false;
  }
  if (![p.name, p.role, p.look].every(str) || !Object.hasOwn(s.families, p.family)) return false;
  if (p.portrait !== undefined && !str(p.portrait)) return false;
  if (p.doorOffset !== undefined && !Number.isFinite(p.doorOffset)) return false;
  if (p.job !== undefined && !validJob(p)) return false;
  if (p.carry !== undefined && !(p.carry && typeof p.carry === 'object' && Object.entries(p.carry).every(([item, n]) => Object.hasOwn(items, item) && isCount(n)))) return false;
  return Number.isFinite(p.heading) && str(p.status) && knownPlace(p.at) && knownPlace(p.target) && Array.isArray(p.path) && Array.isArray(p.plans);
}
// 정렬: 시나리오 순서, 그다음 고용 순번 오름차순.
function personRank(id) {
  const i = scenario.people.findIndex(d => d.id === id);
  return i >= 0 ? i : scenario.people.length + hireIndex(id);
}
const validLog = log => Array.isArray(log) && log.every(v => v && Number.isFinite(v.time) && typeof v.text === 'string');
export function loadGame(text) {
  try {
    const s = JSON.parse(text);
    // 시나리오 id가 없는 v5 저장(0-7 이전)은 한지 시나리오다.
    const id = s?.scenario ?? hanji.id;
    const scn = typeof id === 'string' && Object.hasOwn(scenarios, id) ? scenarios[id] : null;
    if (!scn) return null;
    useScenario(scn);
    s.scenario = scn.id;
    if (s?.version !== 7 || !Number.isFinite(s.time) || s.time < 0 || ![0, 1, 2, 4].includes(s.speed)
      || !Number.isFinite(s.timeRemainder) || s.timeRemainder < 0 || s.timeRemainder >= SIMULATION_STEP
      || !validLog(s.log) || !validFamilies(s)) return null;
    if (!validBuildings(s)) return null;
    if (!Array.isArray(s.people) || !s.people.every(p => validPerson(s, p))
      || new Set(s.people.map(p => p.id)).size !== s.people.length
      || !scenario.people.every(d => s.people.some(p => p.id === d.id))) return null;
    s.people.sort((a, b) => personRank(a.id) - personRank(b.id));
    s.ledger = makeLedger(s, s.ledger);
    const counterKeys = ['sold', 'crafted', 'delivered', 'contractDay', 'hired', 'routes'];
    if (!s.counters || Object.keys(s.counters).length !== counterKeys.length || !counterKeys.every(k => isCount(s.counters[k]))) return null;
    if (!validRoutes(s)) return null;
    if (!validMandates(s) || !validProperties(s)) return null;
    if (!s.people.every(p => p.plans.every(plan => validPlan(plan, s)))) return null;
    if (!s.events || Object.keys(s.events).length !== scenario.events.length || !scenario.events.every(name => Object.hasOwn(s.events, name))) return null;
    if (!s.people.every(p => validTravel(p, viewOf(s, p).mode === 'walk') && personHolds(p))) return null;
    if (!scenario.events.every(name => eventHooks[name].validate(s, s.events[name]))) return null;
    return s;
  } catch { return null; }
}

// ---- tick -------------------------------------------------------------------
// 한 단계마다: 시장(수요·입고) -> 새 날이면 일급 -> 사건 -> 토지 사용료 -> 인물(시나리오 순서) -> 관리인 -> 수레 노선 -> AI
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
    const newDay = clock(s).day !== oldDay;
    marketTurn(s, oldTime, newDay);
    if (newDay) payDay(s);
    for (const name of Object.keys(s.events)) eventHooks[name]?.tick?.(s);
    settlePlotRent(s, note);
    for (const p of s.people) progress(s, p, SIMULATION_STEP);
    runMandates(s);
    runRoutes(s);
    runAi(s, act, newDay);
  }
}

// ---- 명령·선택지 --------------------------------------------------------------
const result = (ok, message) => ({ok, message});
const personOf = (s, id) => s.people.find(p => p.id === id);
export function options(s, id) {
  const p = personOf(s, id);
  if (!p || isAiPerson(s, p)) return [];
  return optionsFor(s, p);
}
// 규칙 본문. AI 가주도 같은 선택지를 본다(공정성) — 공개 options만 AI 인물을 막는다.
function optionsFor(s, p) {
  // 행동의 option은 선택지 하나 또는 배열(각 원소 {target?, label, detail, enabled})을 돌려줄 수 있다.
  const make = (name, choice) => (Array.isArray(choice) ? choice : [choice]).map(c => ({id: name, ...c}));
  const out = [];
  const cancel = actions.cancel.option(s, p);
  if (cancel) out.push(...make('cancel', cancel));
  for (const name of Object.keys(s.events)) out.push(...(eventHooks[name]?.options?.(s, p) ?? []));
  for (const [name, action] of Object.entries(actions)) {
    if (name === 'cancel' || !action.option || !action.who?.(p, s)) continue;
    const choice = action.option(s, p);
    if (choice) out.push(...make(name, choice));
  }
  // 품삯이 밀린 인물은 새 일을 받지 않는다(중단·해고·재배정·이동은 허용).
  if (p.owed > 0) for (const o of out) if (!['cancel', 'dismiss', 'assignJob'].includes(o.id)) Object.assign(o, {enabled: false, detail: '품삯이 밀려 일하지 않습니다.'});
  return out;
}
export function workshopCommand(s, cmd, amount = 5, id = 'workshop') {
  const response = changeMandate(s, cmd, amount, id);
  if (response.ok) note(s, response.message);
  return response;
}
// 수레 노선 명령(플레이어 가문 노선만): driver·goods·fund·withdraw·start·stop·once. 성공하면 기록을 남긴다.
export function routeCommand(s, id, action, args = {}) {
  const response = changeRoute(s, id, action, args);
  if (response.ok) note(s, response.message);
  return response;
}
// 직원에게 직접 지시하면 그 직원 건물의 위임만 멈춘다.
function manualControl(s, p) {
  const mandate = p.job && s.mandates[p.job.place];
  if (mandate?.enabled) {
    mandate.enabled = false; mandate.manualPause = true;
    note(s, typeOf(s, p.job.place).words.mandateManual);
  }
}
// 키 순서를 무시한 JSON. 선택지 target과 호출 target을 비교한다(둘 다 없으면 같다).
const sortKeys = v => Array.isArray(v) ? v.map(sortKeys)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v;
const canonical = v => v === undefined ? undefined : JSON.stringify(sortKeys(v));
export function command(s, id, cmd, target) {
  const p = personOf(s, id);
  if (!p || isAiPerson(s, p)) return result(false, '경쟁 상인은 자기 가문의 지시를 따릅니다.');
  return act(s, p, cmd, target);
}
// 내부 명령 경로: 플레이어 command와 같은 규칙(선택지 찾기 -> enabled 확인 -> exec/startAction)이고 AI 차단만 없다.
// AI 가문은 ai.mjs가 이 함수로만 행동한다.
function act(s, p, cmd, target) {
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
  const list = optionsFor(s, p).filter(o => o.id === cmd);
  // target 없이 부르면 같은 행동의 선택지가 하나뿐일 때 그것을 쓴다(가주 거래 {shop} 등).
  if (target === undefined && list.length === 1) target = list[0].target;
  const option = list.find(o => canonical(o.target) === canonical(target));
  if (!option?.enabled) return result(false, option ? option.detail : '이 인물에게 맞는 명령을 선택하세요.');
  const action = actions[cmd];
  if (!action.management) manualControl(s, p);
  if (action.exec) return action.exec(s, p, target ?? {});
  startAction(s, p, cmd, target ?? {});
  return result(true, option.label + ' · ' + (viewOf(s, p).mode === 'idle' ? '완료' : '지시함'));
}
