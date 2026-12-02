// 7-4 길잡이: 장 11개 데이터, guideTick(1초·뒤 장 먼저·off 기록), 저장 검사, guideView, 명령, 완료 기준 (나) hint 봇.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {botHint, chooseSuccessor, command, fresh, guideView, loadGame, markSeen, routeCommand, setGuide, tick, workshopCommand} from '../simulation.mjs';
import {chapterKeys, chapters} from '../data/guide.mjs';

const edit = (s, fn) => { const raw = JSON.parse(JSON.stringify(s)); fn(raw); return loadGame(JSON.stringify(raw)); };
const lines = s => s.log.map(l => l.text);

// ---- 데이터 -----------------------------------------------------------------------
test('data: eleven chapters in the STAGE7 order, each with title, goal, done, step and hint', () => {
  assert.deepEqual(chapterKeys, ['first', 'mandate', 'route', 'grow', 'marry', 'child', 'rank', 'office', 'guard', 'heir', 'next']);
  assert.equal(new Set(chapterKeys).size, 11);
  const s = fresh();
  for (const c of chapters) {
    assert.ok(c.title.length > 0, c.key);
    assert.equal(typeof c.goal(s), 'string', c.key);
    assert.equal(typeof c.done(s), 'boolean', c.key);
    assert.ok(c.step(s) === null || Array.isArray(c.step(s).places), c.key);
    const hint = c.hint(s);
    assert.ok(hint === null || ['command', 'workshop', 'route', 'successor'].includes(hint.call), c.key);
  }
  assert.ok(chapters.slice(0, 10).every(c => !c.done(s)));
});

test('first chapter goal and step are the old three-stage first-trade judgement', () => {
  const s = fresh();
  assert.match(chapters[0].goal(s), /공방 건물을 눌러 도제 분이/);
  assert.deepEqual(chapters[0].step(s), {places: ['workshop'], acts: ['produce']});
  s.counters.crafted = 1;
  assert.match(chapters[0].goal(s), /짐꾼 돌석에게 한지 운송/);
  assert.deepEqual(chapters[0].step(s), {places: ['workshop'], acts: ['haul']});
  s.counters.delivered = 1;
  assert.match(chapters[0].goal(s), /종로 시전 건물을 눌러 "여기로"/);
  assert.deepEqual(chapters[0].step(s), {places: ['market'], head: true, acts: ['@here']});
  s.counters.sold = 1;
  assert.match(chapters[0].goal(s), /첫 거래를 성사/);
  assert.equal(chapters[0].step(s), null);
});

// ---- 저장 ---------------------------------------------------------------------------
test('validGuide: chapter 0..11, done subset of chapter keys; 7-3 saves (chapter 0, done []) still load', () => {
  const s = fresh();
  assert.deepEqual(s.guide, {chapter: 0, done: [], off: false, seen: []});
  const back = loadGame(JSON.stringify(s));
  assert.ok(back, '7-3 shaped save loads');
  assert.equal(JSON.stringify(back), JSON.stringify(s));
  assert.ok(edit(s, raw => { raw.guide.chapter = 11; raw.guide.done = [...chapterKeys]; }), 'all done');
  assert.ok(edit(s, raw => { raw.guide.chapter = 4; raw.guide.done = ['first', 'rank']; raw.guide.seen = ['family']; }));
  assert.equal(edit(s, raw => { raw.guide.chapter = 12; }), null);
  assert.equal(edit(s, raw => { raw.guide.chapter = -1; }), null);
  assert.equal(edit(s, raw => { raw.guide.done = ['first', 'nope']; }), null);
  assert.equal(edit(s, raw => { raw.guide.done = ['first', 'first']; }), null);
  assert.equal(edit(s, raw => { raw.guide.off = 1; }), null);
  assert.equal(edit(s, raw => { raw.guide.extra = 1; }), null);
});

test('a played state round-trips through save and load', () => {
  const s = fresh();
  s.counters.crafted = s.counters.delivered = s.counters.sold = 1;
  s.families.player.rank = 1;
  tick(s, 1);
  markSeen(s, 'family');
  const text = JSON.stringify(s), back = loadGame(text);
  assert.ok(back);
  assert.equal(JSON.stringify(back), text);
  assert.deepEqual(back.guide.done.sort(), ['first', 'rank']);
});

// ---- guideTick ----------------------------------------------------------------------
test('guideTick runs only when the whole second changes', () => {
  const s = fresh();
  s.counters.crafted = s.counters.delivered = s.counters.sold = 1;
  tick(s, 0.5);
  assert.deepEqual(s.guide.done, []);
  assert.equal(s.guide.chapter, 0);
  tick(s, 0.5);
  assert.deepEqual(s.guide.done, ['first']);
  assert.equal(s.guide.chapter, 2);
  assert.equal(lines(s)[0], '1장 완료: 첫 거래');
});

test('a later chapter filled first is recorded at once with its own log line; chapter stays the first unfinished one', () => {
  const s = fresh();
  s.families.player.rank = 1;
  tick(s, 1);
  assert.deepEqual(s.guide.done, ['rank']);
  assert.equal(s.guide.chapter, 1);
  assert.ok(lines(s).includes('7장 완료: 신분'));
  s.counters.crafted = s.counters.delivered = s.counters.sold = 1;
  tick(s, 1);
  assert.deepEqual(s.guide.done, ['rank', 'first']);
  assert.equal(s.guide.chapter, 2);
  tick(s, 3);
  assert.equal(s.guide.done.length, 2);                      // 한 번 기록한 장은 다시 적지 않는다
  assert.equal(lines(s).filter(t => t.endsWith('장 완료: 신분')).length, 1);
});

test('completion conditions: mandate, route, grown building, marriage, schooled child, rank, applied, guard, heir', () => {
  const s = fresh(), by = key => chapters[chapterKeys.indexOf(key)].done(s);
  assert.equal(by('mandate'), false);
  s.mandates.workshop.enabled = true;
  assert.equal(by('mandate'), false, 'enabled but no budget');
  s.mandates.workshop.budget = 5;
  assert.equal(by('mandate'), true);
  assert.equal(by('route'), false);
  Object.assign(s.routes['route-1'], {to: 'yangju', trips: 1, income: 50});
  assert.equal(by('route'), true);
  assert.equal(by('grow'), false);
  s.buildings.workshop.level = 2;
  assert.equal(by('grow'), true);
  s.buildings.workshop.level = 1;
  s.buildings.workshop.works = {};
  assert.equal(by('grow'), false);
  delete s.buildings.workshop.works;
  assert.equal(by('marry'), false);
  s.people.find(p => p.id === 'master').kin.spouse = 'kin-9';
  assert.equal(by('marry'), true);
  assert.equal(by('child'), false);
  const kid = structuredClone(s.people.find(p => p.id === 'master'));
  Object.assign(kid, {id: 'kin-8', head: false});
  Object.assign(kid.kin, {parents: ['a', 'b'], spouse: null, school: true});
  s.people.push(kid);
  assert.equal(by('child'), true);
  assert.equal(by('rank'), false);
  s.families.player.rank = 1;
  assert.equal(by('rank'), true);
  assert.equal(by('office'), false);
  s.offices.jwasu.applicants.push({person: 'master', sponsor: 'nb-4'});
  assert.equal(by('office'), true);
  s.offices.jwasu.applicants = [];
  assert.equal(by('guard'), false);
  s.people.find(p => p.id === 'apprentice').job = {place: 'workshop', as: 'guard'};
  assert.equal(by('guard'), true);
  assert.equal(by('heir'), false);
  s.families.player.lineage.push({name: '윤서진', born: 1580, died: 1640, head: true});
  assert.equal(by('heir'), true);
  s.families.player.succession = {candidates: ['kin-8']};
  assert.equal(by('heir'), false, 'still waiting for the new head');
  s.families.player.succession = null;
  assert.equal(by('next'), false);
  s.families.player.rank = 3;
  assert.equal(by('next'), true);
});

test('chapter 11 opens only after chapter 10; any one of the three goals completes it', () => {
  const s = fresh();
  s.families.player.rank = 3;
  tick(s, 1);
  assert.ok(!s.guide.done.includes('next'), 'rank 3 alone does not open chapter 11');
  s.families.player.lineage.push({name: '윤서진', born: 1580, died: 1640, head: true});
  tick(s, 1);
  assert.ok(s.guide.done.includes('heir') && s.guide.done.includes('next'));
  assert.ok(lines(s).includes('10장 완료: 대 잇기') && lines(s).includes('11장 완료: 다음 대'));
  // 건물 4채 / 평시서 관원도 각각 완료
  const a = fresh();
  a.families.player.lineage.push({name: 'x', born: 1580, died: 1640, head: true});
  a.families.player.rank = 1;
  for (const id of ['weaver', 'tavern']) a.properties[id] = {owner: 'player', acquiredAt: 0, rentDays: 0, asking: null};
  tick(a, 1);
  assert.equal(chapters[10].done(a), false, 'workshop + weaver + tavern are three');
  a.properties.plot = {owner: 'player', acquiredAt: 0, rentDays: 0, asking: null};
  a.buildings.plot = {...a.buildings.workshop};
  assert.equal(chapters[10].done(a), true, 'four owned buildings');
  const b = fresh();
  b.families.player.lineage.push({name: 'x', born: 1580, died: 1640, head: true});
  b.offices.pyeongsi.holder = 'master';
  assert.equal(chapters[10].done(b), true);
  // 8-2: 향품(rank 2) 또는 아무 관직이나 맡아도 완료
  const c = fresh();
  assert.equal(chapters[10].done(c), false);
  c.families.player.rank = 2;
  assert.equal(chapters[10].done(c), true, 'rank 2');
  const d = fresh();
  d.offices.jwasu.holder = 'master';
  assert.equal(chapters[10].done(d), true, 'any office holder');
  d.offices.jwasu.holder = null;
  assert.equal(chapters[10].done(d), false);
});

test('off still records progress (off only hides the screen)', () => {
  const s = fresh();
  assert.ok(setGuide(s, false).ok);
  assert.equal(s.guide.off, true);
  s.families.player.rank = 1;
  tick(s, 1);
  assert.deepEqual(s.guide.done, ['rank']);
  assert.equal(guideView(s).off, true);
  setGuide(s, true);
  assert.equal(s.guide.off, false);
});

test('markSeen adds a panel key once and ignores repeats and empty keys', () => {
  const s = fresh();
  assert.ok(markSeen(s, 'family').ok);
  markSeen(s, 'family');
  markSeen(s, 'office');
  assert.deepEqual(s.guide.seen, ['family', 'office']);
  assert.equal(markSeen(s, '').ok, false);
  assert.equal(markSeen(s, 7).ok, false);
  assert.ok(loadGame(JSON.stringify(s)));
});

// ---- 읽기 ---------------------------------------------------------------------------
test('guideView: eleven chapter rows, current chapter with goal and step, null when all done', () => {
  const s = fresh();
  const v = guideView(s);
  assert.equal(v.off, false);
  assert.equal(v.chapter, 1);
  assert.equal(v.chapters.length, 11);
  assert.deepEqual(v.chapters[0], {key: 'first', title: '첫 거래', done: false});
  assert.equal(v.current.key, 'first');
  assert.equal(typeof v.current.goal, 'string');
  assert.deepEqual(v.current.step, {places: ['workshop'], acts: ['produce']});
  s.guide.done.push('first');
  assert.equal(guideView(s).chapter, 2);
  assert.equal(guideView(s).current.key, 'mandate');
  assert.equal(guideView(s).chapters[0].done, true);
  s.guide.done = [...chapterKeys];
  const end = guideView(s);
  assert.equal(end.chapter, 11);
  assert.equal(end.current, null);
  assert.ok(end.chapters.every(c => c.done));
  assert.deepEqual(JSON.parse(JSON.stringify(guideView(fresh()))), guideView(fresh()), 'plain data');
});

// ---- botHint ------------------------------------------------------------------------
test('botHint: current chapter hint first; a waiting chapter lets later chapters prepare; succession wins; busy people give null', () => {
  const s = fresh();
  assert.deepEqual(botHint(s), {call: 'command', args: ['apprentice', 'produce']});
  command(s, 'apprentice', 'produce');
  assert.notDeepEqual(botHint(s), {call: 'command', args: ['apprentice', 'produce']}, 'no repeat while the apprentice works');
  const waiting = botHint(s);
  assert.ok(waiting === null || waiting.call !== 'command' || waiting.args[0] !== 'apprentice');
  s.families.player.succession = {candidates: ['kin-3', 'kin-4']};
  assert.deepEqual(botHint(s), {call: 'successor', args: ['kin-3']});
  s.families.player.succession = null;
  s.people = s.people.filter(p => p.id !== 'master');
  assert.equal(botHint(s), null, 'no head, nothing to do');
});

test('hints name existing commands: every hint of a fresh state is accepted by its call', () => {
  const s = fresh();
  tick(s, 3);
  const h = botHint(s);
  assert.ok(h);
  assert.ok({command, workshop: workshopCommand, route: routeCommand, successor: chooseSuccessor}[h.call]);
});

// ---- 완료 기준 (나): hint만 실행하는 봇이 첫 가주 사망 → 상속까지 ---------------------------------------------
const DAY = 360;
// 10장은 가주 수명으로 기다리는 장이라 정체 검사에서 뺀다. 6장은 생후 2일(720초)이 구조적 하한이라 한 날 더 준다
// (아이는 날 경계에서 태어나 2일 뒤 8세: 첫 경계 255초 + 720 = 975초에 서당. 열린 시각이 255초보다 앞서면 720을 넘는다).
const stall = {child: 2 * DAY + DAY, heir: Infinity};
function runBot(maxDays) {
  const s = fresh(), exec = h => ({command: () => command(s, ...h.args), workshop: () => workshopCommand(s, ...h.args), route: () => routeCommand(s, ...h.args), successor: () => chooseSuccessor(s, ...h.args)})[h.call]();
  const doneAt = {}, failed = [], day = [];
  let hints = 0;
  for (let t = 0; t < maxDays * DAY; t++) {
    const h = botHint(s);
    if (h) { hints++; const r = exec(h); if (!r.ok) failed.push(t + ' ' + JSON.stringify(h) + ' ' + r.message); }
    tick(s, 1);
    for (const key of s.guide.done) doneAt[key] ??= s.time;
    if (Math.floor(s.time) % DAY === 0) day.push(Math.round(s.families.player.purse));
    if (s.guide.done.includes('heir')) break;
  }
  return {s, doneAt, failed, hints, day};
}
test('hint bot: every chapter 1-10 done before the first head dies, no chapter stalls two days, no hint command fails', () => {
  const {s, doneAt, failed} = runBot(16);
  // 장별 열림(앞 장이 모두 끝난 시각)과 완료 시각
  const table = [];
  let open = 0;
  for (const key of chapterKeys.slice(0, 10)) {
    const done = doneAt[key];
    table.push(key + ' 열림 ' + Math.floor(open) + ' 완료 ' + (done === undefined ? '-' : Math.floor(done)));
    if (done !== undefined) open = Math.max(open, done);
  }
  const message = '\n' + table.join('\n') + '\n실패 명령 ' + failed.length + ' ' + failed.slice(0, 3).join(' | ');
  for (const key of chapterKeys.slice(0, 10)) assert.ok(s.guide.done.includes(key), key + ' not done' + message);
  assert.deepEqual(failed, [], message);
  open = 0;
  for (const key of chapterKeys.slice(0, 9)) {
    const limit = stall[key] ?? 2 * DAY, took = doneAt[key] - open;
    assert.ok(took < limit, key + ' took ' + Math.floor(took) + 's (limit ' + limit + ')' + message);
    open = Math.max(open, doneAt[key]);
  }
  assert.ok(s.families.player.lineage.some(l => l.head), 'first head recorded');
  assert.equal(s.families.player.succession, null);
  assert.ok(s.people.some(p => p.family === 'player' && p.head === true), 'a new head rules');
  assert.equal(s.guide.chapter, 11);
  assert.ok(lines(s).some(t => t === '10장 완료: 대 잇기'));
  assert.ok(s.time < 16 * DAY, 'inherits before day 16');
});
