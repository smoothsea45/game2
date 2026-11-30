import { test } from 'node:test';
import assert from 'node:assert/strict';
import { command, fresh, held, loadGame, personView, price, spots, tick } from '../simulation.mjs';
import { quoteSell } from '../engine/market.mjs';
import { pickUp } from './support/pack.mjs';

function startFirstDelivery() {
  const state = fresh();
  assert.ok(command(state, 'apprentice', 'produce').ok);
  assert.ok(command(state, 'porter', 'haul').ok);
  assert.ok(command(state, 'master', 'move', 'market').ok);
  return state;
}

function advanceUntil(state, predicate, limit = 60) {
  for (let second = 0; second < limit && !predicate(); second++) {
    tick(state, 1);
  }
  assert.ok(predicate(), 'the simulation reached the expected event');
}

test('people move and work concurrently; sales require delivered paper and the master at market', () => {
  const state = startFirstDelivery();
  tick(state, 2);
  const actor = id => state.people.find(person => person.id === id);
  assert.equal(personView(state, 'apprentice').mode, 'work');
  assert.equal(personView(state, 'master').mode, 'walk');
  assert.equal(personView(state, 'porter').mode, 'walk');

  advanceUntil(state, () => actor('master').at === 'market' && personView(state, 'porter').cargo === 4);
  assert.equal(state.counters.crafted, 4);
  assert.equal(held(state, spots.shopPaper), 0);
  assert.equal(held(state, spots.stallPaper), 0);
  assert.equal(command(state, 'master', 'sell').ok, false);

  assert.ok(command(state, 'master', 'move', 'home').ok);
  advanceUntil(state, () => held(state, spots.stallPaper) === 4 && actor('master').at === 'home');
  assert.equal(personView(state, 'porter').cargo, 0);
  assert.equal(command(state, 'master', 'sell').ok, false);
  assert.equal(command(state, 'porter', 'sell').ok, false);

  assert.ok(command(state, 'master', 'move', 'market').ok);
  advanceUntil(state, () => actor('master').at === 'market');
  const cashAfterSale = state.families.player.purse + quoteSell(state, 'market', 'paper', held(state, spots.stallPaper));
  assert.ok(pickUp(state, 'master').ok);
  assert.ok(command(state, 'master', 'sell', {item: 'paper'}).ok);
  assert.equal(state.families.player.purse, cashAfterSale);
  assert.equal(held(state, spots.stallPaper), 0);
  assert.equal(state.counters.sold, 4);
  assert.equal(command(state, 'master', 'sell').ok, false);
});

test('a mid-haul save resumes with the same route, cargo, deliveries and market', () => {
  const state = startFirstDelivery();
  advanceUntil(state, () => state.people.some(person => person.id === 'porter' && personView(state, person).cargo > 0));
  tick(state, 3);
  const restored = loadGame(JSON.stringify(state));
  assert.deepEqual(restored, state);
  assert.equal(held(restored, spots.stallPaper), 0);

  for (let frame = 0; frame < 180; frame++) {
    tick(state, 0.2);
    tick(restored, 0.2);
  }
  assert.deepEqual(restored, state);
  assert.equal(restored.counters.delivered, 4);
  assert.equal(held(restored, spots.stallPaper), 4);
});

test('the rival shop changes the market price only when its hauler delivers the cargo', () => {
  const state = fresh();
  const hauler = () => state.people.find(person => person.id === 'rivalHauler');
  advanceUntil(state, () => personView(state, hauler()).cargoItem === 'paper' && hauler().at === null, 120);
  assert.equal(state.mandates.rival.sales, 0);
  let priorPrice;
  while (state.mandates.rival.sales === 0 && state.time < 120) {
    priorPrice = price(state);
    tick(state, 0.1);
  }
  assert.equal(state.mandates.rival.sales, 1);
  assert.ok(price(state) < priorPrice);
});
