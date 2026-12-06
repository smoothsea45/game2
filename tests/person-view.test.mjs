// E-3 B: 인물 카드·레벨업 카드·일꾼 후보·셈 줄의 순수 뷰.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, command, personView} from '../simulation.mjs';
import {personCard, levelCard, hireCards, tradeLine, forecastText, effectLine, craftSecondsOf, pct, abilityOrder} from '../person-view.mjs';
import {collapseHire} from '../action-bar.js';
import {levelXp} from '../engine/growth.mjs';
import {workshopCard} from '../workshop-view.mjs';

const core = () => fresh(undefined, 'core');
const apprentice = s => s.people.find(p => p.family === 'player' && !p.head && p.job?.as === 'crafter') ?? s.people.find(p => p.family === 'player' && !p.head);

test('pct: 부호와 0', () => {
  assert.equal(pct(0.07), '+7%'); assert.equal(pct(-0.05), '−5%'); assert.equal(pct(0), '0%');
});

test('personCard: 능력 8개·효과 줄·단계 글', () => {
  const s = core(), a = apprentice(s);
  const c = personCard(s, a.id);
  assert.deepEqual(c.abilities.map(x => x.key), abilityOrder);
  assert.equal(c.abilities.length, 8);
  assert.ok(c.level.text.startsWith('단계 1'));
  assert.equal(c.level.pending, 0);
  a.abilities.craft = 7;
  assert.ok(personCard(s, a.id).effects.some(e => e.key === 'craft' && /뜨기 \d+초/.test(e.text)));
  assert.equal(personCard(s, 'nobody'), null);
});

test('손재주가 높으면 뜨기 초가 줄고, 낮으면 늘어난다', () => {
  const s = core(), a = apprentice(s);
  a.abilities.craft = 7; const fast = craftSecondsOf(s, a);
  a.abilities.craft = 3; const mid = craftSecondsOf(s, a);
  a.abilities.craft = 1; const slow = craftSecondsOf(s, a);
  assert.ok(fast < mid && mid < slow, [fast, mid, slow].join());
});

test('effectLine: 셈·기력·매력(가주만)·눈치', () => {
  const s = core(), head = s.people.find(p => p.head), a = apprentice(s);
  head.abilities.trade = 10; assert.match(effectLine(s, head, 'trade'), /사기 −12%.*팔기 \+15%/);
  head.abilities.charm = 5; assert.match(effectLine(s, head, 'charm'), /^손님 \+/);
  a.abilities.charm = 5; assert.equal(effectLine(s, a, 'charm'), '');
  head.abilities.insight = 5; assert.equal(effectLine(s, head, 'insight'), '내일 시세 보임');
  head.abilities.insight = 4; assert.equal(effectLine(s, head, 'insight'), '');
  assert.match(effectLine(s, a, 'vigor'), /^짐 칸 \d/);
});

test('levelCard: 경험치가 없으면 null, 넘으면 카드 3장, 고르면 다음으로', () => {
  const s = core(), a = apprentice(s), head = s.people.find(p => p.head);
  assert.equal(levelCard(s), null);
  a.growth.xp = levelXp(1);
  const c = levelCard(s);
  assert.equal(c.person, a.id); assert.equal(c.cards.length, 3); assert.equal(c.stage, 2);
  assert.ok(c.cards.every(x => x.title));
  const before = JSON.stringify(a.abilities) + a.traits.join();
  assert.ok(personCard(s, a.id).level.text.includes('고를 카드 1장'));
  const r = command(s, head.id, 'levelUp', {person: a.id, pick: 0});
  assert.ok(r.ok, r.message);
  assert.notEqual(JSON.stringify(a.abilities) + a.traits.join(), before);
  assert.equal(levelCard(s), null);
  assert.equal(personView(s, a).growth.level, 1);
});

test('hireCards: 후보 3명, 뽑으면 taken', () => {
  const s = core();
  const cards = hireCards(s);
  assert.equal(cards.length, 3);
  assert.ok(cards.every(c => c.abilities.length === 8 && c.wage > 0 && !c.taken));
  assert.equal(new Set(cards.map(c => c.name)).size, 3);
});

test('tradeLine: 셈 3이면 null, 10이면 사기 −12% · 팔기 +15%', () => {
  const s = core(), head = s.people.find(p => p.head);
  head.abilities.trade = 3; assert.equal(tradeLine(s, head), null);
  head.abilities.trade = 10;
  const l = tradeLine(s, head);
  assert.equal(l.buy, '셈 −12%'); assert.equal(l.sell, '셈 +15%');
});

test('forecastText', () => {
  assert.equal(forecastText('up'), '내일 오를 듯 ↑'); assert.equal(forecastText('down'), '내일 내릴 듯 ↓'); assert.equal(forecastText(null), '');
});

test('collapseHire: 후보 선택지를 한 칸으로 접는다', () => {
  const ch = [{id: 'move', enabled: true}, {id: 'hire', target: {candidate: 0}, enabled: true}, {id: 'hire', target: {candidate: 1}, enabled: false}, {id: 'hire', target: {candidate: 2}, enabled: true}];
  const out = collapseHire(ch);
  assert.equal(out.length, 2);
  assert.equal(out[1].social, 'openHire'); assert.equal(out[1].enabled, true);
  assert.deepEqual(collapseHire([{id: 'hire', enabled: true}]), [{id: 'hire', enabled: true}]);   // full 옛 고용은 그대로
});

test('공방 일꾼 칩에 손재주 줄(core)', () => {
  const s = core();
  const card = workshopCard(s, 'workshop');
  assert.ok(card.workers.every(w => /^손재주 \d/.test(w.skill)), JSON.stringify(card.workers.map(w => w.skill)));
});
