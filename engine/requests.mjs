// 부탁(이웃의 기한 납품)과 약속: 새 날에 내고(requestDay), 기한이 지나면 닫고(expireRequests), 행동 promise·deliver, 읽기 requestsAt.
// 상태 s.requests: {id:'req-N', from:'nb-N', town, item, qty, reward, issued, due, taker:null|가문}. 끝난 부탁(납품·어김·만료)은 지운다.
// 일지: 부탁을 낼 때는 줄을 남기지 않는다(일지 40줄과 3-2 성장 기록 시험을 아끼려고, 화면은 requestsAt이 보여 준다). 약속·납품·어김은 한 줄씩.
import {relations as rules} from '../data/relations.mjs';
import {markets} from '../data/markets.mjs';
import {items} from '../data/items.mjs';
import {towns} from '../data/towns.mjs';
import {neighbors} from '../data/neighbors.mjs';
import {activeScenario} from '../world.mjs';
import {address} from './ledger.mjs';
import {carryAddress, josa, note} from './steps.mjs';
import {ageOf} from './kin.mjs';
import {kin as kinRules} from '../data/kin.mjs';
import {registerAction, parked} from './actions.mjs';
import {addOpinion, neighborOf, opinionOf, townOfMarket} from './relations.mjs';
import {spread} from './rumors.mjs';
import {pick, seedOf} from './random.mjs';

const marketOfTown = town => towns[town].markets[0];
const giver = p => p.head === true;
const here = (s, p, req) => parked(p, marketOfTown(req.town)) && p.at === marketOfTown(req.town);

// ---- 내기·만료 ---------------------------------------------------------------------
// tick 1-b(새 날, decayDay 다음): 먼저 기한 처리, 그다음 time ≥ from이면 열린 부탁 없는 고을마다 하나(고을 순서).
export function requestDay(s) {
  expireRequests(s);
  if (s.time < rules.request.from) return;
  for (const town of Object.keys(towns)) {
    if (s.requests.some(r => r.town === town)) continue;
    // 부탁 난수는 s.rng를 쓰지 않는다(생애 난수 순서를 흔들지 않도록): 시나리오 씨앗 + 부탁 순번으로 만든 일회용 상태에서 뽑는다.
    const draw = {rng: (seedOf(activeScenario) + Math.imul(s.counters.requests + 1, 0x9E3779B1)) >>> 0};
    const nb = pick(draw, neighbors.filter(n => n.town === town));
    const [item, qty] = pick(draw, rules.request.goods[town]);
    const market = marketOfTown(town);
    const req = {id: 'req-' + s.counters.requests++, from: nb.id, town, item, qty, reward: markets[market][item].base * qty + rules.request.bonus,
      issued: s.time, due: s.time + rules.request.due, taker: null};
    s.requests.push(req);
  }
}
// 기한이 지난 부탁을 닫는다. 받은 가문이 있으면 어김: 그 이웃 호감 −25, 소문 promiseBroken.
export function expireRequests(s) {
  for (const req of s.requests.filter(r => s.time >= r.due)) {
    s.requests.splice(s.requests.indexOf(req), 1);
    if (req.taker === null) continue;
    addOpinion(s, req.from, req.taker, rules.request.direct.broken);
    spread(s, 'promiseBroken', {actor: req.taker, place: marketOfTown(req.town)});
    note(s, neighborOf(req.from).name + '의 부탁을 어겼다. ' + s.families[req.taker].name + '의 믿음이 떨어졌다.');
  }
}

// ---- 읽기 ------------------------------------------------------------------------
// 시장 시트용: 그 시장 고을의 열린 부탁(화면용 계산 값).
export function requestsAt(s, market) {
  const town = townOfMarket(market);
  return s.requests.filter(r => r.town === town).map(r => ({id: r.id, from: r.from, neighbor: neighborOf(r.from).name, item: r.item, itemName: items[r.item].name,
    qty: r.qty, reward: r.reward, due: r.due, left: Math.max(0, r.due - s.time), taker: r.taker}));
}

// ---- 약속(가주) ----------------------------------------------------------------------
registerAction('promise', {
  who: giver,
  option(s, p) {
    const list = s.requests.filter(r => marketOfTown(r.town) === p.at);
    if (!list.length) return null;
    return list.map(r => {
      const nb = neighborOf(r.from), op = opinionOf(s, r.from, p.family);
      const why = r.taker !== null ? (r.taker === p.family ? '이미 약속했습니다.' : '다른 가문이 약속했습니다.')
        : op < rules.request.minOpinion ? nb.name + josa(nb.name, '이/가') + ' 믿지 않습니다.' : null;
      return {target: {request: r.id}, label: nb.name + ' 약속', detail: why ?? items[r.item].name + ' ' + r.qty + items[r.item].unit + ' · 곡식 ' + r.reward + '말',
        enabled: why === null && parked(p, p.at)};
    });
  },
  exec(s, p, {request}) {
    const r = s.requests.find(x => x.id === request);
    if (!r || r.taker !== null || !here(s, p, r) || opinionOf(s, r.from, p.family) < rules.request.minOpinion) return {ok: false, message: '약속할 수 없는 부탁입니다.'};
    r.taker = p.family;
    const nb = neighborOf(r.from);
    note(s, s.families[p.family].name + josa(s.families[p.family].name, '이/가') + ' ' + nb.name + '의 ' + items[r.item].name + ' 부탁을 받아들였다.');
    return {ok: true, message: nb.name + '의 부탁을 약속했습니다.'};
  }
});

// ---- 납품(가주·성인 가족) -------------------------------------------------------------
// 든 짐 먼저, 모자라면 그 가문 그 시장 매대에서 장부 소비. 보상은 지갑, 이웃 호감 +20, 소문 promiseKept.
const stallOf = (family, market, item) => address(family, market, 'stall', item);
registerAction('deliver', {
  who: (p, s) => Boolean(p.kin) && ageOf(s, p) >= kinRules.adult,
  option(s, p) {
    const list = s.requests.filter(r => r.taker === p.family && marketOfTown(r.town) === p.at);
    if (!list.length) return null;
    return list.map(r => {
      const have = s.ledger.get(carryAddress(p, r.item)) + s.ledger.get(stallOf(p.family, p.at, r.item));
      const why = have < r.qty ? items[r.item].name + josa(items[r.item].name, '이/가') + ' ' + r.qty + items[r.item].unit + '만큼 없습니다.' : null;
      return {target: {request: r.id}, label: neighborOf(r.from).name + ' 납품', detail: why ?? items[r.item].name + ' ' + r.qty + items[r.item].unit + ' → 곡식 ' + r.reward + '말',
        enabled: why === null && parked(p, p.at)};
    });
  },
  exec(s, p, {request}) {
    const r = s.requests.find(x => x.id === request);
    if (!r || r.taker !== p.family || !here(s, p, r)) return {ok: false, message: '납품할 수 없는 부탁입니다.'};
    const market = p.at, carry = carryAddress(p, r.item), stall = stallOf(p.family, market, r.item);
    const fromCarry = Math.min(r.qty, s.ledger.get(carry)), fromStall = r.qty - fromCarry;
    if (fromStall > s.ledger.get(stall)) return {ok: false, message: items[r.item].name + josa(items[r.item].name, '이/가') + ' 모자랍니다.'};
    if (fromCarry) s.ledger.consume(carry, fromCarry);
    if (fromStall) s.ledger.consume(stall, fromStall);
    s.families[p.family].purse += r.reward;
    addOpinion(s, r.from, p.family, rules.request.direct.kept);
    s.requests.splice(s.requests.indexOf(r), 1);
    spread(s, 'promiseKept', {actor: p.family, place: market});
    const nb = neighborOf(r.from);
    note(s, nb.name + '의 부탁대로 ' + items[r.item].name + ' ' + r.qty + items[r.item].unit + josa(items[r.item].unit, '을/를') + ' 건네고 곡식 ' + r.reward + '말을 받았다.');
    return {ok: true, message: nb.name + '에게 납품했습니다.'};
  }
});
