// E-8 균형(docs/CORE2.md 18절): 업종별 1단 이윤, 밀린 품삯·운영비 일급, 좌판 소매 웃돈, 판매 칸 손님 목록.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, tick, command, workshopCommand} from '../simulation.mjs';
import {recipes} from '../data/recipes.mjs';
import {coreMarkets, npcShops} from '../data/core-economy.mjs';
import {stallMarkup} from '../data/counter.mjs';
import {payDay} from '../engine/payroll.mjs';
import {counterAddress, counterTurn, wantedList} from '../engine/counter.mjs';
import {tradeTotal} from '../engine/kin.mjs';
import {ask} from '../engine/market.mjs';
import {setCounterOpen} from '../engine/counter.mjs';

const M = coreMarkets.market;
const run = (s, n) => { for (let i = 0; i < n; i++) tick(s, 1); };
// 평소 값으로 본 생산품의 공수(생산법 초) 1초당 이윤. 같은 건물이 만드는 중간재(누룩·탁주·약주·참기름)는 그 생산법의 초·재료로 거슬러 셈한다.
const F = {nuruk: 'makeNuruk', liquor: 'brewTakju', clearWine: 'strainYakju', sesameOil: 'pressOil', paper: 'hanji'};
function chain(key) {
  const rec = recipes[key];
  let cost = 0, sec = rec.seconds;
  for (const [item, qty] of Object.entries(rec.inputs)) {
    if (F[item] && F[item] !== key) { const per = qty / recipes[F[item]].outputs[item], sub = chain(F[item]); sec += per * sub.sec; cost += per * sub.cost; }
    else cost += qty * M[item].base;
  }
  return {sec, cost};
}
const perSecond = key => { const {sec, cost} = chain(key); return (Object.entries(recipes[key].outputs).reduce((n, [item, q]) => n + q * M[item].base, 0) - cost) / sec; };

test('tier-1 trades earn about the same per crew second (hanji · takju with its nuruk · siru within 30%)', () => {
  const hanji = perSecond('hanji'), takju = perSecond('brewTakju'), siru = perSecond('steamSiru');
  for (const [name, v] of [['takju', takju], ['siru', siru]]) assert.ok(Math.abs(v / hanji - 1) <= 0.3, name + ' ' + v.toFixed(1) + ' vs hanji ' + hanji.toFixed(1));
  // 수요도 비슷한 크기(하루 값 = need × base, 한지의 0.7~1.3배)
  for (const item of ['liquor', 'riceCake']) { const r = M[item].need * M[item].base / (M.paper.need * M.paper.base); assert.ok(r >= 0.7 && r <= 1.3, item + ' ' + r.toFixed(2)); }
});

test('each trade ladder earns more per crew second at each tier', () => {
  // 단마다 더 남는다: 지물 한지 < 장지 < 능화지 · 양조 탁주 < 약주 < 소주 · 떡 시루떡 < 절편 < 약과
  for (const ladder of [['hanji', 'pasteJangji', 'pressPattern'], ['brewTakju', 'strainYakju', 'distillSoju'], ['steamSiru', 'poundJeol', 'fryYakgwaCore']]) {
    const v = ladder.map(perSecond);
    assert.ok(v[0] < v[1] && v[1] < v[2], ladder.join(' < ') + ': ' + v.map(x => x.toFixed(1)).join(', '));
  }
  // NPC 술도가·떡전은 플레이어 몫을 남긴다(일손이 공방 장인 넷보다 적다)
  assert.ok(npcShops.brewer.hands <= 4 && npcShops.baker.hands <= 4);
});

test('core: a worker owed wages keeps working; payday takes the shortfall from that shop\'s budget', () => {
  const s = fresh(undefined, 'core');
  s.families.player.purse = 20000;
  assert.ok(command(s, 'master', 'buildShop', {place: 'gwana', type: 'riceCake'}).ok);
  workshopCommand(s, 'start', undefined, 'gwana');
  assert.ok(workshopCommand(s, 'fund', 1000, 'gwana').ok);
  s.ledger.produce('player:gwana:shelf:rice', 6);
  const crafter = s.people.find(p => p.job?.place === 'gwana' && p.job.as === 'crafter');
  assert.ok(crafter && crafter.wage > 0, 'a hired crafter');
  crafter.owed = crafter.wage; crafter.plans = [];
  run(s, 5);
  assert.ok(crafter.plans.length > 0, 'owed worker still gets work in core');
  // 가산이 모자라면 운영비에서 치른다
  const budget0 = s.mandates.gwana.budget;
  s.families.player.purse = 0;
  crafter.owed = 0;
  payDay(s);
  assert.equal(crafter.owed, 0, 'paid from the shop budget');
  assert.ok(s.mandates.gwana.budget < budget0);
});

test('full mode: an owed worker still stops (old rule kept)', () => {
  const plansAfter = owed => {
    const s = fresh();
    const p = s.people.find(q => q.id === 'apprentice');
    s.ledger.produce('player:workshop:shelf:bark', 6);
    workshopCommand(s, 'start');
    p.owed = owed; p.plans = [];
    run(s, 3);
    return p.plans.length;
  };
  assert.ok(plansAfter(0) > 0, 'control: works when paid');
  assert.equal(plansAfter(10), 0);
});

test('stall: customers pay the market ask plus the retail markup (then the head\'s trade skill)', () => {
  const s = fresh(undefined, 'core', {origin: 'trader'});
  const head = s.people.find(p => p.family === 'player' && p.head);
  const item = wantedList('stall', 1, 'market', s, 'workshop')[0];   // 첫 손님이 찾는 물건
  s.ledger.produce(counterAddress(s, 'workshop', item), 50);
  let price = 0, purse = 0;
  for (let i = 0; i < 300 && s.buildings.workshop.counter.served === 0; i++) { price = ask(s, 'market', item); purse = s.families.player.purse; tick(s, 1); }
  assert.equal(s.buildings.workshop.counter.served, 1, 'one customer');
  assert.equal(s.families.player.purse - purse, tradeTotal(head, Math.round(price * (1 + stallMarkup)), s));
  assert.ok(stallMarkup > 0);
});

test('core workshop counter: wanted list follows need × 2 (pattern paper no longer rounded up to 2 of 22)', () => {
  const s = fresh(undefined, 'core');
  s.buildings.workshop.level = 3;
  (s.upgrades ??= {}).workshop = ['patternBoard'];
  const list = wantedList('paperShop', 3, 'market', s, 'workshop');
  const count = item => list.filter(i => i === item).length;
  assert.equal(count('paper'), Math.round(2 * M.paper.need));
  assert.equal(count('patternPaper'), Math.round(2 * M.patternPaper.need));
  assert.equal(count('thickPaper'), Math.round(2 * M.thickPaper.need));
});
