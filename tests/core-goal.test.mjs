// 핵심 모드 "지금 할 일"(core-goal.mjs)과 고용인 메뉴 뷰(staff-view.mjs): 한지 한 바퀴를 따라 다음 걸음이 바뀌고, 상태를 바꾸지 않는다.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, tick, command, held, spots} from '../simulation.mjs';
import {nextStep} from '../core-goal.mjs';
import {staffView, packOf} from '../staff-view.mjs';
import {startAction} from '../engine/actions.mjs';

// core 짐꾼 선택지에서 옛 운송은 빠졌다(E-9b). 위임이 쓰는 내부 행동으로 같은 일을 시킨다.
const haulBy = (s, id) => startAction(s, s.people.find(p => p.id === id), 'haul');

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
  assert.match(n.text, /짐꾼 '한지 팔러 가기'/); assert.equal(n.who, 'porter');
  haulBy(s, 'porter'); run(s, 60);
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
  assert.match(nextStep(s).text, /짐꾼 '닥 사 오기'/);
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
  command(s, 'apprentice', 'produce'); run(s, 45); haulBy(s, 'porter');
  const p = s.people.find(q => q.id === 'porter');
  for (let i = 0; i < 64 * 60 && !(packOf(s, p).find(r => r.item === 'paper').qty > 0); i++) tick(s, 1 / 64);
  assert.equal(packOf(s, p).find(r => r.item === 'paper').qty, 4);
});

const origin = id => fresh(undefined, 'core', {origin: id, head: {}});

test('tavern: the goal and steps name the shop product (탁주) and ingredient (쌀), not paper', () => {
  const s = origin('tavern');
  let n = nextStep(s);
  assert.match(n.goal, /★5 — 탁주를 팔면 별이 오릅니다/);
  assert.doesNotMatch(n.goal + n.text, /한지|닥/);
  assert.equal(n.act, 'enter'); assert.equal(n.place, 'workshop'); assert.match(n.text, /탁주 빚기에 넣기/);
  // 쌀이 떨어지면 쌀 사기
  s.ledger.consume('player:workshop:shelf:rice', held(s, {owner: 'player', place: 'workshop', role: 'shelf', item: 'rice'}));
  s.ledger.consume('player:workshop:shelf:nuruk', held(s, {owner: 'player', place: 'workshop', role: 'shelf', item: 'nuruk'}));
  n = nextStep(s);
  assert.match(n.text, /쌀(이|가) 없습니다 → 공방에서 짐꾼 '쌀 사 오기'/); assert.equal(n.act, 'enter'); assert.equal(n.who, 'porter');
  // 시전 매대에 탁주가 쌓이면 팔러 간다
  s.ledger.produce('player:market:stall:liquor', 6);
  n = nextStep(s);
  assert.match(n.text, /탁주 6동이/); assert.equal(n.act, 'move');
  const head = s.people.find(p => p.head && p.family === 'player'); head.at = 'market';
  assert.equal(nextStep(s).act, 'select');
  s.renown.star = 5;
  assert.match(nextStep(s).goal, /달성/);
});

test('rice cake origin names 시루떡', () => {
  const n = nextStep(origin('cake'));
  assert.match(n.goal, /시루떡을 팔면 별이 오릅니다/);
  assert.match(n.text, /시루떡 찌기에 넣기/);
});

test('trader (stall, no production): put goods down, then buy cheap goods, then wait for customers', () => {
  const s = origin('trader');
  const before = JSON.stringify(s);
  const head = s.people.find(p => p.head && p.family === 'player');
  assert.match(nextStep(s).goal, /★5 — 싸게 사서 좌판에서 되팔면/);
  assert.equal(JSON.stringify(s), before, 'reading does not change the game');
  // 판매 칸이 비었다 → 시전에서 값이 싼 물건 사기
  let n = nextStep(s);
  assert.match(n.text, /값 싼 물건 사기/); assert.equal(n.act, 'move'); assert.equal(n.place, 'market');
  head.at = 'market';
  n = nextStep(s); assert.equal(n.act, 'market'); assert.match(n.text, /값 싼 물건 사기/);
  // 가주 짐에 물건이 있다 → 좌판으로 가서 내려놓기
  s.ledger.produce('player::' + head.id + ':charcoal', 3);
  n = nextStep(s);
  assert.match(n.text, /숯 3섬/); assert.equal(n.act, 'move'); assert.equal(n.place, 'workshop');
  head.at = 'workshop';
  n = nextStep(s); assert.equal(n.act, 'select'); assert.match(n.text, /내려놓기/);
  // 판매 칸에 물건이 오르면 손님을 기다린다
  s.ledger.consume('player::' + head.id + ':charcoal', 3);
  s.ledger.produce('player:workshop:counter:charcoal', 3);
  n = nextStep(s);
  assert.match(n.text, /손님이 좌판에서 사 가는 중/); assert.equal(n.place, 'workshop'); assert.equal(n.act, 'look', 'stall has no interior: the chip looks at it instead of entering');
});
