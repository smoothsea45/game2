// 3.7-1 화면: 변동 스냅숏·차이, 떠오름 칩 묶음, 짧은 이름, 능력 이름. 엔진·저장은 건드리지 않는다.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, tick} from '../simulation.mjs';
import {address} from '../engine/ledger.mjs';
import {items} from '../data/items.mjs';
import {actions} from '../engine/actions.mjs';
import '../engine/trade.mjs';
import {glyphs} from '../icons.js';
import {actionIcon, actionShort} from '../action-bar.js';
import {abilityEffects, abilityNames} from '../family-panel.js';
import {PURSE, anchorIcon, createFloaters, deltaText, diffSnapshots, snapshotOf} from '../floats.js';

test('snapshotOf: 내 건물 재고·인물 짐·가주 지갑만, 시장 재고는 제외', () => {
  const s = fresh();
  const snap = snapshotOf(s, 'master');
  assert.equal(snap['place:workshop'].bark, 4);
  assert.equal(snap['person:master'][PURSE], s.families.player.purse);
  assert.ok(!Object.keys(snap).some(a => a.startsWith('place:rival')));
  s.ledger.produce(address('player', '', 'porter', 'paper'), 3);
  assert.equal(snapshotOf(s, 'master')['person:porter'].paper, 3);
});

test('diffSnapshots: 생산 한 번 = 공방 닥 -1·한지 +4, 지갑 변동, 순서 고정', () => {
  const s = fresh();
  const before = snapshotOf(s, 'master');
  assert.ok(command(s, 'apprentice', 'produce').ok);
  for (let i = 0; i < 400; i++) tick(s, 0.5);
  const diff = diffSnapshots(before, snapshotOf(s, 'master'));
  const at = (anchor, item) => diff.find(d => d.anchor === anchor && d.item === item)?.delta;
  assert.equal(at('place:workshop', 'bark'), -1);
  assert.equal(at('place:workshop', 'paper'), 4);
  assert.deepEqual(diff, diffSnapshots(before, snapshotOf(s, 'master')));
  assert.deepEqual(diffSnapshots({}, {}), []);
  assert.deepEqual(diffSnapshots({'person:a': {paper: 2}}, {'person:a': {paper: 2}}), []);
  const base = snapshotOf(s, 'master');
  s.families.player.purse += 7;
  assert.equal(diffSnapshots(base, snapshotOf(s, 'master')).find(d => d.item === PURSE).delta, 7);
});

test('deltaText와 아이콘: 부호·물품·곡식', () => {
  assert.equal(deltaText(4), '+4'); assert.equal(deltaText(-1), '−1');
  for (const key of [...Object.keys(items), PURSE]) assert.ok(glyphs[anchorIcon(key)], key);
});

// 최소 DOM 대역: createFloaters가 쓰는 만큼만.
function fakeDom() {
  const mk = tag => ({tag, className: '', dataset: {}, style: {}, children: [], textContent: '', offsetWidth: 1,
    get lastChild() { return this.children.at(-1); }, append(...n) { this.children.push(...n); n.forEach(c => { c.parent = this; }); },
    setAttribute() {}, remove() { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); }});
  globalThis.document = {createElement: mk, createElementNS: (ns, tag) => mk(tag)};
  return mk('div');
}
test('createFloaters: 첫 호출은 기준만, 같은 앵커 변동은 한 묶음으로 합치고 0이 되면 지운다', () => {
  const layer = fakeDom(), timers = [];
  const s = fresh();
  const f = createFloaters(layer, () => ({x: 100, y: 100}), {setTimer: fn => { timers.push(fn); return timers.length; }, clearTimer: () => {}});
  assert.equal(f.update(s, 'master'), 0); assert.equal(f.count(), 0);
  s.ledger.consume(address('player', 'workshop', 'shelf', 'bark'), 1);
  s.ledger.produce(address('player', 'workshop', 'shelf', 'paper'), 4);
  assert.equal(f.update(s, 'master'), 2);
  assert.equal(f.count(), 1);
  const group = layer.children[0];
  assert.deepEqual(group.children.map(c => c.lastChild.textContent).sort(), ['+4', '−1']);
  s.ledger.consume(address('player', 'workshop', 'shelf', 'paper'), 1);
  f.update(s, 'master');
  assert.equal(f.count(), 1); assert.equal(layer.children.length, 1);
  assert.ok(group.children.some(c => c.lastChild.textContent === '+3'));
  // 반대 변동으로 0이 되면 칩이 사라진다
  s.ledger.produce(address('player', 'workshop', 'shelf', 'bark'), 1);
  f.update(s, 'master');
  assert.equal(group.children.length, 1);
  // 다른 게임 객체(불러오기·새 게임)면 기준만 다시 잡는다
  const t = fresh(); t.ledger.consume(address('player', 'workshop', 'shelf', 'bark'), 2);
  assert.equal(f.update(t, 'master'), 0); assert.equal(f.count(), 0);
  // 화면 밖 앵커는 그리지 않는다
  const g = createFloaters(fakeDom(), () => null);
  g.update(s, 'master'); s.ledger.produce(address('player', 'workshop', 'shelf', 'bark'), 1);
  assert.equal(g.update(s, 'master'), 1); assert.equal(g.count(), 0);
});

test('createFloaters: 가까운 묶음은 위로 쌓는다', () => {
  const layer = fakeDom();
  const s = fresh();
  const f = createFloaters(layer, () => ({x: 50, y: 200}), {setTimer: () => 1, clearTimer: () => {}});
  f.update(s, 'master');
  s.ledger.produce(address('player', 'workshop', 'shelf', 'bark'), 1);
  s.ledger.produce(address('player', '', 'porter', 'paper'), 2);
  f.update(s, 'master');
  const tops = layer.children.map(g => Number(g.style.top.replace('px', ''))).sort((a, b) => a - b);
  assert.equal(tops.length, 2); assert.ok(tops[1] - tops[0] >= 20);
});

test('짧은 이름: 모든 행동에 4자 이하가 있고, 능력 이름은 8종·효과 한 줄', () => {
  for (const name of Object.keys(actions)) assert.ok(actionShort[name], '행동 ' + name);
  for (const name of Object.keys(actionIcon)) assert.ok(actionShort[name], name);
  for (const [name, text] of Object.entries(actionShort)) assert.ok([...text].length <= 4, name + ' ' + text);
  assert.equal(abilityNames.vigor, '힘');
  assert.equal(abilityNames.stamina, '체질');
  assert.equal(Object.keys(abilityNames).length, 8);
  assert.deepEqual(Object.keys(abilityEffects), Object.keys(abilityNames));
});
