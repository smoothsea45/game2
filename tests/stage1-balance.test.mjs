// 1-5 균형 기준(STAGE1 5절 2–5)과 완료 기준 대본: 빈터 매입 → 술도가 신축 → 고용 2 → 배정·위임 → 운영 이익 > 0.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, options, tick, workshopCommand} from '../simulation.mjs';
import {conservationErrors} from '../engine/ledger.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {labor} from '../data/labor.mjs';
import {items} from '../data/items.mjs';
import {pack} from '../data/pack.mjs';
import {places} from '../world.mjs';
import {opportunityView} from '../opportunity.mjs';
import {DAY, goTo, hired, ok, person, profitOf, running, operate} from './support/operating.mjs';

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

test('head trade: buy/sell options are per item; the lot follows the own shop that buys the item here, else the pack default', () => {
  const {s} = running('clothShop');
  s.people.find(p => p.id === 'master').abilities.vigor = 5;   // 짐 3칸: 물품 여러 개를 함께 든다
  // 종로 시전: 한지 공방과 베 짜는 집
  assert.equal(person(s, 'master').at, 'market');
  const at = cmd => options(s, 'master').filter(o => o.id === cmd);
  assert.deepEqual(at('buy').map(o => o.target.item), Object.keys(items).filter(k => !items[k].core));   // E-1 core 물품은 full 시장에 없다
  assert.deepEqual(at('sell'), [], '짐이 비면 팔기 선택지가 없다');
  assert.ok(at('buy').find(o => o.target.item === 'cotton').detail.includes(buildingTypes.clothShop.operation.buy.lot + '근 사기'));
  assert.ok(at('buy').find(o => o.target.item === 'cloth').detail.includes(pack.lot + '필 사기'));
  // 여럿이면 target 없는 호출은 고르지 않는다
  assert.equal(command(s, 'master', 'buy').ok, false);
  ok(s, 'master', 'buy', {item: 'cotton'});
  assert.equal(s.ledger.get('player::master:cotton'), buildingTypes.clothShop.operation.buy.lot);
  // 직접 판 값은 위임 income에 들어가지 않는다
  s.ledger.produce('player:market:stall:cloth', 2);
  const income = s.mandates.weaver.income;
  ok(s, 'master', 'pickUp', {holder: 'stall', item: 'cloth'});
  ok(s, 'master', 'sell', {item: 'cloth'});
  assert.equal(s.mandates.weaver.income, income);
  // 양주 장터: 공방이 없어도 살 수 있다(기본 매입 단위)
  goTo(s, 'master', 'yangju');
  const rice = at('buy').find(o => o.target.item === 'rice');
  assert.ok(rice.enabled && rice.detail.includes(pack.lot + '되 사기'));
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
  s.families.player.calling = 'victualer';   // 술도가는 숙수 계열만 짓는다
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
  assert.ok(changed.every(item => ['bark', 'paper', 'cotton', 'rice', 'liquor', 'cloth', 'herb', 'decoction'].includes(item)), changed.join());
  const t = loadGame(JSON.stringify(s));
  assert.ok(t);
  assert.deepEqual(t, s);
});
