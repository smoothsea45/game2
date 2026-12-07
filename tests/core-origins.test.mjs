// 핵심 모드 출신 4개(E-6): 시작 상태·가주 능력·저장·술집/떡집 공동 작업·유형별 개선 나무·상인 좌판.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, tick, loadGame, command, options, held, hiddenItem, workshopCommand} from '../simulation.mjs';
import {origins, lockedOrigins, originScenario, originIds, BONUS_POINTS} from '../data/core-origins.mjs';
import {coreUpgrades, treeOf} from '../data/core-upgrades.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {coreMarkets} from '../data/core-economy.mjs';
import {recipes} from '../data/recipes.mjs';
import {operationOf, outputsOf, wordsOf} from '../engine/buildings.mjs';
import {upgradeEffect} from '../engine/upgrades.mjs';
import {lockedProduct} from '../engine/mode.mjs';
import {counterAddress, counterCap, wantedList} from '../engine/counter.mjs';
import {upgradeTree} from '../upgrade-view.mjs';
import {clock} from '../simulation.mjs';

const make = (origin, head) => fresh(undefined, 'core', {origin, ...(head ? {head} : {})});
const run = (s, seconds) => { for (let i = 0; i < seconds; i++) tick(s, 1); };
const roundTrip = s => { const text = JSON.stringify(s), back = loadGame(text); assert.ok(back, 'save accepted: ' + s.scenario); assert.equal(JSON.stringify(back), text); return back; };
const shelf = (s, item, place = 'workshop') => s.ledger.get('player:' + place + ':shelf:' + item);
const headOf = s => s.people.find(p => p.family === 'player' && p.head);

test('data: four origins in card order, locked origins listed, derived scenarios are cached and distinct', () => {
  assert.deepEqual(originIds, ['artisan', 'tavern', 'cake', 'trader']);
  assert.deepEqual(Object.keys(lockedOrigins), ['yangban', 'nobi']);
  assert.equal(BONUS_POINTS, 3);
  assert.deepEqual(Object.values(origins).map(o => o.purse), [2000, 2000, 2000, 3000]);
  assert.equal(originScenario('artisan').id, 'hanji');
  assert.deepEqual(originIds.map(id => originScenario(id).id), ['hanji', 'hanji-tavern', 'hanji-cake', 'hanji-trader']);
  assert.equal(originScenario('tavern'), originScenario('tavern'), 'cached');
  assert.throws(() => originScenario('nobi'));
  assert.equal(originScenario('artisan').places.workshop.type, 'paperShop', 'artisan scenario is untouched');
});

test('each origin: place type and name, head abilities, purse, s.origin, people', () => {
  const want = {
    artisan: {id: 'hanji', type: 'paperShop', name: '한지 공방', abilities: {craft: 6, stamina: 5}, purse: 2000, crafter: true},
    tavern: {id: 'hanji-tavern', type: 'brewery', name: '주막', abilities: {trade: 5, charm: 5}, purse: 2000, crafter: true},
    cake: {id: 'hanji-cake', type: 'riceCake', name: '떡집', abilities: {craft: 5, charm: 5}, purse: 2000, crafter: true},
    trader: {id: 'hanji-trader', type: 'stall', name: '종로 좌판', abilities: {trade: 6, insight: 6}, purse: 3000, crafter: false}
  };
  for (const id of originIds) {
    const s = make(id), w = want[id], head = headOf(s);
    assert.equal(s.mode, 'core');
    assert.equal(s.origin, id);
    assert.equal(s.scenario, w.id);
    assert.equal(s.buildings.workshop.type, w.type);
    assert.equal(s.families.player.purse, w.purse);
    for (const key of ['craft', 'trade', 'vigor', 'stamina', 'charm', 'insight', 'letters', 'martial']) assert.equal(head.abilities[key], w.abilities[key] ?? 3, id + ' ' + key);
    const mine = s.people.filter(p => p.family === 'player');
    assert.equal(mine.some(p => p.job?.as === 'crafter'), w.crafter, id + ' crafter');
    assert.equal(mine.some(p => p.id === 'apprentice'), w.crafter);
    assert.ok(mine.some(p => p.id === 'porter'));
    assert.equal(mine.length, w.crafter ? 3 : 2);
  }
  // 출신 장소 이름은 시나리오가 정한다(places는 모듈 전체가 공유하므로 마지막 fresh의 시나리오).
  assert.equal(make('tavern').people.find(p => p.id === 'apprentice').role, '일꾼');
  assert.equal(make('cake').people.find(p => p.id === 'apprentice').role, '일꾼');
  assert.equal(originScenario('tavern').places.workshop.name, '주막');
  assert.equal(originScenario('cake').places.workshop.name, '떡집');
  assert.equal(originScenario('trader').places.workshop.name, '종로 좌판');
});

test('origin scenario: only the workshop type changes (same coordinates), trader swaps the herb shop and the stall', () => {
  const art = originScenario('artisan').places, tav = originScenario('tavern').places, tr = originScenario('trader').places;
  assert.deepEqual(tav.workshop.door, art.workshop.door);
  assert.deepEqual(tav.workshop.model, art.workshop.model);
  assert.deepEqual(tr.workshop.door, [16, -4]);
  assert.deepEqual(tr.herbShop.door, art.workshop.door);
  assert.deepEqual(tr.herbShop.model, art.workshop.model);
  assert.deepEqual(Object.keys(tr), Object.keys(art), 'same place order');
  assert.equal(originScenario('tavern').core.items.includes('nuruk'), true);
  assert.equal(originScenario('trader').core.items.length >= 16, true);
  // 3D 모델 유형: 술집은 brewery 외형으로 선다
  fresh(undefined, 'core', {origin: 'tavern'});
  assert.equal(buildingTypes.brewery.model, 'brewery');
  assert.equal(buildingTypes.stall.model, 'market');
});

test('head options: bonus points, name and sex are applied; invalid bonus throws', () => {
  const s = make('tavern', {name: '박지원', sex: 'f', bonus: {craft: 2, trade: 1}});
  const head = headOf(s);
  assert.equal(head.name, '박지원');
  assert.equal(head.kin.sex, 'f');
  assert.equal(head.abilities.craft, 5);
  assert.equal(head.abilities.trade, 6);
  assert.equal(head.abilities.charm, 5);
  assert.equal(make('artisan', {bonus: {craft: 3}}).people[0].abilities.craft, 9);
  assert.equal(make('artisan', {name: '   '}).people[0].name, '윤서진', 'blank name keeps the default');
  assert.throws(() => make('tavern', {bonus: {craft: 2, trade: 2}}), /Too many/);
  assert.throws(() => make('artisan', {bonus: {craft: 4}}), /Too many|above max/);
  assert.throws(() => make('artisan', {bonus: {craft: -1}}), /Bad bonus/);
  assert.throws(() => make('artisan', {bonus: {craft: 1.5}}), /Bad bonus/);
  assert.throws(() => make('artisan', {bonus: {nonsense: 1}}), /Bad bonus/);
  assert.throws(() => make('trader', {bonus: {trade: 3, insight: 1}}), /Too many/);
  assert.throws(() => make('artisan', {sex: 'x'}), /sex/);
  // 최대 10: 출신 능력 7에 +3이 10이면 통과, 능력 8에 +3은 불가(출신 능력 최대가 6이라 보너스만으로는 못 넘으므로 trader trade 6 + 3 = 9)
  assert.equal(make('trader', {bonus: {trade: 3}}).people[0].abilities.trade, 9);
  assert.throws(() => make('trader', {bonus: {trade: 5}}));
});

test('origin needs core mode and a known id; no-origin fresh is exactly the old state', () => {
  assert.throws(() => fresh(undefined, 'full', {origin: 'artisan'}), /core/);
  assert.throws(() => fresh(undefined, 'core', {origin: 'nobi'}), /Unknown origin/);
  const s = fresh(undefined, 'core');
  assert.equal(s.origin, undefined);
  assert.equal(Object.hasOwn(s, 'origin'), false);
  assert.equal(s.scenario, 'hanji');
  assert.equal(s.families.player.purse, 2000);
  assert.equal(headOf(s).abilities.charm, 4, 'scenario head abilities are untouched');
  assert.equal(s.ledger.get('player:workshop:shelf:bark'), 12);
  assert.equal(Object.hasOwn(fresh(), 'origin'), false);
  // 장인 출신은 시작 닥·시나리오가 같다(능력과 s.origin만 다름)
  const a = make('artisan');
  assert.equal(a.ledger.get('player:workshop:shelf:bark'), 12);
  assert.equal(a.scenario, 'hanji');
});

test('start stock: tavern rice + nuruk, cake rice, trader nothing; no bark outside the artisan', () => {
  const tav = make('tavern'), cake = make('cake'), tr = make('trader');
  assert.equal(shelf(tav, 'rice'), 4); assert.equal(shelf(tav, 'nuruk'), 2); assert.equal(shelf(tav, 'bark'), 0);
  assert.equal(shelf(cake, 'rice'), 6); assert.equal(shelf(cake, 'bark'), 0);
  assert.equal(tr.ledger.entries({place: 'workshop'}).length, 0);
  assert.equal(tav.buildings.workshop.product, 'brewTakju');
  assert.equal(cake.buildings.workshop.product, 'steamSiru');
  assert.equal(tr.buildings.workshop.product, null);
});

test('save: every origin round-trips (origin and scenario id kept), also after a day', () => {
  for (const id of originIds) {
    const s = make(id, {name: '이한성', sex: 'f', bonus: {charm: 1}});
    const back = roundTrip(s);
    assert.equal(back.origin, id);
    assert.equal(back.scenario, originScenario(id).id);
    run(s, 120);
    roundTrip(s);
  }
});

test('save: origin only in core, must be a known id matching the scenario; no origin column loads as before', () => {
  const s = make('tavern');
  const text = JSON.stringify(s);
  const edit = patch => { const d = JSON.parse(text); patch(d); return loadGame(JSON.stringify(d)); };
  assert.ok(edit(d => d));
  assert.equal(edit(d => { d.origin = 'cake'; }), null, 'origin must match the scenario');
  assert.equal(edit(d => { d.origin = 'nobi'; }), null);
  assert.equal(edit(d => { d.origin = 5; }), null);
  assert.equal(edit(d => { d.origin = 'artisan'; }), null);
  assert.ok(edit(d => { delete d.origin; }), 'scenario id alone is fine');
  // full에 origin 칸이 있으면 거부
  const full = fresh();
  const d = JSON.parse(JSON.stringify(full));
  d.origin = 'artisan';
  assert.equal(loadGame(JSON.stringify(d)), null);
  // 옛 core 저장(출신 없음)은 그대로 열린다
  const old = fresh(undefined, 'core');
  assert.equal(roundTrip(old).origin, undefined);
  // E-6 앞 core 저장: 최 가문 술도가 생산품이 옛 키(brew)여도 core 첫 생산품으로 열린다
  const legacy = JSON.parse(JSON.stringify(old));
  legacy.buildings.tavern.product = 'brew';
  const opened = loadGame(JSON.stringify(legacy));
  assert.ok(opened);
  assert.equal(opened.buildings.tavern.product, 'brewTakju');
});

test('trees: per-type upgrade trees with the specified tiers, products and old paperShop names intact', () => {
  assert.deepEqual(Object.keys(coreUpgrades.trees), ['paperShop', 'brewery', 'riceCake']);
  assert.equal(treeOf('paperShop').upgrades, coreUpgrades.upgrades, 'old names still read the paper tree');
  assert.equal(treeOf('stall'), null);
  const b = treeOf('brewery'), c = treeOf('riceCake');
  assert.deepEqual(Object.values(b.tiers).map(t => t.name), ['주막', '술도가', '큰 술도가']);
  assert.deepEqual(Object.values(c.tiers).map(t => t.name), ['떡집', '큰 떡집', '떡전']);
  assert.equal(b.tiers[2].cost, 7000); assert.equal(b.tiers[3].star, 5);
  assert.deepEqual(b.tierItems, {clearWine: 2, soju: 3});
  assert.deepEqual(c.tierItems, {jeolpyeon: 2, sesameOil: 2, yakgwa: 3});
  assert.deepEqual(b.productUnlock, {distillSoju: 'sojuStill'});
  assert.deepEqual(c.productUnlock, {fryYakgwaCore: 'yakgwaMold'});
  for (const t of [b, c]) {
    assert.equal(Object.keys(t.upgrades).length, 9);
    for (const def of Object.values(t.upgrades)) for (const key of ['name', 'icon', 'prop', 'line', 'effect']) assert.ok(def[key], def.name + ' ' + key);
  }
  assert.equal(b.upgrades.nurukRoom.effect.rate, 1.25);
  assert.equal(b.upgrades.jarStore2.after, 'jarStore');
  assert.equal(c.upgrades.yakgwaMold.cost, 6000);
});

test('core products: brewery and riceCake chains (recipe keys, levels, buy items, batch)', () => {
  const brew = buildingTypes.brewery.operation.coreProducts, cake = buildingTypes.riceCake.operation.coreProducts;
  assert.deepEqual(Object.keys(brew), ['brewTakju', 'makeNuruk', 'strainYakju', 'distillSoju']);
  assert.deepEqual(Object.values(brew).map(d => d.level), [1, 1, 2, 3]);
  assert.deepEqual(Object.values(brew).map(d => (d.buys?.[0] ?? d.buy).item), ['rice', 'rice', 'rice', 'charcoal']);
  assert.deepEqual(Object.values(brew).map(d => d.sell.item), ['liquor', 'nuruk', 'clearWine', 'soju']);
  assert.deepEqual(Object.values(brew).map(d => d.sell.batch), [4, 1, 2, 1]);
  assert.deepEqual(Object.keys(cake).sort(), ['fryYakgwaCore', 'poundJeol', 'pressOil', 'steamSiru']);
  assert.equal(cake.steamSiru.level, 1);
  assert.deepEqual(Object.values(cake).map(d => d.sell.item).sort(), ['jeolpyeon', 'riceCake', 'sesameOil', 'yakgwa']);
  assert.equal(cake.pressOil.buy.item, 'sesame'); assert.equal(cake.poundJeol.buys[1].item, 'honey'); assert.equal(cake.fryYakgwaCore.level, 3);
  // 옛 full 표는 그대로
  assert.ok(buildingTypes.brewery.operation.products.brew);
  // 시나리오 시장 문구: core는 종로 시전 말씨(양주·곡식 장터 아님)
  const s = make('tavern');
  assert.doesNotMatch(wordsOf(s, 'workshop', 'delivery'), /양주|장터/);
  assert.match(wordsOf(s, 'workshop', 'delivery'), /종로 시전/);
  const cs = make('cake');
  assert.doesNotMatch(wordsOf(cs, 'workshop', 'noteDelivered'), /장터|시장 /);
  assert.match(wordsOf(cs, 'workshop', 'noteDelivered'), /시전/);
});

test('tavern crew: crew work stacks takju on the shelf, making its own nuruk (E-8 chain); no rice makes it wait', () => {
  const s = make('tavern'), per = recipes.brewTakju.outputs.liquor;
  assert.ok(command(s, 'apprentice', 'produce').ok);
  run(s, 400);
  const made = shelf(s, 'liquor');
  assert.ok(made > 0 && made % per === 0, 'whole takju batches: ' + made);
  assert.equal(shelf(s, 'rice') + s.ledger.get('player:workshop:reserved:rice'), 0, 'all rice used (nuruk made in between)');
  assert.match(s.people.find(p => p.id === 'apprentice').status, /재료를 기다리는/);
  // 누룩 띄우기로 바꾸면 쌀로 누룩
  s.ledger.produce('player:workshop:shelf:rice', 4);
  assert.ok(command(s, 'master', 'setProduct', {place: 'workshop', product: 'makeNuruk'}).ok);
  run(s, 200);
  assert.ok(shelf(s, 'nuruk') >= 1);
  roundTrip(s);
});

test('cake crew: crew work steams riceCake onto the shelf', () => {
  const s = make('cake'), per = recipes.steamSiru.outputs.riceCake;
  assert.ok(command(s, 'apprentice', 'produce').ok);
  run(s, 100);
  const made = shelf(s, 'riceCake');
  assert.ok(made > 0 && made % per === 0, 'whole batches: ' + made);
  assert.equal(s.counters.crafted, made);
  assert.equal(operationOf(s, 'workshop').recipe, 'steamSiru');
  roundTrip(s);
});

test('delegation: tavern and cake run a mandate day (haul to the market, sells) without errors', () => {
  for (const id of ['tavern', 'cake']) {
    const s = make(id);
    assert.ok(workshopCommand(s, 'start').ok);
    assert.ok(workshopCommand(s, 'fund', 600).ok);
    s.buildings.workshop.counter.open = true;
    run(s, 1000);
    assert.ok(s.counters.crafted > 0, id + ' crafted ' + s.counters.crafted);
    assert.ok(s.counters.delivered > 0 || s.counters.sold > 0, id + ' delivered ' + s.counters.delivered + ' sold ' + s.counters.sold);
    roundTrip(s);
  }
});

test('brewery upgrades: buy 누룩방, effects multiply, tier 2 needs star 3, clearWine opens at tier 2, 소줏고리 unlocks soju', () => {
  const s = make('tavern');
  s.families.player.purse = 1000000;
  const buy = id => command(s, 'master', 'buyUpgrade', {place: 'workshop', id});
  assert.equal(buy('balTeul').ok, false, 'paper tree ids do not exist on a brewery');
  assert.match(buy('bigJar').message, /술도가.*되어야/);
  const crafter = s.people.find(p => p.id === 'apprentice');
  const before = upgradeEffect(s, 'workshop').rate;
  assert.ok(buy('nurukRoom').ok);
  assert.equal(upgradeEffect(s, 'workshop').rate, before * 1.25);
  assert.match(buy('nurukRoom2').message, /술도가/);
  assert.ok(buy('jarStore').ok);
  assert.equal(upgradeEffect(s, 'workshop').lot, 2);
  assert.ok(buy('counterStall').ok);
  assert.equal(s.upgrades.workshop.length, 3);
  // 단 올리기: 별 3
  assert.equal(hiddenItem(s, 'clearWine'), true, 'clearWine hidden at tier 1');
  const tier = () => command(s, 'master', 'raiseTier', {place: 'workshop'});
  assert.match(tier().message, /평판 별 3/);
  s.renown.star = 3;
  const staff = s.people.length;
  assert.ok(tier().ok);
  assert.equal(s.buildings.workshop.level, 2);
  assert.equal(s.people.length, staff + 1, 'a new hand arrives');
  assert.equal(hiddenItem(s, 'clearWine'), false);
  assert.equal(hiddenItem(s, 'soju'), true);
  assert.ok(options(s, 'master').some(o => o.id === 'setProduct' && o.target.product === 'strainYakju' && o.enabled));
  assert.ok(buy('bigJar').ok); assert.ok(buy('nurukRoom2').ok); assert.ok(buy('jarStore2').ok);
  assert.equal(upgradeEffect(s, 'workshop').lot, 3);
  // 3단: 별 5, 소줏고리
  s.renown.star = 5;
  assert.ok(tier().ok);
  assert.equal(command(s, 'master', 'raiseTier', {place: 'workshop'}).ok, false, 'no tier 4');
  assert.equal(lockedProduct(s, 'distillSoju'), true);
  assert.equal(command(s, 'master', 'setProduct', {place: 'workshop', product: 'distillSoju'}).ok, false);
  assert.ok(buy('sojuStill').ok);
  assert.equal(lockedProduct(s, 'distillSoju'), false);
  assert.ok(command(s, 'master', 'setProduct', {place: 'workshop', product: 'distillSoju'}).ok);
  assert.ok(wantedList('brewery', 3, 'market', s, 'workshop').includes('soju'));
  assert.ok(buy('bigCounter').ok); assert.ok(buy('bigJar2').ok);
  assert.equal(s.upgrades.workshop.length, 9);
  assert.equal(upgradeEffect(s, 'workshop').need, 0.8 * 0.8);
  assert.ok(crafter);
  roundTrip(s);
});

test('riceCake upgrades: same tree shape, 약과판 unlocks fryYakgwaCore, upgrade view reads the type tree', () => {
  const s = make('cake');
  s.families.player.purse = 1000000;
  const buy = id => command(s, 'master', 'buyUpgrade', {place: 'workshop', id});
  assert.ok(buy('bigSiru').ok);
  assert.equal(upgradeEffect(s, 'workshop').rate, 1.25);
  s.renown.star = 5;
  assert.ok(command(s, 'master', 'raiseTier', {place: 'workshop'}).ok);
  assert.ok(command(s, 'master', 'raiseTier', {place: 'workshop'}).ok);
  assert.equal(s.buildings.workshop.level, 3);
  assert.equal(lockedProduct(s, 'fryYakgwaCore'), true);
  assert.ok(buy('yakgwaMold').ok);
  assert.equal(lockedProduct(s, 'fryYakgwaCore'), false);
  const tree = upgradeTree(s);
  assert.deepEqual(tree.columns.map(c => c.name), ['떡집', '큰 떡집', '떡전']);
  assert.equal(tree.max, 3);
  assert.equal(upgradeTree(make('trader')), null, 'stall has no tree');
  assert.equal(upgradeTree(make('tavern')).columns[0].cards[0].name, '누룩방');
  assert.equal(upgradeTree(make('artisan')).columns[0].cards[0].name, '발틀 개량');
  roundTrip(s);
});

test('stall: type, counter open from the start, goods = visible core items with need, no operation or mandate', () => {
  const s = make('trader');
  const b = s.buildings.workshop;
  assert.equal(b.type, 'stall');
  assert.equal(b.counter.open, true);
  assert.equal(operationOf(s, 'workshop'), null);
  assert.equal(s.mandates.workshop, undefined);
  const goods = outputsOf(s, 'workshop');
  assert.ok(goods.length >= 15, String(goods.length));
  assert.ok(goods.includes('rice') && goods.includes('soju') && goods.includes('paper'));
  assert.ok(goods.every(item => !hiddenItem(s, item)));
  const list = wantedList('stall', 1, 'market', s, 'workshop');
  assert.ok(list.length > goods.length, 'repeated by need');
  assert.equal(list.filter(i => i === 'paper').length, coreMarkets.market.paper.need);
  assert.equal(list.filter(i => i === 'nuruk').length, 1, 'need 0.5 counts as 1');
  assert.equal(counterCap(s, 'workshop'), 24);
  // 개선·단·위임·공방 일은 없다
  const o = options(s, 'master').map(x => x.id);
  for (const id of ['buyUpgrade', 'raiseTier', 'setProduct', 'produce', 'haul', 'stock']) assert.ok(!o.includes(id), id);
  assert.equal(command(s, 'master', 'raiseTier', {place: 'workshop'}).ok, false);
  assert.equal(command(s, 'master', 'workshopStart').ok, false);
  assert.ok(o.includes('setCounter'), 'the stall counter can be closed');
});

test('stall: buy at the market, put down at the stall -> goods go to the counter and customers buy during open hours', () => {
  const s = make('trader');
  const me = headOf(s);
  assert.ok(command(s, 'master', 'move', 'market').ok);
  run(s, 60);
  assert.equal(me.at, 'market');
  const purse0 = s.families.player.purse;
  assert.ok(command(s, 'master', 'buy', {item: 'charcoal'}).ok);
  run(s, 3);
  assert.ok(s.families.player.purse < purse0);
  const paid = s.families.player.purse;
  assert.ok(command(s, 'master', 'move', 'workshop').ok);
  run(s, 60);
  assert.equal(me.at, 'workshop');
  const drop = options(s, 'master').find(o => o.id === 'putDown' && o.target.item === 'charcoal');
  assert.ok(drop?.enabled, 'can put down at the stall');
  assert.ok(command(s, 'master', 'putDown', {item: 'charcoal'}).ok);
  run(s, 3);
  assert.equal(s.ledger.get(counterAddress(s, 'workshop', 'charcoal')), 3, 'straight to the counter');
  assert.equal(shelf(s, 'charcoal'), 0);
  // 고를 수 있는 집기 출처 = 판매 칸
  assert.ok(options(s, 'master').some(o => o.id === 'pickUp' && o.target.holder === 'counter'));
  // 시전 열린 시간에 손님이 사 간다(손님 순번은 시각으로만 정해진다: 숯 손님은 열 번째쯤)
  for (let i = 0; i < 2880 && s.ledger.get(counterAddress(s, 'workshop', 'charcoal')) === 3; i++) run(s, 1);   // 손님 순번이 하루를 넘어 이어진다(E-8: 찾는 물건 목록이 길어짐)
  assert.ok(s.buildings.workshop.counter.served > 0 || s.counters.sold > 0);
  assert.ok(s.families.player.purse > paid, 'wallet grew: ' + paid + ' -> ' + s.families.player.purse + ' counter ' + s.ledger.get(counterAddress(s, 'workshop', 'charcoal')) + ' t ' + s.time);
  assert.ok(s.ledger.get(counterAddress(s, 'workshop', 'charcoal')) < 3);
  roundTrip(s);
});

test('stall: customers only come in open hours; closing the counter stops sales; the stall survives days and the rival AI', () => {
  const s = make('trader');
  s.ledger.produce(counterAddress(s, 'workshop', 'rice'), 10);
  s.ledger.produce(counterAddress(s, 'workshop', 'bark'), 10);
  const c0 = clock(s);
  assert.equal(c0.hour, 7);
  assert.ok(command(s, 'master', 'setCounter', {place: 'workshop', open: false}).ok);
  run(s, 600);
  assert.equal(s.buildings.workshop.counter.served, 0);
  assert.ok(command(s, 'master', 'setCounter', {place: 'workshop', open: true}).ok);
  run(s, 2 * 1440);
  assert.ok(s.buildings.workshop.counter.served + s.counters.sold > 0);
  assert.equal(Number.isFinite(s.families.player.purse), true);
  assert.ok(s.ledger.entries({}).every(e => e.quantity >= 0));
  roundTrip(s);
});

test('stall: a day of customers misses items without hurting neighbor opinion; money from stall sales uses the head trade skill', () => {
  const a = make('trader'), b = make('trader', {bonus: {trade: 3}});
  for (const s of [a, b]) s.ledger.produce(counterAddress(s, 'workshop', 'paper'), 30);
  run(a, 700); run(b, 700);
  assert.ok(Object.values(a.opinions).every(row => !Object.hasOwn(row, 'player')), 'misses never add opinion about the player for a stall');
  const gotA = a.families.player.purse - 3000, gotB = b.families.player.purse - 3000;
  assert.ok(gotA > 0 && gotB > 0, gotA + ' ' + gotB);
  assert.ok(gotB >= gotA, '셈 9 sells for at least as much as 셈 6: ' + gotB + ' vs ' + gotA);
});

test('artisan origin keeps the paper chain and tree; hanji golden state fields are not touched', () => {
  const s = make('artisan');
  assert.equal(operationOf(s, 'workshop').recipe, 'hanji');
  assert.equal(treeOf(s.buildings.workshop.type), treeOf('paperShop'));
  assert.ok(command(s, 'apprentice', 'produce').ok);
  run(s, 50);
  assert.equal(held(s, {owner: 'player', place: 'workshop', role: 'shelf', item: 'paper'}), 4);
});

// E-9d: 좌판 손님은 둘에 하나꼴로 찾던 물건이 없으면 판매 칸의 다른 물건을 산다 → 물건 한 가지만 올려도 첫 손님이 1시간 안에 온다.
test('stall: with one item on the counter the first customer buys it within an hour of opening', () => {
  const s = make('trader');
  assert.equal(clock(s).hour, 7);
  const item = 'soju', purse = s.families.player.purse;
  s.ledger.produce(counterAddress(s, 'workshop', item), 2);
  run(s, 60);
  assert.ok(s.ledger.get(counterAddress(s, 'workshop', item)) < 2, 'a customer bought the only item on the counter');
  assert.ok(s.families.player.purse > purse);
});
