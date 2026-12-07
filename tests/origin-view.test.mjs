// 출신 화면의 순수 뷰(E-6): 카드 4장 + 잠긴 2장, 보너스 3점 나누기, 시작 옵션이 fresh에 그대로 들어간다.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, headOf} from '../simulation.mjs';
import {originCards, lockedCards, bonusRows, adjust, remaining, startOptions, defaultName, abilityOrder, BONUS_POINTS, ABILITY_MAX} from '../origin-view.mjs';

test('four origin cards in order with portrait, building glyph, money text, goal and eight ability values', () => {
  const cards = originCards();
  assert.deepEqual(cards.map(c => c.id), ['artisan', 'tavern', 'cake', 'trader']);
  for (const c of cards) {
    assert.equal(c.abilities.length, 8);
    assert.deepEqual(c.abilities.map(a => a.key), abilityOrder);
    assert.ok(c.portrait && c.shop.icon && c.line && c.goal);
  }
  const [artisan, tavern, cake, trader] = cards;
  assert.equal(artisan.abilities.find(a => a.key === 'craft').value, 6);
  assert.equal(tavern.abilities.find(a => a.key === 'trade').value, 5);
  assert.equal(cake.abilities.find(a => a.key === 'charm').value, 5);
  assert.equal(trader.abilities.find(a => a.key === 'insight').value, 6);
  assert.equal(artisan.abilities.find(a => a.key === 'martial').value, 3);
  assert.equal(artisan.purseText, '20냥'); assert.equal(trader.purseText, '30냥');
  assert.equal(artisan.shop.name, '한지 공방'); assert.equal(trader.shop.name, '종로 좌판');
  assert.equal(new Set(cards.map(c => c.shop.icon)).size, 4, 'each origin has its own building glyph');
});

test('locked cards: 양반·노비 with their unlock conditions', () => {
  const locked = lockedCards();
  assert.deepEqual(locked.map(c => c.name), ['양반 집안', '노비 집안']);
  assert.ok(locked.every(c => c.locked && c.unlock.length > 5));
});

test('bonus: three points, max 10, adjust is pure and refuses extra points', () => {
  let bonus = {};
  assert.equal(remaining(bonus), BONUS_POINTS);
  const before = JSON.stringify(bonus);
  bonus = adjust('artisan', bonus, 'craft', 1); bonus = adjust('artisan', bonus, 'craft', 1); bonus = adjust('artisan', bonus, 'trade', 1);
  assert.deepEqual(bonus, {craft: 2, trade: 1});
  assert.equal(JSON.stringify({}), before);
  assert.equal(remaining(bonus), 0);
  assert.ok(bonusRows('artisan', bonus).every(r => !r.canUp), 'no points left');
  assert.deepEqual(adjust('artisan', bonus, 'vigor', 1), bonus);
  bonus = adjust('artisan', bonus, 'craft', -1);
  assert.deepEqual(bonus, {craft: 1, trade: 1});
  assert.deepEqual(adjust('artisan', bonus, 'charm', -1), bonus, 'cannot go below base');
  // 능력 최대 10: 손재주 6 + 3 = 9까지만 점수가 모자라 못 닿지만, 9에서 10은 된다
  const rows = bonusRows('artisan', {craft: 3});
  assert.equal(rows.find(r => r.key === 'craft').value, 9);
  assert.equal(ABILITY_MAX, 10);
});

test('start options feed fresh(): name, sex and bonus land on the head; empty name falls back to the scenario head', () => {
  const o = startOptions('tavern', {name: '  한양 주모  ', sex: 'f', bonus: {charm: 2, craft: 1}});
  const s = fresh(undefined, 'core', o);
  const head = headOf(s, 'player');
  assert.equal(head.name, '한양 주모'); assert.equal(head.kin.sex, 'f');
  assert.equal(head.abilities.charm, 7); assert.equal(head.abilities.craft, 4); assert.equal(head.abilities.trade, 5);
  assert.equal(s.origin, 'tavern'); assert.equal(s.scenario, 'hanji-tavern');
  const blank = startOptions('trader', {name: '   '});
  assert.equal(blank.head.name, defaultName('trader')); assert.equal(blank.head.sex, 'm');
  assert.equal(headOf(fresh(undefined, 'core', blank), 'player').name, defaultName('trader'));
  assert.equal(startOptions('cake', {name: '가나다라마바사아자'}).head.name.length, 6);
  for (const id of ['artisan', 'cake', 'trader']) fresh(undefined, 'core', startOptions(id, {bonus: {letters: 3}}));
});
