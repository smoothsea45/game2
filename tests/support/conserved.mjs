// 총량 보존 검사 도구: 한 단계 tick하고, 장부 총량이 시장 수요 소모·날 입고·제작(생산법 비율)으로만 바뀌었는지 확인한다.
// 제작 횟수는 재료 감소에서 거꾸로 구한다(AI 가문 제작은 집계에 없다). 재료·생산물이 생산법 비율을 벗어나면 실패한다.
import assert from 'node:assert/strict';
import {markets} from '../../data/markets.mjs';
import {dailyDemand} from '../../engine/market.mjs';
import {conservationErrors} from '../../engine/ledger.mjs';
import {clock, tick} from '../../simulation.mjs';

export const hanjiRecipe = {inItem: 'bark', outItem: 'paper', inQty: 1, outQty: 4};
// 돌려주는 값: {made, demanded, restocked} (이번 단계의 제작 횟수, 수요 소모량 합, 입고량 합)
export function conservedTick(s, seconds = 1 / 64, {inItem, outItem, inQty, outQty} = hanjiRecipe) {
  const before = s.ledger.totals(), oldTime = s.time, day = clock(s).day;
  const stocks = {};
  for (const [market, rules] of Object.entries(markets)) for (const item of Object.keys(rules)) stocks[market + ':' + item] = s.ledger.get(`market:${market}:seller:${item}`);
  tick(s, seconds);
  const expected = {}, add = (item, n) => { expected[item] = (expected[item] ?? 0) + n; };
  let demanded = 0, restocked = 0;
  const newDay = clock(s).day !== day;
  for (const [market, rules] of Object.entries(markets)) {
    for (const [item, rule] of Object.entries(rules)) {
      if (rule?.base === undefined) continue;
      let stock = stocks[market + ':' + item];
      const demand = dailyDemand(market, item);
      if (demand) {
        const eaten = Math.min(stock, Math.floor(s.time * demand / 360) - Math.floor(oldTime * demand / 360));
        add(item, -eaten); demanded += eaten; stock -= eaten;
      }
      if (newDay && rule.restockDaily) {
        const arriving = Math.max(0, Math.min(rule.restockDaily, rule.cap - stock));
        add(item, arriving); restocked += arriving;
      }
    }
  }
  const made = -((s.ledger.totals()[inItem] ?? 0) - (before[inItem] ?? 0) - (expected[inItem] ?? 0)) / inQty;
  assert.ok(Number.isInteger(made) && made >= 0, 'recipe input changed off-ratio at t=' + s.time);
  add(inItem, -made * inQty); add(outItem, made * outQty);
  assert.deepEqual(conservationErrors(before, s.ledger, expected), [], 'tick at t=' + s.time);
  return {made, demanded, restocked};
}
