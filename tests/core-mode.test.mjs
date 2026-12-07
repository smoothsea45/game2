// 핵심 모드(C-1): s.mode 'core'의 숨김 목록, 노화 없음, AI 제한, 가주 일꾼, 저장·불러오기, 모드별 저장 칸.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, loadGame, tick, command, options, marketView, hiddenPlaces, hiddenMarket, modeOf, isCore, held, spots, personView, staffOf, price} from '../simulation.mjs';
import {coreActions} from '../engine/mode.mjs';
import {vacancies} from '../engine/payroll.mjs';
import {ageOf} from '../engine/kin.mjs';
import {openFamilyStore, coreSlot, familySlot, slotOf} from '../persistence.mjs';

const DAY = 360;
const roundTrip = s => { const text = JSON.stringify(s), back = loadGame(text); assert.ok(back, 'save accepted'); assert.equal(JSON.stringify(back), text); return back; };
const run = (s, days) => { for (let i = 0; i < days * DAY; i += 5) tick(s, 5); };

test('mode: fresh is full by default (no mode field), core is explicit, unknown mode is refused', () => {
  const full = fresh(), core = fresh(undefined, 'core');
  assert.equal(modeOf(full), 'full');
  assert.equal(isCore(full), false);
  assert.equal(Object.hasOwn(full, 'mode'), false, 'full saves keep the v14 shape');
  assert.equal(core.mode, 'core');
  assert.equal(isCore(core), true);
  assert.equal(core.version, 14);
  assert.throws(() => fresh(undefined, 'easy'), /Unknown mode/);
});

test('hidden list: the Yangju place, plot, other-industry buildings and offices are hidden in core only', () => {
  const core = fresh(undefined, 'core'), full = fresh();
  assert.deepEqual(hiddenPlaces(core).sort(), ['herbShop', 'plot', 'tavern', 'yangju', 'yangjuGwana']);   // E-7: weaver·gwana 자리는 core 빈터
  assert.deepEqual(hiddenPlaces(full), []);
  assert.equal(hiddenMarket(core, 'yangju'), true);
  assert.equal(hiddenMarket(core, 'market'), false);
  assert.equal(hiddenMarket(full, 'yangju'), false);
});

test('market view in core lists only the paper-shop goods; full still lists everything', () => {
  const core = fresh(undefined, 'core'), full = fresh();
  // E-1: 지물 연쇄(닥·쌀 → 한지·쌀풀 → 장지). E-5: 장지는 공방 2단, 능화지는 3단까지 시장에서 숨김.
  // E-2: 시전에 한 번이라도 나온 물건(새벽 수레의 꿀·참깨·숯)도 보인다. 아직 안 나온 쌀풀은 absent.
  assert.deepEqual(marketView(core, 'market').rows.map(r => r.item), ['bark', 'rice', 'honey', 'sesame', 'charcoal', 'paper', 'ricePaste'], 'thick paper waits for workshop level 2 (E-5)');
  assert.deepEqual(marketView(core, 'market').rows.filter(r => r.absent).map(r => r.item), ['ricePaste']);
  core.buildings.workshop.level = 2;
  assert.deepEqual(marketView(core, 'market').rows.map(r => r.item), ['bark', 'rice', 'honey', 'sesame', 'charcoal', 'paper', 'ricePaste', 'thickPaper']);
  core.buildings.workshop.level = 3;
  assert.deepEqual(marketView(core, 'market').rows.map(r => r.item), ['bark', 'rice', 'honey', 'sesame', 'charcoal', 'paper', 'ricePaste', 'patternPaper', 'thickPaper']);
  assert.ok(marketView(full, 'market').rows.length > 10);
});

test('core: options of every family person stay inside the core action list, and hidden systems refuse', () => {
  const s = fresh(undefined, 'core');
  run(s, 3);
  for (const id of ['master', 'apprentice', 'porter']) {
    for (const o of options(s, id)) assert.ok(coreActions.includes(o.id), id + ' ' + o.id);
  }
  const ids = options(s, 'master').map(o => o.id);
  for (const gone of ['buyCart', 'buyBuilding', 'sellBuilding', 'apply', 'napsok', 'wedding', 'court', 'slander', 'hireGuard', 'lendGuards', 'startOpportunity', 'claimPlot', 'seekChild', 'educate'])
    assert.ok(!ids.includes(gone), gone);
  for (const cmd of ['buyBuilding', 'apply', 'napsok', 'startOpportunity', 'buyCart']) assert.equal(command(s, 'master', cmd).ok, false, cmd);
  for (const o of options(s, 'master')) if (o.target?.item !== undefined) assert.ok(['bark', 'rice', 'paper', 'ricePaste', 'thickPaper', ...s.npc.seen].includes(o.target.item), o.target.item);
  // 같은 상태에서 full은 그대로 열려 있다
  const full = fresh();
  assert.ok(options(full, 'master').some(o => o.id === 'buyCart' || o.id === 'napsok' || o.id === 'startOpportunity' || o.id === 'claimPlot' || o.id === 'buyBuilding'));
});

test('core: no aging and no year change, the family does not grow old or die over 40 days', () => {
  const s = fresh(undefined, 'core');
  const age = ageOf(s, s.people[0]);
  run(s, 40);
  assert.equal(s.year, 1600);
  assert.equal(ageOf(s, s.people[0]), age);
  assert.ok(s.people.find(p => p.id === 'master'));
  assert.ok(!s.log.some(l => l.text.includes('기력이 쇠했다') || l.text.includes('이었다')));
  const full = fresh();
  run(full, 3);
  assert.ok(full.year > 1600, 'the full game still ages');
});

test('core: events, guide, offices, courts, routes and rumors stay idle', () => {
  const s = fresh(undefined, 'core');
  run(s, 30);
  assert.deepEqual(s.incidents, {active: [], last: 0, history: [], fire: null});
  assert.equal(s.guide.chapter, 0);
  assert.deepEqual(s.cases, []);
  assert.deepEqual(s.routes, {});
  assert.deepEqual(s.rumors, []);
  assert.equal(s.counters.incidents, 0);
  assert.equal(s.counters.appointments, 0);
  assert.equal(s.events.yangjuAppointment.startedAt, null, 'the plot appointment never starts');
  assert.ok(Object.values(s.edicts).length === 0);
});

test('core AI: only the rival paper shop trades; the other families do nothing and no AI goal is ever set', () => {
  const s = fresh(undefined, 'core');
  const purse = {choe: s.families.choe.purse, han: s.families.han.purse};
  let goals = 0;
  for (let i = 0; i < 30 * DAY; i += 5) {
    tick(s, 5);
    for (const f of ['rival', 'choe', 'han']) if (s.families[f].goal) goals++;
  }
  assert.equal(goals, 0, 'no goals');
  assert.deepEqual({choe: s.families.choe.purse, han: s.families.han.purse}, purse);
  for (const p of s.people.filter(q => ['choe', 'han'].includes(q.family))) assert.equal(p.plans.length, 0, p.id);
  assert.equal(s.mandates.tavern.enabled, false);
  assert.equal(s.mandates.herbShop.enabled, false);
  assert.equal(s.mandates.rival.enabled, true, 'the rival paper shop is open');
  assert.ok(s.mandates.rival.income > 0, 'and it sells');
  assert.equal(s.families.rival.rank, 1, 'no rank change');
  assert.equal(s.families.rival.fame, 0);
});

test('head works: assigning the head to the workshop adds a worker without taking the apprentice seat', () => {
  const s = fresh(undefined, 'core');
  const seats = vacancies(s, 'workshop');
  assert.deepEqual(seats, [], 'both seats are taken');
  const targets = options(s, 'master').filter(o => o.id === 'assignJob').map(o => o.target);
  assert.deepEqual(targets, [{place: 'workshop', as: 'crafter'}], 'one seat: the head works the shop');
  assert.ok(command(s, 'master', 'assignJob', {place: 'workshop', as: 'crafter'}).ok);
  const master = s.people.find(p => p.id === 'master');
  assert.equal(master.role, '가주', 'the title stays');
  assert.deepEqual(master.job, {place: 'workshop', as: 'crafter'});
  assert.deepEqual(vacancies(s, 'workshop'), [], 'the head takes no seat');
  assert.equal(s.people.find(p => p.id === 'apprentice').job.as, 'crafter');
  assert.ok(staffOf(s, 'workshop').some(p => p.id === 'master'));
  // 뜨기
  s.ledger.produce('player:workshop:shelf:bark', 4);
  const before = held(s, spots.shopPaper);
  assert.ok(options(s, 'master').find(o => o.id === 'produce').enabled);
  assert.ok(command(s, 'master', 'produce').ok);
  for (let i = 0; i < 60; i++) tick(s, 1);
  assert.ok(held(s, spots.shopPaper) >= before + 4, 'the head made paper');
  roundTrip(s);
  // 물러나기
  assert.ok(options(s, 'master').some(o => o.id === 'releaseJob'));
  assert.ok(command(s, 'master', 'releaseJob').ok);
  assert.equal(master.job, undefined);
  assert.equal(command(s, 'master', 'releaseJob').ok, false);
});

test('head works the shop: 운송 shows up next to 뜨기 and the head can carry paper to the stall', () => {
  const s = fresh(undefined, 'core');
  assert.ok(command(s, 'master', 'assignJob', {place: 'workshop', as: 'crafter'}).ok);
  assert.ok(options(s, 'master').some(o => o.id === 'produce') && options(s, 'master').some(o => o.id === 'sellRun'));
  assert.ok(!options(s, 'master').some(o => o.id === 'haul'), 'core replaces 운송 with errands');
  s.ledger.produce('player:workshop:shelf:paper', 4);
  const run = options(s, 'master').find(o => o.id === 'sellRun');
  assert.ok(run?.enabled, 'sellRun is offered to the head');
  assert.ok(command(s, 'master', 'sellRun').ok);
  for (let i = 0; i < 90; i++) tick(s, 1);
  assert.equal(held(s, spots.shopPaper), 0, 'paper left the shelf');
  assert.ok(s.counters.sold > 0, 'and was sold at the market');
});

test('full mode: the head is never offered a job (regression)', () => {
  const s = fresh();
  assert.equal(options(s, 'master').some(o => o.id === 'assignJob' || o.id === 'releaseJob'), false);
  assert.equal(command(s, 'master', 'assignJob', {place: 'workshop', as: 'crafter'}).ok, false);
});

test('save: core round-trips, keeps the mode, and a mode-less v14 document loads as full', () => {
  const s = fresh(undefined, 'core');
  run(s, 2);
  const back = roundTrip(s);
  assert.equal(back.mode, 'core');
  const full = fresh();
  run(full, 1);
  const raw = JSON.parse(JSON.stringify(full));
  assert.equal(Object.hasOwn(raw, 'mode'), false);
  const old = loadGame(JSON.stringify(raw));
  assert.ok(old);
  assert.equal(modeOf(old), 'full');
  raw.mode = 'full';
  assert.equal(modeOf(loadGame(JSON.stringify(raw))), 'full');
  raw.mode = 'hard';
  assert.equal(loadGame(JSON.stringify(raw)), null, 'unknown mode is refused');
});

test('save: a core game keeps working after load (the loaded copy still skips aging)', () => {
  const s = fresh(undefined, 'core');
  run(s, 2);
  const back = roundTrip(s);
  run(back, 5);
  assert.equal(back.year, 1600);
  assert.equal(back.mode, 'core');
});

test('store: core and full use separate save slots', async () => {
  const records = new Map();
  const storage = {getItem: k => records.get(k) ?? null, setItem: (k, v) => records.set(k, v)};
  let queue = Promise.resolve();
  const serialize = work => { queue = queue.then(work, work); return queue; };
  assert.equal(slotOf('core'), coreSlot);
  assert.equal(slotOf('full'), familySlot);
  assert.notEqual(coreSlot, familySlot);
  const core = openFamilyStore(() => storage, serialize, 'core');
  assert.equal(core.loaded.game.mode, 'core', 'a new core store starts a core game');
  assert.equal(await core.save(core.loaded.game, null, null), 'saved');
  assert.ok(records.has(coreSlot));
  assert.equal(records.has(familySlot), false, 'the full slot is untouched');
  const full = openFamilyStore(() => storage, serialize);
  assert.equal(modeOf(full.loaded.game), 'full', 'the full slot does not read the core record');
  assert.equal(await full.save(full.loaded.game, null, null), 'saved');
  assert.equal(modeOf(openFamilyStore(() => storage, serialize, 'core').loaded.game), 'core');
  assert.equal(modeOf(openFamilyStore(() => storage, serialize, 'full').loaded.game), 'full');
});

test('store: isNew tells a brand-new core game (origin screen) from a saved one (continue)', async () => {
  const records = new Map();
  const storage = {getItem: k => records.get(k) ?? null, setItem: (k, v) => records.set(k, v)};
  let queue = Promise.resolve();
  const serialize = work => { queue = queue.then(work, work); return queue; };
  const first = openFamilyStore(() => storage, serialize, 'core');
  assert.equal(first.isNew, true);
  const game = fresh(undefined, 'core', {origin: 'cake', head: {name: '순덕네', sex: 'f'}});
  assert.equal(await first.save(game, null, null), 'saved');
  const again = openFamilyStore(() => storage, serialize, 'core');
  assert.equal(again.isNew, false);
  assert.equal(again.loaded.game.origin, 'cake');
  assert.equal(openFamilyStore(() => storage, serialize, 'full').isNew, true, 'the full slot is separate');
});

test('core: the paper price is a live market number (the player can still read and sell it)', () => {
  const s = fresh(undefined, 'core');
  assert.ok(price(s) >= 3);
  const view = personView(s, 'master');
  assert.equal(view.mode, 'idle');
});

test('core unattended 20 days: no errors in the ledger or purses', async () => {
  const {runUnattended} = await import('../bench/unattended.mjs');
  const r = runUnattended(20, 'core');
  assert.deepEqual(r.errors, []);
});
