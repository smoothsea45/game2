// 1-2 엔진 구조: 상태 안의 건물, 업종을 따르는 운영·장부, 선택지 target, 제작자 여럿, 운반량, 저장 v7.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {scenario as hanji} from '../data/scenario-hanji.mjs';
import {doorstep} from '../world.mjs';
import {markets} from '../data/markets.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {recipes} from '../data/recipes.mjs';
import {clock, command, fresh, held, loadGame, options, personView, tick, workshopCommand, workshopStatus} from '../simulation.mjs';
import {registerAction, operationOf} from '../engine/actions.mjs';
import {freshMandates} from '../engine/manager.mjs';
import {baseProduct, newCounter} from '../engine/buildings.mjs';
import {conservationErrors} from '../engine/ledger.mjs';
import {opportunityView} from '../opportunity.mjs';
import {conservedTick} from './support/conserved.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, r.message); return r; };
const clone = v => JSON.parse(JSON.stringify(v));
const edit = (source, fn) => { const raw = clone(source); fn(raw); return loadGame(JSON.stringify(raw)); };
const STEP = 1 / 64;

// 양주 빈터를 가주가 접수해 산 상태(약속 사건을 거친 올바른 문서).
function ownedPlot(scn = hanji) {
  const s = fresh(scn);
  ok(s, 'master', 'startOpportunity');
  ok(s, 'master', 'move', 'plot');
  for (let t = 0; t < 90 && person(s, 'master').at !== 'plot'; t += 0.25) tick(s, 0.25);
  ok(s, 'master', 'claimPlot');
  tick(s, opportunityView(s).opensAt - s.time + 7);
  assert.equal(s.properties.plot.owner, 'player');
  return s;
}
// 빈터를 다른 업종 건물로 바꾼다(공사는 1-3). 운영 유형이면 위임 장부도 만든다.
function convert(s, id, type) {
  s.buildings[id] = {type, level: 1, invested: 0, works: null, product: baseProduct(type), counter: baseProduct(type) ? newCounter() : null};
  s.mandates = Object.fromEntries(Object.keys(s.buildings).filter(k => operationOf(s, k)).map(k => [k, s.mandates[k] ?? freshMandates(s)[k]]));
  return s;
}
const delegated = () => {
  const s = fresh();
  ok(s, 'master', 'move', 'yangju');
  workshopCommand(s, 'fund', 10); workshopCommand(s, 'start');
  tick(s, 45);
  return s;
};
const crafting = () => { const s = fresh(); ok(s, 'apprentice', 'produce'); tick(s, 2); return s; };
const hire = (r, n, over = {}) => {
  const h = clone(r.people.find(p => p.id === 'porter'));
  delete h.job; delete h.carry; delete h.doorOffset;
  return Object.assign(h, doorstep('hire-' + n, h.at), {id: 'hire-' + n, name: '갑돌', role: '일꾼', wage: 3, owed: 0}, over);
};

// 한 틱마다 장부 총량이 생산·소비·시장 입고·수요 소모로만 바뀌는지 본다(한지 생산법 기준).
function runConserved(s, seconds) {
  const end = s.time + seconds;
  while (s.time < end) conservedTick(s, STEP);
}

// ---- 새 게임 ---------------------------------------------------------------------
test('fresh: every place has a building in its starting type; version 14; hire counter; mandate ledgers', () => {
  const s = fresh();
  assert.equal(s.version, 14);
  assert.deepEqual(Object.keys(s.routes), ['route-0', 'route-1', 'route-2', 'route-3', 'route-4']);   // 건물마다 무료 수레
  assert.equal(s.counters.hired, 0);
  assert.deepEqual(Object.keys(s.buildings), Object.keys(hanji.places));
  for (const [id, inst] of Object.entries(hanji.places)) {
    assert.deepEqual(s.buildings[id], {type: inst.type, level: 1, invested: 0, works: null, product: baseProduct(inst.type), counter: baseProduct(inst.type) ? {...newCounter(), open: id === 'rival'} : null}, id)  // 경쟁 상인(rival)은 시작 때 standing으로 판매 칸을 연다. 최 가문은 깨어난 뒤;
  }
  assert.deepEqual(Object.keys(s.mandates), ['workshop', 'rival', 'tavern', 'weaver', 'herbShop']);
  assert.deepEqual(s.mandates.workshop, {enabled: false, manualPause: false, budget: 0, refill: true, sales: 0, spent: 0, income: 0, wages: 0, lastSale: null});
  assert.equal(operationOf(s, 'workshop').recipe, 'hanji');
  assert.equal(operationOf(s, 'market'), null);
});

// ---- 저장 v7 왕복 ----------------------------------------------------------------
const roundTrips = {
  fresh,
  delegated,
  crafting,
  'converted plot': () => convert(ownedPlot(), 'plot', 'brewery'),
  'works under way': () => { const s = ownedPlot(); s.buildings.plot.works = {to: {type: 'brewery', level: 1}, left: 5, total: 120}; return s; }
};
for (const [name, build] of Object.entries(roundTrips)) {
  test('v7 round trip from the ' + name + ' state keeps running identically', () => {
    const original = build();
    const text = JSON.stringify(original);
    const loaded = loadGame(text);
    assert.ok(loaded);
    assert.equal(JSON.stringify(loaded), text);
    for (let t = 0; t < 60; t += 0.5) { tick(original, 0.5); tick(loaded, 0.5); }
    assert.equal(JSON.stringify(loaded), JSON.stringify(original));
    assert.deepEqual(conservationErrors(original.ledger.totals(), loaded.ledger), []);
  });
}
test('a version 5 or 6 save is not read', () => {
  assert.equal(edit(fresh(), r => { r.version = 5; }), null);
  assert.equal(edit(fresh(), r => { r.version = 6; }), null);
  assert.equal(edit(fresh(), r => { r.version = 9; }), null);
  assert.equal(edit(fresh(), r => { r.version = 15; }), null);
  assert.equal(edit(fresh(), r => { r.version = 7; }), null);
});

// ---- 불러오기 거부·통과 ----------------------------------------------------------
test('buildings: keys, types, levels and works are checked', () => {
  const base = ownedPlot();
  assert.ok(loadGame(JSON.stringify(base)));
  assert.equal(edit(base, r => { delete r.buildings.home; }), null);
  assert.equal(edit(base, r => { r.buildings.ghost = clone(r.buildings.home); }), null);
  assert.equal(edit(base, r => { r.buildings = []; }), null);
  assert.equal(edit(base, r => { r.buildings.home.type = 'palace'; }), null);
  assert.equal(edit(base, r => { r.buildings.workshop.level = 0; }), null);
  assert.equal(edit(base, r => { r.buildings.workshop.level = 4; }), null);   // paperShop은 규모 3까지
  assert.equal(edit(base, r => { r.buildings.home.level = 2; }), null);       // levels 없는 유형은 1만
  assert.equal(edit(base, r => { r.buildings.workshop.level = 1.5; }), null);
  assert.equal(edit(base, r => { r.buildings.workshop.invested = -1; }), null);
  const works = (to, left, total) => r => { r.buildings.plot.works = {to, left, total}; };
  const toBrewery = {type: 'brewery', level: 1};
  assert.ok(edit(base, works(toBrewery, 5, 120)));
  assert.ok(edit(base, works(toBrewery, 120, 120)));
  assert.equal(edit(base, works(toBrewery, 121, 120)), null);
  assert.equal(edit(base, works(toBrewery, 0, 120)), null);
  assert.equal(edit(base, works(toBrewery, NaN, 120)), null);
  assert.equal(edit(base, works({type: 'home', level: 1}, 5, 120)), null);       // build 없는 유형
  assert.equal(edit(base, works({type: 'lot', level: 1}, 5, 120)), null);
  assert.equal(edit(base, works({type: 'brewery', level: 2}, 5, 120)), null);    // 신축은 규모 1
  assert.equal(edit(base, works({type: 'nothing', level: 1}, 5, 120)), null);
  assert.equal(edit(base, r => { r.buildings.plot.works = {to: toBrewery, left: 5}; }), null);
  // 증축: 같은 유형, 규모 + 1
  const expand = (to, left = 5, total = 90) => r => { r.buildings.workshop.works = {to, left, total}; };
  assert.ok(edit(base, expand({type: 'paperShop', level: 2})));
  assert.equal(edit(base, expand({type: 'paperShop', level: 1})), null);
  assert.equal(edit(base, expand({type: 'paperShop', level: 3})), null);
  assert.equal(edit(base, expand({type: 'brewery', level: 2})), null);
});

test('buildings: the operating type must match the mandates and the ledger rows', () => {
  const base = ownedPlot();
  // 업종을 brewery로 바꾸고 mandates를 맞추지 않으면 거부, 맞추면 통과
  assert.equal(edit(base, r => { r.buildings.plot.type = 'brewery'; }), null);
  assert.ok(edit(base, r => { r.buildings.plot.type = 'brewery'; r.buildings.plot.product = 'brew'; r.buildings.plot.counter = {open: false, day: 1, served: 0, missed: 0}; r.mandates.plot = clone(r.mandates.workshop); }));
  assert.equal(edit(base, r => { r.mandates.plot = clone(r.mandates.workshop); }), null);   // 빈터에 위임 장부
  // 장부 칸은 현재 업종의 storage로 본다
  const row = (key, type) => r => {
    r.ledger[key] = 2;
    if (type) { r.buildings.plot.type = type; r.buildings.plot.product = 'brew'; r.buildings.plot.counter = {open: false, day: 1, served: 0, missed: 0}; r.mandates.plot = clone(r.mandates.workshop); }
  };
  assert.equal(edit(base, row('player:plot:shelf:rice')), null);
  assert.ok(edit(base, row('player:plot:shelf:rice', 'brewery')));
  assert.ok(edit(base, row('player:plot:reserved:rice', 'brewery')));
  assert.equal(edit(base, row('player:plot:stall:rice', 'brewery')), null);
  assert.equal(edit(base, r => { r.ledger['player:home:reserved:bark'] = 1; }), null);
});

test('people: hired people must be hire-N with N below the hire counter, wages and the player family', () => {
  const base = fresh();
  const withHire = (over = {}, hired = 1, n = 0) => r => { r.people.push(hire(r, n, over)); r.counters.hired = hired; };
  assert.ok(edit(base, withHire()));
  assert.equal(edit(base, withHire({}, 0)), null);                         // hire-0인데 hired 0
  assert.equal(edit(base, withHire({wage: 0})), null);
  assert.equal(edit(base, withHire({wage: 1.5})), null);
  assert.equal(edit(base, withHire({owed: -1})), null);
  assert.equal(edit(base, withHire({family: 'nowhere'})), null);      // 없는 가문
  assert.ok(edit(base, withHire({family: 'rival'})));                      // AI 가문 고용 인물도 받는다(2-3)
  assert.equal(edit(base, withHire({head: true})), null);
  assert.equal(edit(base, withHire({id: 'hire-01'})), null);
  assert.equal(edit(base, withHire({id: 'hire-x'})), null);
  assert.equal(edit(base, withHire({role: ''})), null);
  assert.equal(edit(base, r => { withHire()(r); r.people.push(hire(r, 0)); }), null);   // 중복
  assert.equal(edit(base, r => { person(r, 'porter').wage = 3; }), null);               // 시나리오 인물에 wage
  assert.equal(edit(base, r => { person(r, 'porter').owed = 0; }), null);
  assert.equal(edit(base, withHire({job: {place: 'nowhere', as: 'crafter'}})), null);
  assert.ok(edit(base, withHire({job: {place: 'workshop', as: 'crafter'}})));
  // 순서 뒤섞임 -> 시나리오 순서, 그 밖은 저장된 순서 그대로(3-1)
  const loaded = edit(base, r => { r.counters.hired = 2; r.people.push(hire(r, 1), hire(r, 0)); r.people.reverse(); });
  assert.deepEqual(loaded.people.map(p => p.id), ['master', 'apprentice', 'porter', 'rival', 'rivalCrafter', 'rivalHauler', 'choe', 'choeCrafter', 'choeHauler', 'han', 'hanCrafter', 'hanHauler', 'hire-0', 'hire-1']);
  // 고용 순번과 상관없이 저장된 순서
  const many = edit(base, r => { r.counters.hired = 11; r.people.push(hire(r, 10), hire(r, 2)); });
  assert.deepEqual(many.people.slice(12).map(p => p.id), ['hire-10', 'hire-2']);
});

// ---- 상태 업종 ------------------------------------------------------------------
test('changing a building type in state changes operation and the ledger slots', () => {
  const s = ownedPlot();
  assert.equal(operationOf(s, 'plot'), null);
  assert.throws(() => s.ledger.produce('player:plot:shelf:rice', 1));
  convert(s, 'plot', 'brewery');
  assert.equal(operationOf(s, 'plot').recipe, 'brew');
  assert.ok(s.mandates.plot);
  s.ledger.produce('player:plot:shelf:rice', 2);
  s.ledger.produce('player:plot:reserved:rice', 1);
  assert.throws(() => s.ledger.produce('player:plot:stall:rice', 1));
  assert.ok(loadGame(JSON.stringify(s)));
  convert(s, 'workshop', 'home');                       // 보관 칸이 줄면 옛 칸은 더 쓸 수 없다
  assert.throws(() => s.ledger.produce('player:workshop:reserved:bark', 1));
});

// ---- 선택지 target ---------------------------------------------------------------
test('command picks the option with the same id and the same target (key order ignored)', () => {
  const calls = [];
  registerAction('testPick', {
    who: p => p.head === true,
    option: () => [
      {target: {a: 1, b: {x: 1, y: 2}}, label: 'A', detail: 'a', enabled: true},
      {target: {a: 2}, label: 'B', detail: 'b', enabled: false},
      {label: 'plain', detail: 'p', enabled: true}
    ],
    exec: (s, p, target) => { calls.push(target); return {ok: true, message: 'done'}; }
  });
  registerAction('testOnlyTargets', {
    who: p => p.head === true,
    option: () => [{target: {shop: 'workshop'}, label: 'T', detail: 't', enabled: true},
      {target: {shop: 'weaver'}, label: 'U', detail: 'u', enabled: true}],
    plan: (s, p, args) => { calls.push(args); return null; }
  });
  const s = fresh();
  const list = options(s, 'master').filter(o => o.id === 'testPick');
  assert.deepEqual(list.map(o => o.label), ['A', 'B', 'plain']);
  assert.deepEqual(list[0].target, {a: 1, b: {x: 1, y: 2}});
  assert.equal(list[2].target, undefined);
  assert.ok(command(s, 'master', 'testPick', {b: {y: 2, x: 1}, a: 1}).ok);
  assert.deepEqual(calls.pop(), {b: {y: 2, x: 1}, a: 1});
  assert.ok(command(s, 'master', 'testPick').ok);
  assert.deepEqual(calls.pop(), {});
  const disabled = command(s, 'master', 'testPick', {a: 2});
  assert.equal(disabled.ok, false); assert.equal(disabled.message, 'b');
  assert.equal(command(s, 'master', 'testPick', {a: 3}).ok, false);
  assert.equal(command(s, 'master', 'testPick', {a: 1}).ok, false);
  assert.equal(calls.length, 0);
  // 선택지에 target만 여럿 있으면 target 없는 호출은 맞는 선택지가 없다(하나뿐이면 그것을 쓴다)
  assert.equal(command(s, 'master', 'testOnlyTargets').ok, false);
  // 가주 거래는 물품마다 target {item}. 본가에 서 있으면 사기는 꺼져 있고 짐이 비면 팔기가 없다
  assert.deepEqual(options(s, 'master').filter(o => o.id === 'sell'), []);
  assert.ok(options(s, 'master').filter(o => o.id === 'buy').every(o => !o.enabled));
  assert.equal(command(s, 'master', 'buy', {item: 'bark'}).ok, false);
});

// ---- 제작자 여럿 ------------------------------------------------------------------
const two = structuredClone(hanji);
two.id = 'hanji-two-crafters';
two.people.push({id: 'apprentice2', name: '순덕', role: '도제', family: 'player', start: 'workshop', look: 'apprentice',
  doorOffset: -1.6, job: {place: 'workshop', as: 'crafter'}});
two.stock = two.stock.map(([a, q]) => [a, a === 'player:workshop:shelf:bark' ? 6 : q]);

test('two crafters of one workshop produce at the same time under delegation, and stock stays conserved', () => {
  const s = fresh(two);
  workshopCommand(s, 'fund', 10); workshopCommand(s, 'start');
  tick(s, STEP);
  for (const id of ['apprentice', 'apprentice2']) assert.equal(person(s, id).plans[0]?.action, 'produce', id);
  assert.equal(s.ledger.get('player:workshop:reserved:bark'), 2);
  assert.equal(s.ledger.get('player:workshop:shelf:bark'), 4);
  // 재료가 한 명분뿐이면 한 명만 일한다(예약해 줄어든 남은 재고로 판단)
  const poor = fresh(two);
  poor.ledger.consume('player:workshop:shelf:bark', 5);
  workshopCommand(poor, 'fund', 10); workshopCommand(poor, 'start');
  tick(poor, STEP);
  assert.deepEqual(['apprentice', 'apprentice2'].map(id => person(poor, id).plans.length), [1, 0]);
  runConserved(s, 150);
  assert.ok(s.counters.crafted >= 8);
  const restored = loadGame(JSON.stringify(s));
  assert.ok(restored);
  assert.deepEqual(restored.people.map(p => p.id), ['master', 'apprentice', 'porter', 'rival', 'rivalCrafter', 'rivalHauler', 'choe', 'choeCrafter', 'choeHauler', 'han', 'hanCrafter', 'hanHauler', 'apprentice2']);
  fresh();
});

// ---- 운반량 ----------------------------------------------------------------------
test('a hauler without its own carry takes the building type carry amount', () => {
  for (const carry of [undefined, {paper: 2, bark: 3}]) {
    const scn = structuredClone(hanji);
    scn.id = 'hanji-carry-' + (carry ? 'own' : 'none');
    const porter = scn.people.find(p => p.id === 'porter');
    if (carry) porter.carry = carry; else delete porter.carry;
    scn.stock.push(['player:workshop:shelf:paper', 10]);
    const s = fresh(scn);
    const want = carry ? 2 : buildingTypes.paperShop.operation.carry.paper;
    const detail = options(s, 'porter').find(o => o.id === 'haul').detail;
    assert.ok(detail.includes('최대 ' + want + '장'), detail);
    ok(s, 'porter', 'haul');
    for (let t = 0; t < 60 && !s.ledger.get('player::porter:paper'); t += 0.25) tick(s, 0.25);
    assert.equal(s.ledger.get('player::porter:paper'), want);
    assert.ok(loadGame(JSON.stringify(s)));
  }
  fresh();
});

// ---- 생산 취소: 재료 수량만큼 되돌림 -----------------------------------------------
test('cancelling a craft returns the whole material quantity, for a recipe needing two', (t) => {
  // 실제 무명 짜기는 목화 1근이다. 재료 2개짜리 되돌리기를 보려고 이 테스트 동안만 2근·16초로 둔다.
  const weave = recipes.weave, saved = {inputs: weave.inputs, seconds: weave.seconds};
  Object.assign(weave, {inputs: {cotton: 2}, seconds: 16});
  t.after(() => Object.assign(weave, saved));
  const s = convert(ownedPlot(), 'plot', 'clothShop');
  person(s, 'apprentice').job = {place: 'plot', as: 'crafter'};
  s.ledger.produce('player:plot:shelf:cotton', 4);
  const before = s.ledger.totals();
  const detail = options(s, 'apprentice').find(o => o.id === 'produce').detail;
  assert.equal(detail, '목화 2근 → 무명 1필 · 작업 16초');
  ok(s, 'apprentice', 'produce');
  assert.equal(s.ledger.get('player:plot:shelf:cotton'), 2);
  assert.equal(s.ledger.get('player:plot:reserved:cotton'), 2);
  tick(s, 1);
  assert.equal(s.ledger.get('player:plot:reserved:cotton'), 2);
  const cancel = options(s, 'apprentice').find(o => o.id === 'cancel');
  assert.equal(cancel.detail, '중단하면 작업용 목화 2근을 베 짜는 집 재고로 돌립니다.');
  assert.equal(ok(s, 'apprentice', 'cancel').message, '작업을 중단하고 목화 2근을 재고로 돌렸습니다.');
  assert.equal(s.ledger.get('player:plot:shelf:cotton'), 4);
  assert.equal(s.ledger.get('player:plot:reserved:cotton'), 0);
  assert.deepEqual(conservationErrors(before, s.ledger), []);
  // 짓다 만 게 아니라 끝까지 돌리면 무명 한 필
  ok(s, 'apprentice', 'produce');
  tick(s, 120);
  assert.equal(s.ledger.get('player:plot:shelf:cloth'), 1);
  assert.equal(s.ledger.get('player:plot:shelf:cotton'), 2);
  assert.ok(s.log.some(l => l.text === '분이가 무명 1필을 베 짜는 집 선반에 올렸다.'));
});

// ---- 판매 대금 income -------------------------------------------------------------
test('mandate income equals the sales recorded, and the head selling directly adds to it', () => {
  const s = fresh();
  ok(s, 'master', 'move', 'yangju');
  for (let t = 0; t < 90 && person(s, 'master').at !== 'yangju'; t += 0.25) tick(s, 0.25);
  workshopCommand(s, 'fund', 10); workshopCommand(s, 'start');
  let recorded = 0, seen = 0;
  while (s.time < 260) {
    tick(s, 0.5);
    const m = s.mandates.workshop;
    if (m.sales !== seen) { assert.equal(m.sales, seen + 1); recorded += m.lastSale.total; seen = m.sales; }
  }
  assert.ok(seen >= 2 && recorded > 0);
  assert.equal(s.mandates.workshop.income, recorded);
  // 가주 직접 판매
  workshopCommand(s, 'stop');
  tick(s, 60);
  ok(s, 'master', 'move', 'market');
  for (let t = 0; t < 120 && person(s, 'master').at !== 'market'; t += 0.25) tick(s, 0.25);
  s.ledger.produce('player:market:stall:paper', 4);
  const income = s.mandates.workshop.income, purse = s.families.player.purse, stall = held(s, {owner: 'player', place: 'market', role: 'stall', item: 'paper'});
  ok(s, 'master', 'pickUp', {holder: 'stall', item: 'paper'});
  ok(s, 'master', 'sell', {item: 'paper'});
  const sold = stall - held(s, {owner: 'player', place: 'market', role: 'stall', item: 'paper'});
  assert.ok(sold > 0);
  assert.ok(s.families.player.purse > purse);
  assert.equal(s.mandates.workshop.income, income, '손 판매는 위임 수입에 넣지 않는다');
});

// ---- 문서: 업종이 바뀌어도 지난 사용료 일수를 인정 -----------------------------------
test('a deed that already paid rent still loads after the building type changes', () => {
  const s = ownedPlot();
  tick(s, 400);
  assert.ok(s.properties.plot.rentDays > 0);
  convert(s, 'plot', 'brewery');
  const loaded = loadGame(JSON.stringify(s));
  assert.ok(loaded);
  assert.equal(loaded.properties.plot.rentDays, s.properties.plot.rentDays);
  const days = s.properties.plot.rentDays, purse = s.families.player.purse;
  tick(s, 700);
  assert.equal(s.properties.plot.rentDays, days);       // 빈터가 아니면 사용료를 받지 않는다
  assert.equal(s.families.player.purse, purse);
  // 거꾸로 더 많은 사용료 일수는 거부
  assert.equal(edit(loaded, r => { r.properties.plot.rentDays = 99; }), null);
});

// ---- 문구: 다른 유형은 자기 words로 읽힌다 ---------------------------------------------
// 1-3이 시나리오 plot에 trade를 넣기 전까지, 거래 장소가 필요한 시험은 복사본으로 한다.
const withTrade = structuredClone(hanji);
withTrade.id = 'hanji-plot-trade';
withTrade.places.plot.trade = 'yangju';

test('options and the workshop status read the words of the building type', () => {
  const s = convert(ownedPlot(withTrade), 'plot', 'brewery');
  person(s, 'apprentice').job = {place: 'plot', as: 'crafter'};
  person(s, 'porter').job = {place: 'plot', as: 'hauler'};
  s.ledger.produce('player:plot:shelf:rice', 2);
  const labels = options(s, 'apprentice').filter(o => ['produce', 'produceMax'].includes(o.id));
  assert.deepEqual(labels.map(o => o.label), ['한 번 빚기', '최대 생산']);
  assert.equal(labels[0].detail, '쌀 1되 → 탁주 2동이 · 작업 45초');
  assert.equal(labels[1].detail, '지금 있는 쌀 2되로 탁주 4동이 · 한 독씩 생산');
  const haul = options(s, 'porter').find(o => o.id === 'haul');
  assert.equal(haul.label, '탁주 운송');
  assert.equal(haul.detail, '술도가에서 최대 6동이를 지고 장터로 · 재고가 없으면 대기');
  assert.equal(workshopCommand(s, 'start', 0, 'plot').message, '술도가 운영을 분이와 돌석에게 맡겼습니다.');
  assert.equal(workshopCommand(s, 'fund', 3, 'plot').message, '술도가 운영비에 3말을 맡겼습니다.');
});

test('a delegated building without crafter or hauler says so in its own words', () => {
  const s = convert(ownedPlot(withTrade), 'plot', 'clothShop');
  assert.equal(workshopCommand(s, 'start', 0, 'plot').message, '베 짜는 집 운영을 직원에게 맡겼습니다.');
  assert.equal(workshopStatus(s, 'plot'), '베 짜는 집을 돌볼 장인과 짐꾼이 모두 있어야 합니다.');
  assert.equal(workshopCommand(s, 'fund', 99, 'plot').message, '가산이 부족합니다.');
  assert.equal(workshopCommand(s, 'withdraw', 1, 'plot').message, '베 짜는 집 운영비가 부족합니다.');
});
