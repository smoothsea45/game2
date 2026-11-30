import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {actions} from '../engine/actions.mjs';
import '../engine/trade.mjs';
import {glyphs} from '../icons.js';
import {actionIcon, actionKey, optionItem, orderOptions, slotsFor, splitSlots} from '../action-bar.js';

test('등록된 모든 행동에 행동 바 아이콘이 있고 그림이 존재한다', () => {
  for (const name of Object.keys(actions)) assert.ok(glyphs[actionIcon[name]], '행동 ' + name);
  for (const [name, glyph] of Object.entries(actionIcon)) assert.ok(glyphs[glyph], name + ' -> ' + glyph);
});

test('orderOptions: 활성 먼저, 엔진 순서 유지, 비활성 뒤', () => {
  const c = [{id: 'a', enabled: false}, {id: 'b', enabled: true}, {id: 'c', enabled: false}, {id: 'd', enabled: true}];
  assert.deepEqual(orderOptions(c).map(x => x.id), ['b', 'd', 'a', 'c']);
});

test('splitSlots: 칸이 넘치면 마지막 칸을 더 보기로 비운다(세로 5 · 가로 6)', () => {
  assert.equal(slotsFor(true), 5); assert.equal(slotsFor(false), 6);
  const items = n => Array.from({length: n}, (_, i) => i);
  assert.deepEqual(splitSlots(items(5), 5), {shown: items(5), more: []});
  const over = splitSlots(items(8), 5);
  assert.deepEqual(over.shown, [0, 1, 2, 3]); assert.deepEqual(over.more, [4, 5, 6, 7]);
});

test('optionItem: 아이콘·aria-label(label)·툴팁(label · detail), 대상이 다르면 키도 다르다', () => {
  const c = {id: 'educate', target: {child: 'k1'}, label: '아이 교육', detail: '서당에 보낸다', enabled: false};
  const item = optionItem(c);
  assert.equal(item.glyph, 'teach'); assert.equal(item.label, '아이 교육'); assert.equal(item.tip, '아이 교육 · 서당에 보낸다'); assert.equal(item.enabled, false);
  assert.notEqual(actionKey(c), actionKey({...c, target: {child: 'k2'}}));
  assert.equal(optionItem({id: 'produceMax', label: 'x', detail: 'y', enabled: true}).badge, '∞');
});

test('index.html: 명령 카드·이동 선택 상자가 없고 행동 바 자리가 있다', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const gone of ['command-card', 'id="destination"', 'id="go"', 'card-handle', 'command-close', 'id="actions"']) assert.ok(!html.includes(gone), gone);
  assert.match(html, /id="action-bar"[^>]*hidden/);
});
