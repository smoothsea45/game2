import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh, tick, workshopCommand, loadGame, serializeGame, refillShortage} from '../simulation.mjs';

const start = () => { const s = fresh(); assert.ok(workshopCommand(s, 'start').ok); return s; };

test('auto refill moves one purchase worth from the purse when the budget runs low', () => {
  const s = start();
  s.mandates.workshop.budget = 0; s.families.player.purse = 100;
  tick(s, 2);
  assert.ok(s.mandates.workshop.budget > 0);
  assert.ok(s.families.player.purse < 100);
  assert.equal(100 - s.families.player.purse, s.mandates.workshop.budget + 0 * 1, 'moved exactly the base');
  assert.ok(s.log.some(l => l.text.includes('자동 보충')));
});

test('no move and a warning when the purse is short', () => {
  const s = start();
  s.mandates.workshop.budget = 0; s.families.player.purse = 0;
  tick(s, 2);
  assert.equal(s.mandates.workshop.budget, 0);
  assert.equal(refillShortage(s, 'workshop'), true);
});

test('refill off leaves the budget alone', () => {
  const s = start();
  assert.ok(workshopCommand(s, 'refill', false).ok);
  s.mandates.workshop.budget = 0; s.families.player.purse = 100;
  tick(s, 2);
  assert.equal(s.mandates.workshop.budget, 0);
  assert.equal(s.families.player.purse, 100);
  assert.equal(refillShortage(s, 'workshop'), false);
  assert.equal(workshopCommand(s, 'refill', 'x').ok, false);
});

test('refill flag saves, loads, and defaults to true when missing', () => {
  const s = start();
  workshopCommand(s, 'refill', false);
  assert.equal(loadGame(serializeGame(s)).mandates.workshop.refill, false);
  const raw = JSON.parse(serializeGame(s));
  delete raw.mandates.workshop.refill;
  assert.equal(loadGame(JSON.stringify(raw)).mandates.workshop.refill, true);
  raw.mandates.workshop.refill = 'yes';
  assert.equal(loadGame(JSON.stringify(raw)), null);
});
