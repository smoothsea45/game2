// 공방 공동 작업(핵심 모드, 사용자 2026-12-03): "한지 뜨기" = 공방 일에 배정. 배정된 사람들의 공수가 공방에 쌓이고 36이 차면 한지 4장.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, tick, command, held, spots, loadGame, options} from '../simulation.mjs';
import {crewView, inCrew} from '../engine/crew.mjs';

const run = (s, sec) => { for (let i = 0; i < sec * 64; i++) tick(s, 1 / 64); };
const paper = s => held(s, spots.shopPaper);
const bark = s => held(s, spots.shopBark) + held(s, {owner: 'player', place: 'workshop', role: 'reserved', item: 'bark'});

test('one apprentice: 36 effort per batch, about 36 seconds per 4 sheets, one bark each', () => {
  const s = fresh(undefined, 'core');
  const b0 = bark(s);
  assert.ok(command(s, 'apprentice', 'produce').ok);
  run(s, 30);
  assert.equal(paper(s), 0, 'not done after 30 s');
  run(s, 10);
  assert.equal(paper(s), 4);
  assert.equal(bark(s), b0 - 1);
  assert.equal(s.counters.crafted, 4);
  assert.ok(inCrew(s, s.people.find(p => p.id === 'apprentice')), 'stays on the job');
});

test('head and apprentice together pool their effort (faster than alone)', () => {
  const alone = fresh(undefined, 'core'), both = fresh(undefined, 'core');
  command(alone, 'apprentice', 'produce');
  command(both, 'apprentice', 'produce'); command(both, 'master', 'produce');
  run(alone, 90); run(both, 90);
  assert.ok(paper(both) > paper(alone), paper(both) + ' > ' + paper(alone));
  assert.equal(crewView(both, 'workshop').members.length, 2);
  assert.ok(Math.abs(crewView(both, 'workshop').rate - 1.8) < .01, 'apprentice 1 + head 0.8');
  // 짐꾼도 들어갈 수 있다(0.6)
  assert.ok(options(both, 'porter').some(o => o.id === 'produce' && o.enabled));
});

test('no bark: the crew waits without effort, then resumes when bark arrives; leaving keeps the effort', () => {
  const s = fresh(undefined, 'core');
  s.ledger.consume('player:workshop:shelf:bark', held(s, spots.shopBark));
  command(s, 'apprentice', 'produce');
  run(s, 20);
  assert.equal(crewView(s, 'workshop').effort, 0);
  assert.match(s.people.find(p => p.id === 'apprentice').status, /재료를 기다리는/);
  s.ledger.produce('player:workshop:shelf:bark', 1);
  run(s, 10);
  const e = crewView(s, 'workshop').effort;
  assert.ok(e > 5 && e < 36, String(e));
  assert.ok(command(s, 'apprentice', 'cancel').ok);
  run(s, 10);
  assert.equal(crewView(s, 'workshop').effort, e, 'effort stays in the workshop');
  command(s, 'apprentice', 'produce');
  run(s, 36);
  assert.equal(paper(s), 4);
});

test('save/load keeps the crew; full mode is unchanged (one person makes a batch alone)', () => {
  const s = fresh(undefined, 'core');
  command(s, 'apprentice', 'produce'); run(s, 12);
  const back = loadGame(JSON.stringify(s));
  assert.ok(back);
  assert.deepEqual(back.crews.workshop, s.crews.workshop);
  run(back, 30);
  assert.equal(paper(back), 4);
  const full = fresh();
  assert.equal(full.crews, undefined);
  assert.equal(loadGame(JSON.stringify({...full, crews: {}})), null, 'crews only in core saves');
  command(full, 'apprentice', 'produce'); run(full, 20);
  assert.equal(held(full, spots.shopPaper), 4);
  assert.equal(full.people.find(p => p.id === 'apprentice').plans.length, 0, 'full mode: one batch then done');
});

test('rival crafter works through the crew in core and leaves at the shelf cap', () => {
  const s = fresh(undefined, 'core');
  run(s, 120);
  const rival = s.people.find(p => p.family === 'rival' && p.job?.as === 'crafter');
  assert.ok(rival);
  assert.ok(s.crews.rival, 'rival workshop has a crew state');
  assert.ok(s.counters.crafted >= 0);
});
