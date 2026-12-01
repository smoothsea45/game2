// 총량 보존 검사 도구: 한 단계 tick하고, 장부 총량이 시장 수요 소모·날 입고·제작(생산법 비율)으로만 바뀌었는지 확인한다.
// 제작 횟수는 재료 감소에서 거꾸로 구한다(AI 가문 제작은 집계에 없다). 재료·생산물이 생산법 비율을 벗어나면 실패한다.
import assert from 'node:assert/strict';
import {markets} from '../../data/markets.mjs';
import {demandDue} from '../../engine/market.mjs';
import {restockScale, burnedItems} from '../../engine/events.mjs';
import {conservationErrors} from '../../engine/ledger.mjs';
import {clock, tick} from '../../simulation.mjs';

export const hanjiRecipe = {inItem: 'bark', outItem: 'paper', inQty: 1, outQty: 4};
// 2-3부터 최 가문 술도가(탁주)와 베 짜는 집도 돌 수 있다. 다른 생산법도 같은 방식으로 비율을 검사한다.
const otherRecipes = [{inItem: 'rice', outItem: 'liquor', inQty: 1, outQty: 2}, {inItem: 'cotton', outItem: 'cloth', inQty: 1, outQty: 1},
  {inItem: 'herb', outItem: 'decoction', inQty: 1, outQty: 2}];   // 7-1: 한 가문 약방(탕약 달이기)
// 돌려주는 값: {made, demanded, restocked} (이번 단계의 제작 횟수, 수요 소모량 합, 입고량 합)
export function conservedTick(s, seconds = 1 / 64, {inItem, outItem, inQty, outQty} = hanjiRecipe) {
  const before = s.ledger.totals(), oldTime = s.time, day = clock(s).day, casesBefore = s.counters.cases, burnedBefore = {...burnedItems};
  const stocks = {};
  for (const [market, rules] of Object.entries(markets)) for (const item of Object.keys(rules)) stocks[market + ':' + item] = s.ledger.get(`market:${market}:seller:${item}`);
  // 손님 소비(판매 칸에서 장부 밖으로)는 장부 소비를 가로채 센다.
  const sold = {}, move = s.ledger.move;
  s.ledger.move = function (from, to, count) {
    if (to === null && typeof from === 'string' && from.split(':')[2] === 'counter') sold[from.split(':')[3]] = (sold[from.split(':')[3]] ?? 0) + count;
    return move.call(this, from, to, count);
  };
  try { tick(s, seconds); } finally { delete s.ledger.move; }
  const expected = {}, add = (item, n) => { expected[item] = (expected[item] ?? 0) + n; };
  let demanded = 0, restocked = 0;
  for (const [item, n] of Object.entries(sold)) add(item, -n);
  // 훼방으로 장부 밖으로 나간 물건(6단계): 이번 단계에 새로 생긴 사건의 ruined가 소모다.
  for (const c of s.cases) if (Number(c.id.slice(5)) >= casesBefore && c.ruined) add(c.ruined.item, -c.ruined.qty);
  for (const [item, n] of Object.entries(burnedItems)) if (n > (burnedBefore[item] ?? 0)) add(item, -(n - (burnedBefore[item] ?? 0)));   // 화재 소실(7-2)
  const newDay = clock(s).day !== day;
  for (const [market, rules] of Object.entries(markets)) {
    for (const [item, rule] of Object.entries(rules)) {
      if (rule?.base === undefined) continue;
      let stock = stocks[market + ':' + item];
      const eaten = demandDue(market, item, stock, oldTime, s.time, s);
      if (eaten) { add(item, -eaten); demanded += eaten; stock -= eaten; }
      if (newDay && rule.restockDaily) {
        const arriving = Math.max(0, Math.min(Math.floor(rule.restockDaily * restockScale(s, market, item)), rule.cap - stock));
        add(item, arriving); restocked += arriving;
      }
    }
  }
  const after = s.ledger.totals();
  const craft = ({inItem, outItem, inQty, outQty}) => {
    const n = -((after[inItem] ?? 0) - (before[inItem] ?? 0) - (expected[inItem] ?? 0)) / inQty;
    assert.ok(Number.isInteger(n) && n >= 0, 'recipe input changed off-ratio at t=' + s.time);
    add(inItem, -n * inQty); add(outItem, n * outQty);
    return n;
  };
  const made = craft({inItem, outItem, inQty, outQty});
  for (const other of otherRecipes) if (other.inItem !== inItem) craft(other);
  assert.deepEqual(conservationErrors(before, s.ledger, expected), [], 'tick at t=' + s.time);
  return {made, demanded, restocked};
}
