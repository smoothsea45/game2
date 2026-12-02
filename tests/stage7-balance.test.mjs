// 7-3 균형: 경제 쪽(AI 증축·두 번째 수레·매각·장물·화재 상한·사건 반응). 관직·송사 쪽은 stage7-balance-court.test.mjs.
import assert from 'node:assert/strict';
import {describe, test} from 'node:test';
import {clock, command, fresh, loadGame, options, tick} from '../simulation.mjs';
import {setAiTrace} from '../engine/ai.mjs';
import {address, conservationErrors} from '../engine/ledger.mjs';
import {burn} from '../engine/events.mjs';
import {buyLot} from '../engine/market.mjs';
import {recordCase} from '../engine/crime.mjs';
import {scoreParts} from '../engine/court.mjs';
import {changeRoute} from '../engine/trade.mjs';
import {finishWorks, startWorks} from '../engine/buildings.mjs';
import {hire} from '../engine/payroll.mjs';
import {headOf, carryAddress} from '../engine/steps.mjs';
import {salePrice, saleValue} from '../engine/sale.mjs';
import {events} from '../data/events.mjs';
import {evidence} from '../data/law.mjs';
import {labor} from '../data/labor.mjs';
import {running} from './support/operating.mjs';

const DAY_AT = day => 255 + 360 * (day - 2);          // 그 날이 시작되는 시각(초)
const run = (s, seconds, stop) => { const end = s.time + seconds; while (s.time < end - 1e-9) { tick(s, 1); if (stop?.(s)) return true; } return false; };
const toTime = (s, time) => run(s, time - s.time);
const traced = (fn) => { const log = []; setAiTrace(e => log.push(e)); try { fn(); } finally { setAiTrace(null); } return log; };
const texts = (log, family) => log.filter(e => !family || e.family === family).map(e => e.text);
// 3일째 아침(615)을 지나 날이 바뀌기 직전(날 n의 시작 5초 전)까지 돈다.
const before = (s, day) => toTime(s, DAY_AT(day) - 5);
const emptyProduct = (s, family, id) => {
  for (const e of s.ledger.entries({owner: family})) if (e.place === id || (e.role === 'stall' && e.place === 'market')) s.ledger.consume(e.key, e.quantity);
};

describe('7-3 경제', () => {
  test('AI expansion: purse >= cost + 80 and the product runs dry -> head goes there and commissions; one works at a time; a carpenter is hired and let go after', () => {
    const s = fresh();
    before(s, 4);
    emptyProduct(s, 'rival', 'rival');
    s.families.rival.purse = 40 + labor.ai.expandSpare + 30;
    s.families.rival.goal = null;
    const log = traced(() => run(s, 200, t => t.buildings.rival.works !== null));
    assert.ok(texts(log, 'rival').some(x => x.startsWith('증축 goal: 경쟁 지물전 40말')), texts(log, 'rival').join(' / '));
    assert.ok(s.buildings.rival.works, 'works started');
    assert.deepEqual(s.buildings.rival.works.to, {type: 'paperShop', level: 2});
    assert.ok(texts(log, 'rival').includes('증축 시작: 경쟁 지물전'));
    // 공사 중에는 더 증축하지 않는다. 다음 날 목수를 하나 고용한다.
    const more = traced(() => run(s, 700, t => t.buildings.rival.level === 2));
    assert.ok(texts(more, 'rival').some(x => x.startsWith('고용 goal: 경쟁 지물전 목수')), texts(more, 'rival').join(' / '));
    assert.equal(more.filter(e => e.family === 'rival' && e.text.startsWith('증축 goal')).length, 0, 'no second expansion while works');
    assert.equal(s.buildings.rival.level, 2);
    assert.equal(s.buildings.rival.works, null);
    // 공사가 끝난 목수는 다음 판단 때 내보낸다
    const after = traced(() => run(s, 800, t => !t.people.some(p => p.job?.as === 'builder')));
    assert.equal(s.people.some(p => p.job?.as === 'builder'), false, texts(after, 'rival').join(' / '));
    assert.ok(texts(after, 'rival').some(x => x.includes('해고(공사 끝)')));
  });

  test('AI expansion waits for the wallet (cost + 80) and for a dry shelf', () => {
    const s = fresh();
    before(s, 4);
    emptyProduct(s, 'rival', 'rival');
    s.families.rival.purse = 40 + labor.ai.expandSpare - 1;
    const poor = traced(() => run(s, 120));
    assert.equal(texts(poor, 'rival').some(x => x.startsWith('증축 goal')), false, 'wallet one short');
    assert.equal(s.buildings.rival.works, null);
    // 선반이 넉넉하면(생산 한 번분량 4 초과) 안 한다
    const t = fresh();
    before(t, 4);
    t.families.rival.purse = 400;
    t.ledger.produce(address('rival', 'rival', 'shelf', 'paper'), 9);
    const full = traced(() => run(t, 20));
    assert.equal(texts(full, 'rival').some(x => x.startsWith('증축 goal')), false, 'shelf holds more than one batch');
  });

  test('second cart: a first cart earning >= 20 a day gets a second handcart and driver; a poorer one does not', () => {
    const make = gain => {
      const s = fresh();
      s.families.rival.purse = 200;
      tick(s, 1);
      assert.ok(hire(s, headOf(s, 'rival')).ok);
      const [id] = Object.entries(s.routes).find(([, r]) => r.family === 'rival');
      assert.ok(changeRoute(s, id, 'driver', {person: 'hire-' + (s.counters.hired - 1)}, 'rival').ok);
      before(s, 4);
      const r = s.routes[id];
      r.mark = r.income - r.forgone - r.wages - r.spent - gain;   // 다음 날 판단이 gain = 이익 - mark 로 센다
      r.gain = 0;
      return {s, id};
    };
    const {s, id} = make(30);
    const log = traced(() => run(s, 400, t => Object.values(t.routes).filter(r => r.family === 'rival' && r.driver !== null).length === 2));
    const mine = Object.values(s.routes).filter(r => r.family === 'rival');
    assert.equal(mine.length, 2, 'a handcart was bought');
    assert.equal(mine.filter(r => r.driver !== null).length, 2, texts(log, 'rival').join(' / '));
    assert.ok(texts(log, 'rival').some(x => x.startsWith('두 번째 수레: 손수레 들임')), texts(log, 'rival').join(' / '));
    assert.equal(s.routes[id].gain >= labor.ai.secondCartGain, true);
    // 4일째 첫 판단의 gain이 19인 경우만 본다. 7-6에서 양주 한지 수요가 늘어 노선이 실제로 하루 20 넘게 벌 수 있으니 5일째 판단(365초 뒤) 전에 멈춘다.
    const poor = make(labor.ai.secondCartGain - 1);
    traced(() => run(poor.s, 300));
    assert.equal(Object.values(poor.s.routes).filter(r => r.family === 'rival').length, 1, 'gain 19 buys nothing');
  });

  test('sale value and price: max(invested, listing, build cost); the seller gets half; players cannot sell home, works, or others\' buildings', () => {
    const {s, id} = running('weaver');
    assert.equal(saleValue(s, id), 70);
    s.buildings[id].invested = 100;
    assert.equal(salePrice(s, id), 50);
    s.buildings[id].invested = 0;
    assert.equal(salePrice(s, id), 35, 'the listing price 70 wins over the 70-less build cost');
    assert.equal(command(s, 'master', 'sellBuilding', {place: 'home'}).ok, false, 'home has no operation');
    assert.equal(command(s, 'master', 'sellBuilding', {place: 'rival'}).ok, false, 'not ours');
    startWorks(s, id, {type: s.buildings[id].type, level: 2}, 50);
    assert.equal(command(s, 'master', 'sellBuilding', {place: id}).ok, false, 'works under way');
  });

  test('selling clears staff, pays what is owed, refunds the mandate and the routes, moves stock home, keeps totals, reopens the plot, and survives a save', () => {
    const {s, id} = running('weaver');
    tick(s, 1);
    const cart = Object.entries(s.routes).find(([, r]) => r.base === id)[0];
    s.families.player.purse = 60;
    assert.ok(changeRoute(s, cart, 'fund', {amount: 7}, 'player').ok);
    const staff = s.people.filter(p => p.job?.place === id), kinStaff = s.people.find(p => p.id === 'apprentice');
    assert.ok(staff.length >= 2);
    s.people.find(p => p.job?.place === id).owed = 3;
    s.ledger.produce(address('player', id, 'shelf', 'cloth'), 5);
    s.ledger.produce(address('player', id, 'counter', 'cloth'), 2);
    s.ledger.produce(address('player', 'market', 'pickup', 'cotton', id), 4);
    const budget = s.mandates[id].budget, purse = s.families.player.purse, price = salePrice(s, id), totals = s.ledger.totals();
    const r = command(s, 'master', 'sellBuilding', {place: id});
    assert.ok(r.ok, r.message);
    assert.equal(s.families.player.purse, purse + budget + 7 + price - 3, 'half the value + mandate + route budgets - owed wages');
    assert.equal(s.people.some(p => p.job?.place === id), false);
    assert.ok(kinStaff, 'kin stay');
    assert.deepEqual(s.properties[id], {owner: null, acquiredAt: null, rentDays: 0, asking: 70, seller: 'player'});
    assert.equal(s.routes[cart], undefined, 'the cart of that building is gone');
    assert.deepEqual(s.mandates[id], {enabled: false, manualPause: false, budget: 0, refill: true, sales: 0, spent: 0, income: 0, wages: 0, lastSale: null});
    assert.deepEqual(conservationErrors(totals, s.ledger), []);
    assert.equal(s.ledger.entries({owner: 'player'}).some(e => e.place === id || e.tag === id), false);
    assert.ok(s.ledger.get(address('player', 'home', 'shelf', 'cloth')) >= 7);
    assert.equal(s.ledger.get(address('player', 'home', 'shelf', 'cotton')) >= 4, true);
    assert.equal(options(s, 'master').some(o => o.id === 'sellBuilding' && o.target.place === id), false, 'no longer ours');
    const back = loadGame(JSON.stringify(s));
    assert.ok(back, 'the sold plot loads');
    assert.equal(JSON.stringify(back), JSON.stringify(s));
    tick(s, 30);
    assert.ok(loadGame(JSON.stringify(s)));
  });

  test('AI sells a building after 3 days of losses, never the last operating building, and does not buy it back', () => {
    const s = fresh();
    before(s, 3);
    const rival = headOf(s, 'rival');
    s.properties.weaver = {owner: 'rival', acquiredAt: 0, rentDays: 0, asking: null};
    s.families.rival.rank = 2;
    s.families.rival.purse = 100;
    const m = s.mandates.weaver;
    const log = traced(() => {
      for (const day of [4, 5, 6]) {
        toTime(s, DAY_AT(day) - 5);
        m.spent += 500;     // 그날 재료비 > 수입(직원이 번 돈보다 훨씬 큼)
        toTime(s, DAY_AT(day) + 3);
        if (day < 6) assert.equal(s.properties.weaver.owner, 'rival', 'still owned on day ' + day);
      }
    });
    assert.equal(s.properties.weaver.owner, null, texts(log, 'rival').join(' / '));
    assert.equal(s.properties.weaver.seller, 'rival');
    assert.ok(texts(log, 'rival').some(x => x.startsWith('매각: 베 짜는 집')));
    assert.equal(rival.family, 'rival');
    // 되사지 않는다
    s.families.rival.purse = 600;
    run(s, 1500);
    assert.equal(s.properties.weaver.owner === 'rival', false);
    // 마지막 운영 건물은 판 가문이 남겨 둔다
    const t = fresh();
    before(t, 3);
    for (const day of [4, 5, 6, 7]) { toTime(t, DAY_AT(day) - 5); t.mandates.tavern.spent += 500; toTime(t, DAY_AT(day) + 3); }
    assert.equal(t.properties.tavern.owner, 'choe');
    assert.ok(t.mandates.tavern.losing >= 3);
  });

  test('a profitable day resets the losing count; the ledger fields survive a save round trip', () => {
    const s = fresh();
    before(s, 3);
    s.properties.weaver = {owner: 'rival', acquiredAt: 0, rentDays: 0, asking: null};
    const m = s.mandates.weaver;
    toTime(s, DAY_AT(4) - 5); m.spent += 500; toTime(s, DAY_AT(4) + 3);
    toTime(s, DAY_AT(5) - 5); m.spent += 500; toTime(s, DAY_AT(5) + 3);
    assert.equal(m.losing, 2);
    toTime(s, DAY_AT(6) - 5); m.income += 2000; toTime(s, DAY_AT(6) + 3);
    assert.equal(m.losing, 0);
    toTime(s, DAY_AT(7) - 5); m.spent += 500; toTime(s, DAY_AT(7) + 3);
    assert.equal(m.losing, 1);
    const back = loadGame(JSON.stringify(s));
    assert.ok(back);
    assert.equal(JSON.stringify(back), JSON.stringify(s));
    assert.equal(back.mandates.weaver.losing, 1);
    // 7-2 저장(칸이 없음)도 읽힌다
    const old = JSON.parse(JSON.stringify(s));
    for (const mm of Object.values(old.mandates)) { delete mm.mark; delete mm.losing; }
    for (const r of Object.values(old.routes)) { delete r.mark; delete r.gain; }
    assert.ok(loadGame(JSON.stringify(old)));
    const bad = JSON.parse(JSON.stringify(s)); delete bad.mandates.weaver.losing;
    assert.equal(loadGame(JSON.stringify(bad)), null, 'mark without losing is refused');
  });

  test('loot fence: the day after a robbery the head carries the loot to the case town market and sells it; the loot evidence is gone', () => {
    const s = fresh();
    toTime(s, DAY_AT(3) + 20);
    const head = headOf(s, 'rival'), victim = s.people.find(p => p.id === 'master');
    s.ledger.produce(carryAddress(head, 'thickPaper'), 3);
    const c = recordCase(s, {crime: 'rob', culprit: head, victim, victimFamily: 'player', harm: 1, loot: {item: 'thickPaper', qty: 3}});
    assert.equal(scoreParts(s, c, victim, head).loot, evidence.loot, 'while held the loot is evidence');
    toTime(s, DAY_AT(4) - 2);
    assert.equal(s.ledger.get(carryAddress(head, 'thickPaper')), 3, 'not sold on the same day');
    const log = traced(() => run(s, DAY_AT(4) + 200 - s.time, t => t.ledger.get(carryAddress(head, 'thickPaper')) === 0));
    assert.ok(texts(log, 'rival').some(x => x.startsWith('장물 판매 goal: 장지')), texts(log, 'rival').join(' / '));
    assert.ok(texts(log, 'rival').some(x => x.startsWith('장물 판매: 장지 3')));
    assert.equal(s.ledger.get(carryAddress(head, 'thickPaper')), 0);
    assert.equal(scoreParts(s, c, victim, head).loot, 0, 'no loot, no evidence');
    assert.ok(loadGame(JSON.stringify(s)));
  });

  test('a fire burns at most 8 of each item', () => {
    const cap = events.fire.effect.itemCap;
    assert.equal(cap, 8);
    const s = fresh();
    for (const e of s.ledger.entries()) if (e.role === 'shelf') s.ledger.consume(e.key, e.quantity);
    s.ledger.produce(address('rival', 'rival', 'shelf', 'paper'), 60);
    s.ledger.produce(address('rival', 'rival', 'shelf', 'bark'), 41);
    const before = s.counters.burned;
    burn(s, {rng: 7}, null);
    assert.equal(s.ledger.get(address('rival', 'rival', 'shelf', 'paper')), 52);
    assert.equal(s.ledger.get(address('rival', 'rival', 'shelf', 'bark')), 33);
    assert.equal(s.counters.burned - before, 16, 'the burned counter keeps the total');
    // 적게 쌓인 물품은 비율대로(절반, 내림)
    const t = fresh();
    for (const e of t.ledger.entries()) if (e.role === 'shelf') t.ledger.consume(e.key, e.quantity);
    t.ledger.produce(address('rival', 'rival', 'shelf', 'paper'), 9);
    burn(t, {rng: 7}, null);
    assert.equal(t.ledger.get(address('rival', 'rival', 'shelf', 'paper')), 5);
  });

  test('famine: AI buy lots halve while the rice price is above base; players, calm markets and cheap rice are untouched', () => {
    const s = fresh();
    const lot = 3;
    s.incidents.active = [{key: 'famine', town: null, from: s.time - 1, until: s.time + 720}];
    s.ledger.consume(address('market', 'yangju', 'seller', 'rice'), s.ledger.get(address('market', 'yangju', 'seller', 'rice')));
    assert.equal(buyLot(s, 'choe', 'yangju', 'rice', lot), 1, 'floor(3 / 2)');
    assert.equal(buyLot(s, 'choe', 'yangju', 'rice', 4), 2);
    assert.equal(buyLot(s, 'choe', 'yangju', 'bark', lot), lot, 'only the item with a price rise');
    assert.equal(buyLot(s, 'player', 'yangju', 'rice', lot), lot, 'not for the player');
    s.ledger.produce(address('market', 'yangju', 'seller', 'rice'), 300);
    assert.equal(buyLot(s, 'choe', 'yangju', 'rice', lot), lot, 'a deep stock brings the price back to base');
    s.incidents.active = [];
    s.ledger.consume(address('market', 'yangju', 'seller', 'rice'), 300);
    assert.equal(buyLot(s, 'choe', 'yangju', 'rice', lot), lot, 'no famine');
  });

  test('plague: the apothecary of that town switches to the medicine in demand (judged on a new day)', () => {
    const s = fresh();
    before(s, 3);
    startWorks(s, 'herbShop', {type: 'apothecary', level: 2}, 1); finishWorks(s, 'herbShop');
    startWorks(s, 'herbShop', {type: 'apothecary', level: 3}, 1); finishWorks(s, 'herbShop');
    s.buildings.herbShop.product = 'cheongsim';
    s.families.han.goal = null;
    toTime(s, DAY_AT(4) - 1);
    s.incidents.active = [{key: 'plague', town: 'hanseong', from: s.time - 1, until: s.time + 720}];
    const log = traced(() => toTime(s, DAY_AT(4) + 2));
    assert.equal(s.buildings.herbShop.product, 'rollPill', texts(log, 'han').join(' / '));
    assert.ok(texts(log, 'han').some(x => x.startsWith('역병 약 생산: 한가 약방')));
    // 다른 고을 역병이면 건드리지 않는다
    const t = fresh();
    before(t, 3);
    startWorks(t, 'herbShop', {type: 'apothecary', level: 2}, 1); finishWorks(t, 'herbShop');
        toTime(t, DAY_AT(4) - 1);
    t.incidents.active = [{key: 'plague', town: 'yangju', from: t.time - 1, until: t.time + 720}];
    toTime(t, DAY_AT(4) + 2);
    assert.equal(t.buildings.herbShop.product, 'boilHerb');
  });

  test('the player sale action is a sheet row of the head (location free), and the AI uses the same command path', () => {
    const {s, id} = running('weaver');
    const list = options(s, 'master').filter(o => o.id === 'sellBuilding');
    assert.ok(list.some(o => o.target.place === id && o.enabled));
    assert.ok(list.some(o => o.target.place === 'workshop'), 'the starting workshop can be sold too');
    assert.match(list.find(o => o.target.place === id).detail, /35/);
  });
});

// 9절 기준의 30일 축약(100일 기준은 bench/unattended.mjs 100으로 잰다). 결정적이라 수치가 바뀌면 원인을 보고 고친다.
describe('7-3 무인 30일 축약 기준', () => {
  test('no errors, three AI families in profit, no family over 60% of haengsu, slander suits <= 50%, soothe and AI expansion happen, 6-12 incidents', async () => {
    const {runUnattended} = await import('../bench/unattended.mjs');
    const r = runUnattended(30);
    assert.deepEqual(r.errors, []);
    for (const f of r.aiFamilies) assert.ok(r.worth.last[f] > r.worth['0'][f], f + ' ' + r.worth['0'][f] + ' -> ' + r.worth.last[f]);
    const seats = Object.values(r.seatFamily.haengsu), total = seats.reduce((a, n) => a + n, 0);
    for (const [who, n] of Object.entries(r.seatFamily.haengsu)) if (who !== '바깥') assert.ok(n <= 0.6 * total, who + ' ' + n + '/' + total);
    assert.ok(r.suits.all > 0 && r.suits.slander <= 0.5 * r.suits.all, JSON.stringify(r.suits));
    const sum = k => r.aiFamilies.reduce((a, f) => a + r.acts[f][k], 0);
    assert.ok(sum('soothe') >= 1, 'soothe');
    assert.ok(sum('expand') >= 1, 'AI expansion');
    assert.ok(r.incidents.total >= 6 && r.incidents.total <= 12, 'incidents ' + r.incidents.total);
  });
});
