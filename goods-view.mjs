// 그림 중심 화면의 순수 뷰(E-4): 시장 격자·생산 카드·창고 격자. DOM 없음, 게임 상태는 읽기만 한다.
import {headOf, held, marketView} from './simulation.mjs';
import {buildingTypes} from './data/buildings.mjs';
import {priceSense} from './data/core-economy.mjs';
import {items} from './data/items.mjs';
import {recipes} from './data/recipes.mjs';
import {operationOf} from './engine/buildings.mjs';
import {crewRate, crewView} from './engine/crew.mjs';
import {ruleOf} from './engine/market.mjs';
import {carried} from './engine/steps.mjs';
import {slotsOf} from './engine/pack.mjs';
import {capacity} from './engine/actions.mjs';
import {workshopStock} from './workshop-view.mjs';
import {forecastText} from './person-view.mjs';

const clamp01 = n => Math.max(0, Math.min(1, n));

// 값이 최저~평소 값의 가운데가 되는 재고.
export const usualStock = rule => rule.perUnits * Math.round((rule.base - rule.min) / 2 / (rule.step ?? 1));
export const stockTip = (row, rule) => '평소 재고 ' + usualStock(rule) + (row.unit ?? '') + ' · 지금 ' + row.stock + (row.unit ?? '');

// 플레이어가 좌판(counterGoods 유형) 건물을 가졌는가(E-9b).
export const hasStall = game => game.mode === 'core' && Object.keys(game.buildings).some(id => game.properties[id]?.owner === 'player' && buildingTypes[game.buildings[id].type]?.counterGoods);
// 평소(시장 시트 막대 가운데 눈금 = 평소 재고)보다 싼 값: ask <= round((base+min)/2) + spread.
export const isCheap = (rule, ask) => ask <= Math.round((rule.base + rule.min) / 2) + (rule.spread ?? 0);

// 비싼 값: 파는 값(ask - spread)이 최고 값 쪽 4분의 1 안.
export const isDear = (rule, ask) => ask - (rule.spread ?? 0) >= (rule.max ?? rule.base) - Math.round(((rule.max ?? rule.base) - rule.min) / 4);

// 시장 격자: 물품마다 한 칸. core에서 가주 셈이 priceSense 이상이면 sense('cheap' 쌈 | 'dear' 비쌈 | null).
export {priceSense};
export function marketGrid(game, market) {
  const view = marketView(game, market);
  if (!view) return [];
  const head = game.mode === 'core' ? headOf(game, 'player') : null, sees = Boolean(head) && (head.abilities?.trade ?? 0) >= priceSense;
  return view.rows.map(row => {
    const rule = ruleOf(game, market, row.item), usual = usualStock(rule);
    const sense = sees && !row.absent ? (isCheap(rule, row.ask) ? 'cheap' : isDear(rule, row.ask) ? 'dear' : null) : null;
    return {...(sees ? {sense} : {}), item: row.item, name: row.name, unit: row.unit, ask: row.ask, bid: row.bid, stock: row.stock, usual,
      fill: usual > 0 ? clamp01(row.stock / (2 * usual)) : row.stock > 0 ? 1 : 0,
      forecast: row.forecast ?? null, absent: Boolean(row.absent), tip: stockTip(row, rule)};
  });
}

// 남은 게임 시간 글(core 1게임초 = 1분).
export function leftText(need, effort, rate) {
  if (!(rate > 0)) return null;
  const minutes = Math.max(1, Math.ceil((need - effort) / rate)), h = Math.floor(minutes / 60), m = minutes % 60;
  return '남은 ' + (h ? h + '시간' + (m ? ' ' + m + '분' : '') : m + '분');
}

// 생산 카드: 지금 공방 생산법의 결과 ← 재료, 진행, 남은 시간.
export function productionCard(game, placeId) {
  const op = operationOf(game, placeId);
  if (!op) return null;
  const recipe = recipes[op.recipe], [outItem, outQty] = Object.entries(recipe.outputs)[0];
  const shelf = item => held(game, {owner: 'player', place: placeId, role: 'shelf', item});
  const rows = marketView(game, 'market')?.rows ?? [];
  const inputs = Object.entries(recipe.inputs).map(([item, qty]) => {
    const have = shelf(item), short = have < qty;
    let why = null;
    if (short) {
      const row = rows.find(r => r.item === item), rule = ruleOf(game, 'market', item);
      if (!row || row.absent || row.stock <= 0) why = '시전에 없음';
      else if (rule && row.ask > rule.base) why = '비쌈';
    }
    return {item, name: items[item].name, qty, have, short, why};
  });
  const crew = crewView(game, placeId);
  const working = crew.held && crew.members.length > 0;
  const rate = crew.rate;
  const pct = crew.held && crew.need > 0 ? Math.round(100 * clamp01(crew.effort / crew.need)) : 0;
  const state = crew.members.length ? (crew.held ? 'work' : 'wait') : 'none';
  return {out: {item: outItem, name: items[outItem].name, qty: outQty}, inputs, pct,
    left: working ? leftText(crew.need, crew.effort, rate) : null, state};
}

const pad = (cells, min) => [...cells, ...Array.from({length: Math.max(0, min - cells.length)}, () => null)];

// 창고 격자: 공방 선반 · 시전 판매 칸 · 고른 사람 짐.
export function storeGrid(game, placeId, personId) {
  const shelf = workshopStock(game, placeId).shelf.filter(r => r.qty > 0).map(r => ({item: r.item, qty: r.qty}));
  const stall = Object.keys(items).map(item => ({item, qty: held(game, {owner: 'player', place: 'market', role: 'stall', item})})).filter(c => c.qty > 0);
  const p = game.people.find(q => q.id === personId), op = operationOf(game, placeId);
  const pack = p ? carried(game, p) : {}, kinds = Object.keys(pack);
  const hauler = Boolean(p && op && p.job?.as === 'hauler');
  const cells = kinds.map(item => {
    const cell = {item, qty: pack[item]};
    const cap = hauler ? capacity(p, op, item, game) : NaN;
    if (Number.isFinite(cap)) cell.cap = cap;
    return cell;
  });
  const slots = p ? Math.max(slotsOf(p), kinds.length) : 0;
  return {shelf: pad(shelf, 6), stall: pad(stall, 4), pack: {slots, cells: pad(cells, slots)}};
}

export {forecastText};
