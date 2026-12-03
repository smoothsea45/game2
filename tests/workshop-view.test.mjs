// 핵심 모드 공방 시트 뷰(C-3): 큰 버튼 3개·문구·일꾼 칩·가주 배정·진행 원.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, tick, command, held, spots} from '../simulation.mjs';
import {workshopCard, workshopStock} from '../workshop-view.mjs';

const core = () => fresh(undefined, 'core');
const addBark = (s, n) => s.ledger.produce('player:workshop:shelf:bark', n);
const by = (card, act) => card.actions.find(a => a.act === act);

test('card: three big buttons in fixed order, each a verb plus a result (never a bare number)', () => {
  const card = workshopCard(core(), 'workshop');
  assert.deepEqual(card.actions.map(a => a.act), ['produce', 'haulBark', 'haul']);
  for (const a of card.actions) {
    assert.match(a.verb, /[가-힣]/, a.act);
    assert.doesNotMatch(a.verb, /^\d+$/);
    assert.match(a.result, /[가-힣]+ \d+/, a.result);
  }
  assert.equal(by(card, 'produce').verb, '한지 뜨기에 넣기');   // 공방 공동 작업: 배정
  assert.equal(by(card, 'haulBark').verb, '닥 받아 오기');
  assert.equal(by(card, 'haul').verb, '시전에 나르기');
  assert.equal(card.workers.length >= 2, true);
  assert.equal(card.workers.filter(w => w.selected).length, 1);
});

test('produce = join the workshop crew: allowed without bark (waits), result is effort per second; joined → leave', () => {
  const s = core();
  s.ledger.consume('player:workshop:shelf:bark', held(s, spots.shopBark));
  const off = by(workshopCard(s, 'workshop'), 'produce');
  assert.equal(off.enabled, true);
  assert.match(off.tip, /닥이\(가\) 없어 들어가면 기다립니다/);
  addBark(s, 4);
  const p = by(workshopCard(s, 'workshop', 'apprentice'), 'produce');
  assert.equal(p.enabled, true);
  assert.match(p.result, /공수 초당 1 · 1명 함께/);
  assert.match(p.small, /공수 36마다 한지 4장/);
  assert.ok(command(s, 'apprentice', p.issue).ok);
  tick(s, 2);
  const card = workshopCard(s, 'workshop', 'apprentice'), q = by(card, 'produce');
  assert.equal(q.verb, '일에서 빼기'); assert.equal(q.issue, 'cancel');
  assert.match(card.crew.text, /공수 \d+\/36 · 1명/);
  assert.ok(command(s, 'apprentice', q.issue).ok);
  assert.equal(by(workshopCard(s, 'workshop', 'apprentice'), 'produce').verb, '한지 뜨기에 넣기');
});

test('haulBark is disabled with an empty pickup desk and enabled when bark waits there', () => {
  const s = core();
  assert.equal(workshopStock(s, 'workshop').pickupBark, 0);
  const off = by(workshopCard(s, 'workshop', 'porter'), 'haulBark');
  assert.equal(off.enabled, false);
  assert.match(off.tip, /시전에서 닥을 사 두면/);
  assert.match(off.result, /닥 0/);
  s.ledger.produce('player:market:pickup:bark:workshop', 3);
  const on = by(workshopCard(s, 'workshop', 'porter'), 'haulBark');
  assert.equal(on.enabled, true);
  assert.match(on.result, /닥 3/);
  assert.equal(by(workshopCard(s, 'workshop', 'apprentice'), 'haulBark').enabled, false, 'crafter has no haul role');
});

test('apprentice with the shop: haul is not his role (no option) unless the worker is a hauler', () => {
  const s = core();
  const card = workshopCard(s, 'workshop', 'apprentice');
  assert.equal(card.selected, 'apprentice');
  const crafter = s.people.find(p => p.id === 'apprentice');
  if (crafter.job.as === 'crafter') {
    const h = by(card, 'haul');
    assert.equal(h.enabled, false);
    assert.match(h.tip, /짐꾼/);
  }
});

test('head selected before taking the job: needsAssign, then command assignJob + produce works', () => {
  const s = core();
  addBark(s, 4);
  const card = workshopCard(s, 'workshop', 'master');
  assert.equal(card.selected, 'master');
  assert.equal(card.needsAssign, true);
  const p = by(card, 'produce');
  assert.equal(p.enabled, true);
  assert.equal(p.needsAssign, false, 'the head joins the crew directly (no job needed)');
  assert.match(by(card, 'haulBark').tip, /가주가 공방 일에 나섭니다|시전에서 닥을/);
  assert.ok(card.workers.find(w => w.id === 'master').head);
  assert.equal(card.workers.filter(w => w.id === 'master').length, 1);
  assert.ok(command(s, 'master', 'assignJob', card.assignTarget).ok);
  assert.equal(s.people.find(p => p.id === 'master').job.place, 'workshop');
  const after = workshopCard(s, 'workshop', 'master');
  assert.equal(after.needsAssign, false);
  assert.equal(after.workers.filter(w => w.id === 'master').length, 1, 'no duplicate once on staff');
  assert.equal(by(after, 'produce').enabled, true);
  assert.ok(command(s, 'master', 'produce').ok);
});

test('progress: working chip shows remaining < duration, and shelf paper rises by 4 when done', () => {
  const s = core();
  addBark(s, 4);
  const before = held(s, spots.shopPaper);
  const crafter = s.people.find(p => p.job?.as === 'crafter' && !p.head);
  assert.ok(command(s, crafter.id, 'produce').ok);
  let seen = null;
  for (let i = 0; i < 60; i++) {
    tick(s, 1);
    const pr = workshopCard(s, 'workshop', crafter.id).progress.find(x => x.id === crafter.id);
    if (pr && pr.remaining < pr.duration) seen = pr;
  }
  assert.ok(seen, 'progress seen while working');
  assert.ok(seen.duration > 0);
  assert.equal(held(s, spots.shopPaper), before + 4);
  const stock = workshopCard(s, 'workshop').stock.shelf.find(r => r.item === 'paper');
  assert.equal(stock.qty, before + 4);
});

test('delegation note and full-mode games still give a card (the sheet decides by isCore)', () => {
  const s = core();
  s.mandates.workshop.enabled = true;
  addBark(s, 4);
  assert.match(by(workshopCard(s, 'workshop', 'apprentice'), 'produce').tip, /위임이 멈춥니다/);
  assert.equal(workshopCard(core(), 'market'), null, 'not a production building');
});
