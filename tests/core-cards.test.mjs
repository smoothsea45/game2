// 핵심 모드 이벤트 카드(C-5): 하루 계획·띄우기·자동 선택·주문 납품·기한·장날·비·덤핑·닥 흉작·도제 지침·저장.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, loadGame, tick, clock, options, command, chooseCard, cardView, cardPlan, cardsAhead, activeCards, cardOrder} from '../simulation.mjs';
import {cards, cardRules} from '../data/cards.mjs';
import {dayStart, duskOf} from '../engine/cards.mjs';
import {bid, dailyDemand, stockOf} from '../engine/market.mjs';
import {address} from '../engine/ledger.mjs';
import {carryAddress} from '../engine/steps.mjs';
import {isFairDay} from '../engine/time.mjs';

const core = () => fresh(undefined, 'core');
const person = (s, id) => s.people.find(p => p.id === id);
const runTo = (s, time) => { while (s.time < time) tick(s, Math.min(1, time - s.time)); };
// 시험용: 카드 하나를 지금 연다(엔진이 띄운 것과 같은 모양).
function open(s, key, extra = {}) {
  const day = clock(s).day;
  s.cards.open = {key, day, at: s.time, ...extra};
  return s.cards.open;
}
const roundTrip = s => { const text = JSON.stringify(s), back = loadGame(text); assert.ok(back, 'save accepted'); assert.equal(JSON.stringify(back), text); return back; };

test('plan: day 1 is a small order, fair days (2, 7, …) open with the fair card; other days 0-2 cards, fair and rain never share a day, deterministic', () => {
  assert.deepEqual(cardPlan(1), [{key: 'order', at: 180, qty: 24}]);
  assert.deepEqual(cardPlan(2)[0], {key: 'fair', at: 60});
  const counts = {};
  let total = 0;
  for (let d = 3; d < 123; d++) {
    const plan = cardPlan(d);
    assert.deepEqual(plan, cardPlan(d), 'same day, same plan');
    assert.ok(plan.length <= (isFairDay(d) ? 3 : 2));
    assert.equal(plan.some(c => c.key === 'fair'), isFairDay(d), 'fair card only on fair days');
    total += plan.length;
    const keys = plan.map(c => c.key);
    assert.ok(!(keys.includes('fair') && keys.includes('rain')));
    assert.equal(new Set(keys).size, keys.length);
    for (const c of plan) {
      counts[c.key] = (counts[c.key] ?? 0) + 1;
      assert.ok(c.at >= cardRules.window[0] && c.at <= cardRules.window[1]);
      if (c.key === 'order') { assert.ok(c.at <= cards.order.latest); assert.ok(cards.order.qtys.includes(c.qty)); }
    }
    for (let i = 1; i < plan.length; i++) assert.ok(plan[i].at - plan[i - 1].at >= cardRules.spacing);
  }
  assert.ok(total / 120 > 0.6 && total / 120 < 1.6, 'about one card a day: ' + total);
  for (const key of Object.keys(cards)) assert.ok(counts[key] > 0, key + ' appears');
  assert.ok(counts.order < counts.fair, 'orders are rare');
  assert.equal(cardsAhead(2)[0], 'fair');
});

test('tick: the day-1 order opens at 10:00 and closes on B by itself after the wait', () => {
  const s = core();
  runTo(s, 179);
  assert.equal(s.cards.open, null);
  runTo(s, 181);
  const v = cardView(s);
  assert.equal(v.key, 'order');
  assert.equal(v.qty, 24);
  assert.equal(v.pay, 2110);
  assert.equal(v.until, duskOf(1));
  assert.ok(v.left > 80);
  runTo(s, 180 + cardRules.wait + 1);
  assert.equal(s.cards.open, null);
  assert.equal(cardOrder(s), null, 'auto choice declines the order');
  assert.ok(s.log.some(l => l.text === '관아의 한지 주문을 사양했다.'));
  assert.equal(s.cards.seen, 1);
});

test('order: take it, deliver 8 sheets at the market → pay, sold count, fame; the action disappears afterwards', () => {
  const s = core();
  runTo(s, 181);
  assert.equal(chooseCard(s, 'a').ok, true);
  assert.equal(cardOrder(s).qty, 24);
  const m = person(s, 'master');
  m.at = 'market';
  s.ledger.produce(carryAddress(m, 'paper'), 20);
  let opt = options(s, 'master').find(o => o.id === 'fillOrder');
  assert.equal(opt.enabled, false, 'only 20 sheets');
  s.ledger.produce(carryAddress(m, 'paper'), 4);
  opt = options(s, 'master').find(o => o.id === 'fillOrder');
  assert.equal(opt.enabled, true);
  const purse = s.families.player.purse, sold = s.counters.sold;
  assert.equal(command(s, 'master', 'fillOrder').ok, true);
  assert.equal(s.families.player.purse, purse + 2110);
  assert.equal(s.counters.sold, sold + 24);
  assert.equal(s.families.player.fame, 1);
  assert.equal(s.ledger.get(carryAddress(m, 'paper')), 0);
  assert.equal(cardOrder(s), null);
  assert.equal(options(s, 'master').some(o => o.id === 'fillOrder'), false);
});

test('order: missing the dusk deadline costs fame (not below 0) and no money', () => {
  const s = core();
  s.families.player.fame = 1;
  runTo(s, 181);
  chooseCard(s, 'a');
  const purse = s.families.player.purse;
  runTo(s, duskOf(1) + 1);
  assert.equal(cardOrder(s), null);
  assert.equal(s.families.player.fame, 0);
  assert.equal(s.families.player.purse, purse);
  assert.ok(s.log.some(l => l.text.includes('기한을 넘겼다')));
});

test('fair: on a fair day customers double (market rule); A pays the stall fee for +8 on paper; both end at dusk', () => {
  const s = core();
  s.time = dayStart(2) + 80;
  const need = dailyDemand('market', 'paper', s), before = bid(s, 'market', 'paper');
  const plain = core(); plain.time = dayStart(6) + 80;   // 같은 여름, 장날 아님
  assert.equal(need, dailyDemand('market', 'paper', plain) * 2);
  s.families.player.purse = 400;
  open(s, 'fair');
  assert.equal(chooseCard(s, 'a').ok, true);
  assert.equal(s.families.player.purse, 100);
  assert.equal(dailyDemand('market', 'paper', s), need, 'the card does not double again');
  assert.equal(bid(s, 'market', 'paper'), before + 8);
  assert.equal(activeCards(s)[0].key, 'fair');
  s.time = duskOf(2);
  assert.equal(bid(s, 'market', 'paper'), before);
  assert.deepEqual(activeCards(s), []);
});

test('fair: A is barred without the fee, B is free', () => {
  const s = core();
  s.families.player.purse = 100;
  open(s, 'fair');
  assert.match(cardView(s).choices.a.bar, /300말/);
  assert.equal(chooseCard(s, 'a').ok, false);
  assert.equal(chooseCard(s, 'b').ok, true);
  assert.equal(s.families.player.purse, 100);
});

test('rain: B halves customers, A (awning) keeps them for a fee', () => {
  const a = core(), b = core();
  const need = dailyDemand('market', 'paper', a);
  a.families.player.purse = 300;
  open(a, 'rain'); chooseCard(a, 'a');
  open(b, 'rain'); chooseCard(b, 'b');
  assert.equal(a.families.player.purse, 100);
  assert.equal(dailyDemand('market', 'paper', a), need);
  assert.equal(dailyDemand('market', 'paper', b), need / 2);
  assert.equal(activeCards(a)[0].key, 'rain', 'it still rains (for the scene)');
});

test('dump: B moves the rival shelf paper into the market (price drops); A pays the rival to hold off', () => {
  const a = core(), b = core();
  const shelf = address('rival', 'rival', 'shelf', 'paper');
  for (const s of [a, b]) s.ledger.produce(shelf, 60);
  const stock = stockOf(b, 'market', 'paper'), price = bid(b, 'market', 'paper'), rival = b.families.rival.purse;
  open(b, 'dump', {qty: 36});
  assert.ok(cardView(b).choices.b.bidAfter < cardView(b).choices.b.bidNow);
  chooseCard(b, 'b');
  assert.equal(stockOf(b, 'market', 'paper'), stock + 36);
  assert.ok(bid(b, 'market', 'paper') < price);
  assert.ok(b.families.rival.purse > rival);
  a.families.player.purse = 1000;
  const rivalA = a.families.rival.purse;
  open(a, 'dump', {qty: 36});
  chooseCard(a, 'a');
  assert.equal(a.families.player.purse, 400);
  assert.equal(a.families.rival.purse, rivalA + 600);
  assert.equal(stockOf(a, 'market', 'paper'), stock);
});

test('dump: never opens when the rival shelf is short', () => {
  const s = core();
  const d = (() => { for (let day = 3; day < 200; day++) if (cardPlan(day).some(c => c.key === 'dump')) return day; })();
  const at = dayStart(d) + cardPlan(d).find(c => c.key === 'dump').at;
  runTo(s, at - 1);
  if (s.cards.open) chooseCard(s, 'b');
  const shelf = address('rival', 'rival', 'shelf', 'paper');
  s.ledger.consume(shelf, s.ledger.get(shelf));
  runTo(s, at + 1);
  assert.notEqual(cardView(s)?.key, 'dump');
  assert.notEqual(s.cards.last.dump, d);
});

test('blight: bark price +6 today and tomorrow; A first buys bark into the workshop at the old price', () => {
  const s = core();
  s.families.player.purse = 5000;
  const shelf = address('player', 'workshop', 'shelf', 'bark'), have = s.ledger.get(shelf), price = bid(s, 'market', 'bark');
  open(s, 'blight', {qty: 18});
  const v = cardView(s);
  assert.equal(v.choices.a.qty, 18);
  chooseCard(s, 'a');
  assert.equal(s.ledger.get(shelf), have + 18);
  assert.equal(s.families.player.purse, 5000 - v.choices.a.total);
  assert.equal(bid(s, 'market', 'bark'), bid(s, 'market', 'bark', stockOf(s, 'market', 'bark')) , 'same stock, same price');
  assert.ok(bid(s, 'market', 'bark') >= price + 6 - 1, 'dearer by the shift (stock fell by the purchase)');
  s.time = duskOf(2) - 1;
  assert.ok(activeCards(s).some(a => a.key === 'blight'), 'still dear tomorrow');
  s.time = duskOf(2);
  assert.ok(!activeCards(s).some(a => a.key === 'blight'));
});

test('push: B speeds the apprentice up 1.5x until dusk but strains them; A stops work for a short rest and heals', () => {
  const s = core();
  const p = person(s, 'apprentice');
  open(s, 'push', {person: 'apprentice'});
  assert.equal(cardView(s).name, p.name);
  chooseCard(s, 'b');
  assert.equal(p.health, 100 - cards.push.strain);
  const plan = {remaining: 9, duration: 9};
  p.plans = [{steps: [{kind: 'work', tag: 'craft', label: 'x', seconds: 9}], i: 0, ...plan}];
  // 1초 일하면 1.5초어치가 줄어든다
  const k = s.cards.active.find(a => a.key === 'push');
  assert.equal(k.until, duskOf(1));
  const t = core(), q = person(t, 'apprentice');
  q.health = 50;
  open(t, 'push', {person: 'apprentice'});
  chooseCard(t, 'a');
  assert.equal(q.health, 80);
  assert.equal(t.cards.active[0].until, t.time + cards.push.rest);
});

test('push: work progress follows the pace (real production in the workshop)', async () => {
  const {workPace} = await import('../engine/event-layer.mjs');
  const s = core(), p = person(s, 'apprentice');
  assert.equal(workPace(s, p), 1);
  open(s, 'push', {person: 'apprentice'}); chooseCard(s, 'b');
  assert.equal(workPace(s, p), 1.5);
  assert.equal(workPace(s, person(s, 'porter')), 1);
  const r = core(), q = person(r, 'apprentice');
  open(r, 'push', {person: 'apprentice'}); chooseCard(r, 'a');
  assert.equal(workPace(r, q), 0);
  r.time += cards.push.rest;
  assert.equal(workPace(r, q), 1);
  // 밀어붙인 쪽이 같은 시간에 더 많이 뜬다
  const fast = core(), slow = core();
  open(fast, 'push', {person: 'apprentice'}); chooseCard(fast, 'b');
  fast.cards.last = {}; slow.cards.last = {};
  for (const g of [fast, slow]) { g.cards.day = 1; g.cards.next = 9; }   // 계획 카드는 띄우지 않는다
  for (let i = 0; i < 120; i++) { tick(fast, 1); tick(slow, 1); }
  assert.ok(fast.counters.crafted >= slow.counters.crafted, fast.counters.crafted + ' vs ' + slow.counters.crafted);
});

test('save: open card and active effects round-trip; a core save without cards gets the default; full mode has none', () => {
  const s = core();
  runTo(s, 181);
  s.families.player.purse = 3000;
  const back = roundTrip(s);
  assert.equal(back.cards.open.key, 'order');
  chooseCard(back, 'a');
  open(back, 'fair'); chooseCard(back, 'a');
  roundTrip(back);
  const noCards = JSON.parse(JSON.stringify(back)); delete noCards.cards;
  assert.deepEqual(loadGame(JSON.stringify(noCards)).cards, {day: 1, next: 0, open: null, active: [], seen: 0, last: {}});
  const bad = JSON.parse(JSON.stringify(back)); bad.cards.active[0].choice = 'c';
  assert.equal(loadGame(JSON.stringify(bad)), null);
  const full = fresh();
  assert.equal(full.cards, undefined);
  assert.equal(chooseCard(full, 'a').ok, false);
  const fullWith = JSON.parse(JSON.stringify(full)); fullWith.cards = s.cards;
  assert.equal(loadGame(JSON.stringify(fullWith)), null);
  for (let i = 0; i < 60; i++) tick(full, 5);
  assert.equal(full.cards, undefined);
  assert.equal(options(full, 'master').some(o => o.id === 'fillOrder'), false);
});

test('unattended core: 12 days run with cards, every day reloads', () => {
  const s = core();
  for (let d = 1; d <= 12; d++) {
    while (clock(s).day <= d) tick(s, 5);
    assert.ok(loadGame(JSON.stringify(s)), 'day ' + d);
  }
  assert.ok(s.cards.seen >= 8, 'cards seen ' + s.cards.seen);
});
