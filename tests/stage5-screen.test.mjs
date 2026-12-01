// 5-4 화면: 신분 칩·다음 칸 조건, 관직 패널 카드, 행동 바 권한 접기(금난전·고시)와 짧은 이름, 시장 시트 금난·고시 표시, 낙점 칩 상태 차이.
// DOM 밖의 순수 함수만 시험한다(패널 DOM은 bench/screens-stage5.mjs가 브라우저에서 본다).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, officesView, options, tick} from '../simulation.mjs';
import {doorstep} from '../world.mjs';
import {offices} from '../data/offices.mjs';
import {glyphs} from '../icons.js';
import {actionIcon, actionShort, banItems, collapsePowers, fixItems, fixMarketItems, fixMarkets, optionItem} from '../action-bar.js';
import {sellRows} from '../market-sheet.js';
import {appointChips, appointSnapshot, banTip, edictBadges, nakjeomText, officeCards, rankChips} from '../office-view.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, id + ' ' + cmd + ': ' + r.message); return r; };
const stand = (s, id, place) => Object.assign(person(s, id), doorstep(id, place), {at: place, target: null, path: [], plans: [], status: '명령 대기'});
const until = (s, t) => { while (s.time < t) tick(s, 0.25); };
const seat = (s, id, holder) => Object.assign(s.offices[id], {holder, outsider: null, since: Math.floor(s.time), until: Math.floor(s.time) + offices[id].term, next: null, applicants: []});
// 플레이어 가주가 행수에 앉아 종로 시전에 서 있다.
function mayor() {
  const s = fresh();
  s.families.player.rank = 1;
  seat(s, 'haengsu', 'master');
  stand(s, 'master', 'market');
  return s;
}

test('신분 칩: 이름·명성, 건물 n/m, 다음 칸 조건(명성 포함), 맨 위 문구', () => {
  const s = fresh();
  let c = rankChips(s);
  assert.equal(c.text, '양인 · 명성 0');
  assert.match(c.buildings, /^건물 \d+\/2$/);
  assert.equal(c.next, '다음: 첩지 · 곡식 60말');
  assert.equal(c.seats, 4);
  assert.ok(c.tip.includes(c.next));
  s.families.player.rank = 2; s.families.player.fame = 5;
  c = rankChips(s);
  assert.equal(c.text, '향품 · 명성 5');
  assert.equal(c.next, '다음: 사족 · 곡식 300말 · 명성 8');
  s.families.player.rank = 3;
  c = rankChips(s);
  assert.equal(c.next, '더 오를 신분이 없습니다.');
  assert.equal(c.seats, 6);
});

test('관직 카드: 빈자리 낙점 시각·자격 줄, 재직자 임기 막대, 내 재직이면 권한·사직 버튼', () => {
  const s = fresh();
  const [a, b] = officeCards(s);
  assert.equal(a.id, 'haengsu'); assert.equal(b.id, 'pyeongsi');
  assert.equal(a.holder, null);
  assert.match(a.vacant, /^낙점 3일 12:00 \(795초 뒤\)$/);
  assert.equal(a.need, '첩지 이상'); assert.equal(b.need, '향품 이상 · 학식 4 이상');
  assert.match(a.powerLine, /금난전 · 종로 시전/);
  assert.equal(a.mine, false); assert.equal(a.powerButton, null); assert.equal(a.resign, null);
  assert.equal(nakjeomText({time: 0, ...s}, 795).includes('795초'), true);

  const m = mayor();
  const c = officeCards(m)[0];
  assert.equal(c.mine, true); assert.equal(c.vacant, null);
  assert.equal(c.holder.family, m.families.player.name);
  assert.ok(c.holder.fraction > 0.99 && c.holder.seconds > 700);
  assert.equal(c.resign.label, '사직'); assert.deepEqual(c.resign.target, {office: 'haengsu'});
  assert.equal(c.powerButton.enabled, true);
  assert.ok(c.powerButton.reason.includes('행동 바'));
  // 시전을 떠나면 권한 버튼이 꺼지고 이유가 보인다
  stand(m, 'master', 'home');
  const away = officeCards(m)[0];
  assert.equal(away.powerButton.enabled, false);
  assert.ok(away.powerButton.reason.includes('종로 시전'));
  // 오늘 이미 썼으면 엔진 이유 그대로
  stand(m, 'master', 'market');
  const word = options(m, 'master').find(o => o.id === 'ban' && o.enabled);
  ok(m, 'master', 'ban', word.target);
  const used = officeCards(m)[0];
  assert.equal(used.powerButton.enabled, false);
  assert.equal(used.powerButton.reason, '오늘은 이미 금난전을 했습니다.');
});

test('관직 카드: 지원자 줄(천거인·찬 반)과 지난 삼망 3줄, 낙점은 표시', () => {
  const s = fresh();
  s.families.player.rank = 1;
  for (const id of ['nb-0', 'nb-1', 'nb-2', 'nb-3']) (s.opinions[id] ??= {}).player = 30;
  stand(s, 'master', 'market');
  ok(s, 'master', 'apply', {office: 'haengsu'});
  let card = officeCards(s)[0];
  assert.equal(card.applicants.length, 1);
  assert.match(card.applicants[0].text, /^.+ · 윤 가문 · 천거 .+ · 찬 \d+ 반 \d+$/);
  assert.equal(card.applicants[0].mine, true);
  until(s, 800);
  card = officeCards(s)[0];
  assert.equal(card.last.length, 3);
  assert.equal(card.last.filter(e => e.chosen).length, 1);
  assert.match(card.last[0].text, /점 · 찬 \d+ 반 \d+$/);
  assert.ok(card.holder, '낙점되어 재직자가 생김');
  assert.equal(card.vacant, null);
});

test('행동 바: 금난전·고시는 한 칸으로 접히고, 둘째·셋째 단계 줄이 맞는다', () => {
  const m = mayor();
  const choices = options(m, 'master');
  assert.ok(choices.filter(c => c.id === 'ban').length >= 2, '물품마다 금난전 선택지');
  const folded = collapsePowers(choices);
  assert.equal(folded.filter(c => c.id === 'ban').length, 1);
  assert.equal(folded.filter(c => c.id === 'fixPrice').length, 0, '행수는 고시 권한 없음');
  const ban = optionItem(folded.find(c => c.id === 'ban'));
  assert.equal(ban.short, '금난전'); assert.equal(ban.glyph, 'ban'); assert.equal(ban.enabled, true);
  const items = banItems(choices);
  assert.equal(items.length, choices.filter(c => c.id === 'ban').length);
  for (const i of items) { assert.ok([...i.short].length <= 4, i.short); assert.ok(glyphs[i.glyph]); assert.equal(i.run.id, 'ban'); }
  assert.equal(new Set(items.map(i => i.short)).size, items.length, '물품 이름 중복 없음');
  // 오늘 썼으면 접힌 칸이 꺼지고 엔진 이유가 그대로 보인다
  ok(m, 'master', 'ban', items[0].run.target);
  const off = collapsePowers(options(m, 'master')).find(c => c.id === 'ban');
  assert.equal(off.enabled, false);
  assert.equal(off.detail, '오늘은 이미 금난전을 했습니다.');

  // 고시: 평시서 관원이 한성 관아에서 → 시장 둘 → 물품
  const p = fresh();
  p.families.player.rank = 2;
  seat(p, 'pyeongsi', 'master');
  stand(p, 'master', 'gwana');
  const pc = options(p, 'master');
  const marks = fixMarkets(pc);
  assert.equal(marks.length, 2);
  const mk = fixMarketItems(pc);
  assert.deepEqual(mk.map(i => i.short), ['종로시전', '양주장터']);
  for (const i of mk) { assert.ok([...i.short].length <= 4); assert.match(i.run, /^fix:/); }
  const second = fixItems(pc, 'market');
  assert.ok(second.length >= 2 && second.every(i => i.run.id === 'fixPrice' && i.run.target.market === 'market' && [...i.short].length <= 4));
  assert.equal(optionItem(collapsePowers(pc).find(c => c.id === 'fixPrice')).short, '고시');
});

test('짧은 이름 ≤ 4자·중복 없음, 권한 아이콘은 전용 그림', () => {
  const values = Object.values(actionShort);
  for (const [name, text] of Object.entries(actionShort)) assert.ok([...text].length <= 4, name + ' ' + text);
  assert.equal(new Set(values).size, values.length, '중복: ' + values.filter((v, i) => values.indexOf(v) !== i));
  for (const n of ['napsok', 'apply', 'resign', 'ban', 'fixPrice']) assert.ok(actionShort[n], n);
  assert.deepEqual([actionShort.napsok, actionShort.apply, actionShort.resign, actionShort.ban, actionShort.fixPrice], ['납속', '지원', '사직', '금난전', '고시']);
  assert.deepEqual([actionIcon.napsok, actionIcon.apply, actionIcon.resign, actionIcon.ban, actionIcon.fixPrice], ['napsok', 'seal', 'resign', 'ban', 'notice']);
  for (const g of ['seal', 'napsok', 'ban', 'notice', 'resign', 'brush']) assert.match(glyphs[g] ?? '', /^M/, g);
  // 접힌 칸의 짧은 이름도 행동 바 전체와 겹치지 않는다
  for (const g of ['금난전', '고시']) assert.equal(values.filter(v => v === g).length, 1);
});

test('시장 시트: 금난 띠·고시 표시, 다른 가문 팔기 줄은 꺼지고 엔진 이유 그대로', () => {
  const s = fresh();
  assert.deepEqual(edictBadges(s, 'market'), {});
  s.edicts.push({kind: 'ban', office: 'haengsu', family: 'rival', market: 'market', item: 'paper', day: 1});
  s.edicts.push({kind: 'fixPrice', office: 'pyeongsi', family: 'rival', market: 'market', item: 'bark', day: 1});
  const badges = edictBadges(s, 'market');
  assert.deepEqual(badges, {paper: {ban: 'rival'}, bark: {fix: true}});
  assert.deepEqual(edictBadges(s, 'yangju'), {});
  assert.ok(banTip(s, 'market', 'paper', 'rival').includes('난전을 금했습니다'));
  // 윤 가주가 한지를 들고 시전에 서면 팔기 줄이 꺼지고 이유가 줄 문구로 나온다
  stand(s, 'master', 'market');
  s.ledger.produce('player:market:stall:paper', 4);
  ok(s, 'master', 'pickUp', {holder: 'stall', item: 'paper'});
  const [line] = sellRows(s, 'market', 'master').pack;
  assert.equal(line.sell.enabled, false);
  assert.match(line.banned, /^금난전: 오늘 종로 시전에서 한지를 팔 수 없습니다\.$/);
  assert.ok(line.sell.tip.includes(line.banned));
});

test('낙점 칩: last.at이 바뀐 자리마다 칩 하나, 회의 장소 표찰에, 바깥 후보는 표시', () => {
  const s = fresh();
  const before = appointSnapshot(s);
  assert.deepEqual(before, {haengsu: null, pyeongsi: null, jwasu: null});
  assert.deepEqual(appointChips(before, s), []);
  until(s, 800);   // 행수 첫 낙점(지원자 없음 → 바깥 후보)
  const chips = appointChips(before, s);
  assert.equal(chips.length, 1);
  assert.equal(chips[0].anchor, 'place:market');
  assert.equal(chips[0].key, 'appoint:haengsu');
  assert.equal(chips[0].outsider, true);
  assert.match(chips[0].text, /^낙점 .+/);
  assert.ok(chips[0].text.includes(officesView(s)[0].holder.outsider));
  // 같은 상태를 다시 보면 칩이 없다
  assert.deepEqual(appointChips(appointSnapshot(s), s), []);
  // 인물이 낙점되면 회색이 아니다
  const t = fresh();
  t.families.player.rank = 1;
  for (const id of ['nb-0', 'nb-1', 'nb-2', 'nb-3']) (t.opinions[id] ??= {}).player = 90;
  stand(t, 'master', 'market');
  ok(t, 'master', 'apply', {office: 'haengsu'});
  const prev = appointSnapshot(t);
  until(t, 800);
  const [chip] = appointChips(prev, t);
  const view = officesView(t)[0];
  assert.equal(chip.outsider, view.holder.outsider !== undefined);
});

test('사직하면 카드의 권한·사직 버튼이 사라지고 빈자리가 된다', () => {
  const m = mayor();
  ok(m, 'master', 'resign', {office: 'haengsu'});
  const c = officeCards(m)[0];
  assert.equal(c.mine, false); assert.equal(c.holder, null);
  assert.match(c.vacant, /^낙점 /);
  assert.equal(collapsePowers(options(m, 'master')).some(o => o.id === 'ban'), false);
});
