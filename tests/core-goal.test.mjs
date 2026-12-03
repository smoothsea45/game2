// 핵심 모드 "지금 할 일"(core-goal.mjs)과 고용인 메뉴 뷰(staff-view.mjs): 한지 한 바퀴를 따라 다음 걸음이 바뀌고, 상태를 바꾸지 않는다.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, tick, command, held, spots} from '../simulation.mjs';
import {nextStep} from '../core-goal.mjs';
import {staffView, packOf} from '../staff-view.mjs';

const run = (s, sec) => { for (let i = 0; i < sec * 64; i++) tick(s, 1 / 64); };

test('next step follows the paper loop: craft → haul → go sell → buy bark', () => {
  const s = fresh(undefined, 'core');
  const before = JSON.stringify(s);
  let n = nextStep(s);
  assert.match(n.goal, /★5/);
  assert.equal(n.act, 'enter'); assert.equal(n.place, 'workshop'); assert.match(n.text, /한지 뜨기/);
  assert.equal(JSON.stringify(s), before, 'reading the next step does not change the game');
  command(s, 'apprentice', 'produce'); run(s, 45);
  n = nextStep(s);
  assert.match(n.text, /시전에 나르기/); assert.equal(n.who, 'porter');
  command(s, 'porter', 'haul'); run(s, 60);
  assert.ok(held(s, spots.stallPaper) > 0);
  n = nextStep(s);
  assert.equal(n.act, 'move'); assert.equal(n.place, 'market'); assert.equal(n.who, 'master');
  // 닥을 다 쓰고 선반·매대가 비면 닥 사기
  // 공방 일에서 도제를 빼고(공동 작업은 닥이 있는 한 이어서 뜬다) 남은 재료·생산품을 비운다.
  assert.ok(command(s, 'apprentice', 'cancel').ok);
  s.ledger.consume('player:workshop:shelf:bark', held(s, spots.shopBark));
  s.ledger.consume('player:workshop:reserved:bark', held(s, {owner: 'player', place: 'workshop', role: 'reserved', item: 'bark'}));
  s.crews.workshop.held = false;
  s.ledger.consume('player:workshop:shelf:paper', held(s, spots.shopPaper));
  s.ledger.consume('player:market:stall:paper', held(s, spots.stallPaper));
  assert.match(nextStep(s).text, /닥 사기/);
});

test('a filled order comes first; star 5 changes the goal line', () => {
  const s = fresh(undefined, 'core');
  run(s, 3 * 15 + 2);   // 1일째 10:00 관아 주문 카드
  s.ledger.produce('player:market:stall:paper', 40);
  const n = nextStep(s);
  if (s.cards.active.some(c => c.kind === 'order')) assert.match(n.text, /관아 주문/);
  s.renown.star = 5;
  assert.match(nextStep(s).goal, /달성/);
});

test('staff view lists hired workers (not family) with a pack of slots', () => {
  const s = fresh(undefined, 'core');
  const v = staffView(s);
  assert.deepEqual(v.map(p => p.id), ['apprentice', 'porter']);
  const porter = v.find(p => p.id === 'porter');
  assert.deepEqual(porter.pack.map(r => [r.item, r.qty, r.cap]), [['paper', 0, 4], ['bark', 0, 3]]);
  assert.deepEqual(v.find(p => p.id === 'apprentice').pack, []);
  command(s, 'apprentice', 'produce'); run(s, 45); command(s, 'porter', 'haul');
  const p = s.people.find(q => q.id === 'porter');
  for (let i = 0; i < 64 * 60 && !(packOf(s, p).find(r => r.item === 'paper').qty > 0); i++) tick(s, 1 / 64);
  assert.equal(packOf(s, p).find(r => r.item === 'paper').qty, 4);
});
