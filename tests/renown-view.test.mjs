// 평판 별 화면(C-6): 별 줄·해금 카드 문구·별 오름 감지·정산 카드 평판 줄. 화면용 순수 계산.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, renownView} from '../simulation.mjs';
import {starRow, unlockCard, goalCard, cardsFor, createStarWatch} from '../renown-view.mjs';
import {dayStats, duskCard} from '../dusk-view.mjs';
import {glyphs} from '../icons.js';

const core = () => fresh(undefined, 'core');

test('starRow: 별 5개 채움 여부, 다음 별까지, 다음 해금', () => {
  const r = starRow(renownView(core()));
  assert.deepEqual(r.stars, [true, false, false, false, false]);
  assert.match(r.text, /^다음 별까지 \d+$/);
  assert.equal(r.unlock, '큰 주문');
  assert.match(r.aria, /평판 별 1개/);
  assert.equal(starRow(null), null);
});

test('starRow: 별 5는 첫 목표 달성', () => {
  const s = core(); s.renown.star = 5;
  const r = starRow(renownView(s));
  assert.equal(r.text, '첫 목표 달성'); assert.equal(r.unlock, null);
  assert.deepEqual(r.stars, [true, true, true, true, true]);
});

test('unlockCard: 템플릿이 채워진다', () => {
  const s = core();
  const big = unlockCard(s, 2);
  assert.equal(big.title, '평판 별 2 · 큰 주문'); assert.equal(big.button, '좋다');
  assert.match(big.body, /48~72장/); assert.ok(!big.body.includes('{'));
  s.people.push({id: 'helper1', name: '달이', family: 'player'}); s.renown.helper = 'helper1';
  assert.match(unlockCard(s, 3).body, /달이가 들어왔다/);
  const cart = unlockCard(s, 5);
  assert.ok(!cart.body.includes('{')); assert.match(cart.body, /한지 8장, 닥 6묶음/);
  assert.match(unlockCard(s, 4).title, /장지/);
  assert.equal(unlockCard(s, 1), null);
});

test('cardsFor: 별 5는 해금 카드 뒤에 목표 카드', () => {
  const s = core();
  assert.equal(cardsFor(s, 5).length, 2);
  assert.deepEqual(cardsFor(s, 5)[1], goalCard());
  assert.equal(cardsFor(s, 2).length, 1);
});

test('starWatch: 처음 본 게임은 기준, 오르면 오른 별, 되감김·다른 게임은 reset', () => {
  const s = core(), w = createStarWatch();
  s.renown.star = 3;
  assert.deepEqual(w.observe(s), {rose: []});
  assert.deepEqual(w.observe(s), {rose: []});
  s.time += 10; s.renown.star = 5;
  assert.deepEqual(w.observe(s), {rose: [4, 5]});
  assert.deepEqual(w.observe(s), {rose: []});
  s.time = 0; s.renown.star = 1;   // 되감김
  assert.deepEqual(w.observe(s), {rose: []});
  s.time += 5; s.renown.star = 2;
  assert.deepEqual(w.observe(s), {rose: [2]});
  const t = core(); t.renown.star = 4;   // 다른 게임(불러오기)
  assert.deepEqual(w.observe(t), {rose: []});
  assert.deepEqual(createStarWatch().observe(fresh(undefined, 'full')), {rose: []});
});

test('duskCard: 평판 줄(core), full에는 없다', () => {
  const s = core(), a = dayStats(s);
  assert.equal(a.star, 1);
  const b = {...a, fame: a.fame + 3, star: 2};
  const row = duskCard(a, b, 0).rows.find(r => r.key === 'fame');
  assert.deepEqual(row, {key: 'fame', icon: 'star', label: '평판', value: '★2 · 오늘 +3'});
  assert.equal(duskCard(a, {...a, fame: a.fame - 2}, 0).rows.find(r => r.key === 'fame').value, '★1 · 오늘 −2');
  const f = fresh(undefined, 'full'), fa = dayStats(f);
  assert.equal(fa.star, null); assert.equal(fa.fame, null);
  assert.equal(duskCard(fa, fa, 0).rows.some(r => r.key === 'fame'), false);
});

test('star 아이콘이 있다', () => assert.match(glyphs.star, /^M/));
