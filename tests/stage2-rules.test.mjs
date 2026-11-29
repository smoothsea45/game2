// 2-3 규칙: 빈터 재매물(asking), 장기 체불 이탈.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {clock, command, fresh, loadGame, routeCommand, tick} from '../simulation.mjs';
import {opportunityView} from '../opportunity.mjs';
import {carryAddress} from '../engine/steps.mjs';
import {conservedTick} from './support/conserved.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, id + ' ' + cmd + ': ' + r.message); return r; };
const goTo = (s, id, place) => {
  ok(s, id, 'move', place);
  for (let t = 0; t < 400 && person(s, id).at !== place; t += 0.25) tick(s, 0.25);
  assert.equal(person(s, id).at, place);
};
// 박 가문이 빈터를 사지 못하게 곡식을 비워 둔다(사건이 매각 없이 끝나게).
const starveRival = s => { s.families.rival.purse = 0; };
function runPast(s, time, rival = true) {
  while (s.time < time) { if (rival) starveRival(s); tick(s, 0.25); }
}

// ---- 빈터 재매물 ---------------------------------------------------------------------
test('a lot that closes unsold is offered again the next morning at the lot price; the player buys it and asking clears', () => {
  const s = fresh();
  ok(s, 'master', 'startOpportunity');
  const view = opportunityView(s);
  runPast(s, view.closesAt + 1);
  assert.equal(s.events.yangjuAppointment.closed, true);
  assert.equal(s.properties.plot.owner, null);
  assert.equal(s.properties.plot.asking, null, 'not yet: re-listing waits for the next morning');
  runPast(s, 255 - 0.3);                        // 2일째 아침(255초) 직전
  assert.equal(s.properties.plot.asking, null);
  runPast(s, 255.2);
  assert.equal(clock(s).day, 2);
  assert.equal(s.properties.plot.asking, opportunityView(s).landPrice);
  assert.equal(s.properties.plot.asking, 12);
  assert.ok(loadGame(JSON.stringify(s)), 'a state with asking loads');

  const purse = s.families.player.purse;
  goTo(s, 'master', 'plot');
  const buy = ok(s, 'master', 'buyBuilding');
  assert.match(buy.message, /문서/);
  assert.equal(s.properties.plot.owner, 'player');
  assert.equal(s.properties.plot.asking, null);
  assert.equal(s.families.player.purse, purse - 12);
  assert.ok(loadGame(JSON.stringify(s)), 'and after the purchase');
  // 한 번 사면 다시 매물이 되지 않는다
  runPast(s, s.time + 400, false);
  assert.equal(s.properties.plot.asking, null);
  assert.equal(s.properties.plot.owner, 'player');
});

test('meeting branch: the client bonus stays, and the unsold lot can still be bought later (the saved state keeps loading)', () => {
  const s = fresh();
  ok(s, 'master', 'startOpportunity');
  goTo(s, 'master', 'market');
  ok(s, 'master', 'meetClient');
  runPast(s, opportunityView(s).closesAt + 1);
  assert.equal(s.events.yangjuAppointment.met, true);
  runPast(s, 256);
  assert.equal(s.properties.plot.asking, 12);
  goTo(s, 'master', 'plot');
  ok(s, 'master', 'buyBuilding');
  assert.equal(s.properties.plot.owner, 'player');
  assert.equal(s.events.yangjuAppointment.met, true);
  const back = loadGame(JSON.stringify(s));
  assert.ok(back, 'met + lot bought after the window is a legal state');
  assert.equal(JSON.stringify(back), JSON.stringify(s));
});

test('an unsold lot never goes to an AI family (no building), and a sold lot is never offered', () => {
  const s = fresh();
  ok(s, 'master', 'startOpportunity');
  runPast(s, 255.2);
  while (clock(s).day < 6) { starveRival(s); tick(s, 0.5); s.families.choe.purse = Math.max(s.families.choe.purse, 0); }
  assert.equal(s.properties.plot.owner, null);
  assert.equal(s.properties.plot.asking, 12);

  const sold = fresh();
  ok(sold, 'master', 'startOpportunity');
  goTo(sold, 'master', 'plot');
  ok(sold, 'master', 'claimPlot');
  runPast(sold, 300, false);
  assert.equal(sold.properties.plot.owner, 'player');
  assert.equal(sold.properties.plot.asking, null);
});

test('buyBuilding without a lot offer is unavailable, with the old forSale price for the weaver', () => {
  const s = fresh();
  goTo(s, 'master', 'plot');
  assert.equal(command(s, 'master', 'buyBuilding').ok, false);
  goTo(s, 'master', 'weaver');
  s.families.player.purse = 70;
  ok(s, 'master', 'buyBuilding');
  assert.equal(s.properties.weaver.owner, 'player');
  assert.equal(s.families.player.purse, 0);
});

// ---- 장기 체불 이탈 ------------------------------------------------------------------
test('a hired person owed 3 days of wages leaves: plan undone, load goes to a shelf, carter route driver cleared, total conserved', () => {
  const s = fresh();
  s.families.player.purse = 100;
  goTo(s, 'master', 'market');
  ok(s, 'master', 'buyCart');
  ok(s, 'master', 'hire');
  const carter = person(s, 'hire-0');
  const [route] = Object.keys(s.routes);
  assert.equal(routeCommand(s, route, 'driver', {person: 'hire-0'}).ok, true);
  assert.equal(carter.role, '수레꾼');
  s.ledger.produce(carryAddress(carter, 'bark'), 5);
  s.families.player.purse = 0;                    // 일급을 줄 수 없다
  const playerBark = () => s.ledger.entries({item: 'bark', owner: 'player'}).reduce((n, e) => n + e.quantity, 0);
  while (s.time < 255.5) tick(s, 0.5);            // 2일째: 첫 연체
  assert.equal(carter.owed, 3);
  while (s.time < 615.5) tick(s, 0.5);            // 3일째: 6
  assert.equal(carter.owed, 6);
  assert.ok(person(s, 'hire-0'));
  while (s.time < 974.5) tick(s, 0.25);
  const homeShelf = 'player:home:shelf:bark';
  assert.equal(s.ledger.get(homeShelf), 0);
  const before = playerBark();
  while (clock(s).day < 4) conservedTick(s);      // 4일째 새 날 일급: 밀린 품삯이 9말이 되어 떠난다
  assert.equal(person(s, 'hire-0'), undefined, 'the carter left');
  assert.equal(s.routes[route].driver, null);
  assert.equal(s.ledger.get(carryAddress({family: 'player', id: 'hire-0'}, 'bark')), 0);
  const shelves = s.ledger.entries({item: 'bark', role: 'shelf', owner: 'player'});
  assert.ok(shelves.some(e => e.quantity >= 5), JSON.stringify(shelves));
  assert.equal(s.log.some(l => /떠났다/.test(l.text)), true);
  assert.equal(playerBark(), before, 'the load moved, nothing was lost');
  assert.ok(loadGame(JSON.stringify(s)));
});

test('a person who is paid up never leaves; owed below 3 days stays', () => {
  const s = fresh();
  s.families.player.purse = 100;
  goTo(s, 'master', 'market');
  ok(s, 'master', 'hire');
  s.families.player.purse = 6;                     // 2일치만 낼 수 있다
  while (clock(s).day < 4) tick(s, 0.5);
  assert.ok(person(s, 'hire-0'));
  assert.ok(person(s, 'hire-0').owed < 9);
});

test('a carter who leaves mid-run on the road: the plan is undone and the load goes to the nearest shelf of the family', () => {
  const s = fresh();
  s.families.player.purse = 100;
  goTo(s, 'master', 'market');
  ok(s, 'master', 'buyCart');
  ok(s, 'master', 'hire');
  assert.equal(routeCommand(s, 'route-0', 'driver', {person: 'hire-0'}).ok, true);
  assert.equal(routeCommand(s, 'route-0', 'goods', {from: 'market', to: 'yangju', item: 'cotton', qty: 8, back: null}).ok, true);
  assert.equal(routeCommand(s, 'route-0', 'fund', {amount: 40}).ok, true);
  s.families.player.purse = 0;
  while (s.time < 240) tick(s, 0.25);
  // 종로 목화는 수요로 줄어 재고가 비므로, 싣기 직전에 날마다 입고 상한까지 채운다(운행 의도는 그대로)
  s.ledger.produce('market:market:seller:cotton', 16 - s.ledger.get('market:market:seller:cotton'));
  assert.equal(routeCommand(s, 'route-0', 'once', {}).ok, true);
  const carter = person(s, 'hire-0');
  carter.owed = 6;                                 // 이미 이틀 밀린 상태로 시작한 운행(밀리면 새 운행은 받지 않는다)
  while (s.time < 254.5) tick(s, 0.25);
  assert.equal(carter.plans.length, 1);
  assert.ok(s.ledger.entries({item: 'cotton', owner: 'player', role: 'hire-0'}).length === 1, 'carrying cotton on the road');
  const carried = s.ledger.entries({item: 'cotton', role: 'hire-0'})[0].quantity;
  const playerBark = () => s.ledger.entries({item: 'cotton', owner: 'player'}).reduce((n, e) => n + e.quantity, 0);
  const before = playerBark();
  while (clock(s).day < 2) conservedTick(s);
  assert.equal(person(s, 'hire-0'), undefined);
  assert.equal(s.routes['route-0'].driver, null);
  assert.equal(playerBark(), before);
  const shelves = s.ledger.entries({item: 'cotton', owner: 'player', role: 'shelf'});
  assert.ok(shelves.some(e => e.quantity >= carried), JSON.stringify(shelves));
  assert.ok(loadGame(JSON.stringify(s)));
});
