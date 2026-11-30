// 4-3 AI 관계 규칙: 부탁(약속 → 납품), 선물(하루 한 번·호감 최저), 헐뜯기(1.2배 조건·이틀 제한·한적한 시장), 결정성, 저장·불러오기, 615초 전 무.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {clock, fresh, loadGame, tick} from '../simulation.mjs';
import {addOpinion, opinionOf, reputation} from '../engine/relations.mjs';
import {setAiTrace} from '../engine/ai.mjs';
import {neighbors} from '../data/neighbors.mjs';
import {markets} from '../data/markets.mjs';
import {relations as rules} from '../data/relations.mjs';
import {nearMarket} from '../walkers.mjs';

const GOALS = ['promise', 'deliver', 'present', 'slander'];
const run = (s, seconds, each) => { const end = s.time + seconds; while (s.time < end - 1e-9) { tick(s, 1); each?.(s); } };
const hanseong = neighbors.filter(n => n.town === 'hanseong');
const crowd = (town, t) => neighbors.filter(n => n.town === town && nearMarket(n.town, n.walker, t)).length;
const relationGoal = (s, f) => GOALS.includes(s.families[f].goal?.action);

test('before 615 seconds no relation goal is ever set', () => {
  const s = fresh();
  run(s, 614, t => { for (const f of Object.keys(t.families)) assert.equal(relationGoal(t, f), false, f + ' @' + t.time); });
  assert.equal(s.rumors.some(r => r.kind === 'slander'), false);
});

test('the rival delivers a Hanseong paper request: promise, deliver, purse, opinion, promiseKept rumor', () => {
  const s = fresh();
  run(s, 640 - s.time);
  const req = s.requests.find(r => r.town === 'hanseong');
  Object.assign(req, {item: 'paper', qty: 4, reward: markets.market.paper.base * 4 + rules.request.bonus, due: s.time + rules.request.due});
  const log = [];
  setAiTrace(e => { if (e.rule === 'relation' && e.family === 'rival') log.push(e.text); });
  let before = 0, after = null;
  try {
    run(s, 500, t => {
      if (after !== null) return;
      if (t.rumors.some(r => r.kind === 'promiseKept' && r.actor === 'rival')) after = t.families.rival.purse;
      else before = t.families.rival.purse;
    });
  } finally { setAiTrace(null); }
  assert.ok(after > 0, 'delivered: ' + log.join(' / '));
  assert.ok(log.some(x => x.startsWith('약속함')) && log.some(x => x.startsWith('납품 성공')), log.join(' / '));
  assert.ok(after - before >= req.reward - 20, 'the reward reached the purse ' + before + ' -> ' + after);
  assert.equal(s.requests.includes(req), false);
  assert.ok(opinionOf(s, req.from, 'rival') > 0);
});

test('a poor opinion makes the rival give one gift a day to the lowest-opinion neighbor who will be at the market', () => {
  const s = fresh();
  run(s, 700 - s.time);
  s.families.rival.goal = null;
  const low = {'nb-0': -10, 'nb-1': -30, 'nb-2': -20, 'nb-3': -25};
  for (const n of hanseong) { addOpinion(s, n.id, 'rival', low[n.id] - opinionOf(s, n.id, 'rival')); }
  for (const r of s.residents.filter(x => x.town === 'hanseong')) addOpinion(s, r.id, 'rival', -5 - opinionOf(s, r.id, 'rival'));
  assert.ok(reputation(s, 'hanseong', 'rival') < 0);
  let picked = null;
  const gifts = new Set();
  const day0 = clock(s).day;
  run(s, 250, t => {
    const g = t.families.rival.goal;
    if (picked === null && g?.action === 'present') {
      const soon = n => { for (let x = t.time; x <= t.time + 120; x++) if (nearMarket(n.town, n.walker, x)) return true; return false; };
      const best = hanseong.filter(soon).reduce((a, b) => (opinionOf(t, b.id, 'rival') < opinionOf(t, a.id, 'rival') ? b : a));
      picked = {holder: g.target.holder, best: best.id};
    }
    for (const [holder, row] of Object.entries(t.gifted)) if (row.rival !== undefined) gifts.add(holder + '|' + row.rival);
  });
  assert.ok(picked, 'a present goal was set');
  assert.equal(picked.holder, picked.best);
  const today = [...gifts].filter(k => k.endsWith('|' + day0));
  assert.equal(today.length, 1, 'one gift on the first day: ' + [...gifts]);
  assert.ok(hanseong.some(n => today[0].startsWith(n.id + '|')));
  assert.equal(clock(s).day, day0, 'the observed span stays inside one day');
});

test('the poorer family slanders the richer one at a quiet market, at most every other day, and never the other way round', () => {
  const s = fresh();
  run(s, 2300 - s.time);
  const slanders = s.rumors.filter(r => r.kind === 'slander');
  assert.ok(slanders.length >= 2, 'slanders: ' + slanders.length);
  for (const r of slanders) {
    // 7-1: 한 가문이 늘어 작은 두 가문(최·한)이 자기보다 1.2배 이상 큰 가문(서로 포함)을 헐뜯을 수 있다. 가장 부유한 박 가문은 헐뜯을 상대가 없다.
    assert.ok(['choe', 'han'].includes(r.actor), r.actor);
    assert.notEqual(r.about, r.actor);
    assert.ok(crowd('hanseong', r.at - rules.slander.seconds) <= 1, 'quiet at the start ' + r.at);
  }
  for (const actor of new Set(slanders.map(r => r.actor))) {      // 이틀에 한 번은 가문마다 센다
    const days = slanders.filter(r => r.actor === actor).map(r => clock({time: r.at}).day);
    for (let i = 1; i < days.length; i++) assert.ok(days[i] - days[i - 1] >= 2, actor + ' days ' + days);
  }
});

test('the same start gives the same opinions, rumors, requests and families', () => {
  const a = fresh(), b = fresh();
  run(a, 1500); run(b, 1500);
  assert.deepEqual(a.opinions, b.opinions);
  assert.deepEqual(a.rumors, b.rumors);
  assert.deepEqual(a.requests, b.requests);
  assert.deepEqual(a.families, b.families);
});

test('a game saved while a relation goal is set loads and continues exactly like the unsaved one', () => {
  const b = fresh();
  let saved = null;
  while (saved === null && b.time < 2300) { tick(b, 1); if (Object.keys(b.families).some(f => relationGoal(b, f))) saved = b.time; }
  assert.ok(saved, 'a relation goal appeared');
  const goals = Object.fromEntries(Object.keys(b.families).map(f => [f, b.families[f].goal]));
  const copy = loadGame(JSON.stringify(b));
  assert.ok(copy, 'the save with a relation goal is accepted');
  for (const f of Object.keys(goals)) assert.deepEqual(copy.families[f].goal, goals[f]);
  run(b, 400); run(copy, 400);
  assert.equal(JSON.stringify(copy), JSON.stringify(b));
});

test('a malformed relation goal is refused', () => {
  const s = fresh();
  run(s, 640);
  const base = JSON.parse(JSON.stringify(s));
  const bad = goal => { const r = JSON.parse(JSON.stringify(base)); r.families.rival.goal = goal; return loadGame(JSON.stringify(r)); };
  assert.ok(bad({action: 'present', target: {holder: 'nb-0'}, at: 'market'}));
  assert.ok(bad({action: 'slander', target: {family: 'choe'}, at: 'market'}));
  assert.ok(bad({action: 'promise', target: {request: 'req-0'}, at: 'market'}));
  assert.equal(bad({action: 'deliver', target: {request: ''}, at: 'market'}), null);
  assert.equal(bad({action: 'present', target: {family: 'choe'}, at: 'market'}), null);
  assert.equal(bad({action: 'slander', target: null, at: 'market'}), null);
  assert.equal(bad({action: 'slander', target: {family: 'choe', x: 1}, at: 'market'}), null);
});
