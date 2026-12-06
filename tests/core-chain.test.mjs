// E-8 연쇄 생산·여러 재료 매입(core 전용): 모자란 중간재는 같은 건물의 생산법으로 먼저 만들고, 위임도 재료 하나라는 가정 없이 돈다.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, tick, command, workshopCommand, places} from '../simulation.mjs';
import {address} from '../engine/ledger.mjs';
import {batchRecipe, chainOf, crewOf} from '../engine/crew.mjs';
import {buyOf, keptOnShelf, operationOf} from '../engine/buildings.mjs';
import {CORE_DAY} from '../engine/time.mjs';

const make = origin => fresh(undefined, 'core', {origin});
const shelfAddr = item => address('player', 'workshop', 'shelf', item);
const reservedAddr = item => address('player', 'workshop', 'reserved', item);
const have = (s, item) => s.ledger.get(shelfAddr(item)) + s.ledger.get(reservedAddr(item));
const ITEMS = ['rice', 'nuruk', 'liquor', 'clearWine', 'charcoal', 'honey', 'sesame', 'sesameOil', 'bark', 'paper', 'ricePaste', 'thickPaper', 'jeolpyeon', 'riceCake', 'yakgwa'];
const clear = s => { for (const item of ITEMS) s.ledger.consume(shelfAddr(item), s.ledger.get(shelfAddr(item))); };
const put = (s, item, n) => s.ledger.produce(shelfAddr(item), n);
const run = (s, seconds) => { for (let i = 0; i < seconds; i++) tick(s, 1); };
const toSoju = s => { s.buildings.workshop.level = 3; s.upgrades = {workshop: ['sojuStill']}; s.buildings.workshop.product = 'distillSoju'; };

test('tavern crew: only rice on the shelf, nuruk then takju come out in turn; the product stays takju', () => {
  const s = make('tavern');
  clear(s); put(s, 'rice', 20);
  assert.equal(s.buildings.workshop.product, 'brewTakju');
  assert.equal(batchRecipe(s, 'workshop'), 'makeNuruk');
  assert.ok(command(s, 'apprentice', 'produce').ok);
  let sawNuruk = false, sawLiquor = false;
  for (let i = 0; i < 900 && !sawLiquor; i++) { tick(s, 1); sawNuruk ||= have(s, 'nuruk') > 0 || crewOf(s, 'workshop').recipe === 'makeNuruk'; sawLiquor = have(s, 'liquor') > 0; }
  assert.ok(sawNuruk, 'nuruk was made first');
  assert.ok(sawLiquor, 'takju came out');
  assert.equal(s.buildings.workshop.product, 'brewTakju', 'chosen product is untouched');
});

test('paperShop level 2 + pasteJangji: bark and paste become hanji, then jangji', () => {
  const s = fresh(undefined, 'core');
  s.buildings.workshop.level = 2;
  s.renown.star = 4;
  s.people.find(p => p.id === 'master').at = 'workshop';
  assert.ok(command(s, 'master', 'setProduct', {place: 'workshop', product: 'pasteJangji'}).ok);
  clear(s); put(s, 'bark', 4); put(s, 'ricePaste', 2);
  assert.equal(chainOf(s, 'workshop')[0], 'pasteJangji');
  assert.ok(chainOf(s, 'workshop').includes('hanji'));
  assert.equal(batchRecipe(s, 'workshop'), 'hanji');
  assert.ok(command(s, 'apprentice', 'produce').ok);
  let paperSeen = false;
  for (let i = 0; i < CORE_DAY * 3 && have(s, 'thickPaper') === 0; i++) { tick(s, 1); paperSeen ||= have(s, 'paper') > 0; }
  assert.ok(paperSeen, 'hanji first');
  assert.ok(have(s, 'thickPaper') > 0, 'then jangji');
  assert.equal(s.buildings.workshop.product, 'pasteJangji');
});

test('batchRecipe chains soju down to nuruk (depth 3) and falls back to the main recipe when nothing can run', () => {
  const s = make('tavern');
  toSoju(s);
  clear(s);
  assert.equal(batchRecipe(s, 'workshop'), 'distillSoju', 'nothing on the shelf: wait on the main recipe');
  put(s, 'charcoal', 1); put(s, 'rice', 2);
  assert.equal(batchRecipe(s, 'workshop'), 'makeNuruk');
  put(s, 'nuruk', 1);
  assert.equal(batchRecipe(s, 'workshop'), 'brewTakju');
  put(s, 'liquor', 2);
  assert.equal(batchRecipe(s, 'workshop'), 'strainYakju');
  put(s, 'clearWine', 2);
  assert.equal(batchRecipe(s, 'workshop'), 'distillSoju');
});

test('buyOf: cake poundJeol buys honey when rice is plentiful, rice when a pickup of rice waits; full mode keeps op.buy', () => {
  const s = make('cake');
  s.buildings.workshop.level = 2;
  s.buildings.workshop.product = 'poundJeol';
  clear(s); put(s, 'rice', 10);
  assert.equal(buyOf(s, 'workshop').item, 'honey');
  clear(s);
  assert.equal(buyOf(s, 'workshop').item, 'rice', 'rice short comes first');
  put(s, 'rice', 10);
  s.ledger.produce(address('player', places.workshop.trade, 'pickup', 'rice', 'workshop'), 3);
  assert.equal(buyOf(s, 'workshop').item, 'rice', 'pickup with goods first');
  assert.equal(operationOf(s, 'workshop').buy.item, 'rice', 'op.buy is buys[0]');
  const f = fresh();
  assert.equal(buyOf(f, 'workshop'), operationOf(f, 'workshop').buy);
});

test('keptOnShelf while making soju: yakju, takju, nuruk kept; soju is not', () => {
  const s = make('tavern');
  toSoju(s);
  for (const item of ['clearWine', 'liquor', 'nuruk', 'charcoal', 'rice']) assert.equal(keptOnShelf(s, 'workshop', item), true, item);
  assert.equal(keptOnShelf(s, 'workshop', 'soju'), false);
  s.buildings.workshop.product = 'brewTakju';
  assert.equal(keptOnShelf(s, 'workshop', 'liquor'), false, 'takju is sold when it is the product');
  assert.equal(keptOnShelf(s, 'workshop', 'nuruk'), true);
});

test('mandate: cake poundJeol (level 2) makes and sells jeolpyeon over two days without stalling', () => {
  const s = make('cake');
  s.buildings.workshop.level = 2;
  s.buildings.workshop.product = 'poundJeol';
  assert.ok(workshopCommand(s, 'start').ok);
  assert.ok(workshopCommand(s, 'fund', 1000).ok);
  s.buildings.workshop.counter.open = true;
  run(s, CORE_DAY * 2);
  assert.ok(s.counters.crafted > 0, 'crafted ' + s.counters.crafted);
  assert.ok(s.counters.sold > 0 || s.counters.delivered > 0, 'sold ' + s.counters.sold + ' delivered ' + s.counters.delivered);
});

test('mandate: tavern brewTakju with no nuruk to start still brews takju (nuruk is made from rice)', () => {
  const s = make('tavern');
  clear(s); put(s, 'rice', 6);
  assert.equal(s.buildings.workshop.product, 'brewTakju');
  assert.ok(workshopCommand(s, 'start').ok);
  assert.ok(workshopCommand(s, 'fund', 1000).ok);
  s.buildings.workshop.counter.open = true;
  run(s, CORE_DAY * 2);
  assert.equal(s.buildings.workshop.product, 'brewTakju');
  assert.ok(s.counters.crafted > 0, 'crafted ' + s.counters.crafted);
  assert.ok(have(s, 'liquor') + s.counters.delivered + s.counters.sold > 0, 'takju appeared');
});
