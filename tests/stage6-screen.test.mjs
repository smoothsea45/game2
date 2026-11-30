// 6-4 화면: 송사 패널 뷰 모델(사건 카드·고소 후보·버튼 이유·재판 일정·형 집행), 다툼·판결 떠오름 칩 상태 차이, 가문 패널 형 집행 칩,
// 행동 바 접기(구타·강탈·탐문·검험·속전·고소)와 짧은 이름, 새 아이콘. DOM 밖의 순수 함수만 시험한다(DOM은 bench/screens-stage6.mjs가 브라우저에서 본다).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, options, tick} from '../simulation.mjs';
import {trialAfter} from '../engine/court.mjs';
import {clock} from '../engine/steps.mjs';
import {doorstep} from '../world.mjs';
import {glyphs} from '../icons.js';
import {CRIME, actionIcon, actionShort, collapseCrimes, crimeItems, optionItem} from '../action-bar.js';
import {accusedChoices, caseSnapshot, courtChips, courtPanel, noSpace, quarrelPeople, sentenceChip, verdictChipText} from '../court-view.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const stand = (s, id, place) => Object.assign(person(s, id), doorstep(id, place), {at: place, target: null, path: [], plans: [], status: '명령 대기'});
function mk(s, over = {}) {
  const c = {id: 'case-' + s.counters.cases, crime: 'rob', at: s.time, town: 'hanseong', place: 'market', pos: {x: 16, z: 4}, culprit: 'rival', family: 'rival',
    victim: 'porter', victimFamily: 'player', building: null, harm: 10, loot: null, ruined: null, caught: false, seen: over.found ?? [], found: [], inspected: null, asked: null, stay: null,
    suit: null, verdict: null, ...over};
  s.counters.cases += 1;
  s.cases.push(c);
  return c;
}
const bench = () => { const s = fresh(); s.time = 700; return s; };
const verdict = (over = {}) => ({at: 800, guilty: false, dismissed: false, score: 0, parts: {witness: 0, caught: 0, loot: 0, plea: 0}, grade: null, against: null, falseAccuser: false, pending: null, paid: false, ...over});

test('떠오름: 새 구타·강탈 사건은 범인·피해자 위에 다툼 칩, 훼방·매리와 남의 사건은 칩이 없다', () => {
  const s = bench();
  const prev = caseSnapshot(s);
  assert.deepEqual(courtChips(prev, s), []);
  const c = mk(s);
  const chips = courtChips(prev, s);
  assert.deepEqual(chips.map(x => [x.anchor, x.text, x.kind]), [['person:rival', '다툼', 'quarrel'], ['person:porter', '다툼', 'quarrel']]);
  assert.equal(new Set(chips.map(x => x.key)).size, 2);
  assert.deepEqual(quarrelPeople(prev, s), ['rival', 'porter']);
  const next = caseSnapshot(s);
  assert.deepEqual(courtChips(next, s), [], '이미 본 사건은 다시 칩을 내지 않는다');
  assert.deepEqual(quarrelPeople(next, s), []);
  const w = mk(s, {crime: 'wreck', culprit: 'rival', victim: null});
  assert.deepEqual(courtChips(next, s), [], '훼방은 다툼이 아니다');
  assert.deepEqual(quarrelPeople(next, s), []);
  // 플레이어가 모르는 사건(최 가문이 박 가문 사람을 구타): 칩 없음
  const mid = caseSnapshot(s);
  mk(s, {crime: 'beat', culprit: 'choeHauler', family: 'choe', victim: 'rivalCrafter', victimFamily: 'rival'});
  assert.deepEqual(courtChips(mid, s), []);
  assert.equal(c.id, 'case-0');
  assert.ok(w);
});

test('떠오름: 판결 칩 — 유죄 등급(공백 뺌)·무죄·무고·기각, 벌받는 사람 위', () => {
  const s = bench();
  const c = mk(s);
  c.suit = {plaintiff: 'master', accused: 'rival', filed: 700, trial: trialAfter(700)};
  const prev = caseSnapshot(s);
  c.verdict = verdict({guilty: true, grade: 'rod100', against: 'rival', score: 8});
  let chips = courtChips(prev, s);
  assert.deepEqual(chips.map(x => [x.anchor, x.text, x.kind, x.verdict]), [['person:rival', '유죄 장100', 'verdict', 'guilty']]);
  assert.equal(noSpace('도 2일'), '도2일');
  c.verdict = verdict();
  assert.equal(courtChips(prev, s)[0].text, '무죄');
  assert.equal(courtChips(prev, s)[0].anchor, 'person:rival', '무죄는 피고 위');
  c.verdict = verdict({falseAccuser: true, grade: 'exile', against: 'master'});
  chips = courtChips(prev, s);
  assert.deepEqual([chips[0].anchor, chips[0].text], ['person:master', '무고 유배']);
  c.verdict = verdict({dismissed: true});
  assert.equal(courtChips(prev, s)[0].text, '기각');
  assert.equal(verdictChipText(verdict({guilty: true, grade: 'labor'})), '유죄 도2일');
  assert.deepEqual(courtChips(caseSnapshot(s), s), [], '판결이 난 뒤에는 다시 내지 않는다');
});

test('송사 패널: 사건이 없으면 빈 안내, 있으면 카드(죄목·범인 모름·증거 칸 4개·기한 막대)', () => {
  const s = bench();
  let v = courtPanel(s);
  assert.equal(v.empty, true);
  assert.deepEqual(v.cards, []);
  const c = mk(s, {seen: ['choeHauler', 'choeCrafter'], harm: 10, loot: {item: 'paper', qty: 2}});
  v = courtPanel(s);
  assert.equal(v.empty, false);
  const card = v.cards[0];
  assert.equal(card.id, c.id);
  assert.equal(card.name, '강탈');
  assert.equal(card.culprit, '모름', '본 사람도 없고 현행범도 아니면 범인을 모른다');
  assert.equal(card.culpritKnown, false);
  assert.deepEqual(card.chips.map(x => x.key), ['witness', 'caught', 'loot', 'inspect']);
  assert.equal(card.chips[0].label, '증인 0/2');
  assert.equal(card.chips[2].on, true);
  assert.equal(card.chips[3].label, '검험 전');
  assert.equal(card.roleText, '피해');
  const dl = card.bars.find(b => b.key === 'deadline'), ins = card.bars.find(b => b.key === 'inspect');
  assert.ok(dl.fraction > 0.99 && dl.fraction <= 1, '막 생긴 사건은 기한이 가득 찬다');
  assert.ok(ins.fraction > 0.99);
  s.time += 180;
  const half = courtPanel(s).cards[0];
  assert.ok(Math.abs(half.bars.find(b => b.key === 'inspect').fraction - 0.5) < 0.01);
  s.time += 1000;
  const late = courtPanel(s).cards[0];
  assert.equal(late.bars.find(b => b.key === 'deadline').expired, true);
  assert.equal(late.bars.find(b => b.key === 'deadline').fraction, 0);
  c.caught = true; c.found = ['choeHauler'];
  const known = courtPanel(s).cards[0];
  assert.match(known.culprit, /^박만길 · /);
  assert.equal(known.chips[0].label, '증인 1/2');
  assert.equal(known.chips[1].on, true);
});

test('송사 패널: 고소 버튼은 관아에 선 가문 사람이 없으면 꺼지고 이유가 나온다, 서면 켜지고 피고 후보는 다른 가문 성인만', () => {
  const s = bench();
  stand(s, 'master', 'market');
  const c = mk(s);
  let card = courtPanel(s).cards[0];
  const sue = () => card.buttons.find(b => b.id === 'sue');
  assert.equal(sue().enabled, false);
  assert.match(sue().detail, /관아/);
  assert.deepEqual(card.accusable, []);
  assert.equal(card.buttons.find(b => b.id === 'inspect').enabled, false, '피해자가 관아에 없으면 검험이 꺼진다');
  stand(s, 'master', 'gwana');
  card = courtPanel(s).cards[0];
  assert.equal(sue().enabled, true);
  assert.equal(sue().person, 'master');
  assert.ok(card.accusable.length >= 2);
  assert.ok(card.accusable.every(q => q.family !== 'player'));
  assert.ok(card.accusable.some(q => q.id === 'rival' && q.enabled && q.familyName === s.families.rival.name));
  assert.equal(new Set(card.accusable.map(q => q.id)).size, card.accusable.length);
  // 고소를 하면 고소 버튼이 사라지고 재판 일정이 보인다
  assert.ok(command(s, 'master', 'sue', {case: c.id, accused: 'rival'}).ok);
  const v = courtPanel(s);
  assert.equal(v.cards[0].buttons.some(b => b.id === 'sue'), false);
  assert.equal(v.trials.length, 1);
  assert.match(v.trials[0].text, /원고 .+ · 피고 .+/);
  assert.match(v.cards[0].trial, /^재판 .+ · 원고 .+ · 피고 .+/);
  assert.equal(accusedChoices(s, c.id, []).length, 0);
});

test('송사 패널: 탐문 버튼 이유 전달, 판결 사건은 판결 한 줄·속전 버튼', () => {
  const s = bench();
  const c = mk(s, {seen: ['choeHauler']});
  stand(s, 'master', 'gwana');
  let card = courtPanel(s).cards[0];
  const ask = card.buttons.find(b => b.id === 'inquire');
  assert.equal(ask.enabled, false);
  assert.match(ask.detail, /물어야/);
  stand(s, 'master', 'market');
  card = courtPanel(s).cards[0];
  assert.equal(card.buttons.find(b => b.id === 'inquire').enabled, true);
  // 플레이어 가문 사람이 장 60을 맞을 처지(속전 창 안)
  c.suit = {plaintiff: 'rival', accused: 'master', filed: 700, trial: 720};
  c.verdict = verdict({guilty: true, grade: 'rod60', against: 'master', score: 8, parts: {witness: 2, caught: 0, loot: 0, plea: 0}, pending: s.time + 20});
  card = courtPanel(s).cards[0];
  assert.match(card.verdictLine, /^장 60 · /);
  assert.equal(card.verdictKind, 'guilty');
  assert.ok(card.roles.includes('accused'));
  const pay = card.buttons.find(b => b.id === 'ransom');
  assert.ok(pay, 'ransom button');
  assert.equal(pay.enabled, true);
  assert.equal(card.buttons.some(b => b.id === 'inquire' || b.id === 'sue'), false, '판결 난 사건엔 탐문·고소 없음');
});

test('송사 패널: 형 집행 중 목록(남은 일수)과 가문 패널 칩', () => {
  const s = bench();
  const p = person(s, 'master');
  p.sentence = {grade: 'labor', until: s.time + 2 * 360, place: 'gwana'};
  let v = courtPanel(s);
  assert.equal(v.empty, false);
  assert.match(v.serving[0].text, /도 2일 · 남은 2일$/);
  let chip = sentenceChip(s, p);
  assert.equal(chip.text, '노역 2일');
  assert.equal(chip.exile, false);
  s.time += 360;
  assert.equal(sentenceChip(s, p).text, '노역 1일');
  p.sentence = {grade: 'exile', until: s.time + 4 * 360, place: null};
  chip = sentenceChip(s, p);
  assert.equal(chip.text, '유배 4일'); assert.equal(chip.exile, true);
  assert.equal(sentenceChip(s, person(s, 'porter')), null);
});

test('행동 바: 구타·강탈은 대상이 하나여도 한 칸으로 접고 둘째 단계에 근처 사람(이름 ≤ 4자)', () => {
  const s = bench();
  stand(s, 'master', 'market'); stand(s, 'rival', 'market'); stand(s, 'choeHauler', 'market');
  const choices = options(s, 'master');
  const beats = choices.filter(c => c.id === 'beat');
  assert.ok(beats.length >= 2, '근처 사람마다 선택지');
  const out = collapseCrimes(choices);
  assert.equal(out.filter(c => c.id === 'beat').length, 1);
  assert.equal(out.filter(c => c.id === 'rob').length, 1);
  const folded = out.find(c => c.id === 'beat');
  assert.equal(folded.social, 'pickBeat'); assert.equal(folded.count, beats.length);
  const item = optionItem(folded);
  assert.equal(item.short, '구타'); assert.equal(item.glyph, 'fist'); assert.equal(item.run, 'pickBeat');
  const second = crimeItems(choices, 'beat');
  assert.equal(second.length, beats.length);
  for (const i of second) { assert.ok([...i.short].length <= 4 && i.short.length > 0); assert.equal(i.run.id, 'beat'); assert.ok(i.run.target.person); }
  assert.deepEqual(second.map(i => i.key).length, new Set(second.map(i => i.key)).size);
  assert.equal(out.length, choices.length - beats.length + 1 - choices.filter(c => c.id === 'rob').length + 1);
});

test('행동 바: 탐문·검험·속전은 사건이 둘 이상일 때만 접고, 고소는 한 칸으로 접어 송사 패널을 연다', () => {
  const s = bench();
  stand(s, 'master', 'gwana');
  const a = mk(s, {seen: ['choeHauler']}), b = mk(s, {crime: 'beat', at: s.time - 10});
  const choices = options(s, 'master');
  assert.equal(choices.filter(c => c.id === 'inquire').length, 2);
  const out = collapseCrimes(choices);
  const ask = out.find(c => c.id === 'inquire');
  assert.equal(ask.social, 'pickInquire'); assert.equal(ask.count, 2);
  const items = crimeItems(choices, 'inquire');
  assert.equal(items.length, 2);
  for (const i of items) assert.ok([...i.short].length <= 4, i.short);
  assert.deepEqual(items.map(i => i.short).sort(), ['강탈' + clockDay(s, a), '구타' + clockDay(s, b)].map(x => x + '일').map(x => [...x].slice(0, 4).join('')).sort());
  delete person(s, 'porter').job; stand(s, 'porter', 'gwana');
  const own = options(s, 'porter'), inspects = own.filter(c => c.id === 'inspect');
  assert.equal(inspects.length, 2, '검험: 피해자 본인이 관아에 있다');
  assert.equal(collapseCrimes(own).filter(c => c.id === 'inspect').length, 1);
  assert.equal(collapseCrimes(own).find(c => c.id === 'inspect').social, 'pickInspect');
  const sues = choices.filter(c => c.id === 'sue');
  assert.ok(sues.length > 2, '사건×피고 선택지');
  assert.equal(out.filter(c => c.id === 'sue').length, 1);
  assert.equal(out.find(c => c.id === 'sue').social, 'openCourt');
  assert.equal(optionItem(out.find(c => c.id === 'sue')).glyph, 'drum');
  // 사건 하나면 탐문은 그대로 둔다
  s.cases.pop();
  const one = collapseCrimes(options(s, 'master'));
  assert.equal(one.filter(c => c.id === 'inquire').length, 1);
  assert.equal(one.find(c => c.id === 'inquire').social, undefined);
});
const clockDay = (s, c) => clock({time: c.at}).day;

test('아이콘: 새 그림 이름이 있고 행동 바가 임시 그림을 더는 쓰지 않는다, 짧은 이름 ≤ 4자', () => {
  for (const name of ['scrollSeal', 'fist', 'snatch', 'jar', 'ear', 'lens', 'drum', 'ransom', 'shield']) assert.match(glyphs[name] ?? '', /^M/, name);
  const own = ['beat', 'rob', 'wreck', 'hireGuard', 'inquire', 'inspect', 'sue', 'ransom'].map(id => actionIcon[id]);
  assert.equal(new Set(own).size, own.length, '행동마다 다른 그림');
  assert.ok(own.every(g => !['thorn', 'hand', 'close', 'hire', 'book', 'seal', 'scroll', 'gift'].includes(g)));
  for (const d of Object.values(CRIME)) assert.ok([...d.short].length <= 4);
  for (const id of Object.keys(CRIME)) assert.ok([...actionShort[id]].length <= 4);
});

test('시간이 흘러도 courtPanel은 상태를 바꾸지 않는다(읽기 전용)', () => {
  const s = bench();
  stand(s, 'master', 'gwana');
  mk(s);
  const before = JSON.stringify(s);
  courtPanel(s); courtPanel(s);
  assert.equal(JSON.stringify(s), before);
  tick(s, 0);
});
