// 1-6 장면 측정 시작 상태(scenario-built)가 규칙 경로로 만들어지고 저장·진행이 된다.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, loadGame, tick} from '../simulation.mjs';
import {conservationErrors} from '../engine/ledger.mjs';
import {scenario, prepare} from '../data/scenario-built.mjs';

test('prepare(fresh(built)): brewery level 2 on the plot, weaver owned, save round trip, runs on', () => {
  const s = prepare(fresh(scenario));
  assert.equal(s.scenario, 'built');
  assert.deepEqual(s.buildings.plot, {type: 'brewery', level: 2, invested: 85, works: null, product: 'brew', counter: {open: false, day: 1, served: 0, missed: 0}});
  assert.equal(s.properties.plot.owner, 'player');
  assert.equal(s.properties.weaver.owner, 'player');
  assert.equal(s.buildings.weaver.works, null);
  assert.deepEqual(conservationErrors(s.ledger.totals(), s.ledger), []);
  const text = JSON.stringify(s);
  const back = loadGame(text);
  assert.ok(back);
  assert.equal(JSON.stringify(back), text);
  for (let t = 0; t < 400; t += 0.5) tick(back, 0.5);
  assert.ok(back.time > s.time + 399);
});
