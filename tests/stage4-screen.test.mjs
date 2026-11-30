// 4-4 화면: 짧은 이름·아이콘·행동 접기, 호감 얼굴·이웃 줄·부탁 카드·평판·소문 줄 뷰 모델, 떠오름 칩의 상태 차이(본 칩과 들은 칩이 시간차로 따로 뜸),
// 장식 주민 위상(낮은 화질 일부만 그려도 같은 사람). 엔진·저장은 건드리지 않는다.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, neighborsAt, options, relationsView, requestsAt, tick} from '../simulation.mjs';
import {actions} from '../engine/actions.mjs';
import '../engine/trade.mjs';
import {glyphs} from '../icons.js';
import {actionIcon, actionShort, collapseSocial, optionItem, slanderItems} from '../action-bar.js';
import {faceGlyph, faceOf, neighborRows, opinionChips, opinionSnapshot, reputationFace, reputationText, requestCard, rumorChips, rumorLine, rumorSnapshot, signed} from '../social-view.mjs';
import {addOpinion} from '../engine/relations.mjs';
import {neighbors} from '../data/neighbors.mjs';
import {relations as rules} from '../data/relations.mjs';
import {walkerList, walkerPaths, nearMarket, walkerAt} from '../walkers.mjs';
import {places} from '../world.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const advanceTo = (s, time) => { while (s.time < time - 1e-9) tick(s, Math.min(0.5, time - s.time)); };
const nameOf = s => f => s.families[f].name;

// 가주가 한성 시장에서 선물·헐뜯기를 고를 수 있는 때까지.
function atMarket() {
  const s = fresh();
  assert.ok(command(s, 'master', 'move', 'market').ok);
  for (let i = 0; i < 4000 && !options(s, 'master').some(c => c.id === 'slander'); i++) tick(s, 0.5);
  assert.equal(person(s, 'master').at, 'market');
  return s;
}

// ---- 짧은 이름·아이콘 ----------------------------------------------------------------
test('짧은 이름: 4자 이하, 서로 겹치지 않고, 4단계 행동 4종은 전용 아이콘이다', () => {
  const values = Object.values(actionShort);
  for (const [name, text] of Object.entries(actionShort)) assert.ok([...text].length <= 4, name + ' ' + text);
  assert.equal(new Set(values).size, values.length, '중복: ' + values.filter((v, i) => values.indexOf(v) !== i));
  for (const name of Object.keys(actions)) assert.ok(actionShort[name], '행동 ' + name);
  assert.equal(actionShort.present, '선물'); assert.equal(actionShort.slander, '헐뜯기');
  assert.equal(actionShort.promise, '약속'); assert.equal(actionShort.deliver, '납품');
  assert.notEqual(actionShort.contract, actionShort.deliver);
  assert.deepEqual([actionIcon.present, actionIcon.slander, actionIcon.promise, actionIcon.deliver], ['bojagi', 'thorn', 'pinky', 'jige']);
  for (const g of ['bojagi', 'thorn', 'pinky', 'jige', 'faceUp', 'faceMid', 'faceDown', 'rumor']) assert.match(glyphs[g] ?? '', /^M/, g);
  for (const g of ['gift', 'hand', 'book', 'unload']) assert.ok(glyphs[g], '기존 ' + g + '는 다른 행동이 계속 쓴다');
});

test('선물·헐뜯기는 대상마다 버튼이 늘지 않고 한 칸으로 접힌다', () => {
  const s = atMarket();
  const choices = options(s, 'master');
  assert.ok(choices.filter(c => c.id === 'slander').length >= 2, '가문이 둘 이상');
  const folded = collapseSocial(choices);
  assert.equal(folded.filter(c => c.id === 'slander').length, 1);
  assert.equal(folded.filter(c => c.id === 'present').length <= 1, true);
  const gift = folded.find(c => c.id === 'slander'), item = optionItem(gift);
  assert.equal(item.key, '@pickSlander'); assert.equal(item.short, '헐뜯기'); assert.equal(item.glyph, 'thorn'); assert.equal(item.run, 'pickSlander');
  assert.equal(item.enabled, choices.some(c => c.id === 'slander' && c.enabled));
  // 다음 단계: 가문마다 한 칸 + 4자 이하 이름, 실제 명령은 그대로
  const step = slanderItems(choices);
  assert.equal(step.length, choices.filter(c => c.id === 'slander').length);
  for (const i of step) assert.ok([...i.short].length <= 4 && i.run.id === 'slander' && i.run.target.family);
  // 접지 않는 행동은 그대로 남는다
  assert.deepEqual(folded.filter(c => !c.social).map(c => c.id), choices.filter(c => c.id !== 'slander' && c.id !== 'present').map(c => c.id));
});

// ---- 호감 얼굴 ---------------------------------------------------------------------
test('호감 얼굴: ±10에서 웃음·찌푸림, 사이는 보통, 부호 문자', () => {
  assert.deepEqual([-100, -10, -9, 0, 9, 10, 100].map(faceOf), ['frown', 'frown', 'plain', 'plain', 'plain', 'smile', 'smile']);
  assert.deepEqual([12, 0, -3].map(faceGlyph), ['faceUp', 'faceMid', 'faceMid']);
  assert.equal(faceGlyph(-20), 'faceDown');
  assert.deepEqual([8, 0, -8].map(signed), ['+8', '0', '−8']);
  assert.equal(reputationText({hanseong: 12, yangju: -3}), '한성 +12 · 양주 −3');
  assert.equal(reputationFace({hanseong: 30, yangju: 10}), 'smile'); assert.equal(reputationFace({hanseong: -30, yangju: 0}), 'frown');
});

test('이웃 줄: 읽기 함수 그대로, 선물 선택지는 그 이웃에게 맞고 이유가 든다', () => {
  const s = atMarket();
  const list = neighborsAt(s, 'market');
  assert.equal(list.length, 4);
  addOpinion(s, list[0].id, 'player', 15); addOpinion(s, list[1].id, 'player', -12);
  const rows = neighborRows(neighborsAt(s, 'market'), options(s, 'master'), {atMarket: true});
  assert.deepEqual(rows.map(r => r.id), neighbors.filter(n => n.town === 'hanseong').map(n => n.id));
  assert.deepEqual([rows[0].face, rows[1].face, rows[2].face], ['smile', 'frown', 'plain']);
  assert.equal(rows[0].text, '+15'); assert.equal(rows[1].text, '−12'); assert.equal(rows[0].initial, rows[0].name[0]);
  for (const r of rows) {
    assert.equal(r.here, neighborsAt(s, 'market').find(n => n.id === r.id).here);
    const option = options(s, 'master').find(c => c.id === 'present' && c.target.holder === r.id);
    assert.equal(r.gift.enabled, Boolean(option?.enabled));
    assert.deepEqual(r.gift.target, {holder: r.id});
    assert.ok(r.gift.detail.length > 0);
    if (!r.here) assert.match(r.gift.detail, /장터에 없습니다/);
  }
  assert.ok(rows.some(r => r.gift.enabled) || rows.every(r => !r.here), '장터에 있는 이웃에게는 선물할 수 있다');
  // 가주가 시장에 없으면 이유가 말해 준다
  const away = neighborRows(neighborsAt(s, 'market'), [], {atMarket: false}).find(r => r.here);
  if (away) assert.match(away.gift.detail, /시장에 있어야/);
});

// ---- 부탁 카드 ---------------------------------------------------------------------
test('부탁 카드: 이웃·물품·수량·보상·남은 시간 막대·받은 가문, 버튼은 가능할 때만 활성', () => {
  const s = atMarket();
  advanceTo(s, 650);
  const request = requestsAt(s, 'market')[0];
  assert.ok(request, '3일째 아침 한성 부탁');
  let card = requestCard(request, options(s, 'master'), nameOf(s));
  assert.deepEqual([card.neighbor, card.item, card.qty, card.reward], [request.neighbor, request.item, request.qty, request.reward]);
  assert.equal(card.initial, request.neighbor[0]);
  assert.ok(card.fraction > 0.9 && card.fraction <= 1, '막대: ' + card.fraction);
  assert.equal(card.taker, null);
  const [promise, deliver] = card.buttons;
  assert.deepEqual([promise.order, deliver.order], ['promise', 'deliver']);
  assert.equal(promise.enabled, true); assert.equal(deliver.enabled, false);
  assert.deepEqual(promise.target, {request: request.id});
  assert.match(deliver.detail, /약속한 부탁만/);
  // 약속하면 내 약속, 약속 버튼은 닫히고 납품 이유가 달라진다(짐이 모자람)
  assert.ok(command(s, 'master', 'promise', {request: request.id}).ok);
  card = requestCard(requestsAt(s, 'market')[0], options(s, 'master'), nameOf(s));
  assert.equal(card.taker, '내 약속'); assert.equal(card.mine, true);
  assert.equal(card.buttons[0].enabled, false);
  assert.equal(card.buttons[1].enabled, false);
  assert.ok(card.buttons[1].detail.length > 0);
  // 시간이 줄면 막대도 준다
  const early = card.fraction;
  advanceTo(s, 650 + 200);
  const later = requestCard(requestsAt(s, 'market')[0] ?? request, options(s, 'master'), nameOf(s));
  assert.ok(later.fraction < early);
  // 시장에 없는 인물이면 약속 이유가 시장에 서라고 한다
  const idle = requestCard(request, [], nameOf(s));
  assert.equal(idle.buttons[0].enabled, false); assert.match(idle.buttons[0].detail, /시장에 있어야/);
});

// ---- 평판 줄·소문 줄 ------------------------------------------------------------------
test('소문 줄: 문구는 data/relations.mjs words, 본 n · 들은 m', () => {
  const s = atMarket();
  assert.ok(command(s, 'master', 'slander', {family: 'rival'}).ok);
  for (let i = 0; i < 64 * 30 && s.rumors.length === 0; i++) tick(s, 1 / 64);
  const view = relationsView(s, 'player').rumors[0];
  const line = rumorLine(view, nameOf(s));
  assert.equal(line.text, "한성 · 우리 집안이 박 가문을 헐뜯었다");
  assert.equal(line.counts, '본 ' + view.seen + ' · 들은 0');
  assert.equal(line.open, true);
  assert.match(reputationText(relationsView(s, 'player').reputation), /^한성 .* · 양주 /);
  // 박 가문 쪽 시점에서는 박 가문이 "우리 집안"
  assert.equal(rumorLine(relationsView(s, 'rival').rumors[0], nameOf(s), 'rival').text, '한성 · 윤 가문이 우리 집안을 헐뜯었다');
});

// ---- 떠오름 칩의 상태 차이 ------------------------------------------------------------
test('호감 칩: 이웃은 그 이웃 위, 후보는 고을 시장에 고을별 하나, 0이면 칩 없음', () => {
  const s = fresh();
  const before = opinionSnapshot(s);
  assert.deepEqual(opinionChips(before, opinionSnapshot(s), s), []);
  addOpinion(s, 'nb-1', 'player', 8);
  const res = s.residents.filter(r => r.town === 'hanseong');
  addOpinion(s, res[0].id, 'player', 4); addOpinion(s, res[1].id, 'player', 4);
  const chips = opinionChips(before, opinionSnapshot(s), s);
  assert.deepEqual(chips.map(c => [c.anchor, c.delta]), [['nb:nb-1', 8], ['place:market', 4]]);
  // 다른 가문의 호감은 보지 않는다
  const quiet = opinionSnapshot(s);
  addOpinion(s, 'nb-2', 'rival', 9);
  assert.deepEqual(opinionChips(quiet, opinionSnapshot(s), s), []);
});

// 완료 기준: 헐뜯기 → 본 칩(wave 0)은 즉시, 들은 칩(wave 1, 2)은 60초·240초 뒤에 따로.
test('소문 칩: 본 사람 칩(0단계)과 들은 사람 칩(1, 3단계)이 시간차로 따로 뜬다', () => {
  const s = atMarket();
  const base = rumorSnapshot(s);
  assert.deepEqual(base, {});
  assert.ok(command(s, 'master', 'slander', {family: 'rival'}).ok);
  let prev = base, seen = null;
  for (let i = 0; i < 64 * 30 && !seen; i++) { tick(s, 1 / 64); const chips = rumorChips(prev, s); if (chips.length) seen = chips; }
  assert.ok(seen, '소문이 생기는 순간 칩이 난다');
  assert.equal(seen.length, 1);
  assert.deepEqual([seen[0].stage, seen[0].anchor, seen[0].family, seen[0].value, seen[0].text], [0, 'place:market', 'player', rules.kinds.slander.seen.actor, '윤 ' + signed(rules.kinds.slander.seen.actor)]);
  prev = rumorSnapshot(s);
  const r = s.rumors[0];
  // 59초까지는 조용하다
  advanceTo(s, r.at + 59);
  assert.deepEqual(rumorChips(prev, s), []);
  // 60초: 소문 고을(한성) 시장 위에 들은 칩 하나(박 가문, 들은 값)
  advanceTo(s, r.at + 61);
  const near = rumorChips(prev, s);
  assert.deepEqual(near.map(c => [c.stage, c.anchor, c.family, c.value, c.text]), [[1, 'place:market', 'rival', r.heard, '박 ' + signed(r.heard)]]);
  prev = rumorSnapshot(s);
  assert.deepEqual(rumorChips(prev, s), []);
  // 240초: 다른 고을(양주) 시장 위에
  advanceTo(s, r.at + 241);
  const far = rumorChips(prev, s);
  assert.deepEqual(far.map(c => [c.stage, c.anchor, c.family, c.value]), [[3, 'place:yangju', 'rival', r.heard]]);
  assert.deepEqual(rumorChips(rumorSnapshot(s), s), [], '끝난 소문은 다시 칩을 내지 않는다');
  // 세 번은 서로 다른 시각, 다른 칩 키
  assert.equal(new Set([...seen, ...near, ...far].map(c => c.key)).size, 3);
});

test('소문 칩: 한 번에 여러 단계를 건너뛰어도 모두 내고, 이미 본 단계는 다시 내지 않는다. 다른 가문끼리의 소문은 칩이 없다', () => {
  const s = atMarket();
  const nothing = rumorSnapshot(s);
  assert.ok(command(s, 'master', 'slander', {family: 'rival'}).ok);
  for (let i = 0; i < 64 * 30 && s.rumors.length === 0; i++) tick(s, 1 / 64);
  advanceTo(s, s.rumors[0].at + 300);
  assert.equal(s.rumors[0].wave, 3);
  assert.deepEqual(rumorChips(nothing, s).map(c => c.stage), [0, 1, 3]);
  assert.deepEqual(rumorChips({'rum-0': 1}, s).map(c => c.stage), [3]);
  // 최 가문이 박 가문을 헐뜯은 소문은 윤 가문 시점에 없다
  const t = fresh();
  t.rumors.push({id: 'rum-9', kind: 'slander', actor: 'choe', about: 'rival', place: 'market', town: 'hanseong', at: 0, wave: 0, known: [], seen: 0, heard: -2});
  assert.deepEqual(rumorChips({}, t), []);
  assert.deepEqual(rumorSnapshot(t), {});
});

// ---- 장식 주민 위상 ------------------------------------------------------------------
test('장식 주민 목록: 낮은 화질로 일부만 그려도 위상은 전체 번호라 이웃 판정과 같은 사람이다', () => {
  const full = walkerList(), low = walkerList(4);
  assert.equal(full.length, walkerPaths().length); assert.equal(low.length, walkerPaths(4).length);
  assert.deepEqual(full.map(w => w.flat), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(low.map(w => [w.town, w.i, w.flat]), [['hanseong', 0, 0], ['hanseong', 1, 1], ['yangju', 0, 4], ['yangju', 1, 5]]);
  for (const w of low) {
    const nb = neighbors.find(n => n.town === w.town && n.walker === w.i);
    assert.ok(nb, w.town + w.i);
    for (const time of [0, 55, 130, 333]) {
      const at = walkerAt(w.path, time, w.flat), doorOf = places[w.town === 'hanseong' ? 'market' : 'yangju'];
      assert.equal(Math.hypot(at.x - doorOf.x, at.z - doorOf.z) <= rules.witnessRadius, nearMarket(w.town, w.i, time));
    }
  }
});
