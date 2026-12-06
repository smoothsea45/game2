// 이벤트 카드 화면 문구(C-5): 6종 문구·막힘 이유·주문 칩. 순수 계산.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, tick, cardView, chooseCard, command, clock} from '../simulation.mjs';
import {glyphs} from '../icons.js';
import {cardText, orderChip} from '../event-card-view.mjs';
import {coinWords} from '../engine/money.mjs';

const core = () => fresh(undefined, 'core');
const open = (s, key, extra = {}) => { s.cards.open = {key, day: clock(s).day, at: s.time, ...extra}; return cardText(cardView(s)); };

test('cardText: six cards, verb + result on every button, known icons', () => {
  const s = core();
  const order = open(s, 'order', {qty: 24, pay: 2110, until: 1020});
  assert.equal(order.title, '관아 주문');
  assert.equal(order.body, '관아에서 한지 24장을 해 질 녘까지 찾는다.');
  assert.deepEqual([order.a.verb, order.a.result], ['받기', '확정 21냥 10푼 · 못 대면 평판 −2']);
  assert.deepEqual([order.b.verb, order.b.result], ['거절', '아무 일 없음']);
  const all = [order, open(s, 'fair'), open(s, 'rain'), open(s, 'dump', {qty: 12}), open(s, 'blight', {qty: 6}), open(s, 'push', {person: 'apprentice'})];
  assert.deepEqual(all.map(t => t.key), ['order', 'fair', 'rain', 'dump', 'blight', 'push']);
  for (const t of all) {
    assert.ok(glyphs[t.icon], t.icon);
    for (const c of ['a', 'b']) {
      assert.ok(t[c].verb.length > 0 && /[^\d\s냥푼]/.test(t[c].verb), 'verb: ' + t.key);
      assert.ok(!/\d말/.test(t[c].result), 'core money is 냥·푼: ' + t[c].result);
      assert.ok(t[c].result.length > 3, 'result: ' + t.key);
    }
    assert.match(t.timer.text, /초 안에 고르지 않으면/);
  }
});

test('cardText: dump shows price before and after, blight shows qty and total, push names the apprentice', () => {
  const s = core();
  const dump = open(s, 'dump', {qty: 12}), v = cardView(s);
  assert.equal(dump.b.result, '한지 값 ' + v.choices.b.bidNow + '푼 → ' + v.choices.b.bidAfter + '푼');
  assert.ok(v.choices.b.bidAfter < v.choices.b.bidNow);
  const blight = open(s, 'blight', {qty: 6}), bv = cardView(s);
  assert.equal(blight.a.result, '닥 ' + bv.choices.a.qty + '단 ' + coinWords(bv.choices.a.total) + ', 공방으로');
  const push = open(s, 'push', {person: 'apprentice'});
  assert.ok(push.body.includes(cardView(s).name) && cardView(s).name.length > 0);
});

test('cardText: blocked choices carry the reason', () => {
  const s = core();
  s.families.player.purse = 5;
  const fair = open(s, 'fair');
  assert.equal(fair.a.enabled, false);
  assert.match(fair.a.why, /3냥/);
  assert.equal(fair.b.enabled, true);
  assert.equal(fair.b.why, '');
  assert.equal(cardText(null), null);
});

test('orderChip: only after the order is taken', () => {
  const s = core();
  assert.equal(orderChip(s), null);
  open(s, 'order', {qty: 24, pay: 2110, until: 1020});
  assert.equal(orderChip(s), null);
  assert.ok(chooseCard(s, 'a').ok);
  const chip = orderChip(s);
  assert.equal(chip.text, '관아 주문 한지 24장 · 자정까지');
  assert.ok(chip.left > 0 && chip.left <= 1020);
});
