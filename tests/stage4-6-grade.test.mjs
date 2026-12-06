// 4.6-4 건물 3등급·등급별 생산품: 데이터, 증축 1→2→3, 생산품 바꾸기(setProduct), 바꾼 뒤 생산·위임, 재료 보충 기준, 문구 보존, 저장.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, options, tick} from '../simulation.mjs';
import {startAction} from '../engine/actions.mjs';
import {baseProduct, finishWorks, operationOf, outputsOf, productsOf, startWorks, wordsOf} from '../engine/buildings.mjs';
import {runMandates} from '../engine/manager.mjs';
import {sources} from '../engine/pack.mjs';
import {fillText} from '../engine/steps.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {items} from '../data/items.mjs';
import {markets} from '../data/markets.mjs';
import {recipes} from '../data/recipes.mjs';
import {goTo, ok, person} from './support/operating.mjs';

const find = (s, cmd, target) => options(s, 'master').filter(o => o.id === cmd).find(o => !target || JSON.stringify(o.target) === JSON.stringify(target));
const roundTrip = s => { const text = JSON.stringify(s), back = loadGame(text); assert.ok(back, 'save accepted'); assert.equal(JSON.stringify(back), text); return back; };
const edit = (s, fn) => { const raw = JSON.parse(JSON.stringify(s)); fn(raw); return loadGame(JSON.stringify(raw)); };
const run = (s, seconds) => { for (let t = 0; t < seconds; t += 0.5) tick(s, 0.5); };
// 한지 공방을 규모 level로 올린 상태(공사 규칙은 건너뛰고 상태만).
function workshopAt(level) {
  const s = fresh();
  s.families.player.purse = 500;
  for (let l = 2; l <= level; l++) { startWorks(s, 'workshop', {type: 'paperShop', level: l}, 1); finishWorks(s, 'workshop'); }
  return s;
}
const types = {paperShop: ['hanji', 'jangji', 'neunghwa'], clothShop: ['weave', 'fineWeave', 'dyeWeave'], brewery: ['brew', 'clearBrew', 'distill'],
  riceCake: ['steamCake', 'poundCake', 'fryYakgwa'], apothecary: ['boilHerb', 'rollPill', 'blendCheongsim'], scribe: ['copyBook', 'translateBook', 'writeJokbo']};   // 7-1 업종 포함

// ---- 데이터 ----------------------------------------------------------------------------
test('data: three levels per operating type, grade 3 cost/staff, products in level order on the same material', () => {
  const cost = {paperShop: 80, clothShop: 90, brewery: 70, riceCake: 70, apothecary: 80, scribe: 80};
  for (const [type, keys] of Object.entries(types)) {
    const def = buildingTypes[type], levels = def.levels;
    assert.equal(levels.length, 3, type);
    assert.deepEqual(levels[2], {staff: {crafter: 3, hauler: 1}, cost: cost[type], labor: 150}, type + ' 3등급');
    assert.deepEqual(productsOf(type).map(([key]) => key), keys, type + ' 생산품 순서');
    assert.deepEqual(productsOf(type).map(([, d]) => d.level), [1, 2, 3]);
    assert.equal(baseProduct(type), keys[0]);
    for (const [key, d] of productsOf(type)) {
      assert.deepEqual(Object.keys(recipes[key].inputs), [def.operation.buy.item], key + ' 같은 재료');
      assert.equal(d.sell.item, Object.keys(recipes[key].outputs)[0], key + ' 산출');
      assert.equal(d.sell.role, 'stall');
      assert.ok(def.operation.carry[d.sell.item] > 0, key + ' carry');
      for (const m of Object.keys(markets)) {
        const rule = markets[m][d.sell.item];
        assert.ok(rule && rule.spread === 1, `${key} ${m} 시세 행`);
        if (d.level > 1) assert.equal(rule.restockDaily, undefined, key + ' 입고 없음');
      }
    }
    assert.equal(def.operation.products[keys[0]].words, undefined, type + ' 규모 1은 words 없음');
  }
  assert.equal(Object.keys(items).filter(k => !items[k].core).length, 22);   // 7-1: 새 물품 10종 (E-1 core 물품 제외)
  assert.equal(baseProduct('market'), null);
  assert.deepEqual(productsOf('home'), []);
});

// ---- 증축 1→2→3 ---------------------------------------------------------------------
test('expansion 1 -> 2 -> 3: differences, work seconds, log names the new product, then no more expansion', () => {
  const s = fresh();
  s.families.player.purse = 500;
  goTo(s, 'master', 'workshop');
  const first = find(s, 'commission', {expand: true});
  assert.equal(first.detail, '규모 1 → 2 · 곡식 40말 · 공사 90초 · 새 생산품 장지');
  ok(s, 'master', 'commission', {expand: true});
  assert.equal(s.families.player.purse, 460);
  assert.equal(s.buildings.workshop.works.total, 90);
  ok(s, 'master', 'helpBuild');
  run(s, 95);
  assert.equal(s.buildings.workshop.level, 2);
  assert.equal(s.buildings.workshop.product, 'hanji', '증축해도 지금 생산품은 그대로');
  assert.ok(s.log.some(l => l.text === '한지 공방의 한지 공방 증축을 마쳤다(규모 2). 이제 장지도 만들 수 있다.'), s.log.slice(0, 3).map(l => l.text).join(' | '));
  const second = find(s, 'commission', {expand: true});
  assert.equal(second.detail, '규모 2 → 3 · 곡식 80말 · 공사 150초 · 새 생산품 능화지');
  ok(s, 'master', 'commission', {expand: true});
  assert.equal(s.families.player.purse, 460 - 80);
  assert.equal(s.buildings.workshop.works.total, 150);
  assert.equal(s.buildings.workshop.invested, 120);
  ok(s, 'master', 'helpBuild');
  run(s, 155);
  assert.equal(s.buildings.workshop.level, 3);
  assert.ok(s.log.some(l => /증축을 마쳤다\(규모 3\)\. 이제 능화지도 만들 수 있다\.$/.test(l.text)));
  assert.equal(find(s, 'commission'), undefined, '규모 3 이후 증축 선택지 없음');
  roundTrip(s);
});

// ---- setProduct --------------------------------------------------------------------
test('setProduct: one option per product of buildings with two or more, locked and current ones are off with reasons', () => {
  const s = fresh();
  const list = options(s, 'master').filter(o => o.id === 'setProduct');
  assert.deepEqual(list.map(o => o.target), [{place: 'workshop', product: 'hanji'}, {place: 'workshop', product: 'jangji'}, {place: 'workshop', product: 'neunghwa'}]);
  assert.deepEqual(list.map(o => o.label), ['한지 공방 · 한지', '한지 공방 · 장지', '한지 공방 · 능화지']);
  assert.deepEqual(list.map(o => o.enabled), [false, false, false]);
  assert.equal(list[0].detail, '지금 만드는 생산품입니다.');
  assert.equal(list[1].detail, '규모 2에서 만들 수 있습니다.');
  assert.equal(list[2].detail, '규모 3에서 만들 수 있습니다.');
  assert.equal(command(s, 'master', 'setProduct', {place: 'workshop', product: 'jangji'}).ok, false);
  assert.equal(s.buildings.workshop.product, 'hanji');
  const s2 = workshopAt(2);
  const open = find(s2, 'setProduct', {place: 'workshop', product: 'jangji'});
  assert.equal(open.enabled, true);
  assert.equal(open.detail, '장지 3장 · 닥 2묶음 · 작업 24초');
  assert.equal(find(s2, 'setProduct', {place: 'workshop', product: 'neunghwa'}).enabled, false);
  // 가주 위치와 상관없이(본가에 있어도), 계열 밖 건물은 열린 생산품끼리 바꿀 수 있다.
  assert.equal(person(s2, 'master').at, 'home');
  const out = command(s2, 'master', 'setProduct', {place: 'workshop', product: 'neunghwa'});
  assert.equal(out.ok, false);
  const r = command(s2, 'master', 'setProduct', {place: 'workshop', product: 'jangji'});
  assert.equal(r.ok, true);
  assert.equal(r.message, '한지 공방에서 이제 장지를 만든다.');
  assert.equal(s2.buildings.workshop.product, 'jangji');
  assert.equal(s2.log[0].text, '한지 공방에서 이제 장지를 만든다.');
  assert.equal(find(s2, 'setProduct', {place: 'workshop', product: 'jangji'}).detail, '지금 만드는 생산품입니다.');
  assert.equal(command(s2, 'master', 'setProduct', {place: 'workshop', product: 'jangji'}).ok, false, '같은 것으로는 못 바꾼다');
  // 남의 건물·없는 키는 거부.
  assert.equal(command(s2, 'master', 'setProduct', {place: 'rival', product: 'hanji'}).ok, false);
  assert.equal(command(s2, 'master', 'setProduct', {place: 'workshop', product: 'nothing'}).ok, false);
});

test('setProduct keeps the running plan: a haul under way finishes with the old product', () => {
  const s = workshopAt(2);
  s.ledger.produce('player:workshop:shelf:paper', 4);
  assert.ok(startAction(s, person(s, 'porter'), 'haul'));
  const plan = person(s, 'porter').plans[0];
  assert.deepEqual(plan.args, {item: 'paper'});
  ok(s, 'master', 'setProduct', {place: 'workshop', product: 'jangji'});
  assert.equal(person(s, 'porter').plans[0], plan, '계획을 끊지 않는다');
  for (let t = 0; t < 400 && person(s, 'porter').plans.length; t += 0.5) tick(s, 0.5);
  assert.equal(s.ledger.get('player:market:stall:paper'), 4, '옛 한지가 매대에 내려졌다');
  assert.equal(s.ledger.get('player:workshop:shelf:paper'), 0);
});

// ---- 바꾼 뒤 생산 ---------------------------------------------------------------------
test('after switching, a craft makes the new good and uses the recipe material amount', () => {
  const s = workshopAt(3);
  ok(s, 'master', 'setProduct', {place: 'workshop', product: 'neunghwa'});
  assert.equal(operationOf(s, 'workshop').recipe, 'neunghwa');
  assert.equal(operationOf(s, 'workshop').sell.item, 'patternPaper');
  s.ledger.produce('player:workshop:shelf:bark', 2);   // 선반 닥 4 + 2
  const before = s.ledger.get('player:workshop:shelf:bark');
  const o = options(s, 'apprentice').find(x => x.id === 'produce');
  assert.equal(o.detail, '닥 3묶음 → 능화지 2장 · 작업 40초');
  ok(s, 'apprentice', 'produce');
  assert.equal(s.ledger.get('player:workshop:shelf:bark'), before - 3 + 0, '재료는 작업용 칸으로 3');
  assert.equal(s.ledger.get('player:workshop:reserved:bark'), 3);
  run(s, 60);
  assert.equal(s.ledger.get('player:workshop:shelf:patternPaper'), 2);
  assert.equal(s.ledger.get('player:workshop:shelf:paper'), 0);
  assert.equal(s.ledger.get('player:workshop:reserved:bark'), 0);
  assert.ok(s.log.some(l => /능화지 2장을 공방 선반에 올렸다/.test(l.text)));
  assert.equal(person(s, 'apprentice').status, '능화지 완성');
});

// ---- 위임: 옛 생산품도 판다 ------------------------------------------------------------
test('stallSell sells every product on the stall (current first), one sell step each', () => {
  const s = workshopAt(2);
  ok(s, 'master', 'setProduct', {place: 'workshop', product: 'jangji'});
  s.ledger.produce('player:market:stall:paper', 4);
  s.ledger.produce('player:market:stall:thickPaper', 3);
  const porter = person(s, 'porter');
  goTo(s, 'porter', 'market');
  const purse = s.families.player.purse;
  assert.ok(startAction(s, porter, 'stallSell', {mandate: 'workshop', shop: 'workshop'}));
  assert.equal(s.ledger.get('player:market:stall:paper'), 0);
  assert.equal(s.ledger.get('player:market:stall:thickPaper'), 0);
  assert.ok(s.families.player.purse > purse);
  const sold = s.log.map(l => l.text).filter(t => /종로 시전에서/.test(t));
  assert.ok(sold.some(t => /장지 3장을 팔아/.test(t)) && sold.some(t => /한지 4장을 팔아/.test(t)), sold.join(' | '));
});

test('mandate hauls the old product off the shelf with haul {item} and still crafts the new one', () => {
  const s = workshopAt(2);
  ok(s, 'master', 'setProduct', {place: 'workshop', product: 'jangji'});
  s.ledger.produce('player:workshop:shelf:paper', 3);
  s.mandates.workshop.enabled = true;
  s.mandates.workshop.budget = 40;
  runMandates(s);
  const porter = person(s, 'porter'), apprentice = person(s, 'apprentice');
  assert.equal(porter.plans[0].action, 'haul');
  assert.deepEqual(porter.plans[0].args, {item: 'paper'});
  assert.equal(apprentice.plans[0].action, 'produce', '장지 재료(닥 2)가 있으니 새 생산품을 만든다');
  assert.equal(s.ledger.get('player:workshop:reserved:bark'), 2);
  for (let t = 0; t < 120; t += 0.5) tick(s, 0.5);
  assert.ok(s.ledger.get('player:workshop:shelf:thickPaper') + s.ledger.get('player:market:stall:thickPaper') + s.counters.sold > 0);
  assert.equal(s.ledger.get('player:workshop:shelf:paper'), 0, '옛 한지는 선반에 남지 않는다');
  assert.equal(s.ledger.get('player:market:stall:paper'), 0);
});

test('haul picks: carried product, then the current product on the shelf, then another product, then the current', () => {
  const s = workshopAt(2);
  ok(s, 'master', 'setProduct', {place: 'workshop', product: 'jangji'});
  const porter = person(s, 'porter');
  assert.deepEqual(outputsOf(s, 'workshop'), ['thickPaper', 'paper', 'patternPaper']);
  startAction(s, porter, 'haul');
  assert.deepEqual(porter.plans[0].args, {item: 'thickPaper'}, '선반이 비면 지금 생산품을 기다린다');
  assert.match(porter.plans[0].steps[0].label, /장지를 받으러/);
  s.ledger.produce('player:workshop:shelf:paper', 2);
  startAction(s, porter, 'haul');
  assert.deepEqual(porter.plans[0].args, {item: 'paper'}, '다른 생산품이 선반에 있으면 그것');
  s.ledger.produce('player:workshop:shelf:thickPaper', 3);
  startAction(s, porter, 'haul');
  assert.deepEqual(porter.plans[0].args, {item: 'thickPaper'}, '지금 생산품이 선반에 있으면 그것');
});

test('pack sources list the stall of every product of the family shop', () => {
  const s = workshopAt(2);
  s.ledger.produce('player:market:stall:paper', 2);
  s.ledger.produce('player:market:stall:thickPaper', 1);
  goTo(s, 'master', 'market');
  const stalls = sources(s, person(s, 'master')).filter(o => o.holder === 'stall');
  assert.deepEqual(stalls.map(o => o.item), ['paper', 'thickPaper']);
});

// ---- 재료 보충 기준 ----------------------------------------------------------------------
test('restock threshold follows the material need: need 3 buys at shelf 2, need 1 does not', () => {
  const bought = product => {
    const s = workshopAt(3);
    if (product !== 'hanji') ok(s, 'master', 'setProduct', {place: 'workshop', product});
    s.ledger.move('player:workshop:shelf:bark', null, s.ledger.get('player:workshop:shelf:bark'));
    s.ledger.produce('player:workshop:shelf:bark', 2);
    person(s, 'apprentice').job = null;   // 장인이 재료를 가져가 선반이 줄지 않게 한다
    goTo(s, 'porter', 'market');   // 직접 지시는 위임을 멈추므로 이동한 뒤에 켠다
    s.mandates.workshop.enabled = true; s.mandates.workshop.manualPause = false;
    s.mandates.workshop.budget = 40;
    runMandates(s);
    return s.mandates.workshop.spent > 0 && s.ledger.get('player:market:pickup:bark:workshop') === 3;
  };
  assert.equal(bought('neunghwa'), true);
  assert.equal(bought('hanji'), false);
});

// ---- 문구 보존 ---------------------------------------------------------------------------
test('wordsOf: scale 1 sentences are the same as before the variables replaced the product names', () => {
  const s = fresh();
  s.families.player.purse = 500;
  const vars = {name: '돌석', made: 4, moved: 4, qty: 4, total: 30, inQty: 1, outQty: 4, seconds: 9, have: 3, cap: 4, held: 2, count: 4, price: 5, hauler: '돌석'};
  const paper = key => wordsOf(s, 'workshop', key, vars);
  assert.equal(paper('toPickup'), '공방으로 한지를 받으러 가는 중');
  assert.equal(paper('noteCrafted'), '돌석이 한지 4장을 공방 선반에 올렸다.');
  assert.equal(paper('noteSold'), '종로 시전에서 한지 4장을 팔아 곡식 30말을 받았다.');
  assert.equal(paper('optionCraftDetail'), '닥 1묶음 → 한지 4장 · 작업 9초');
  assert.equal(paper('optionHaulDetail'), '공방에서 최대 4장을 지고 시전으로 · 재고가 없으면 대기');
  assert.equal(paper('optionSellNone'), '시전 매대에 한지가 없습니다. 짐꾼이 공방에서 운반해야 팝니다.');
  assert.equal(paper('statusStall'), '종로 판매대에 한지가 있습니다. 돌석이 도착하면 판매합니다.');
  assert.equal(paper('doneCrafted'), '한지 한 묶음 완성');
  assert.equal(paper('optionCraft'), '한 번 뜨기');
  // 다른 유형은 같은 틀을 규모 1 물품으로 채운다.
  const cloth = {...s, buildings: {...s.buildings, weaver: {type: 'clothShop', level: 1, invested: 0, works: null, product: 'weave', counter: {open: false, day: 1, served: 0, missed: 0}}}};
  const w = key => wordsOf(cloth, 'weaver', key, vars);
  assert.equal(w('noteCrafted'), '돌석이 무명 4필을 베 짜는 집 선반에 올렸다.');
  assert.equal(w('statusHauling'), '돌석이 판매할 무명을 시전으로 운송 중입니다.');
  assert.equal(w('optionSellDetail'), '매대 무명 4필 → 곡식 30말');
  assert.equal(w('statusNoBudget'), '목화 매입 대기 · 운영비 5말이 필요합니다. 남은 무명은 판매합니다.');
  const brew = {...s, buildings: {...s.buildings, tavern: {type: 'brewery', level: 1, invested: 0, works: null, product: 'brew', counter: {open: false, day: 1, served: 0, missed: 0}}}};
  const b = key => wordsOf(brew, 'tavern', key, vars);
  assert.equal(b('noteDelivered'), '돌석이 장터 판매대에 탁주 4동이를 내려놓았다.');
  assert.equal(b('optionHaulResumeDetail'), '지닌 탁주 2동이를 장터 판매대에 운반');
  assert.equal(b('optionSellNone'), '장터 매대에 탁주가 없습니다. 짐꾼이 운반해야 팝니다.');
  assert.equal(b('doneCrafted'), '탁주 한 독 완성');
});

test('wordsOf: product words replace the type words and {out} follows the product or the given item', () => {
  const s = workshopAt(2);
  ok(s, 'master', 'setProduct', {place: 'workshop', product: 'jangji'});
  assert.equal(wordsOf(s, 'workshop', 'optionCraft'), '장지 뜨기');
  assert.equal(wordsOf(s, 'workshop', 'doneCrafted'), '장지 완성');
  assert.equal(wordsOf(s, 'workshop', 'noteCrafted', {name: '분이', made: 3}), '분이가 장지 3장을 공방 선반에 올렸다.');
  assert.equal(wordsOf(s, 'workshop', 'toPickup', {}, 'paper'), '공방으로 한지를 받으러 가는 중');
  assert.equal(fillText('{out|을/를}', {out: items.soju.name}), '소주를');
});

// ---- 저장 ------------------------------------------------------------------------------
test('save: product round trips, wrong products are refused', () => {
  const s = workshopAt(3);
  ok(s, 'master', 'setProduct', {place: 'workshop', product: 'neunghwa'});
  const back = roundTrip(s);
  assert.equal(back.buildings.workshop.product, 'neunghwa');
  assert.deepEqual(Object.keys(back.buildings.workshop), ['type', 'level', 'invested', 'works', 'product', 'counter']);
  assert.equal(operationOf(back, 'workshop').recipe, 'neunghwa');
  assert.equal(edit(s, r => { r.buildings.workshop.product = 'nothing'; }), null, '없는 키');
  assert.equal(edit(s, r => { r.buildings.workshop.product = 'brew'; }), null, '다른 유형의 키');
  assert.equal(edit(s, r => { r.buildings.workshop.product = null; }), null, '운영 유형은 null 불가');
  assert.equal(edit(s, r => { delete r.buildings.workshop.product; }), null, '필드 없음(옛 v11 저장)');
  const low = fresh();
  assert.equal(edit(low, r => { r.buildings.workshop.product = 'jangji'; }), null, '규모를 넘은 키');
  assert.equal(edit(low, r => { r.buildings.market.product = 'hanji'; }), null, '비운영 유형에 값');
  assert.equal(edit(low, r => { r.buildings.plot.product = 'brew'; }), null, '빈터에 값');
  assert.ok(edit(low, r => { r.buildings.workshop.product = 'hanji'; }));
});

test('new build gets the base product, and the plot lot has none', () => {
  const s = fresh();
  assert.equal(s.buildings.plot.product, null);
  assert.equal(s.buildings.market.product, null);
  assert.equal(s.buildings.workshop.product, 'hanji');
  assert.equal(s.buildings.tavern.product, 'brew');
  assert.equal(s.buildings.weaver.product, 'weave');
  startWorks(s, 'plot', {type: 'clothShop', level: 1}, 1);
  s.properties.plot.owner = 'player';
  finishWorks(s, 'plot');
  assert.equal(s.buildings.plot.product, 'weave');
  assert.ok(s.log.some(l => /베 짜는 집이 지어졌다/.test(l.text)));
});
