// 이벤트 카드가 다루는 물건은 주 공방(출신)에서 정한다: 떡집 주문·술집 흉작·장날 보정·상인 제외·옛 저장·화면 문구.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, loadGame, tick, clock, command, chooseCard, cardView, activeCards, cardOrder, options} from '../simulation.mjs';
import {cards, cardRules} from '../data/cards.mjs';
import {coreMarkets} from '../data/core-economy.mjs';
import {items} from '../data/items.mjs';
import {dayStart} from '../engine/cards.mjs';
import {bid} from '../engine/market.mjs';
import {address} from '../engine/ledger.mjs';
import {carryAddress} from '../engine/steps.mjs';
import {cardText, orderChip} from '../event-card-view.mjs';

const make = origin => fresh(undefined, 'core', {origin});
const runTo = (s, time) => { while (s.time < time) tick(s, Math.min(1, time - s.time)); };
const open = (s, key, extra = {}) => { s.cards.open = {key, day: clock(s).day, at: s.time, ...extra}; return s.cards.open; };
const plain = s => JSON.parse(JSON.stringify(s));

test('떡집 1일째 주문 = 시루떡 24개, 값은 base x payRate, 문구·납품이 시루떡으로', () => {
  const s = make('cake');
  runTo(s, dayStart(1) + cardRules.script[1][0].at + 1);
  const v = cardView(s);
  assert.equal(v.key, 'order');
  assert.equal(v.item, 'riceCake');
  assert.equal(v.qty, 24);
  assert.equal(v.pay, Math.round(24 * coreMarkets.market.riceCake.base * cards.order.payRate / 10) * 10);
  assert.match(cardText(v).body, /시루떡 24/);
  assert.equal(chooseCard(s, 'a').ok, true);
  assert.ok(s.log.some(l => /시루떡 24/.test(l.text)));
  assert.equal(cardOrder(s).item, 'riceCake');
  assert.match(orderChip(s).text, /시루떡/);
  const head = s.people.find(p => p.family === 'player' && p.id === 'master') ?? s.people.find(p => p.family === 'player');
  head.at = 'market';
  s.ledger.produce(carryAddress(head, 'riceCake'), 24);
  const purse = s.families.player.purse, fame = s.families.player.fame;
  const opt = options(s, head.id).find(o => o.id === 'fillOrder');
  assert.equal(opt.enabled, true);
  assert.match(opt.detail, /시루떡 24/);
  assert.equal(command(s, head.id, 'fillOrder').ok, true);
  assert.equal(s.families.player.purse, purse + v.pay);
  assert.equal(s.families.player.fame, fame + cards.order.fame.kept);
  assert.equal(s.ledger.get(carryAddress(head, 'riceCake')), 0);
  assert.ok(s.log.some(l => /시루떡 24/.test(l.text)));
});

test('술집 흉작 원재료 = 쌀(주 공방 선반으로), 떡집 장날 A 효과는 시루떡 값에만 붙는다', () => {
  const t = make('tavern');
  open(t, 'blight', {raw: 'rice', qty: 6});
  assert.equal(cardView(t).raw, 'rice');
  assert.match(cardText(cardView(t)).title, /쌀 흉작/);
  t.families.player.purse = 5000;
  const shelf = address('player', 'workshop', 'shelf', 'rice'), before = t.ledger.get(shelf);
  assert.equal(chooseCard(t, 'a').ok, true);
  assert.ok(activeCards(t).some(a => a.key === 'blight' && a.item === 'rice'));
  assert.equal(t.ledger.get(shelf), before + 6);

  const c = make('cake');
  const base = bid(c, 'market', 'riceCake'), paper = bid(c, 'market', 'paper');
  c.families.player.purse = 5000;
  open(c, 'fair');
  assert.equal(cardView(c).item, 'riceCake');
  assert.equal(chooseCard(c, 'a').ok, true);
  assert.equal(bid(c, 'market', 'riceCake'), base + cards.fair.fx.a.base);
  assert.equal(bid(c, 'market', 'paper'), paper);
});

test('상인(공방 없음): 주문·덤핑·흉작은 안 뜨고 장날 A는 막혀 자동 B', () => {
  const s = make('trader');
  for (let day = 1; day <= 12; day++) runTo(s, dayStart(day) + 1000);
  for (const k of ['order', 'dump', 'blight']) assert.equal(s.cards.last[k], undefined, k);
  const f = make('trader');
  open(f, 'fair');
  assert.match(cardView(f).choices.a.bar, /팔 공방 물건/);
  assert.equal(chooseCard(f, 'a').ok, false);
  assert.equal(chooseCard(f, 'b').ok, true);
});

test('옛 저장(item 없는 주문 카드·효과)은 paper로, 흉작 효과는 bark로 채워 불러온다', () => {
  const s = make('artisan');
  s.cards.open = {key: 'order', day: 1, at: 0, qty: 24, pay: 2000, until: 1000};
  const back = loadGame(JSON.stringify(plain(s)));
  assert.ok(back);
  assert.equal(back.cards.open.item, 'paper');
  const s2 = make('artisan');
  s2.cards.active.push({key: 'blight', choice: 'b', from: 0, until: 3000}, {key: 'order', choice: 'a', from: 0, until: 3000, qty: 24, pay: 2000});
  const back2 = loadGame(JSON.stringify(plain(s2)));
  assert.ok(back2);
  assert.deepEqual(back2.cards.active.map(a => a.item), ['bark', 'paper']);
});

test('화면 문구에 출신 물건 이름이 나온다', () => {
  const s = make('cake');
  open(s, 'fair');
  assert.match(cardText(cardView(s)).a.result, /시루떡/);
  const b = make('tavern');
  open(b, 'blight', {raw: 'rice', qty: 3});
  const text = cardText(cardView(b));
  assert.match(text.body, /쌀/);
  assert.equal(text.icon, 'riceSack');
  assert.equal(items.riceCake.name, '시루떡');
});
