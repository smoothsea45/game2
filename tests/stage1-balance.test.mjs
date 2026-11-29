// 1-5 균형 기준(STAGE1 5절 2–5)과 완료 기준 대본: 빈터 매입 → 술도가 신축 → 고용 2 → 배정·위임 → 운영 이익 > 0.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, options, tick, workshopCommand} from '../simulation.mjs';
import {finishWorks, startWorks} from '../engine/buildings.mjs';
import {conservationErrors} from '../engine/ledger.mjs';
import {bid, quoteBuy} from '../engine/market.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {markets} from '../data/markets.mjs';
import {labor} from '../data/labor.mjs';
import {places} from '../world.mjs';
import {opportunityView} from '../opportunity.mjs';

const DAY = 1440 / 4; // 하루 = 360초
const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, id + ' ' + cmd + ': ' + r.message); return r; };
const goTo = (s, id, place) => {
  ok(s, id, 'move', place);
  for (let t = 0; t < 400 && person(s, id).at !== place; t += 0.25) tick(s, 0.25);
  assert.equal(person(s, id).at, place);
};
const profitOf = m => m.income - m.spent - m.wages;
const hired = s => s.people.filter(p => p.id.startsWith('hire-'));

// 운영 건물 하나: 술도가(양주 빈터에 지은 상태) 또는 베 짜는 집(매입). 규모, 고용 인원을 정원대로 배정하고 위임한다.
function running(kind, level = 1, s = fresh()) {
  s.families.player.purse = 500;
  // 1단계 기준은 플레이어 건물 단독 측정이다. 최 가문(양주 탁주 경쟁자)의 영향은 2-4 균형이 다룬다.
  delete s.families.choe.ai; delete s.families.choe.goal;
  const id = kind === 'brewery' ? 'plot' : 'weaver';
  if (kind === 'brewery') {
    s.properties.plot = {owner: 'player', acquiredAt: 0, rentDays: 0, asking: null};
    startWorks(s, 'plot', {type: 'brewery', level: 1}, 1); finishWorks(s, 'plot');
  } else {
    goTo(s, 'master', 'weaver'); ok(s, 'master', 'buyBuilding');
  }
  if (level === 2) { startWorks(s, id, {type: s.buildings[id].type, level: 2}, 1); finishWorks(s, id); }
  goTo(s, 'master', labor.hireAt);
  const staff = Object.entries(buildingTypes[s.buildings[id].type].levels[level - 1].staff).flatMap(([as, n]) => Array(n).fill(as));
  const first = hired(s).length;
  for (const as of staff) ok(s, 'master', 'hire');
  staff.forEach((as, i) => ok(s, 'hire-' + (first + i), 'assignJob', {place: id, as}));
  workshopCommand(s, 'fund', 40, id); workshopCommand(s, 'start', 0, id);
  return {s, id};
}
// 운영비가 모자라면 채우며(운영비 충분) days일 돌린다. 하루마다 운영 이익 증가분과 시세가 min에 붙은 비율을 잰다.
function operate(s, ids, days) {
  const priced = [...new Set(ids.map(id => places[id].trade + ':' + buildingTypes[s.buildings[id].type].operation.sell.item))];
  const atMin = Object.fromEntries(priced.map(k => [k, 0]));
  const daily = Object.fromEntries(ids.map(id => [id, []])), last = Object.fromEntries(ids.map(id => [id, profitOf(s.mandates[id])]));
  let steps = 0;
  for (let day = 0; day < days; day++) {
    for (let t = 0; t < DAY; t += 0.5) {
      tick(s, 0.5); steps++;
      for (const k of priced) {
        const [market, item] = k.split(':');
        if (bid(s, market, item) === markets[market][item].min) atMin[k]++;
      }
      for (const id of ids) {
        const buy = buildingTypes[s.buildings[id].type].operation.buy;
        if (s.mandates[id].budget < quoteBuy(s, places[id].trade, buy.item, buy.lot)) workshopCommand(s, 'fund', 20, id);
      }
    }
    for (const id of ids) { const now = profitOf(s.mandates[id]); daily[id].push(now - last[id]); last[id] = now; }
  }
  return {daily, minShare: Object.fromEntries(priced.map(k => [k, atMin[k] / steps]))};
}
const cases = [['brewery', 'plot', buildingTypes.brewery.build.cost], ['clothShop', 'weaver', places.weaver.forSale]];
const sum = list => list.reduce((a, b) => a + b, 0);

for (const [kind, id, cost] of cases) {
  test(`${kind}: level 1 + two hires + mandate earns an operating profit within 2 days (criterion 2)`, () => {
    const {s} = running(kind);
    const {daily} = operate(s, [id], 2);
    assert.ok(sum(daily[id]) > 0, JSON.stringify(daily));
    assert.ok(s.mandates[id].sales > 0 && s.mandates[id].wages > 0);
  });

  test(`${kind}: the outlay (${cost}) is earned back by operating profit in 2–4 days (criterion 3)`, () => {
    const {s} = running(kind);
    const {daily} = operate(s, [id], 4);
    const paidBy = daily[id].findIndex((_, i) => sum(daily[id].slice(0, i + 1)) >= cost) + 1;
    assert.ok(paidBy >= 2 && paidBy <= 4, `paid back on day ${paidBy}: ${daily[id]}`);
  });

  test(`${kind}: after expanding, the daily operating profit is higher (criterion 4)`, () => {
    const one = running(kind, 1), two = running(kind, 2);
    // 첫날은 재고를 채우는 날이라 3·4일째 평균을 비교한다.
    const a = operate(one.s, [id], 4).daily[id].slice(2), b = operate(two.s, [id], 4).daily[id].slice(2);
    assert.ok(sum(b) > sum(a), `level 1 ${a} vs level 2 ${b}`);
  });
}

// 한지 시세는 기준 1(골든 바이트 동일) 때문에 1단계에서 고치지 않는다: 경쟁 상인이 하루 ~37장, 감소가 하루 40장이라
// 위임 공방이 더 내면 둘째 날부터 min에 붙는다(STAGE1 "구현 중 정한 것 (1-5)", 2단계 경쟁 AI에서 다룸). 그래서 새 두 시세만 본다.
test('no market collapses: with all three shops delegated for 4 days the cloth and liquor prices sit at min less than half the time (criterion 5)', () => {
  const {s} = running('brewery');
  running('clothShop', 1, s);
  workshopCommand(s, 'fund', 15, 'workshop'); workshopCommand(s, 'start', 0, 'workshop');
  const {minShare, daily} = operate(s, ['workshop', 'weaver', 'plot'], 4);
  assert.deepEqual(Object.keys(minShare).sort(), ['market:cloth', 'market:paper', 'yangju:liquor']);
  for (const k of ['market:cloth', 'yangju:liquor']) assert.ok(minShare[k] < 0.5, k + ' at min ' + minShare[k]);
  for (const id of ['weaver', 'plot']) assert.ok(sum(daily[id]) > 0, id + ' ' + daily[id]);
});

test('head trade: one sell/buy option per own shop trading at the market the head stands at', () => {
  const {s} = running('clothShop');
  // 종로 시전: 한지 공방과 베 짜는 집
  assert.equal(person(s, 'master').at, 'market');
  const at = cmd => options(s, 'master').filter(o => o.id === cmd);
  assert.deepEqual(at('sell').map(o => o.target), [{shop: 'workshop'}, {shop: 'weaver'}]);
  assert.deepEqual(at('buy').map(o => o.target), [{shop: 'workshop'}, {shop: 'weaver'}]);
  assert.deepEqual(at('buy').map(o => o.label), ['시전에서 닥 매입', '시전에서 목화 매입']);
  // 여럿이면 target 없는 호출은 고르지 않는다
  assert.equal(command(s, 'master', 'buy').ok, false);
  const before = s.ledger.get('player:market:pickup:cotton:weaver');
  ok(s, 'master', 'buy', {shop: 'weaver'});
  assert.equal(s.ledger.get('player:market:pickup:cotton:weaver'), before + buildingTypes.clothShop.operation.buy.lot);
  // 가주가 직접 판 무명은 베 짜는 집 income에 들어간다
  s.ledger.produce('player:market:stall:cloth', 2);
  const income = s.mandates.weaver.income;
  ok(s, 'master', 'sell', {shop: 'weaver'});
  assert.ok(s.mandates.weaver.income > income);
  // 양주 장터에서는 (술도가가 없으므로) 시장 밖과 같이 첫 공방 하나, 꺼짐
  goTo(s, 'master', 'yangju');
  assert.deepEqual(at('sell').map(o => [o.target, o.enabled]), [[{shop: 'workshop'}, false]]);
});

test('completion script: buy the Yangju lot, build a brewery with two hires, assign and delegate, operating profit > 0', () => {
  const s = fresh();
  // 빈터 매입(약속 사건)
  ok(s, 'master', 'startOpportunity');
  goTo(s, 'master', 'plot');
  ok(s, 'master', 'claimPlot');
  tick(s, opportunityView(s).opensAt - s.time + 7);
  assert.equal(s.properties.plot.owner, 'player');
  // 대본은 돈 벌기를 건너뛴다: 신축비·임금·운영비를 댈 곡식
  s.families.player.purse += 120;
  ok(s, 'master', 'commission', {type: 'brewery'});
  assert.ok(s.buildings.plot.works);
  // 고용 2명 → 목수로 배정 → 관리인이 공사를 시킴
  goTo(s, 'master', labor.hireAt);
  ok(s, 'master', 'hire'); ok(s, 'master', 'hire');
  for (const h of ['hire-0', 'hire-1']) ok(s, h, 'assignJob', {place: 'plot', as: 'builder'});
  for (let t = 0; t < 300 && s.buildings.plot.works; t += 0.5) tick(s, 0.5);
  assert.equal(s.buildings.plot.works, null);
  assert.deepEqual([s.buildings.plot.type, s.buildings.plot.level], ['brewery', 1]);
  assert.ok(s.log.some(l => l.text === '양주 빈터에 술도가가 지어졌다.'));
  // 목수 일을 마친 뒤 장인·짐꾼으로 배정하고 위임
  for (let t = 0; t < 60 && hired(s).some(p => p.plans.length); t += 0.5) tick(s, 0.5);
  ok(s, 'hire-0', 'assignJob', {place: 'plot', as: 'crafter'});
  ok(s, 'hire-1', 'assignJob', {place: 'plot', as: 'hauler'});
  ok(s, 'master', 'move', 'home');
  assert.ok(workshopCommand(s, 'fund', 30, 'plot').ok);
  assert.ok(workshopCommand(s, 'start', 0, 'plot').ok);
  const before = s.ledger.totals(), m = s.mandates.plot;
  for (let t = 0; t < 2 * DAY; t += 0.5) tick(s, 0.5);
  assert.ok(m.sales > 0 && m.wages > 0, JSON.stringify(m));
  assert.ok(profitOf(m) > 0, `income ${m.income} − spent ${m.spent} − wages ${m.wages}`);
  assert.ok(hired(s).every(p => !(p.owed > 0)));
  // 생산·소비·시장 입고/감소가 있으므로 장부 총량은 그 물품들만 바뀐다
  const changed = conservationErrors(before, s.ledger).map(e => e.item).sort();
  assert.ok(changed.every(item => ['bark', 'paper', 'cotton', 'rice', 'liquor', 'cloth'].includes(item)), changed.join());
  const t = loadGame(JSON.stringify(s));
  assert.ok(t);
  assert.deepEqual(t, s);
});
