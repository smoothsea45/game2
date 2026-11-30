// 2-3 경쟁 AI 1차: 플레이어 무행동 8일 동안 박·최 두 가문이 스스로 경영 판단을 하고 순자산이 는다.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {clock, command, headOf, fresh, loadGame, options, tick} from '../simulation.mjs';
import {netWorth, setAiTrace} from '../engine/ai.mjs';
import {vehicles} from '../data/vehicles.mjs';
import {conservedTick} from './support/conserved.mjs';

const JUDGE_FROM = 615;
const DAYS = 8;
const person = (s, id) => s.people.find(p => p.id === id);

// 8일 무인 실행을 한 번 돌려 기록을 모은다(다른 시험이 읽기만 한다).
let cached = null;
function run() {
  if (cached) return cached;
  const s = fresh();
  const decisions = [], goalsSeen = [], worth = {}, early = {};
  setAiTrace(e => decisions.push(e));
  const families = ['rival', 'choe'];
  const mark = key => { worth[key] = Object.fromEntries(families.map(f => [f, netWorth(s, f)])); };
  mark('start');
  const pending = {};      // 가문별 지금 걷고 있는 goal 관찰
  let lastDay = 1;
  try {
    while (clock(s).day <= DAYS) {
      tick(s, 0.5);
      if (s.time < JUDGE_FROM) {
        early.choePurse ??= []; early.choePurse.push(s.families.choe.purse);
        early.choeEnabled ??= []; early.choeEnabled.push(s.mandates.tavern.enabled);
        early.choeBudget ??= []; early.choeBudget.push(s.mandates.tavern.budget);
      }
      for (const f of families) {
        const goal = s.families[f].goal, head = headOf(s, f);
        if (goal && !pending[f]) pending[f] = {goal: structuredClone(goal), from: head.at, since: s.time, walked: false, wallet: s.families[f].purse};
        if (goal && pending[f] && head.plans[0]?.action === 'move') pending[f].walked = true;
        if (!goal && pending[f]) {
          goalsSeen.push({family: f, ...pending[f], doneAt: s.time, headAt: head.at, wallet: s.families[f].purse});
          pending[f] = null;
        }
      }
      if (clock(s).day !== lastDay) {
        lastDay = clock(s).day;
        if (lastDay === 2) mark('day1');
        if (lastDay === DAYS + 1) mark('last');
      }
    }
  } finally { setAiTrace(null); }
  cached = {s, decisions, goalsSeen, worth, early};
  return cached;
}

test('both AI families end 8 unattended days with more net worth than after day 1', () => {
  const {worth} = run();
  for (const f of ['rival', 'choe']) {
    assert.ok(worth.last[f] > worth.day1[f], f + ' ' + JSON.stringify(worth));
    assert.ok(worth.last[f] > worth.start[f], f);
  }
});

test('the whole run is sound: no negative wallet, no off-ratio stock, ledger rows are positive whole numbers', () => {
  const {s} = run();
  for (const [id, family] of Object.entries(s.families)) assert.ok(Number.isSafeInteger(family.purse) && family.purse >= 0, id);
  for (const n of s.ledger.rows.values()) assert.ok(Number.isSafeInteger(n) && n > 0);
  assert.ok(loadGame(JSON.stringify(s)), 'the end state saves and loads');
});

test('the AI head cannot be driven through the public command or options', () => {
  const s = fresh();
  for (const id of ['rival', 'choe']) {
    assert.equal(command(s, id, 'move', 'market').ok, false);
    assert.equal(command(s, id, 'hire').ok, false);
    assert.deepEqual(options(s, id), []);
  }
  assert.equal(command(s, 'choeCrafter', 'produce').ok, false);
});

test('Choe family is dormant before 615 s (aiFrom); no judgement of either family happens before 615 s', () => {
  const {decisions, early} = run();
  assert.ok(early.choePurse.length > 1000);
  assert.ok(early.choePurse.every(n => n === 30), 'choe wallet untouched');
  assert.ok(early.choeEnabled.every(v => v === false) && early.choeBudget.every(n => n === 0));
  assert.ok(decisions.length > 0);
  assert.ok(decisions.every(d => d.time >= JUDGE_FROM), JSON.stringify(decisions.filter(d => d.time < JUDGE_FROM)));
});

test('each family makes at most one judgement per day, at the first tick of the day', () => {
  const {decisions} = run();
  const judged = decisions.filter(d => d.rule > 0);
  const seen = new Set();
  for (const d of judged) {
    const key = d.family + ':' + d.day;
    assert.ok(!seen.has(key), 'two judgements ' + key);
    seen.add(key);
    // 새 날 첫 tick: 날 시작(255 + 360k초) 직후
    const offset = (d.time - 255) % 360;
    assert.ok(offset >= 0 && offset < 0.1, key + ' at ' + d.time);
  }
  assert.ok(judged.some(d => d.family === 'rival') && judged.some(d => d.family === 'choe'), 'both families judged');
});

test('a goal walks the head to goal.at, acts there once, then clears; the cart purchase and the hire really happen', () => {
  const {goalsSeen, decisions, s} = run();
  const cart = goalsSeen.find(g => g.family === 'rival' && g.goal.action === 'buyCart');
  assert.ok(cart, JSON.stringify(goalsSeen));
  assert.equal(cart.goal.at, vehicles.cart.buyAt);
  assert.equal(cart.walked || cart.from === cart.goal.at, true, 'head walked (or was already there)');
  assert.equal(cart.headAt, cart.goal.at);
  assert.ok(s.routes['route-0'] && s.routes['route-0'].family === 'rival');
  // 고용: 가주가 이미 시전에 있으면 같은 tick에 실행돼 걷는 모습은 없다. 판단 기록으로 확인하고 수레꾼이 노선 운전자로 선다.
  const hire = decisions.find(d => d.family === 'rival' && d.rule === 2 && d.text.includes('route-0'));
  assert.ok(hire, JSON.stringify(decisions.filter(d => d.family === 'rival')));
  assert.equal(s.routes['route-0'].driver, 'hire-0');
  assert.deepEqual(person(s, 'hire-0').job, {route: 'route-0', as: 'carter'});
  assert.equal(person(s, 'hire-0').family, 'rival');
  // 최 가문도 3일째 아침 이후 판단으로 수레와 수레꾼을 둔다
  // (가주가 이미 시전에 있으면 같은 tick에 끝나 goal 관찰에 안 잡히므로 판단 기록으로 센다)
  assert.ok(decisions.some(d => d.family === 'choe' && d.text === '수레 마련 goal'));
  assert.ok(Object.values(s.routes).some(r => r.family === 'choe' && r.driver));
});

test('the Choe family sells through its own mandate and keeps its tavern funded after waking', () => {
  const {s} = run();
  assert.equal(s.mandates.tavern.enabled, true);
  assert.ok(s.mandates.tavern.sales > 0 && s.mandates.tavern.income > 0, JSON.stringify(s.mandates.tavern));
});

test('the AI cannot build: lots are never bought by an AI family', () => {
  const {s} = run();
  assert.equal(s.properties.plot.owner, null);
});

test('stock stays conserved tick by tick while both AI families judge, hire and trade (days 3-4)', () => {
  const s = fresh();
  while (s.time < 600) tick(s, 1);
  while (s.time < 1100) conservedTick(s);
  assert.ok(s.routes['route-0'], 'the cart was bought inside the checked span');
});
