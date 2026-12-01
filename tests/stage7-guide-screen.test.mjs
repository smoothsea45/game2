// 7-4 길잡이 화면: DOM 밖 순수 함수(목표 상자 뷰 모델·패널 첫 열기 문구·장 목록 행). DOM은 bench/screens-stage7-guide.mjs가 브라우저에서 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh, guideView, setGuide, markSeen} from '../simulation.mjs';
import {panelTips, basicControls} from '../data/guide.mjs';
import {goalBox, boxSignature, hintPocket, panelTip, chapterRows, SHOWN} from '../guide-view.mjs';

test('goal box: first chapter shows title, goal text, 0 / 10 and ten dots', () => {
  const s = fresh(), v = guideView(s), b = goalBox(v);
  assert.equal(b.title, '첫 거래');
  assert.equal(b.count, '0 / 10');
  assert.equal(b.dots.length, SHOWN);
  assert.ok(b.dots.every(d => !d));
  assert.equal(b.text, v.current.goal);
  assert.deepEqual(b.step, v.current.step);
});

test('goal box: done chapters count; chapter 11 shows its own title and text', () => {
  const s = fresh();
  s.guide.done = ['first', 'mandate'];
  assert.equal(goalBox(guideView(s)).count, '2 / 10');
  s.guide.done = guideView(s).chapters.slice(0, 10).map(c => c.key);
  const b = goalBox(guideView(s));
  assert.equal(b.title, '다음 대');
  assert.equal(b.count, '다음 대');
  assert.ok(b.dots.every(Boolean));
  s.guide.done.push('next');
  const end = goalBox(guideView(s));
  assert.equal(end.count, '10 / 10');
  assert.equal(end.step, null);
});

test('goal box: off hides, signature changes only when something shows', () => {
  const s = fresh();
  const a = boxSignature(goalBox(guideView(s)));
  assert.equal(boxSignature(goalBox(guideView(s))), a);
  setGuide(s, false);
  const b = goalBox(guideView(s));
  assert.equal(b.hidden, true);
  assert.equal(b.step, null);
  assert.equal(boxSignature(b), 'off');
});

test('panel tips: every opening panel has one line; seen and off suppress', () => {
  for (const key of ['building', 'home', 'place', 'buildings', 'market', 'family', 'office', 'court', 'goal', 'log', 'settings', 'help']) {
    assert.ok(panelTips[key] && !panelTips[key].includes('\n'), key);
  }
  const s = fresh();
  assert.equal(panelTip(s, 'family'), panelTips.family);
  markSeen(s, 'family');
  assert.equal(panelTip(s, 'family'), null);
  assert.equal(panelTip(s, 'court'), panelTips.court);
  setGuide(s, false);
  assert.equal(panelTip(s, 'court'), null);
  assert.equal(panelTip(s, 'nope'), null);
});

test('chapter rows: eleven rows, current marked, chapter 11 locked until chapter 10 is done', () => {
  const s = fresh();
  let rows = chapterRows(guideView(s));
  assert.equal(rows.length, 11);
  assert.deepEqual(rows.filter(r => r.current).map(r => r.num), [1]);
  assert.equal(rows[10].locked, true);
  s.guide.done = guideView(s).chapters.slice(0, 10).map(c => c.key);
  rows = chapterRows(guideView(s));
  assert.equal(rows[10].locked, false);
  assert.deepEqual(rows.filter(r => r.current).map(r => r.num), [11]);
  assert.ok(rows.slice(0, 10).every(r => r.done));
});

test('hint pocket mapping and basic controls', () => {
  assert.equal(hintPocket('family'), 'family');
  assert.equal(hintPocket('building'), 'buildings');
  assert.equal(hintPocket('succession'), null);
  assert.equal(hintPocket(null), null);
  assert.equal(basicControls.length, 4);
});
