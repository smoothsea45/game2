// E-2 NPC 생산자(core 전용): 새벽 농가 수레·NPC 가게(시전에서 사서 만들고 판다)·처음엔 없는 물건·저장. full 회귀 없음.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, loadGame, tick, marketView, hiddenItem} from '../simulation.mjs';
import {ask, stockOf} from '../engine/market.mjs';
import {address} from '../engine/ledger.mjs';
import {hourAt} from '../engine/time.mjs';
import {coreMarkets, farmCarts, npcShops, tiers} from '../data/core-economy.mjs';
import {recipes} from '../data/recipes.mjs';
import {cartLoad, farmCartPoses, npcPlan, npcView} from '../engine/npc.mjs';

const core = () => fresh(undefined, 'core');
const seller = item => address('market', 'market', 'seller', item);
const runTo = (s, time) => { while (s.time < time) tick(s, Math.min(1, time - s.time)); };

test('data: every raw good rides a farm cart, every NPC recipe is a core recipe whose inputs exist in the market', () => {
  const carried = farmCarts.flatMap(c => c.items);
  assert.deepEqual([...carried].sort(), [...tiers.raw].sort());
  for (const [id, def] of Object.entries(npcShops)) {
    assert.ok(def.purse > 0 && def.hands > 0, id);
    for (const key of def.recipes) {
      assert.ok(recipes[key]?.core, id + ' ' + key);
      for (const item of [...Object.keys(recipes[key].inputs), ...Object.keys(recipes[key].outputs)]) assert.ok(coreMarkets.market[item]?.base, key + ' ' + item);
    }
  }
  // 세 층 모든 중간재·완제품을 NPC 가게 하나 이상이 만든다(경쟁 지물전의 한지 말고)
  const made = new Set(Object.values(npcShops).flatMap(d => d.recipes.flatMap(k => Object.keys(recipes[k].outputs))));
  for (const item of [...tiers.middle, ...tiers.final]) if (item !== 'paper' && item !== 'patternPaper') assert.ok(made.has(item), item);   // 능화지(E-5)는 플레이어 공방만 만든다
});

test('fresh: core has NPC shops with their purses and the goods already in the market as seen; full has none', () => {
  const s = core(), f = fresh();
  assert.deepEqual(Object.keys(s.npc.shops), Object.keys(npcShops));
  for (const [id, def] of Object.entries(npcShops)) assert.deepEqual(s.npc.shops[id], {purse: def.purse, stock: {}, job: null, sellAt: 0});
  assert.deepEqual(s.npc.seen, ['bark', 'rice', 'honey', 'sesame', 'charcoal', 'paper']);
  for (const item of ['nuruk', 'liquor', 'soju', 'riceCake', 'yakgwa']) { assert.equal(stockOf(s, 'market', item), 0, item); assert.ok(hiddenItem(s, item), item); }
  assert.equal(f.npc, undefined);
  assert.deepEqual(npcView(f), []);
});

test('dawn cart: raw goods arrive at 05:00 by the season load, capped by the market cap', () => {
  const s = core();
  runTo(s, hourAt(s, 2, 4));
  const before = Object.fromEntries(tiers.raw.map(i => [i, stockOf(s, 'market', i)]));
  runTo(s, hourAt(s, 2, 5) + 1);
  for (const item of tiers.raw) {
    const rule = coreMarkets.market[item];
    assert.equal(stockOf(s, 'market', item) - before[item], Math.min(cartLoad(s, item), rule.cap - before[item]), item);
  }
  assert.ok(s.log.some(l => l.text.startsWith('새벽 농가 수레가 시전에')));
  // 철 입고 배수: 쌀은 가을(3일째)에 1.5배
  assert.equal(cartLoad(s, 'rice', 3), Math.floor(coreMarkets.market.rice.restockDaily * 1.5));
});

test('farm cart poses: on the east road before dawn, parked by the market until 07:00, gone at noon; none in full', () => {
  const s = core();
  s.time = hourAt(s, 2, 4) + 20;
  const going = farmCartPoses(s);
  assert.equal(going.length, farmCarts.length);
  assert.ok(going.every(c => c.z === 0 && c.x > 16 && c.loaded), JSON.stringify(going));
  s.time = hourAt(s, 2, 6);
  const parked = farmCartPoses(s);
  assert.ok(parked.every(c => c.x === 16 && c.z > 0 && c.z < 9), JSON.stringify(parked));
  s.time = hourAt(s, 2, 7) + 30;
  assert.ok(farmCartPoses(s).every(c => !c.loaded));
  s.time = hourAt(s, 2, 12);
  assert.deepEqual(farmCartPoses(s), []);
  const f = fresh(); f.time = 1;
  assert.deepEqual(farmCartPoses(f), []);
});

test('NPC shop: buys rice from the market (stock falls, ask rises), makes goods and releases them; new goods show up', () => {
  const s = core();
  const plan = npcPlan(s, 'brewer');
  assert.ok(plan, 'the brewer has something worth making at the open market');
  const rice = stockOf(s, 'market', 'rice'), riceAsk = ask(s, 'market', 'rice');
  tick(s, 1 / 64);
  assert.ok(s.npc.shops.brewer.job, 'the brewer started a batch');
  assert.ok(stockOf(s, 'market', 'rice') < rice, 'rice left the market');
  assert.ok(s.npc.shops.brewer.purse < npcShops.brewer.purse, 'the brewer paid for it');
  assert.ok(ask(s, 'market', 'rice') >= riceAsk);
  runTo(s, hourAt(s, 2, 18));
  for (const item of [...tiers.middle, ...tiers.final].filter(i => i !== 'patternPaper')) assert.ok(s.npc.seen.includes(item), item + ' appeared within two days');
  assert.ok(s.log.some(l => /시전에 처음으로 .+(이|가) 나왔다/.test(l.text)), 'first-release note');
  assert.ok(!hiddenItem(s, 'liquor'));
  assert.ok(marketView(s, 'market').rows.some(r => r.item === 'liquor'), 'liquor joined the market sheet');
  assert.ok(hiddenItem(s, 'thickPaper'), 'thick paper still waits for workshop level 2 (E-5)');
  for (const sh of Object.values(s.npc.shops)) assert.ok(Number.isSafeInteger(sh.purse) && sh.purse >= 0);
});

test('night: NPC shops do not work or trade between 19:00 and 06:00', () => {
  const s = core();
  runTo(s, hourAt(s, 2, 0) + 1);   // 자정 지갑 정리(purseKeep) 뒤부터 본다(E-8: 낮에 번 돈이 커서 자정에 줄어든다)
  const snap = JSON.stringify(s.npc.shops);
  runTo(s, hourAt(s, 2, 4));
  assert.equal(JSON.stringify(s.npc.shops), snap);
});

test('player buying lots of rice pushes the rice price up', () => {
  const s = core();
  runTo(s, hourAt(s, 2, 8));
  const before = marketView(s, 'market').rows.find(r => r.item === 'rice');
  s.ledger.consume(seller('rice'), Math.floor(stockOf(s, 'market', 'rice') * 0.8));
  const after = marketView(s, 'market').rows.find(r => r.item === 'rice');
  assert.ok(after.ask > before.ask, before.ask + ' -> ' + after.ask);
});

test('save: core round-trips the NPC state; a mode-less npc is filled; bad or full-mode npc is refused', () => {
  const s = core();
  runTo(s, hourAt(s, 1, 14));
  const back = loadGame(JSON.stringify(s));
  assert.deepEqual(back.npc, s.npc);
  const plain = JSON.parse(JSON.stringify(s)); delete plain.npc;
  assert.ok(loadGame(JSON.stringify(plain)).npc.shops.brewer, 'an E-1 core save gets fresh NPC shops');
  const bad = JSON.parse(JSON.stringify(s)); bad.npc.shops.brewer.purse = -1;
  assert.equal(loadGame(JSON.stringify(bad)), null);
  const badJob = JSON.parse(JSON.stringify(s)); badJob.npc.shops.baker.job = {recipe: 'hanji', effort: 0};
  assert.equal(loadGame(JSON.stringify(badJob)), null, 'a shop only runs its own recipes');
  const full = fresh();
  assert.equal(loadGame(JSON.stringify({...full, npc: s.npc})), null, 'npc only in core saves');
});
