// 시뮬레이션 조립: fresh, loadGame, tick, command, options.
// 규칙은 engine/ 모듈과 data/*.mjs에 있고, 여기서는 시나리오에서 상태를 만들고 순서를 맞춘다.
import {coinText} from './engine/money.mjs';
import {marketOpen, workHours} from './engine/time.mjs';
import {coreMoney, coreStock} from './data/core-economy.mjs';
import {origins, originIds, originScenario, BONUS_POINTS, ABILITY_BASE, ABILITY_MAX} from './data/core-origins.mjs';
import {scenario as hanji} from './data/scenario-hanji.mjs';
import {originHeadPortrait} from './art.mjs';
import {items} from './data/items.mjs';
import {markets} from './data/markets.mjs';
import {places, finitePoint, doorstep, validTravel, useScenario, activeScenario as scenario} from './world.mjs';
import {freshProperties, settlePlotRent, validProperties} from './estate.mjs';
import {Ledger, address} from './engine/ledger.mjs';
import {freshBuildings, settleCoreProducts, typeOf, validBuildings, wordsOf} from './engine/buildings.mjs';
import {clock, eventHooks, headOf, interruptible, isCount, note, personHolds, personView as viewOf, progress, validPlan}
  from './engine/steps.mjs';
import {actions, startAction, operationOf, ownerOf} from './engine/actions.mjs';
import {changeMandate, fillRefill, freshMandates, runMandates, validMandates, refillShort, workshopStatus as mandateStatus} from './engine/manager.mjs';
import {payDay} from './engine/payroll.mjs';
import {rumorTick} from './engine/rumors.mjs';
import {expireRequests, requestDay} from './engine/requests.mjs';
import {changeRoute, grantCarts, runRoutes, validRoutes} from './engine/trade.mjs';
import {counterTurn} from './engine/counter.mjs';
import {ask, bid, closeQuotes, dailyDemand, marketTurn, rulesOf, stockOf, validQuotes} from './engine/market.mjs';
import {demandMultiplier} from './screen.mjs';
import {isAiPerson, runAi} from './engine/ai.mjs';
import {guardTick, pruneCases, serving} from './engine/crime.mjs';
import {courtTick} from './engine/court.mjs';
import {eventTick} from './engine/events.mjs';
import {guideTick} from './engine/guide.mjs';
import {chapterKeys} from './data/guide.mjs';
import {events as eventKinds, eventRules} from './data/events.mjs';
import {grades, crimes, words as lawWords} from './data/law.mjs';
import {chooseHeir, fillResidents, lifeDay, ageOf} from './engine/kin.mjs';
import {bodyStep, freshBody, sick, validBody} from './engine/body.mjs';
import {seedOf} from './engine/random.mjs';
import {edictDay, freshOffices, officeTick, validEdicts, validOffices} from './engine/offices.mjs';
import {ranks} from './data/ranks.mjs';
import {offices} from './data/offices.mjs';
import {decayDay, neighborOf} from './engine/relations.mjs';
import {relations as relationRules} from './data/relations.mjs';
import {recipes} from './data/recipes.mjs';
import {abilityKeys, callingKeys, openCallings, defaultAbilities, defaultGrowth, courtWays, kin as kinRules, traitKeys, traitRules} from './data/kin.mjs';
import {towns} from './data/towns.mjs';
import {coreAllows, hiddenItem, hiddenMarket, hiddenPlace, hiddenPlaces, isCore, modeOf, modes} from './engine/mode.mjs';
import './opportunity.mjs';
import {cardTick, chooseCard as pickCard, freshCards, validCards} from './engine/cards.mjs';
import {renownTick, freshRenown, validRenown} from './engine/renown.mjs';
import {freshCrews, validCrews} from './engine/crew.mjs';
import {freshUpgrades, validUpgrades} from './engine/upgrades.mjs';
import {syncLotNames} from './engine/build.mjs';
import {forecastOf, freshNpc, insightOf, npcTick, validNpc} from './engine/npc.mjs';
import {candidatesOf, freshHiring, openCandidates, takenToday, tickHiring, validHiring} from './engine/hiring.mjs';
import {coreAbilities} from './data/core-abilities.mjs';
import {coreGrower, levelOf, nextLevelXp, pendingLevels} from './engine/growth.mjs';
import {levelChoices} from './engine/levelup.mjs';
import {tradeShiftOf as shiftOfTrade} from './engine/market.mjs';
export {places, roads, districtName} from './world.mjs';
export {clock, headOf};
export {familyView, residentsView as residentsAt} from './engine/kin.mjs';
export {relationsView, neighborsAt} from './engine/relations.mjs';
export {requestsAt} from './engine/requests.mjs';
export {rankView} from './engine/rank.mjs';
export {officesView, edictsAt} from './engine/offices.mjs';
export {casesView, courtView} from './engine/court.mjs';
export {eventsView} from './engine/events.mjs';
export {guideView, setGuide, markSeen, botHint} from './engine/guide.mjs';
export {patrolAt} from './engine/patrol.mjs';
export {modeOf, isCore, hiddenPlace, hiddenPlaces, hiddenMarket, hiddenItem};
export {cardView, cardPlan, cardsAhead, activeCards, orderOf as cardOrder} from './engine/cards.mjs';
export {renownView, starOf, unlocked} from './engine/renown.mjs';
export {buildBlock, buildCost, buildTypes, builtLots, cheapestBuild, lotIds, mainShop, openLots, typeName} from './engine/build.mjs';

export const price = (s, market = 'market') => bid(s, market, 'paper');
const SIMULATION_STEP = 1 / 64;
// 시나리오 등록부. 저장에는 시나리오 id만 남고, 불러올 때 여기서 찾는다.
const scenarios = {[hanji.id]: hanji};
export function registerScenario(scn) {
  if (scenarios[scn.id] && scenarios[scn.id] !== scn) throw new Error('Scenario id already registered: ' + scn.id);
  scenarios[scn.id] = scn;
}
// E-6 출신 시나리오는 import 시점에 모두 등록한다(loadGame이 저장의 scenario id로 찾는다).
for (const id of originIds) registerScenario(originScenario(id));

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
  if (!p) return null;
  const v = viewOf(s, p);
  // E-3(core 플레이어 가문만): 경험치·단계 읽기 칸. {level 고른 수, reached 닿은 단계, xp 누적, next 다음 단계에 닿는 누적 경험치, pending 고를 수}
  return coreGrower(s, p) ? {...v, growth: {level: p.growth.level ?? 0, reached: levelOf(p.growth.xp), xp: p.growth.xp, next: nextLevelXp(p), pending: pendingLevels(s, p)}} : v;
}
// E-3 읽기 함수(화면용, 상태를 바꾸지 않는다).
export {levelChoices, candidatesOf, openCandidates, pendingLevels};
export {forecastOf, insightOf} from './engine/npc.mjs';
export {coreAbilities, coreAbilityName, shiftOf} from './data/core-abilities.mjs';
// 사람(객체 또는 id)의 셈 변화율 {buy, sell}. core 아니면 {0, 0}.
export function tradeShiftOf(s, who) {
  return shiftOfTrade(s, typeof who === 'string' ? s.people.find(q => q.id === who) : who);
}
// 오늘 이미 뽑힌 후보 번호.
export const hiredToday = s => [...takenToday(s)];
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
// 건물에 묶인 직원(가문 무관, 사람 순서 유지). 수레꾼은 건물이 아니라 노선에 묶여 빠진다.
export const staffOf = (s, place) => s.people.filter(p => p.job?.place === place);
// 그 가문 소유 건물 목록. status: works(공사 중) · working(직원이 일함) · noInput(선반에 생산 재료 없음) · idle
// 시장 시트가 읽는 한 시장의 시세(상태를 바꾸지 않는다). price = 평소 값(base) 대비 판 값 방향: high(비쌈) | low(쌈) | even.
export function marketView(s, market) {
  const rules = rulesOf(s, market);
  if (!rules) return null;
  const town = Object.keys(towns).find(id => towns[id].markets.includes(market));
  return {market, town, name: places[market].name,
    rows: Object.keys(rules).filter(item => rules[item]?.base !== undefined && !hiddenItem(s, item)).map(item => {
      const b = bid(s, market, item), base = rules[item].base;
      // absent(E-2 core): 시전에 한 번도 나온 적 없는 물건(NPC 가게·내가 처음 풀기 전). 시트는 "아직 시전에 없음".
      return {item, name: items[item].name, unit: items[item].unit, bid: b, ask: ask(s, market, item), stock: stockOf(s, market, item),
        absent: isCore(s) && market === 'market' && !s.npc?.seen?.includes(item) && stockOf(s, market, item) === 0,
        daily: dailyDemand(market, item, s), multiplier: demandMultiplier(s, market, item), price: b > base ? 'high' : b < base ? 'low' : 'even',
        // E-3: 눈치(플레이어 가문 최댓값 ≥ 5)가 있으면 내일 방향 'up' | 'down' | null. core 전용 칸.
        ...(isCore(s) ? {forecast: insightOf(s, 'player') >= coreAbilities.forecast.insight ? forecastOf(s, market, item) : null} : {})};
    })};
}
export function buildingsOf(s, family) {
  const out = [];
  for (const id of Object.keys(s.buildings)) {
    if (ownerOf(s, id) !== family) continue;
    const b = s.buildings[id], op = operationOf(s, id);
    let status = 'idle';
    if (b.works) status = 'works';
    else if (op) {
      const need = recipes[op.recipe].inputs[op.buy.item] ?? 0;
      if (staffOf(s, id).some(p => p.plans.length)) status = 'working';
      else if (s.ledger.get(address(family, id, 'shelf', op.buy.item)) < need) status = 'noInput';
    }
    out.push({id, type: b.type, level: b.level, status});
  }
  return out;
}
export const workshopStatus = (s, id = 'workshop') => mandateStatus(s, id);
export const refillShortage = (s, id) => refillShort(s, id);   // 자동 보충이 켜졌는데 가산이 모자람(8-1)

// ---- 새 게임 ----------------------------------------------------------------
function freshPerson(def) {
  const adult = 1600 - (def.kin?.born ?? 0) >= kinRules.adult;   // fresh의 시작 해(1600)
  const p = {id: def.id, name: def.name, role: def.role, family: def.family, look: def.look, ...freshBody()};
  for (const key of ['portrait', 'head', 'job', 'carry', 'doorOffset']) if (def[key] !== undefined) p[key] = structuredClone(def[key]);
  p.abilities = def.abilities ? {...defaultAbilities(), ...def.abilities} : defaultAbilities();
  p.traits = def.traits ? [...def.traits] : [];
  p.growth = {...defaultGrowth(), xp: def.xp ?? 0};
  if (def.kin) p.kin = {spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: adult ? 'in' : 'wait', ...structuredClone(def.kin)};
  return Object.assign(p, doorstep(def.id, def.start), {at: def.start, target: null, heading: Math.PI / 4, path: [], status: '명령 대기', plans: []});
}
function freshFamilies() {
  const families = {};
  for (const [id, def] of Object.entries(scenario.families)) {
    const premiums = {};
    for (const [market, rules] of Object.entries(markets)) {
      premiums[market] = Object.fromEntries(Object.entries(rules).filter(([, rule]) => rule?.base !== undefined).map(([item]) => [item, 0]));
    }
    families[id] = {name: def.name, purse: def.purse, ...(def.ai ? {ai: def.ai} : {}), premiums, ...(def.ai ? {goal: null} : {}),
      home: def.home, calling: def.calling ?? 'artisan', rank: def.rank ?? 0, fame: 0, heir: null, lineage: [], succession: null, extinct: null};
  }
  return families;
}
// mode: 'full'(전체 게임, 기본) 또는 'core'(핵심 5분, C-1). core만 s.mode에 적는다. 칸이 없으면 full이다.
// opts(E-6, core 전용): {origin, head: {name, sex, bonus}}. origin이 있으면 scn을 그 출신의 시나리오로 바꾸고 가주 능력·지갑을 출신대로 정한다.
//   head.bonus = {능력: 점}(합 ≤ BONUS_POINTS, 음수·소수 불가, 능력 최대 ABILITY_MAX). origin 없이 부르면 옛 상태 그대로(s.origin 칸 없음).
function checkOrigin(mode, opts) {
  const {origin, head = {}} = opts;
  if (origin === undefined) return;
  if (mode !== 'core') throw new Error('Origin needs core mode');
  if (typeof origin !== 'string' || !Object.hasOwn(origins, origin)) throw new Error('Unknown origin: ' + origin);
  const {name, sex, bonus = {}} = head;
  if (name !== undefined && typeof name !== 'string') throw new Error('Head name must be text');
  if (sex !== undefined && sex !== 'm' && sex !== 'f') throw new Error('Head sex must be m or f');
  if (!isObj(bonus)) throw new Error('Bonus must be an object');
  let sum = 0;
  for (const [key, pts] of Object.entries(bonus)) {
    if (!abilityKeys.includes(key) || !Number.isInteger(pts) || pts < 0) throw new Error('Bad bonus: ' + key);
    sum += pts;
    if ((origins[origin].abilities[key] ?? ABILITY_BASE) + pts > ABILITY_MAX) throw new Error('Ability above max: ' + key);
  }
  if (sum > BONUS_POINTS) throw new Error('Too many bonus points: ' + sum);
}
function applyOrigin(s, origin, head = {}) {
  const person = s.people.find(p => p.family === 'player' && p.head === true), def = origins[origin];
  person.abilities = {...defaultAbilities(), ...def.abilities};
  for (const [key, pts] of Object.entries(head.bonus ?? {})) person.abilities[key] += pts;
  if (typeof head.name === 'string' && head.name.trim()) person.name = head.name.trim();
  if (head.sex) person.kin.sex = head.sex;
  person.portrait = originHeadPortrait(origin, person.kin.sex);   // 출신·성별 초상(새 판만, 옛 저장은 그대로)
  s.families.player.purse = def.purse;
  s.origin = origin;
}
export function fresh(scn = hanji, mode = 'full', opts = {}) {
  if (!modes.includes(mode)) throw new Error('Unknown mode: ' + mode);
  checkOrigin(mode, opts);
  if (opts.origin !== undefined) scn = originScenario(opts.origin);
  registerScenario(scn);
  useScenario(scn, mode);
  const s = {version: 14, scenario: scn.id, time: 0, timeRemainder: 0, speed: 1, year: 1600, settings: {yearsPerDay: 4}, rng: seedOf(scn), residents: [],
    families: freshFamilies(), buildings: freshBuildings(), mandates: null,
    properties: freshProperties(), ledger: null, people: scenario.people.map(d => freshPerson(d)),
    routes: {}, opinions: {}, gifted: {}, gifted2: {}, rumors: [], requests: [], offices: freshOffices(), edicts: [], cases: [],
    counters: {sold: 0, crafted: 0, delivered: 0, contractDay: 0, hired: 0, routes: 0, kin: 0, residents: 0, rumors: 0, requests: 0, appointments: 0, cases: 0, trials: 0, incidents: 0, burned: 0}, events: {},
    guide: {chapter: 0, done: [], off: false, seen: []}, incidents: {active: [], last: 0, history: [], fire: null},
    log: [{time: 0, text: '한성의 새벽 장이 섰다. 오늘 첫 한지를 지어 내다 팔자.'}]};
  if (mode === 'core') { s.mode = 'core'; settleCoreProducts(s); s.cards = freshCards(); s.renown = freshRenown(); s.crews = freshCrews(); s.upgrades = freshUpgrades(); }
  fillResidents(s);
  for (const [id, b] of Object.entries(s.buildings)) if (b.type === 'guardHouse') b.lend = Boolean(scenario.families[places[id].initialOwner]?.ai);
  s.mandates = freshMandates(s);
  s.ledger = makeLedger(s);
  for (const [addr, qty] of scenario.stock) s.ledger.produce(addr, qty);
  for (const name of scenario.events) s.events[name] = eventHooks[name].fresh(s);
  // 핵심 모드 경제(E-1): 지갑은 푼, 시작 재고 더하기, 하루 값 띠 기준값.
  if (isCore(s)) {
    for (const [f, n] of Object.entries(coreMoney.purse)) if (s.families[f]) s.families[f].purse = n;
    // 시작 닥(공방 선반)은 장인 출신만: 다른 출신은 그 시나리오의 시작 재고를 쓴다.
    for (const [addr, qty] of coreStock) if (!(opts.origin && opts.origin !== 'artisan' && addr === 'player:workshop:shelf:bark')) s.ledger.produce(addr, qty);
    closeQuotes(s);
    s.npc = freshNpc(s);   // E-2 NPC 가게·처음 나온 물건
    s.hiring = freshHiring();   // E-3 일꾼 후보(오늘 뽑힌 번호)
    for (const p of s.people) if (p.family === 'player') p.growth.level = 0;   // E-3 레벨업(고른 수)
    if (opts.origin !== undefined) applyOrigin(s, opts.origin, opts.head);   // E-6 출신
    syncLotNames(s);   // E-7 빈터 이름
  }
  if (!isCore(s)) grantCarts(s);
  runAi(s, act);
  return s;
}

// ---- 불러오기 (구조만 검사) -------------------------------------------------
const knownPlace = id => id === null || (typeof id === 'string' && Object.hasOwn(places, id));
const str = v => typeof v === 'string' && v.length > 0;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const LIFE_GOALS = ['court', 'letter', 'gift', 'feast', 'wedding', 'seekChild'];
const OFFICE_GOALS = ['apply', 'attend', 'ban', 'fixPrice', 'toll'];
const CRIME_GOALS = ['appear', 'inquire', 'sue', 'rob', 'wreck'];
function validGoal(g, s = null) {
  if (g === null) return true;
  if (!isObj(g) || !['action', 'target', 'at'].every(k => Object.hasOwn(g, k))) return false;
  const keys = Object.keys(g).length, life = LIFE_GOALS.includes(g.action), office = OFFICE_GOALS.includes(g.action), crime = CRIME_GOALS.includes(g.action);
  if (keys !== 3 && !(keys === 4 && (life || office || crime) && str(g.person))) return false;
  if (typeof g.action !== 'string' || !(g.action === 'attend' || g.action === 'appear' || Object.hasOwn(actions, g.action)) || !knownPlace(g.at) || g.at === null) return false;
  // 관직 goal(5-3): apply·attend {office} · ban {item} · fixPrice {market, item}은 person(행동할 가족)이 있다. napsok은 가주, target null.
  if (office) {
    const t = g.target, tk = isObj(t) ? Object.keys(t).sort().join() : '';
    if (keys !== 4) return false;
    if (g.action === 'apply' || g.action === 'attend') return tk === 'office' && Object.hasOwn(offices, t.office);
    if (g.action === 'ban' || g.action === 'toll') return tk === 'item' && Object.hasOwn(items, t.item);
    return tk === 'item,market' && Object.hasOwn(markets, t.market) && Object.hasOwn(items, t.item);
  }
  // 공작·송사 goal(6-3): person(행동할 사람)이 있다. appear·inquire {case} · sue {case, accused} · rob {person, until} · wreck {place, until}
  if (crime) {
    const t = g.target, tk = isObj(t) ? Object.keys(t).sort().join() : '';
    if (keys !== 4) return false;
    if (g.action === 'appear' || g.action === 'inquire') return tk === 'case' && str(t.case);
    if (g.action === 'sue') return tk === 'accused,case' && str(t.case) && str(t.accused);
    if (g.action === 'rob') return tk === 'person,until' && str(t.person) && isCount(t.until);
    return tk === 'place,until' && str(t.place) && Object.hasOwn(places, t.place) && isCount(t.until);
  }
  if (['court', 'letter', 'gift', 'feast', 'wedding'].includes(g.action)) return isObj(g.target) && Object.keys(g.target).length === 1 && str(g.target.resident);
  if (['promise', 'deliver'].includes(g.action)) return isObj(g.target) && Object.keys(g.target).length === 1 && str(g.target.request);
  if (g.action === 'present') return isObj(g.target) && str(g.target.holder) && (Object.keys(g.target).length === 1 || (Object.keys(g.target).length === 2 && str(g.target.soothe)));   // soothe: 회유 사건 id(7-3)
  if (g.action === 'slander') return isObj(g.target) && Object.keys(g.target).length === 1 && str(g.target.family);
  if (g.action === 'sell') return isObj(g.target) && Object.keys(g.target).length === 1 && Object.hasOwn(items, g.target.item);   // 장물 판매(7-3)
  if (g.action !== 'hire' && g.action !== 'hireGuard') return g.target === null;
  const t = g.target;
  if (t === null) return g.action === 'hire';
  if (!isObj(t)) return false;
  const tk = Object.keys(t);
  if (g.action === 'hire' && tk.length === 1 && tk[0] === 'candidate') return isCore(s) && isCount(t.candidate) && t.candidate < coreAbilities.hire.count;   // E-3 core 후보 고용
  if (g.action === 'hireGuard') return (tk.length === 2 && tk.includes('place') && tk.includes('as') && t.as === 'guard' && str(t.place) && Object.hasOwn(places, t.place))
    || (tk.length === 2 && tk.includes('person') && tk.includes('as') && t.as === 'escort' && str(t.person));
  return (tk.length === 1 && tk[0] === 'route' && str(t.route)) || (tk.length === 2 && str(t.place) && str(t.as) && Object.hasOwn(places, t.place));
}
function validFamilies(s) {
  const ids = Object.keys(scenario.families), f = s.families;
  if (!f || typeof f !== 'object' || Object.keys(f).length !== ids.length || !ids.every(id => Object.hasOwn(f, id))) return false;
  return ids.every(id => {
    const fam = f[id];
    if (!fam || !str(fam.name) || !isCount(fam.purse) || fam.ai !== scenario.families[id].ai) return false;
    // goal: AI 가문만 가진다. null 또는 {action(등록된 행동), target, at(알려진 장소)}
    if (!callingKeys.includes(fam.calling)) return false;
    if (fam.ai ? !validGoal(fam.goal, s) : Object.hasOwn(fam, 'goal')) return false;
    if (!isInt(fam.rank) || fam.rank < 0 || fam.rank >= ranks.length || !isCount(fam.fame)) return false;
    if (fam.home !== scenario.families[id].home || fam.heir !== null && !str(fam.heir)) return false;
    if (!validLineage(fam.lineage) || !(fam.extinct === null || (Number.isFinite(fam.extinct) && fam.extinct >= 0))) return false;
    if (!(fam.succession === null || (isObj(fam.succession) && Object.keys(fam.succession).length === 1 && Array.isArray(fam.succession.candidates)
      && fam.succession.candidates.every(str)))) return false;
    return Object.entries(markets).every(([market, rules]) => Object.entries(rules).filter(([, rule]) => rule?.base !== undefined)
      .every(([item]) => isCount(fam.premiums?.[market]?.[item])));
  });
}
const isInt = n => Number.isSafeInteger(n);
function validLineage(list) {
  return Array.isArray(list) && list.length <= 16 && list.every(e => isObj(e) && Object.keys(e).length === 4 && str(e.name)
    && isInt(e.born) && isInt(e.died) && typeof e.head === 'boolean');
}
function validAbilities(a) {
  return isObj(a) && Object.keys(a).length === abilityKeys.length && abilityKeys.every(k => Number.isSafeInteger(a[k]) && a[k] >= kinRules.abilityRange.min && a[k] <= kinRules.abilityRange.max);
}
function validTraits(t) {
  return Array.isArray(t) && t.length <= traitRules.max && new Set(t).size === t.length && t.every(k => traitKeys.includes(k));
}
// E-3: core 플레이어 가문 사람만 level(고른 레벨업 수)을 더 가진다(3칸). 그 밖은 2칸 그대로.
function validGrowth(g, withLevel = false) {
  return isObj(g) && Object.keys(g).length === (withLevel ? 3 : 2) && (!withLevel || isCount(g.level)) && isCount(g.xp) && Number.isFinite(g.work) && g.work >= 0 && g.work < kinRules.xp.workSeconds;
}
// 가족 형식(구조만): 쌍방 확인 같은 인물 사이의 검사는 validKin이 한다.
function validKinFields(k) {
  const keys = ['born', 'sex', 'lifespan', 'spouse', 'parents', 'expecting', 'triedDay', 'school', 'calling', 'natural', 'court', 'from', 'seat'];
  return isObj(k) && Object.keys(k).length === keys.length && keys.every(key => Object.hasOwn(k, key))
    && isInt(k.born) && ['m', 'f'].includes(k.sex) && isInt(k.lifespan) && k.lifespan > 0
    && (k.spouse === null || str(k.spouse)) && Array.isArray(k.parents) && (k.parents.length === 0 || (k.parents.length === 2 && k.parents.every(str)))
    && typeof k.expecting === 'boolean' && isCount(k.triedDay) && typeof k.school === 'boolean' && (k.calling === null || openCallings().includes(k.calling)) && (k.natural === null || callingKeys.includes(k.natural))
    && (k.court === null || (isObj(k.court) && Object.keys(k.court).length === 3 && str(k.court.by) && isCount(k.court.progress) && [null, ...courtWays].includes(k.court.last))) && (k.from === null || str(k.from)) && ['in', 'wait', 'out'].includes(k.seat);
}
const kinIndex = id => { const m = typeof id === 'string' ? /^kin-(0|[1-9]\d*)$/.exec(id) : null; return m ? Number(m[1]) : null; };
// 고용 인물 id: hire-N (N = 고용 순번). 시나리오 인물이 아니면 이 꼴이어야 한다.
const hireIndex = id => { const m = typeof id === 'string' ? /^hire-(0|[1-9]\d*)$/.exec(id) : null; return m ? Number(m[1]) : null; };
// 직무: 건물에 묶인 {place, as} 또는 수레꾼 {route, as:'carter'}(가주는 수레꾼이 될 수 없다)
// 호위패 직원(7-1)은 house(호위패 장소 id)가 더 붙고, 빌려 간 동안은 lent {family, until}도 붙는다. 호위 수행 {person, as:'escort'}도 house를 가질 수 있다.
const isHouse = (s, id) => knownPlace(id) && id !== null && s.buildings[id]?.type === 'guardHouse';
function validJob(s, p) {
  const job = p.job;
  if (!job || typeof job !== 'object') return false;
  const house = job.house !== undefined, lent = job.lent !== undefined;
  if (house && (!isHouse(s, job.house) || !['guard', 'escort'].includes(job.as))) return false;
  if (lent && !(house && job.as === 'guard' && exactKeys(job.lent, ['family', 'until']) && Object.hasOwn(s.families, job.lent.family)
    && job.lent.family !== p.family && isInt(job.lent.until))) return false;
  if (job.as === 'escort') return Object.keys(job).length === 2 + (house ? 1 : 0) && str(job.person) && p.head !== true;   // 호위 수행: 건물이 없다(6단계)
  if (job.route === undefined) {
    if (house && Object.keys(job).length !== 3 + (lent ? 1 : 0)) return false;
    return knownPlace(job.place) && job.place !== null && str(job.as);
  }
  return Object.keys(job).length === 2 && str(job.route) && job.as === 'carter' && p.head !== true;
}
function validPerson(s, p) {
  const def = scenario.people.find(d => d.id === p?.id);
  const grower = isCore(s) && p?.family === 'player';   // E-3: core 플레이어 가문 사람은 일꾼도 경험치·특성·단계를 가진다
  if (grower && isObj(p.growth) && p.growth.level === undefined && Object.keys(p.growth).length === 2) p.growth.level = 0;   // E-3 전 core 저장
  if (!validAbilities(p?.abilities) || !validTraits(p.traits) || !validGrowth(p.growth, grower)) return false;
  if (grower && p.growth.level > levelOf(p.growth.xp)) return false;
  if (!p.kin && !grower && (p.traits.length || p.growth.xp || p.growth.work)) return false;   // 고용 인물·비가족은 특성·경험치가 없다
  if (def) {
    if (p.family !== def.family || p.wage !== undefined || p.owed !== undefined) return false;
    if (p.head !== undefined && typeof p.head !== 'boolean') return false;
    if ((def.kin !== undefined) !== (p.kin !== undefined) || (p.kin !== undefined && !validKinFields(p.kin))) return false;
  } else if (kinIndex(p?.id) !== null) {
    if (!isCount(s.counters?.kin) || kinIndex(p.id) >= s.counters.kin || !Object.hasOwn(s.families, p.family)) return false;
    if (p.head !== undefined && typeof p.head !== 'boolean') return false;
    if (p.wage !== undefined || p.owed !== undefined || !validKinFields(p.kin)) return false;
  } else {
    const n = hireIndex(p?.id);
    if (n === null || !isCount(s.counters?.hired) || n >= s.counters.hired || !Object.hasOwn(s.families, p.family) || p.head !== undefined || p.kin !== undefined) return false;
    if (!Number.isSafeInteger(p.wage) || p.wage <= 0 || !isCount(p.owed)) return false;
  }
  if (!validBody(p)) return false;
  if (![p.name, p.role, p.look].every(str) || !Object.hasOwn(s.families, p.family)) return false;
  if (p.portrait !== undefined && !str(p.portrait)) return false;
  if (p.doorOffset !== undefined && !Number.isFinite(p.doorOffset)) return false;
  if (p.job !== undefined && !validJob(s, p)) return false;
  if (p.sentence !== undefined && !validSentence(s, p.sentence)) return false;
  if (p.carry !== undefined && !(p.carry && typeof p.carry === 'object' && Object.entries(p.carry).every(([item, n]) => Object.hasOwn(items, item) && isCount(n)))) return false;
  return Number.isFinite(p.heading) && str(p.status) && knownPlace(p.at) && knownPlace(p.target) && Array.isArray(p.path) && Array.isArray(p.plans);
}
// 정렬: 시나리오 인물은 시나리오 순서, 그 밖(고용·가족)은 모두 같은 순위라 저장된 순서가 그대로 남는다(안정 정렬).
function personRank(id) {
  const i = scenario.people.findIndex(d => d.id === id);
  return i >= 0 ? i : scenario.people.length;
}
// 가족·가문·혼처 후보 사이의 검사. people은 이미 형식 검사를 마쳤다.
function validKin(s) {
  const byId = new Map(s.people.map(p => [p.id, p]));
  const age = p => s.year - p.kin.born, alive = id => byId.get(id)?.kin !== undefined ? byId.get(id) : null;
  for (const p of s.people) {
    if (!p.kin) continue;
    const k = p.kin;
    if (k.spouse !== null) {
      const o = alive(k.spouse);
      if (!o || o.kin.spouse !== p.id || o.family !== p.family || o.kin.sex === k.sex || age(p) < kinRules.adult || age(o) < kinRules.adult) return false;
    }
    if (k.expecting && !(k.spouse !== null && k.sex === 'f')) return false;
    if (p.head === true ? k.seat !== 'in' : age(p) < kinRules.adult && k.seat !== 'wait') return false;   // 가주는 늘 조작, 아이는 대기
    if (k.from !== null && (!Object.hasOwn(s.families, k.from) || k.from === p.family)) return false;
    if (k.court !== null) {
      const by = alive(k.court.by);
      if (!by || by.family === p.family || by.kin.spouse !== null || age(by) < kinRules.adult || k.spouse !== null || age(p) < kinRules.adult) return false;
    }
  }
  for (const [id, fam] of Object.entries(s.families)) {
    const heads = s.people.filter(p => p.family === id && p.head === true).length;
    // 단절은 가주 0명, 후계 대기는 0명(3-1 때의 시험이 대기 중 가주가 있는 문서도 받으므로 1명까지 허용), 그 밖은 정확히 1명
    if (fam.extinct !== null ? heads !== 0 : fam.succession !== null ? heads > 1 : heads !== 1) return false;
    if (fam.extinct !== null && fam.succession !== null) return false;
    if (fam.goal?.person !== undefined && alive(fam.goal.person)?.family !== id) return false;
    if (fam.heir !== null && !(alive(fam.heir)?.family === id)) return false;
    if (fam.succession !== null && !fam.succession.candidates.every(c => alive(c)?.family === id && age(alive(c)) >= kinRules.adult)) return false;
  }
  if (!Array.isArray(s.residents) || !isCount(s.counters.residents) || !isCount(s.counters.kin)) return false;
  const seen = new Set();
  return s.residents.every(r => {
    const keys = ['id', 'name', 'sex', 'born', 'abilities', 'taste', 'town', 'court'];
    if (!isObj(r) || Object.keys(r).length !== keys.length || !keys.every(k => Object.hasOwn(r, k))) return false;
    const m = typeof r.id === 'string' ? /^res-(0|[1-9]\d*)$/.exec(r.id) : null;
    if (!m || Number(m[1]) >= s.counters.residents || seen.has(r.id)) return false;
    seen.add(r.id);
    if (!str(r.name) || !['m', 'f'].includes(r.sex) || !isInt(r.born) || !validAbilities(r.abilities) || !['talk', 'gift'].includes(r.taste)
      || !Object.hasOwn(towns, r.town)) return false;
    if (r.court === null) return true;
    const by = alive(r.court?.by);
    return isObj(r.court) && Object.keys(r.court).length === 3 && Boolean(by) && by.kin.spouse === null && age(by) >= kinRules.adult
      && isCount(r.court.progress) && [null, ...courtWays].includes(r.court.last);
  });
}
// 관계: holder는 존재하는 사람·혼처 후보·이웃, 가문 키는 존재하고 holder 자신의 가문이 아님.
// 호감은 0이 아닌 범위 안 정수, 선물일은 0 이상 정수, 빈 holder 칸은 없다. 소문(4-2)·부탁(4-2) 문서는 아래에서 검사한다.
const RUMOR_KEYS = ['id', 'kind', 'actor', 'about', 'place', 'town', 'at', 'wave', 'known', 'seen', 'heard'];
const REQUEST_KEYS = ['id', 'from', 'town', 'item', 'qty', 'reward', 'issued', 'due', 'taker'];
const idNumber = (id, prefix) => { const m = typeof id === 'string' ? new RegExp('^' + prefix + '-(0|[1-9]\\d*)$').exec(id) : null; return m ? Number(m[1]) : null; };
const exactKeys = (o, keys) => isObj(o) && Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o, k));
function validRumors(s, holder) {
  if (!Array.isArray(s.rumors)) return false;
  const ids = new Set();
  const ok = s.rumors.every(r => {
    if (!exactKeys(r, RUMOR_KEYS)) return false;
    const n = idNumber(r.id, 'rum');
    if (n === null || n >= s.counters.rumors || ids.has(r.id)) return false;
    ids.add(r.id);
    if (typeof r.kind !== 'string' || !Object.hasOwn(relationRules.kinds, r.kind) || !Object.hasOwn(s.families, r.actor)) return false;
    if (['slander', 'crime', 'denounce'].includes(r.kind) ? !(Object.hasOwn(s.families, r.about) && r.about !== r.actor) : r.about !== null) return false;
    if (!knownPlace(r.place) || r.place === null || r.town !== places[r.place].town) return false;
    if (!Number.isFinite(r.at) || r.at < 0 || r.at > s.time || ![0, 1, 3].includes(r.wave)) return false;
    if (!Array.isArray(r.known) || new Set(r.known).size !== r.known.length || !r.known.every(id => typeof id === 'string' && holder(id))) return false;
    return isCount(r.seen) && isInt(r.heard) && r.heard !== 0 && Math.abs(r.heard) <= 100;
  });
  return ok && s.rumors.filter(r => r.wave === 3).length <= relationRules.rumor.keep;
}
function validRequests(s) {
  if (!Array.isArray(s.requests)) return false;
  const ids = new Set(), towns_ = new Set();
  return s.requests.every(r => {
    if (!exactKeys(r, REQUEST_KEYS)) return false;
    const n = idNumber(r.id, 'req');
    if (n === null || n >= s.counters.requests || ids.has(r.id) || !Object.hasOwn(towns, r.town) || towns_.has(r.town)) return false;
    ids.add(r.id); towns_.add(r.town);
    if (neighborOf(r.from)?.town !== r.town || !relationRules.request.goods[r.town].some(([item, qty]) => item === r.item && qty === r.qty)) return false;
    if (!isCount(r.reward) || !Number.isFinite(r.issued) || !Number.isFinite(r.due) || r.issued > s.time || r.due <= r.issued) return false;
    return r.taker === null || Object.hasOwn(s.families, r.taker);
  });
}
function validRelations(s) {
  const familyOf = new Map(s.people.map(p => [p.id, p.family]));
  const residents = new Set(s.residents.map(r => r.id));
  const holder = id => familyOf.has(id) || residents.has(id) || neighborOf(id) !== null;
  const table = (t, valueOk) => isObj(t) && Object.entries(t).every(([id, row]) => holder(id) && isObj(row) && Object.keys(row).length > 0
    && Object.entries(row).every(([family, v]) => Object.hasOwn(s.families, family) && familyOf.get(id) !== family && valueOk(v)));
  return table(s.opinions, v => isInt(v) && v !== 0 && Math.abs(v) <= relationRules.opinion.max)
    && table(s.gifted, v => isCount(v)) && table(s.gifted2, v => isCount(v))
    && validRumors(s, holder) && validRequests(s);
}
// 형 집행 중(6-2가 채운다): {grade, until, place}. 형 등급 키, 끝나는 시각은 지금보다 뒤.
const validSentence = (s, v) => exactKeys(v, ['grade', 'until', 'place']) && grades.some(g => g.key === v.grade) && Number.isFinite(v.until) && v.until > s.time && knownPlace(v.place);
// 사건(6단계): 구조 검사. 사람은 나중에 빠질 수 있어 culprit·victim·seen·found는 문자열만 본다(found만 아직 있는 사람이면 seen이거나 피해 가문).
const CASE_KEYS = ['id', 'crime', 'at', 'town', 'place', 'pos', 'culprit', 'family', 'victim', 'victimFamily', 'building', 'harm', 'loot', 'ruined', 'caught',
  'seen', 'found', 'inspected', 'asked', 'stay', 'suit', 'verdict'];
const VERDICT_KEYS = ['at', 'guilty', 'dismissed', 'score', 'parts', 'grade', 'against', 'falseAccuser', 'pending', 'paid'];
const validVerdict = v => exactKeys(v, VERDICT_KEYS) && Number.isFinite(v.at) && ['guilty', 'dismissed', 'falseAccuser', 'paid'].every(k => typeof v[k] === 'boolean')
  && isInt(v.score) && exactKeys(v.parts, ['witness', 'caught', 'loot', 'plea']) && Object.values(v.parts).every(isInt)
  && (v.grade === null || grades.some(g => g.key === v.grade)) && (v.against === null || str(v.against)) && (v.pending === null || Number.isFinite(v.pending));
const stackOk = v => v === null || (exactKeys(v, ['item', 'qty']) && Object.hasOwn(items, v.item) && Number.isSafeInteger(v.qty) && v.qty > 0);
function validCases(s) {
  if (!Array.isArray(s.cases)) return false;
  const ids = new Set(), byId = new Map(s.people.map(p => [p.id, p]));
  return s.cases.every(c => {
    if (!exactKeys(c, CASE_KEYS)) return false;
    const n = idNumber(c.id, 'case');
    if (n === null || n >= s.counters.cases || ids.has(c.id)) return false;
    ids.add(c.id);
    if (!['beat', 'rob', 'wreck', 'slander', 'denounce'].includes(c.crime) || !Object.hasOwn(crimes, c.crime)) return false;
    if (!Number.isFinite(c.at) || c.at < 0 || c.at > s.time || !Object.hasOwn(towns, c.town) || !knownPlace(c.place) || !finitePoint(c.pos)) return false;
    if (!str(c.culprit) || !(c.victim === null || str(c.victim)) || !Object.hasOwn(s.families, c.family) || !Object.hasOwn(s.families, c.victimFamily)) return false;
    if (!knownPlace(c.building) || !isCount(c.harm) || !stackOk(c.loot) || !stackOk(c.ruined) || typeof c.caught !== 'boolean') return false;
    const list = a => Array.isArray(a) && a.every(str) && new Set(a).size === a.length;
    if (!list(c.seen) || !list(c.found) || !c.found.every(id => c.seen.includes(id) || !byId.has(id) || byId.get(id).family === c.victimFamily)) return false;
    if (!(c.inspected === null || isCount(c.inspected)) || !(c.asked === null || isCount(c.asked)) || !(c.stay === null || Number.isFinite(c.stay))) return false;
    if (c.suit !== null && !(exactKeys(c.suit, ['plaintiff', 'accused', 'filed', 'trial']) && str(c.suit.plaintiff) && str(c.suit.accused)
      && isInt(c.suit.filed) && isInt(c.suit.trial) && c.suit.trial > c.suit.filed)) return false;
    return c.verdict === null || validVerdict(c.verdict);
  });
}
// 7단계 상태: 길잡이 guide(장 키 data/guide.mjs, chapter 0은 7-3 저장·새 게임)와 사건 incidents.
const uniqueStrings = list => Array.isArray(list) && list.every(str) && new Set(list).size === list.length;
function validGuide(s) {
  const g = s.guide;
  return exactKeys(g, ['chapter', 'done', 'off', 'seen']) && isInt(g.chapter) && g.chapter >= 0 && g.chapter <= chapterKeys.length
    && uniqueStrings(g.done) && g.done.every(k => chapterKeys.includes(k)) && typeof g.off === 'boolean' && uniqueStrings(g.seen);
}
const longestEvent = Math.max(...Object.values(eventKinds).map(e => e.days));
function validIncidents(s) {
  const v = s.incidents;
  if (v && typeof v === 'object' && !Array.isArray(v)) {   // fire(7-6 뒤 추가)는 없거나 잘못되면 null, 터가 없으면 null
    const f = v.fire;
    v.fire = f && typeof f === 'object' && typeof f.place === 'string' && Object.hasOwn(places, f.place) && Number.isFinite(f.time) && f.time >= 0 && Object.keys(f).length === 2 ? {place: f.place, time: f.time} : null;
  }
  const day = clock(s).day;
  return exactKeys(v, ['active', 'last', 'history', 'fire']) && isCount(v.last) && v.last <= day + longestEvent - 1 &&   // last는 이어지는 사건의 마지막 날이라 며칠 앞설 수 있다
     Array.isArray(v.active) && v.active.length <= 1
    && v.active.every(a => exactKeys(a, ['key', 'town', 'from', 'until']) && str(a.key) && Object.hasOwn(eventKinds, a.key) && eventKinds[a.key].days > 0
      && (a.town === null ? eventKinds[a.key].town === undefined : Object.hasOwn(towns, a.town) && (eventKinds[a.key].town === true || eventKinds[a.key].town === a.town))
      && isInt(a.from) && isInt(a.until) && a.until - a.from === eventKinds[a.key].days * 360)
    && Array.isArray(v.history) && v.history.length <= eventRules.keep
    && v.history.every(h => exactKeys(h, ['key', 'day']) && str(h.key) && Object.hasOwn(eventKinds, h.key) && isInt(h.day) && h.day >= 1);
}
const validLog = log => Array.isArray(log) && log.every(v => v && Number.isFinite(v.time) && typeof v.text === 'string');
export function loadGame(text) {
  try {
    const s = JSON.parse(text);
    // 시나리오 id가 없는 v5 저장(0-7 이전)은 한지 시나리오다.
    const id = s?.scenario ?? hanji.id;
    const scn = typeof id === 'string' && Object.hasOwn(scenarios, id) ? scenarios[id] : null;
    if (!scn) return null;
    useScenario(scn, s?.mode);   // core면 빈터(E-7)가 있는 장소 표
    s.scenario = scn.id;
    // E-6 출신: core 전용 칸. 있으면 출신 id이고 그 출신의 시나리오여야 한다. 없으면 그대로(옛 저장).
    if (s.origin !== undefined && (s.mode !== 'core' || typeof s.origin !== 'string' || !Object.hasOwn(origins, s.origin) || originScenario(s.origin).id !== s.scenario)) return null;
    if (s?.mode !== undefined && !modes.includes(s.mode)) return null;   // 칸이 없는 옛 저장(v14)은 full
    if (s?.version !== 14 || !Number.isFinite(s.time) || s.time < 0 || ![0, 1, 2, 4].includes(s.speed)
      || !Number.isFinite(s.timeRemainder) || s.timeRemainder < 0 || s.timeRemainder >= SIMULATION_STEP
      || !validLog(s.log) || !Number.isSafeInteger(s.year) || !isObj(s.settings) || Object.keys(s.settings).length !== 1
      || ![1, 2, 4].includes(s.settings.yearsPerDay) || !Number.isSafeInteger(s.rng) || s.rng < 0 || s.rng > 0xFFFFFFFF
      || !validFamilies(s)) return null;
    if (s.mode === 'core' && isObj(s.buildings)) settleCoreProducts(s);   // E-6 앞 core 저장: 양조·떡 건물 생산품을 core 표로
    if (!validBuildings(s)) return null;
    if (!Array.isArray(s.people) || !s.people.every(p => validPerson(s, p))
      || new Set(s.people.map(p => p.id)).size !== s.people.length
      || !scenario.people.every(d => d.kin !== undefined || s.people.some(p => p.id === d.id))) return null;
    s.people.sort((a, b) => personRank(a.id) - personRank(b.id));
    s.ledger = makeLedger(s, s.ledger);
    const counterKeys = ['sold', 'crafted', 'delivered', 'contractDay', 'hired', 'routes', 'kin', 'residents', 'rumors', 'requests', 'appointments', 'cases', 'trials', 'incidents', 'burned'];
    if (!s.counters || Object.keys(s.counters).length !== counterKeys.length || !counterKeys.every(k => isCount(s.counters[k]))) return null;
    s.gifted2 ??= {};      // 7-2 저장에는 없는 칸(7-3 회유 둘째 선물)
    if (!validKin(s) || !validRelations(s) || !validOffices(s) || !validEdicts(s) || !validCases(s) || !validGuide(s) || !validIncidents(s)) return null;
    if (!validRoutes(s)) return null;
    if (!validCards(s, s.mode === 'core')) return null;   // C-5: core 전용 칸(없으면 기본값)
    if (!validRenown(s, s.mode === 'core')) return null;   // C-6: 평판 별(없으면 지금 점수로)
    if (!validCrews(s, s.mode === 'core')) return null;
    if (!validUpgrades(s, s.mode === 'core')) return null;   // E-5 개선 나무(없으면 빈 값)
    if (!validQuotes(s)) return null;
    if (!validHiring(s)) return null;   // E-3 일꾼 후보(없으면 기본값)
    if (!validNpc(s)) return null;   // E-2 NPC 생산자(없으면 지금 시전으로 채움)   // core 하루 값 띠 기준값(E-1)   // 공방 공동 작업(없으면 빈 칸)
    fillRefill(s);   // 8-1: refill 없는 저장은 켬
    if (!validMandates(s) || !validProperties(s)) return null;
    if (!s.people.every(p => p.plans.every(plan => validPlan(plan, s)))) return null;
    if (!s.events || Object.keys(s.events).length !== scenario.events.length || !scenario.events.every(name => Object.hasOwn(s.events, name))) return null;
    if (!s.people.every(p => validTravel(p, viewOf(s, p).mode === 'walk') && personHolds(p))) return null;
    if (!scenario.events.every(name => eventHooks[name].validate(s, s.events[name]))) return null;
    if (isCore(s)) syncLotNames(s);
    return s;
  } catch { return null; }
}

// ---- tick -------------------------------------------------------------------
// 한 단계마다: 시장(수요·입고) -> 새 날이면 일급·생애(연도·나이)·호감 감쇠 -> 사건 -> 토지 사용료 -> 인물(시나리오 순서) -> 관리인 -> 수레 노선 -> 소문 파동·부탁 기한 -> AI
export function tick(s, seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0 || s.speed === 0) return;
  // Browser frames supply scaled seconds. Bank the partial step so a slower
  // screen, a speed change or a reload cannot move the next settlement.
  const accruedSteps = (s.timeRemainder + seconds) / SIMULATION_STEP;
  const nearest = Math.round(accruedSteps);
  const tolerance = 32 * Number.EPSILON * Math.max(1, accruedSteps);
  const aligned = nearest > 0 && Math.abs(accruedSteps - nearest) <= tolerance ? nearest : accruedSteps;
  const steps = Math.floor(aligned), core = isCore(s);
  s.timeRemainder = (aligned - steps) * SIMULATION_STEP;
  for (let step = 0; step < steps; step++) {
    const oldTime = s.time, oldDay = clock(s).day;
    s.time += SIMULATION_STEP;
    const newDay = clock(s).day !== oldDay;
    marketTurn(s, oldTime, newDay);
    if (core) { npcTick(s, oldTime, newDay); if (newDay) tickHiring(s); }   // E-2: 새벽 농가 수레·NPC 가게 · E-3 일꾼 후보
    counterTurn(s, oldTime);
    // 핵심 모드(C-1)는 생애(노화·혼인)·호감 감쇠·관직 고시·송사·사건·길잡이·수레·소문·호위를 건너뛴다. 연도도 흐르지 않는다.
    if (newDay) { payDay(s); if (!core) { lifeDay(s); decayDay(s); } requestDay(s); if (!core) { edictDay(s); pruneCases(s); } }
    if (!core) for (const name of Object.keys(s.events)) eventHooks[name]?.tick?.(s);
    if (!core) settlePlotRent(s, note);   // core 빈터(E-7)는 사용료 없음
    for (const p of s.people) { bodyStep(s, p, SIMULATION_STEP); progress(s, p, SIMULATION_STEP); }
    if (!core || workHours(s)) runMandates(s);   // core: 밤에는 위임·AI가 새 일을 시작하지 않는다(하던 일은 마친다)
    if (!core) { runRoutes(s); rumorTick(s); }
    expireRequests(s);
    if (core) { cardTick(s, newDay); renownTick(s, newDay); }   // C-5 이벤트 카드 · C-6 평판 별
    if (!core) { officeTick(s); courtTick(s); eventTick(s, oldTime, newDay); guideTick(s, oldTime); guardTick(s); }
    if (!core || workHours(s)) runAi(s, act, newDay);
    if (s.speed === 0) { s.timeRemainder = 0; break; }   // 가주를 잃어 후계를 기다린다: 이 단계까지만 돈다
  }
}

// 설정: 새 날마다 늘어나는 연수(1·2·4). 값만 바꾸므로 다음 새 날부터 적용된다.
export function setYearsPerDay(s, n) {
  if (![1, 2, 4].includes(n)) return {ok: false, message: '턴당 연수는 1, 2, 4년 중에서 고릅니다.'};
  s.settings.yearsPerDay = n;
  return {ok: true, message: '한 턴(하루)에 ' + n + '년이 흐릅니다. 다음 날부터 적용됩니다.'};
}

// ---- 명령·선택지 --------------------------------------------------------------
const result = (ok, message) => ({ok, message});
const personOf = (s, id) => s.people.find(p => p.id === id);
// 가문이 새 가주를 기다리거나 대가 끊긴 동안은 그 가문 인물에게 공개 명령이 없다.
const headless = (s, p) => Boolean(s.families[p.family]?.succession) || Number.isFinite(s.families[p.family]?.extinct);
const minor = (s, p) => Boolean(p.kin) && ageOf(s, p) < kinRules.adult;
// 플레이어 가문의 조작 가족이 아닌 성인(대기·뺌): 공개 명령을 받지 않는다. 직무는 위임으로 계속한다.
const benched = p => Boolean(p.kin) && p.kin.seat !== 'in';
export function options(s, id) {
  const p = personOf(s, id);
  if (!p || isAiPerson(s, p) || minor(s, p) || benched(p) || headless(s, p)) return [];
  const out = optionsFor(s, p);
  if (isCore(s)) for (const o of out) { o.label = coinText(o.label); o.detail = coinText(o.detail); }
  return out;
}
// 규칙 본문. AI 가주도 같은 선택지를 본다(공정성) — 공개 options만 AI 인물을 막는다.
const BODY_FREE = ['cancel', 'dismiss', 'assignJob'];
const MARKET_HOURS = ['sell', 'buy', 'labor', 'hire', 'fillOrder', 'fetchSupply', 'sellRun'];
function optionsFor(s, p) {
  // 행동의 option은 선택지 하나 또는 배열(각 원소 {target?, label, detail, enabled})을 돌려줄 수 있다.
  const make = (name, choice) => (Array.isArray(choice) ? choice : [choice]).map(c => ({id: name, ...c}));
  const out = [];
  const cancel = actions.cancel.option(s, p);
  if (cancel) out.push(...make('cancel', cancel));
  if (!isCore(s)) for (const name of Object.keys(s.events)) out.push(...(eventHooks[name]?.options?.(s, p) ?? []));
  for (const [name, action] of Object.entries(actions)) {
    if (name === 'cancel' || (isCore(s) && !coreAllows(name)) || !action.option || !action.who?.(p, s)) continue;
    const choice = action.option(s, p);
    if (choice) out.push(...make(name, choice));
  }
  // 핵심 모드: 한지 공방 물품이 아닌 거래 선택지(다른 업종 물품)는 버린다.
  if (isCore(s)) for (let i = out.length - 1; i >= 0; i--) if (out[i].target?.item !== undefined && hiddenItem(s, out[i].target.item)) out.splice(i, 1);
  // core 하루 리듬(E-1): 시전이 닫힌 19:00~07:00에는 시전 거래·품일·고용·주문 납품을 받지 않는다.
  if (isCore(s) && !marketOpen(s)) for (const o of out) if (MARKET_HOURS.includes(o.id)) Object.assign(o, {enabled: false, detail: '시전은 07:00~19:00에만 엽니다.'});
  // 품삯이 밀린 인물은 새 일을 받지 않는다(중단·해고·재배정·이동은 허용).
  if (p.owed > 0) for (const o of out) if (!['cancel', 'dismiss', 'assignJob'].includes(o.id)) Object.assign(o, {enabled: false, detail: '품삯이 밀려 일하지 않습니다.'});
  // 병든 인물은 중단·해고·재배정 외 새 일을 받지 않는다(이동은 act가 따로 허용).
  if (sick(p)) for (const o of out) { if (!BODY_FREE.includes(o.id)) Object.assign(o, {enabled: false, detail: '앓아누웠습니다.'}); }
  // 형을 사는 인물은 아무 명령도 받지 않는다(6-2).
  if (serving(p)) for (const o of out) Object.assign(o, {enabled: false, detail: lawWords.serving});
  return out;
}
export function workshopCommand(s, cmd, amount = cmd === 'refill' ? true : 5, id = 'workshop') {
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
  const mandate = p.job && !['guard', 'escort'].includes(p.job.as) && s.mandates[p.job.place];
  if (mandate?.enabled) {
    mandate.enabled = false; mandate.manualPause = true;
    note(s, wordsOf(s, p.job.place, 'mandateManual'));
  }
}
// 키 순서를 무시한 JSON. 선택지 target과 호출 target을 비교한다(둘 다 없으면 같다).
const sortKeys = v => Array.isArray(v) ? v.map(sortKeys)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v;
const canonical = v => v === undefined ? undefined : JSON.stringify(sortKeys(v));
export function command(s, id, cmd, target) {
  const p = personOf(s, id);
  if (!p || isAiPerson(s, p)) return result(false, '경쟁 상인은 자기 가문의 지시를 따릅니다.');
  if (headless(s, p)) return result(false, s.families[p.family].succession ? '새 가주를 정해야 합니다.' : '가문의 대가 끊겼습니다.');
  if (minor(s, p)) return result(false, '아직 어려서 지시를 내릴 수 없습니다.');
  if (benched(p)) return result(false, '조작 가족이 아닙니다.');
  const r = act(s, p, cmd, target);
  return isCore(s) ? {...r, message: coinText(r.message)} : r;
}
// 내부 명령 경로: 플레이어 command와 같은 규칙(선택지 찾기 -> enabled 확인 -> exec/startAction)이고 AI 차단만 없다.
// AI 가문은 ai.mjs가 이 함수로만 행동한다.
function act(s, p, cmd, target) {
  if (serving(p)) return result(false, lawWords.serving);
  if (cmd === 'move') {
    if (!interruptible(p)) return result(false, '맡은 작업을 마친 뒤 이동할 수 있습니다.');
    const named = typeof target === 'string';
    if (named ? !Object.hasOwn(places, target) : !finitePoint(target)) return result(false, '길이나 건물을 선택하세요.');
    manualControl(s, p);
    startAction(s, p, 'move', {target: named ? target : {x: target.x, z: target.z}});
    return result(true, named ? places[target].name + ' 이동 지시' : '이동 지시');
  }
  if (sick(p) && !BODY_FREE.includes(cmd)) return result(false, '앓아누웠습니다.');
  for (const name of isCore(s) ? [] : Object.keys(s.events)) {
    const response = eventHooks[name]?.command?.(s, p, cmd, target);
    if (response) return response;
  }
  // core 사기: target.qty(양의 정수)는 사려는 수. 선택지는 qty 없이 찾고 plan이 짐 칸·재고·돈에 맞춰 줄인다.
  let buyQty;
  if (cmd === 'buy' && target && typeof target === 'object' && Object.hasOwn(target, 'qty')) {
    if (!isCore(s)) return result(false, '이 모드에서는 수량을 정해 살 수 없습니다.');
    if (!Number.isSafeInteger(target.qty) || target.qty < 1) return result(false, '수량은 1 이상의 정수여야 합니다.');
    buyQty = target.qty; target = {item: target.item};
  }
  const list = optionsFor(s, p).filter(o => o.id === cmd);
  // target 없이 부르면 같은 행동의 선택지가 하나뿐일 때 그것을 쓴다(가주 거래 {shop} 등).
  if (target === undefined && list.length === 1) target = list[0].target;
  const option = list.find(o => canonical(o.target) === canonical(target));
  if (!option?.enabled) return result(false, option ? option.detail : actions[cmd]?.refuse?.(s, p) ?? '이 인물에게 맞는 명령을 선택하세요.');
  const action = actions[cmd];
  if (!action.management) manualControl(s, p);
  if (action.exec) return action.exec(s, p, target ?? {});
  if (!startAction(s, p, cmd, buyQty === undefined ? target ?? {} : {...target, qty: buyQty})) return result(false, option.detail);
  return result(true, option.label + ' · ' + (viewOf(s, p).mode === 'idle' ? '완료' : '지시함'));
}

// 핵심 모드 이벤트 카드(C-5): 열린 카드의 A/B를 고른다. {ok, message, choice}
export function chooseCard(s, choice) {
  if (!isCore(s)) return result(false, '핵심 모드에서만 카드가 뜹니다.');
  return pickCard(s, choice);
}

// 가주를 잃고 후계를 기다리는 플레이어 가문이 후보 중에서 새 가주를 정한다. 시간이 다시 흐른다(speed 1).
export function chooseSuccessor(s, id) {
  return chooseHeir(s, id);
}
