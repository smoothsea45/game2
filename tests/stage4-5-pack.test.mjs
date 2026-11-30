// 4.5 인물 짐: 사면 자기 짐에, 팔 때는 자기 짐에서. 집기·내려놓기. 칸 수 제한.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, options, tick, workshopCommand} from '../simulation.mjs';
import {pack} from '../data/pack.mjs';
import {isTrader, room, slotsOf, slotsUsed} from '../engine/pack.mjs';
import {quoteBuy} from '../engine/market.mjs';
import {doorstep} from '../world.mjs';
import {conservedTick} from './support/conserved.mjs';
import {goTo, ok, person} from './support/operating.mjs';

const carryOf = (s, id, item) => s.ledger.get(`player::${id}:${item}`);
const opt = (s, id, name, target) => options(s, id).find(o => o.id === name && JSON.stringify(o.target) === JSON.stringify(target));
const SLOTS = 2;   // 기본 가주(힘 3 + 장골)의 칸 수
const wide = (s, id = 'master') => { person(s, id).abilities.vigor = 5; return s; };   // 3칸: 여러 물품 시험용
const marketMaster = () => { const s = wide(fresh()); goTo(s, 'master', 'market'); return s; };
const addKin = (s, id, over, k) => {
  const base = structuredClone(person(s, 'porter'));
  delete base.job; delete base.carry; delete base.doorOffset;
  s.counters.kin = Math.max(s.counters.kin, Number(id.slice(4)) + 1);
  s.people.push(Object.assign(base, doorstep(id, base.at), {id, name: '식구', role: '가족', ...over,
    kin: {born: 1580, sex: 'f', lifespan: 60, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: (k?.born ?? 1580) > 1584 ? 'wait' : 'in', ...k}}));
  return person(s, id);
};

test('slots are ceil(count / stack) per item; room counts free slots plus the open slot', () => {
  const s = fresh(), m = person(s, 'master');
  m.abilities.vigor = 5;                                           // 3칸
  assert.equal(slotsUsed(s, m), 0);
  assert.equal(room(s, m, 'paper'), 3 * pack.stack);
  s.ledger.produce('player::master:paper', 7);                     // 2칸
  assert.equal(slotsUsed(s, m), 2);
  assert.equal(room(s, m, 'paper'), 1 * pack.stack + (2 * pack.stack - 7));
  assert.equal(room(s, m, 'bark'), pack.stack);
  s.ledger.produce('player::master:bark', 1);                      // 3칸 가득
  assert.equal(slotsUsed(s, m), 3);
  assert.equal(room(s, m, 'rice'), 0);
  assert.equal(room(s, m, 'paper'), 2 * pack.stack - 7);
});

test('짐 칸 수는 힘으로 정한다: 힘 1~4 → 1칸, 5·6 → 2칸, 7·8 → 3칸, 9·10 → 4칸, 장골 +1, 능력이 없으면 기본 칸', () => {
  const s = fresh(), m = person(s, 'master');
  m.traits = [];
  for (const [vigor, slots] of [[1, 1], [2, 1], [3, 1], [4, 1], [5, 2], [6, 2], [7, 3], [8, 3], [9, 4], [10, 4]]) {
    m.abilities.vigor = vigor;
    assert.equal(slotsOf(m), slots, '힘 ' + vigor);
    assert.equal(room(s, m, 'paper'), slots * pack.stack, '힘 ' + vigor + ' 빈 짐');
    m.traits = ['sturdy'];
    assert.equal(slotsOf(m), slots + 1, '장골 힘 ' + vigor);
    m.traits = [];
  }
  assert.equal(slotsOf({}), pack.slots.base);
  assert.equal(slotsOf(undefined), pack.slots.base);
  assert.equal(pack.slots.ability, 'vigor');
});

test('buy puts the lot into the head pack (not the pickup) and charges the purse', () => {
  const s = marketMaster();
  const lot = 3, price = quoteBuy(s, 'market', 'bark', lot), purse = s.families.player.purse;
  ok(s, 'master', 'buy', {item: 'bark'});
  assert.equal(carryOf(s, 'master', 'bark'), lot);
  assert.equal(s.ledger.get('player:market:pickup:bark:workshop'), 0);
  assert.equal(s.families.player.purse, purse - price);
  // 공방이 없는 물품은 기본 매입 단위
  s.ledger.produce('market:market:seller:rice', 12);
  ok(s, 'master', 'buy', {item: 'rice'});
  assert.equal(carryOf(s, 'master', 'rice'), pack.lot);
});

test('a full pack turns buy and pickUp off with the reason', () => {
  const s = marketMaster();
  s.ledger.produce('player::master:cotton', slotsOf(person(s, 'master')) * pack.stack);
  s.ledger.produce('player:market:stall:paper', 4);
  const buy = opt(s, 'master', 'buy', {item: 'bark'});
  assert.equal(buy.enabled, false);
  assert.ok(buy.detail.includes('짐 칸이 찼습니다'), buy.detail);
  assert.equal(command(s, 'master', 'buy', {item: 'bark'}).ok, false);
  const pick = opt(s, 'master', 'pickUp', {holder: 'stall', item: 'paper'});
  assert.equal(pick.enabled, false);
  assert.ok(pick.detail.includes('짐 칸이 찼습니다'), pick.detail);
  // 이미 든 물품의 덜 찬 칸에는 더 담을 수 있다
  s.ledger.rows.set('player::master:cotton', slotsOf(person(s, 'master')) * pack.stack - 1);
  assert.equal(room(s, person(s, 'master'), 'cotton'), 1);
});

test('sell takes everything of the item from the pack, pays the purse and counts the sale', () => {
  const s = marketMaster();
  assert.equal(options(s, 'master').filter(o => o.id === 'sell').length, 0, '짐이 없으면 팔기 선택지가 없다');
  s.ledger.produce('player::master:paper', 5);
  const purse = s.families.player.purse, supply = s.ledger.get('market:market:seller:paper');
  ok(s, 'master', 'sell', {item: 'paper'});
  assert.equal(carryOf(s, 'master', 'paper'), 0);
  assert.ok(s.families.player.purse > purse);
  assert.equal(s.ledger.get('market:market:seller:paper'), supply + 5);
  assert.equal(s.counters.sold, 5);
  assert.equal(command(s, 'master', 'sell', {item: 'paper'}).ok, false);
});

test('pickUp and putDown at an own building move the shelf to the pack and back; reserved stock stays', () => {
  const s = wide(fresh());
  goTo(s, 'master', 'workshop');
  s.ledger.produce('player:workshop:shelf:paper', 8);
  s.ledger.rows.set('player:workshop:reserved:bark', 1);
  assert.equal(opt(s, 'master', 'pickUp', {holder: 'shelf', item: 'bark'}).enabled, true);
  assert.equal(options(s, 'master').some(o => o.id === 'pickUp' && o.detail.includes('예약')), false);
  const before = s.ledger.get('player:workshop:shelf:bark');
  ok(s, 'master', 'pickUp', {holder: 'shelf', item: 'paper'});
  assert.equal(carryOf(s, 'master', 'paper'), 8);
  assert.equal(s.ledger.get('player:workshop:shelf:paper'), 0);
  assert.equal(s.ledger.get('player:workshop:reserved:bark'), 1);
  assert.equal(s.ledger.get('player:workshop:shelf:bark'), before);
  ok(s, 'master', 'putDown', {item: 'paper'});
  assert.equal(carryOf(s, 'master', 'paper'), 0);
  assert.equal(s.ledger.get('player:workshop:shelf:paper'), 8);
  // 공방이 아닌 남의 건물·빈 곳에서는 내려놓을 수 없다
  s.ledger.produce('player::master:paper', 2);
  goTo(s, 'master', 'yangju');
  assert.equal(opt(s, 'master', 'putDown', {item: 'paper'}).enabled, false);
});

test('putDown at the market: sold goods to the stall, bought goods to the pickup, unrelated goods refused', () => {
  const s = marketMaster();
  for (const item of ['paper', 'bark', 'cloth']) s.ledger.produce(`player::master:${item}`, 2);
  ok(s, 'master', 'putDown', {item: 'paper'});
  assert.equal(s.ledger.get('player:market:stall:paper'), 2);
  ok(s, 'master', 'putDown', {item: 'bark'});
  assert.equal(s.ledger.get('player:market:pickup:bark:workshop'), 2);
  const none = opt(s, 'master', 'putDown', {item: 'cloth'});
  assert.equal(none.enabled, false);
  assert.ok(none.detail.includes('둘 자리가 없습니다'), none.detail);
  assert.equal(command(s, 'master', 'putDown', {item: 'cloth'}).ok, false);
  assert.equal(carryOf(s, 'master', 'cloth'), 2);
  // 매대·인수대에서 다시 집을 수 있다
  assert.equal(opt(s, 'master', 'pickUp', {holder: 'pickup', item: 'bark', tag: 'workshop'}).enabled, true);
  ok(s, 'master', 'pickUp', {holder: 'stall', item: 'paper'});
  assert.equal(carryOf(s, 'master', 'paper'), 2);
});

test('the office order is delivered from the head pack, once a day', () => {
  const s = fresh();
  s.time = 360 * 2;
  goTo(s, 'master', 'market');
  s.ledger.produce('player:market:stall:paper', 6);
  assert.equal(opt(s, 'master', 'contract').enabled, false, '매대에 있어도 짐에 없으면 못 낸다');
  ok(s, 'master', 'pickUp', {holder: 'stall', item: 'paper'});
  const purse = s.families.player.purse;
  ok(s, 'master', 'contract');
  assert.equal(carryOf(s, 'master', 'paper'), 0);
  assert.equal(s.ledger.get('office:market:office:paper'), 6);
  assert.equal(s.families.player.purse, purse + 48);
});

test('adult family members trade with the family purse; minors and hired hands do not', () => {
  const s = fresh();
  const wife = addKin(s, 'kin-0', {name: '아내'}, {born: 1582, spouse: 'master'});
  const kid = addKin(s, 'kin-1', {name: '아이'}, {born: 1595, sex: 'm'});
  assert.equal(isTrader(person(s, 'master'), s), true);
  assert.equal(isTrader(wife, s), true);
  assert.equal(isTrader(kid, s), false);
  assert.equal(isTrader(person(s, 'porter'), s), false);
  goTo(s, 'kin-0', 'market');
  const purse = s.families.player.purse;
  ok(s, 'kin-0', 'buy', {item: 'bark'});
  assert.equal(s.ledger.get('player::kin-0:bark'), 3);
  assert.ok(s.families.player.purse < purse);
  ok(s, 'kin-0', 'sell', {item: 'bark'});
  assert.equal(s.ledger.get('player::kin-0:bark'), 0);
  assert.equal(command(s, 'porter', 'buy', {item: 'bark'}).ok, false);
  assert.equal(command(s, 'kin-1', 'buy', {item: 'bark'}).ok, false);
});

test('a delegated shop keeps selling from the stall and buying into the pickup through the manager actions', () => {
  const s = fresh();
  goTo(s, 'master', 'yangju');
  assert.ok(workshopCommand(s, 'fund', 10).ok);
  assert.ok(workshopCommand(s, 'start').ok);
  for (let t = 0; t < 360 * 2 && s.mandates.workshop.sales === 0; t += 0.5) tick(s, 0.5);
  assert.ok(s.mandates.workshop.sales > 0, '위임 공방이 매대에서 판다');
  assert.ok(s.mandates.workshop.spent > 0, '운영비로 인수대에 산다');
  assert.equal(carryOf(s, 'master', 'paper'), 0);
});

test('stock is conserved through buy, putDown, pickUp and sell, and a save keeps the pack', () => {
  const s = marketMaster();
  s.ledger.produce('market:market:seller:rice', 12);
  for (const [cmd, target] of [['buy', {item: 'bark'}], ['buy', {item: 'rice'}], ['putDown', {item: 'bark'}], ['pickUp', {holder: 'pickup', item: 'bark', tag: 'workshop'}], ['sell', {item: 'rice'}]]) {
    ok(s, 'master', cmd, target);
    conservedTick(s, 1);
  }
  const restored = loadGame(JSON.stringify(s));
  assert.ok(restored);
  assert.equal(restored.ledger.get('player::master:bark'), 3);
  assert.deepEqual(restored, s);
});

// ---- 화면: 시장 시트 거래 줄(순수 함수) -------------------------------------------------
test('market sheet trade rows: buy/sell/pickUp/putDown per item with reasons when missing', async () => {
  const {tradeRows} = await import('../market-sheet.js');
  const kinds = rows => rows.map(r => r.kind);
  const s = fresh();
  assert.deepEqual(tradeRows(s, 'market', 'paper', undefined).map(r => r.enabled), [false, false]);
  assert.ok(tradeRows(s, 'market', 'paper', 'porter')[0].tip.includes('거래할 수 없습니다'));
  // 가주가 시장 밖: 이유 버튼 둘
  assert.ok(tradeRows(s, 'market', 'paper', 'master')[0].tip.includes('서 있어야'));
  goTo(s, 'master', 'market');
  let rows = tradeRows(s, 'market', 'paper', 'master');
  assert.deepEqual(kinds(rows), ['buy', 'sell']);
  assert.equal(rows[1].enabled, false);
  assert.ok(rows[1].tip.includes('가주 짐에 한지가 없습니다'), rows[1].tip);
  assert.equal(rows[0].qty, pack.lot);
  s.ledger.produce('player:market:stall:paper', 4);
  rows = tradeRows(s, 'market', 'paper', 'master');
  assert.deepEqual(kinds(rows), ['buy', 'sell', 'pickUp']);
  assert.equal(rows[2].qty, 4);
  ok(s, 'master', 'pickUp', {holder: 'stall', item: 'paper'});
  rows = tradeRows(s, 'market', 'paper', 'master');
  assert.deepEqual(kinds(rows), ['buy', 'sell', 'putDown']);
  assert.equal(rows[1].qty, 4);
  assert.ok(rows.every(r => r.key.startsWith(r.kind)) && new Set(rows.map(r => r.key)).size === rows.length);
  // 다른 시장 시트를 보면 이 인물은 거기 서 있지 않다
  assert.ok(tradeRows(s, 'yangju', 'paper', 'master')[0].tip.includes('서 있어야'));
});

// ---- 4.6-1: 시장 시트 탭 줄, 행동 바 ------------------------------------------------------
test('market sheet sell tab rows: reason when not trading, empty hint, pack lines with total, stock lines', async () => {
  const {sellRows, buyRows} = await import('../market-sheet.js');
  const s = marketMaster();
  assert.ok(sellRows(s, 'market', undefined).reason.includes('인물'));
  assert.ok(sellRows(s, 'market', 'porter').reason.includes('거래할 수 없습니다'));
  assert.ok(sellRows(s, 'yangju', 'master').reason.includes('서 있어야'));
  let view = sellRows(s, 'market', 'master');
  assert.equal(view.reason, null); assert.equal(view.empty, true); assert.deepEqual(view.pack, []);
  s.ledger.produce('player:market:stall:paper', 4);
  view = sellRows(s, 'market', 'master');
  assert.deepEqual(view.stock.map(r => [r.item, r.qty, r.pick.kind]), [['paper', 4, 'pickUp']]);
  ok(s, 'master', 'pickUp', {holder: 'stall', item: 'paper'});
  view = sellRows(s, 'market', 'master');
  assert.equal(view.empty, false); assert.deepEqual(view.stock, []);
  const [line] = view.pack;
  assert.equal(line.item, 'paper'); assert.equal(line.qty, 4);
  assert.ok(line.total > 0 && line.sell.enabled && line.sell.kind === 'sell' && line.putDown.kind === 'putDown');
  assert.deepEqual(line.sell.target, {item: 'paper'});
  // 사기 탭은 사기 버튼 하나만
  assert.deepEqual(buyRows(s, 'market', 'paper', 'master').map(r => r.kind), ['buy']);
  assert.deepEqual(buyRows(s, 'market', 'paper', undefined).map(r => r.kind), ['buy']);
});

test('action bar hides buy/sell/pickUp/putDown and offers one 장보기 item', async () => {
  const {withoutTrade, shopItem, actionIcon, actionShort} = await import('../action-bar.js');
  const s = marketMaster();
  s.ledger.produce('player::master:paper', 2);
  const all = options(s, 'master');
  for (const id of ['buy', 'sell', 'putDown']) assert.ok(all.some(o => o.id === id), id);
  const kept = withoutTrade(all);
  assert.ok(kept.length > 0 && kept.length < all.length);
  assert.ok(!kept.some(o => ['buy', 'sell', 'pickUp', 'putDown'].includes(o.id)));
  assert.equal(shopItem.glyph, 'sell'); assert.equal(shopItem.short, '장보기');
  assert.ok(actionIcon.sell && actionShort.sell);
});
