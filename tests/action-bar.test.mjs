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

// ---- 4.6-8 혼담 묶기 ----------------------------------------------------------------
import {collapseCourt, courtTargets, courtTargetItems, courtWaysFor, sheetOnly, actionIcon as icons2, actionShort as shorts2} from '../action-bar.js';
const ch = (id, target, label, enabled = true) => ({id, target, label, detail: label + ' 설명', enabled});
test('혼담 대상이 둘 이상이면 한 칸으로 접고, 하나면 펼친다', () => {
  const two = [ch('move', undefined, '이동'), ch('court', {resident: 'res-1'}, '나린 덕담 건네기'), ch('letter', {resident: 'res-1'}, '나린 시문 보내기'),
    ch('court', {person: 'kin-9'}, '해돌 덕담 건네기', false), ch('breakOff', {person: 'kin-9'}, '해돌 혼담 접기', false)];
  const folded = collapseCourt(two);
  assert.deepEqual(folded.map(c => c.id), ['move', 'court']);
  assert.equal(folded[1].social, 'pickCourt');
  assert.equal(folded[1].enabled, true);
  const item = optionItem(folded[1]);
  assert.equal(item.glyph, 'propose'); assert.equal(item.short, '혼담'); assert.equal(item.run, 'pickCourt');
  const one = two.filter(c => c.id === 'move' || c.target?.resident === 'res-1');
  assert.deepEqual(collapseCourt(one), one);
  assert.deepEqual(collapseCourt([ch('move', undefined, '이동')]).map(c => c.id), ['move']);
});

test('혼담 단계 함수: 대상 목록·켜짐·방법 목록', () => {
  const list = [ch('court', {resident: 'res-1'}, '나린 덕담 건네기', false), ch('letter', {resident: 'res-1'}, '나린 시문 보내기', false),
    ch('court', {person: 'kin-9'}, '해돌이슬재 덕담 건네기', true), ch('wedding', {person: 'kin-9'}, '해돌이슬재 혼례', false)];
  const targets = courtTargets(list);
  assert.deepEqual(targets.map(t => [t.key, t.name, t.enabled]), [['r:res-1', '나린', false], ['p:kin-9', '해돌이슬재', true]]);
  const items = courtTargetItems(list);
  assert.equal(items[0].glyph, 'family'); assert.equal(items[0].enabled, false);
  assert.equal(items[1].short, '해돌이슬'); assert.equal(items[1].run, 'court:p:kin-9');
  assert.deepEqual(courtWaysFor(list, 'p:kin-9').map(c => c.id), ['court', 'wedding']);
  assert.equal(collapseCourt(list).filter(c => c.social).length, 1);
  assert.equal(collapseCourt(list.map(c => ({...c, enabled: false})))[0].enabled, false);
});

test('seatIn·seatOut: 아이콘·짧은 이름이 있고 행동 바에서는 뺀다', () => {
  assert.equal(icons2.seatIn, 'plus'); assert.equal(icons2.seatOut, 'close');
  assert.equal(shorts2.seatIn, '넣기'); assert.equal(shorts2.seatOut, '빼기');
  assert.ok(sheetOnly.has('seatIn') && sheetOnly.has('seatOut'));
});
