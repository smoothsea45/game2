// NPC 생산자(E-2, docs/CORE2.md 3·10절). 핵심 모드에만 있다.
// 1) 농가 수레: 새벽 05:00 원재료를 시전에 부린다(옛 restockDaily 입고를 대신한다). 3D 자리는 farmCartPoses(시각만 본다).
// 2) NPC 가게(data/core-economy.mjs npcShops): 시전에서 재료를 사서 core 생산법으로 만들고 시전에 판다. 가문이 아니다.
// 3) 처음엔 없는 물건: 시전 재고가 한 번이라도 생긴 물건을 s.npc.seen에 차례로 적는다(시장 시트 표시 목록).
// 4) 바깥 흐름(data/core-economy.mjs outsideTrade): 시전이 열린 정시마다 바깥 장사꾼이 넘친 물건을 사 가고 모자란 물건을 들여온다.
// 상태 s.npc = {shops: {id: {purse, stock: {물품: 수}, job: null | {recipe, effort}, sellAt}}, seen: [물품], outside: {day, sold: {물품: 수}, brought: {물품: 수}}}
//   (core 전용, 저장 v14 그대로: 없으면 지금 시전 재고로 채움·full에 있으면 저장 거부).
// NPC 창고는 장부 밖이다(가문·장소가 없다). 시전과 오가는 물건은 시전 판매 칸(market:market:seller)에서 생기고 사라진다.
import {items} from '../data/items.mjs';
import {recipes} from '../data/recipes.mjs';
import {coreMarkets, farmCarts, npcRules, npcShops, outsideTrade} from '../data/core-economy.mjs';
import {address} from './ledger.mjs';
import {ask, bid, coreDemandScale, stockOf} from './market.mjs';
import {coreAbilities} from '../data/core-abilities.mjs';
import {layered, restockScale} from './event-layer.mjs';
import {clockAt, coreHours, crossedHour, marketOpen, seasonIndex, workHours} from './time.mjs';
import {crewNeedOf} from './crew.mjs';
import {josa, note} from './steps.mjs';

const MARKET = 'market';
const core = s => s?.mode === 'core';
const isCount = n => Number.isSafeInteger(n) && n >= 0;
const seller = item => address('market', MARKET, 'seller', item);
const priced = () => Object.keys(coreMarkets[MARKET]).filter(item => coreMarkets[MARKET][item]?.base !== undefined);

// ---- 상태 -------------------------------------------------------------------
export function freshNpc(s) {
  const shops = {};
  for (const [id, def] of Object.entries(npcShops)) shops[id] = {purse: def.purse, stock: {}, job: null, sellAt: 0};
  return {shops, seen: priced().filter(item => stockOf(s, MARKET, item) > 0), outside: freshOutside()};
}
const freshOutside = () => ({day: 0, sold: {}, brought: {}});
const validTally = o => o && typeof o === 'object' && !Array.isArray(o) && Object.entries(o).every(([item, q]) => priced().includes(item) && isCount(q));
export function validNpc(s) {
  if (!core(s)) return s.npc === undefined;
  if (s.npc === undefined) { s.npc = freshNpc(s); return true; }
  const n = s.npc;
  if (n && typeof n === 'object' && n.outside === undefined) n.outside = freshOutside();   // 바깥 흐름 전 저장
  if (!n || typeof n !== 'object' || Object.keys(n).length !== 3 || !Array.isArray(n.seen)) return false;
  const o = n.outside;
  if (!o || Object.keys(o).length !== 3 || !isCount(o.day) || !validTally(o.sold) || !validTally(o.brought)) return false;
  if (new Set(n.seen).size !== n.seen.length || !n.seen.every(item => priced().includes(item))) return false;
  if (!n.shops || Object.keys(n.shops).length !== Object.keys(npcShops).length) return false;
  return Object.entries(npcShops).every(([id, def]) => {
    const sh = n.shops[id];
    if (!sh || Object.keys(sh).length !== 4 || !isCount(sh.purse) || !Number.isFinite(sh.sellAt)) return false;
    if (!sh.stock || typeof sh.stock !== 'object' || !Object.entries(sh.stock).every(([item, q]) => Object.hasOwn(items, item) && isCount(q))) return false;
    if (sh.job === null) return true;
    return sh.job && Object.keys(sh.job).length === 2 && def.recipes.includes(sh.job.recipe) && Number.isFinite(sh.job.effort) && sh.job.effort >= 0;
  });
}

// ---- 농가 수레 ---------------------------------------------------------------
// 오늘 새벽 수레가 실어 올 양(시전 cap은 부릴 때 본다). 철·카드 흉작 배수를 받는다.
export function cartLoad(s, item, day = clockAt(s.time, true).day) {
  const rule = coreMarkets[MARKET][item];
  if (!rule?.restockDaily) return 0;
  return Math.floor(rule.restockDaily * (rule.restockSeason?.[seasonIndex(day)] ?? 1) * (layered(s) ? restockScale(s, MARKET, item) : 1));
}
// ---- 눈치 예보(E-3, core 전용) ----------------------------------------------------
// 그 가문 사람 눈치 최댓값(없으면 3).
export const insightOf = (s, family) => s.people.reduce((m, p) => (p.family === family ? Math.max(m, p.abilities?.insight ?? 3) : m), 0) || 3;
// 내일 값 방향: 수요(철·장날) 변화 D ÷ 수레 공급 변화 S. r > 1+band → 'up', r < 1−band → 'down', 아니면 null. core가 아니면 null.
export function forecastOf(s, market, item) {
  if (!core(s) || market !== MARKET || !coreMarkets[market]?.[item]) return null;
  const d = clockAt(s.time, true).day;
  const D = coreDemandScale(s, market, item, d + 1) / coreDemandScale(s, market, item, d);
  const today = cartLoad(s, item, d);
  const S = coreMarkets[MARKET][item].restockDaily && today > 0 ? cartLoad(s, item, d + 1) / today : 1;
  const r = D / S, band = coreAbilities.forecast.band;
  return r > 1 + band ? 'up' : r < 1 - band ? 'down' : null;
}
function cartsArrive(s) {
  const brought = [];
  for (const cart of farmCarts) {
    for (const item of cart.items) {
      const rule = coreMarkets[MARKET][item];
      const n = Math.min(cartLoad(s, item), rule.cap - stockOf(s, MARKET, item));
      if (n > 0) { s.ledger.produce(seller(item), n); brought.push(items[item].name + ' ' + n + items[item].unit); }
    }
  }
  if (brought.length) { const list = brought.join('·'); note(s, '새벽 농가 수레가 시전에 ' + list + josa(list, '을/를') + ' 부렸다.'); }
}

// 3D: 시각만 보고 수레 자리를 낸다. 04:00 동쪽 큰길(x 62)에서 출발 → 큰길(z 0)을 따라 시전 앞 길(x 16)로 → 시전 문 옆에 섬.
// 05:00~07:00 서 있다가 07:00~08:00 같은 길로 돌아간다. 돌려주는 값: [{id, x, z, heading, loaded}]
const PATH_START = 62, ROAD_X = 16, PARK_Z = [2.1, 6.2];
export function farmCartPoses(s) {
  if (!core(s)) return [];
  const c = clockAt(s.time, true), m = c.hour * 60 + c.minute + (s.time % 1);
  const out = [];
  farmCarts.forEach((cart, i) => {
    const park = PARK_Z[i % PARK_Z.length], lead = i * 4;   // 둘째 수레는 4m 뒤에서 따라온다
    const length = PATH_START - ROAD_X + park + lead;
    let along, back = false, loaded = true;
    if (m >= 240 && m < 300) along = (m - 240) / 60 * length;
    else if (m >= 300 && m < 420) along = length;
    else if (m >= 420 && m < 480) { along = length - (m - 420) / 60 * length; back = true; loaded = false; }
    else return;
    // along: 출발점에서 잰 거리. 큰길 구간(x 62 → 16) 다음 시전 앞 길 구간(z 0 → park). lead만큼 늦게 출발한다.
    const d = Math.max(0, along - lead);
    const road = PATH_START - ROAD_X;
    const x = d < road ? PATH_START - d : ROAD_X, z = d < road ? 0 : Math.min(park, d - road);
    const heading = d < road ? (back ? Math.PI / 2 : -Math.PI / 2) : (back ? Math.PI : 0);
    out.push({id: cart.id, x, z, heading, loaded});
  });
  return out;
}

// ---- NPC 가게 ----------------------------------------------------------------
const outputOf = key => Object.keys(recipes[key].outputs)[0];
// 재료 i를 qty만큼 얻는 값: 창고에 있는 만큼은 시전 파는 값(기회비용), 모자라는 만큼은 시전에서 차례로 사는 값.
function inputCost(s, sh, item, qty, open) {
  const own = Math.min(qty, sh.stock[item] ?? 0), need = qty - own;
  let cost = own * bid(s, MARKET, item), spend = 0;
  if (need > 0) {
    const stock = stockOf(s, MARKET, item);
    if (!open || stock < need) return null;
    for (let i = 0; i < need; i++) spend += ask(s, MARKET, item, stock - i);
  }
  return {cost: cost + spend, spend};
}
// 고를 생산법: (산출 시전 값 − 재료 값) / 생산법 초가 가장 큰 것. 재료를 못 구하거나 이문이 0 이하면 null.
export function npcPlan(s, id) {
  const def = npcShops[id], sh = s.npc.shops[id], open = marketOpen(s);
  let best = null;
  for (const key of def.recipes) {
    const rec = recipes[key], out = outputOf(key);
    if ((sh.stock[out] ?? 0) >= (def.keep[out] ?? 0) + npcRules.stockCap) continue;
    let cost = 0, spend = 0, ok = true;
    for (const [item, qty] of Object.entries(rec.inputs)) {
      const c = inputCost(s, sh, item, qty, open);
      if (!c) { ok = false; break; }
      cost += c.cost; spend += c.spend;
    }
    if (!ok || spend > sh.purse * npcRules.buyCap) continue;
    const value = Object.entries(rec.outputs).reduce((n, [item, qty]) => n + qty * bid(s, MARKET, item), 0);
    const score = (value - cost) / rec.seconds;
    if (score > 0 && (!best || score > best.score)) best = {recipe: key, score, spend};
  }
  return best;
}
function startJob(s, sh, key) {
  for (const [item, qty] of Object.entries(recipes[key].inputs)) {
    const own = Math.min(qty, sh.stock[item] ?? 0), need = qty - own;
    if (own) sh.stock[item] -= own;
    for (let i = 0; i < need; i++) { sh.purse -= ask(s, MARKET, item); s.ledger.consume(seller(item), 1); }
    if (sh.stock[item] === 0) delete sh.stock[item];
  }
  sh.job = {recipe: key, effort: 0};
}
function finishJob(sh) {
  for (const [item, qty] of Object.entries(recipes[sh.job.recipe].outputs)) sh.stock[item] = (sh.stock[item] ?? 0) + qty;
  sh.job = null;
}
// 남는 물건을 시전에 하나씩 판다(물품마다 sellEvery 간격에 1개). 값이 최저값 × floor 미만이면 쌓아 둔다.
function sellExcess(s, id, sh) {
  if (s.time < sh.sellAt) return;
  const def = npcShops[id];
  let sold = false;
  for (const [item, qty] of Object.entries(sh.stock)) {
    if (qty <= (def.keep[item] ?? 0)) continue;
    const price = bid(s, MARKET, item), rule = coreMarkets[MARKET][item];
    if (price < rule.min * npcRules.floor) continue;
    s.ledger.produce(seller(item), 1);
    sh.purse += price; sh.stock[item] -= 1; sold = true;
    if (sh.stock[item] === 0) delete sh.stock[item];
  }
  if (sold) sh.sellAt = s.time + npcRules.sellEvery;
}
function markSeen(s) {
  for (const item of priced()) {
    if (s.npc.seen.includes(item) || stockOf(s, MARKET, item) <= 0) continue;
    s.npc.seen.push(item);
    if (!coreMarkets[MARKET][item].restockDaily) note(s, '시전에 처음으로 ' + items[item].name + josa(items[item].name, '이/가') + ' 나왔다.');
  }
}

// ---- 바깥 흐름 -----------------------------------------------------------------
// 평소 재고: 값이 최저값과 평소 값(base) 가운데가 되는 재고(goods-view.mjs usualStock과 같은 셈).
export const usualStock = rule => rule.perUnits * Math.round((rule.base - rule.min) / 2 / (rule.step ?? 1));
function outsideHour(s) {
  const o = s.npc.outside, today = clockAt(s.time, true).day;
  if (o.day !== today) Object.assign(o, {day: today, sold: {}, brought: {}});
  for (const item of priced()) {
    const usual = usualStock(coreMarkets[MARKET][item]), stock = stockOf(s, MARKET, item);
    if (stock > usual) {
      const n = Math.ceil((stock - usual) * outsideTrade.pull);
      s.ledger.consume(seller(item), n);
      o.sold[item] = (o.sold[item] ?? 0) + n;
    } else if (s.npc.seen.includes(item)) {   // 처음엔 없는 물건(E-2)은 바깥에서도 들여오지 않는다
      const floor = Math.floor(usual * outsideTrade.importTo);
      if (stock >= floor) continue;
      const n = Math.ceil((floor - stock) * outsideTrade.pull);
      s.ledger.produce(seller(item), n);
      o.brought[item] = (o.brought[item] ?? 0) + n;
    }
  }
}
// 시전이 닫힐 때 오늘 바깥 장사꾼이 사 가고 들여온 것 중 많은 것 셋씩을 한 줄로 적는다.
function outsideNote(s) {
  const o = s.npc.outside;
  const top = (tally, verb) => {
    const list = Object.entries(tally).sort((a, z) => z[1] - a[1]).slice(0, 3).map(([item, q]) => items[item].name + ' ' + q + items[item].unit);
    return list.length ? list.join('·') + josa(list.at(-1), '을/를') + ' ' + verb : null;
  };
  const parts = [top(o.sold, '사 갔'), top(o.brought, '들여왔')].filter(Boolean);
  if (parts.length) note(s, '바깥 장사꾼이 오늘 ' + parts.join('고 ') + '다.');
}

// 한 단계: 자정 지갑 정리 → 새벽 수레 → 가게 일(06~19시) → 시전 판매(07~19시) → 처음 나온 물건 적기.
export function npcTick(s, oldTime, newDay = false) {
  if (!core(s)) return;
  s.npc ??= freshNpc(s);
  if (crossedHour(oldTime, s.time, coreHours.cart)) cartsArrive(s);
  // 자정: 가게 주인이 번 돈 중 시작 지갑의 purseKeep배를 넘는 몫은 집으로 가져간다(지갑이 끝없이 불지 않게).
  if (newDay) for (const [id, def] of Object.entries(npcShops)) s.npc.shops[id].purse = Math.min(s.npc.shops[id].purse, def.purse * npcRules.purseKeep);
  const dt = s.time - oldTime, working = workHours(s), open = marketOpen(s);
  for (const id of Object.keys(npcShops)) {
    const sh = s.npc.shops[id];
    if (working) {
      if (!sh.job) { const plan = npcPlan(s, id); if (plan) startJob(s, sh, plan.recipe); }
      if (sh.job) {
        sh.job.effort += dt * npcShops[id].hands;
        if (sh.job.effort >= crewNeedOf(sh.job.recipe) - 1e-6) finishJob(sh);
      }
    }
    if (open) sellExcess(s, id, sh);
  }
  // 바깥 흐름: 시전이 열린 정시(08~19시)마다, 19시에 하루 기록.
  if (Math.floor(s.time / 60) > Math.floor(oldTime / 60) && (open || crossedHour(oldTime, s.time, coreHours.close))) outsideHour(s);
  if (crossedHour(oldTime, s.time, coreHours.close)) outsideNote(s);
  markSeen(s);
}

// 화면·측정용 읽기: 가게마다 이름·지갑·창고·지금 하는 일.
export function npcView(s) {
  if (!core(s) || !s.npc) return [];
  return Object.entries(npcShops).map(([id, def]) => {
    const sh = s.npc.shops[id];
    return {id, name: def.name, trade: def.trade, purse: sh.purse, stock: {...sh.stock},
      job: sh.job ? {recipe: sh.job.recipe, name: recipes[sh.job.recipe].name, progress: Math.min(1, sh.job.effort / crewNeedOf(sh.job.recipe))} : null};
  });
}
export const seenItem = (s, item) => Boolean(s?.npc?.seen?.includes(item));
