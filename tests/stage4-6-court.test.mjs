// 4.6-7 혼담: 방법 4개, 연속 금지, 다른 가문 인물 상대, 인물 혼례, 파혼, AI 방법 고르기, 저장 v11.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, options, tick, familyView} from '../simulation.mjs';
import {applyCourt, courtPoints, dropCourts, lifeDay} from '../engine/kin.mjs';
import {setAiTrace} from '../engine/ai.mjs';
import {opinionOf, addOpinion} from '../engine/relations.mjs';
import {courtWays, kin as rules} from '../data/kin.mjs';
import {relations as relationRules} from '../data/relations.mjs';
import {actions} from '../engine/actions.mjs';
import {carryAddress} from '../engine/steps.mjs';
import {doorstep} from '../world.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, r.message); return r; };
const opt = (s, id, name, target) => options(s, id).find(o => o.id === name && (target === undefined || JSON.stringify(o.target) === JSON.stringify(target)));
const stand = (s, id, place) => Object.assign(person(s, id), doorstep(id, place), {at: place, target: null, path: [], plans: []});
const addKin = (s, id, over, k) => {
  const base = structuredClone(person(s, 'porter'));
  delete base.job; delete base.carry; delete base.doorOffset;
  s.counters.kin = Math.max(s.counters.kin, Number(id.slice(4)) + 1);
  s.people.push(Object.assign(base, doorstep(id, base.at), {id, name: '식구', role: '가족', ...over,
    kin: {born: 1580, sex: 'f', lifespan: 60, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: (k?.born ?? 1580) > 1584 ? 'wait' : 'in', ...k}}));
  return person(s, id);
};
const actionOf = {talk: 'court', letter: 'letter', gift: 'gift', feast: 'feast'};
const courtOnce = (s, how, target, who = 'master') => { ok(s, who, actionOf[how], target); tick(s, rules.court.ways[how].seconds + 0.5); };
const firstWoman = s => s.residents.find(r => r.town === 'hanseong' && r.sex === 'f');
// 박 가문(rival)에 시집 올 만한 두 여자: kin-1이 먼저 후계감이 되고 kin-0이 상대. 둘 다 한성 시장에 선다.
function withRival() {
  const s = fresh();
  stand(s, 'master', 'market');
  const q = addKin(s, 'kin-0', {name: '나린', family: 'rival'}, {born: 1584, sex: 'f', parents: ['a', 'b']});
  addKin(s, 'kin-1', {name: '맏이', family: 'rival'}, {born: 1570, sex: 'f', parents: ['a', 'b']});
  stand(s, 'kin-0', 'market'); stand(s, 'kin-1', 'rival');
  assert.notEqual(require_(s), 'kin-0');
  return {s, q};
}
const require_ = s => familyView(s, 'rival').nextHeir;
const fullHeart = (s, q, by = 'master') => { q.kin.court = {by, progress: rules.court.need, last: 'talk'}; };
const rivalOp = s => s.people.filter(p => p.family === 'rival' && p.kin).map(p => opinionOf(s, p.id, 'player'));

// ---- 데이터 ---------------------------------------------------------------------------
test('data: four ways, paid ways give more, repeat is gone, relation numbers', () => {
  assert.deepEqual(courtWays, ['talk', 'letter', 'gift', 'feast']);
  assert.equal(rules.court.repeat, undefined);
  const w = rules.court.ways;
  assert.ok(w.gift.cost > 0 && w.feast.cost > w.gift.cost && w.talk.cost === 0 && w.letter.cost === 0);
  assert.ok(w.feast.gain > w.gift.gain && w.gift.gain > w.letter.gain && w.letter.gain > w.talk.gain);
  assert.equal(w.letter.ability, 'letters');
  for (const k of courtWays) for (const f of ['name', 'label', 'doing']) assert.ok(w[k][f].length > 0);
  assert.equal(relationRules.marriage, 20);
  assert.equal(relationRules.breakOff, -20);
  assert.equal(relationRules.consent, 0);
  for (const name of ['court', 'letter', 'gift', 'feast', 'wedding', 'breakOff']) assert.ok(actions[name], name);
});

test('letters ability drives the letter, charm the others', () => {
  const s = fresh();
  const p = person(s, 'master'), r = firstWoman(s);
  r.taste = 'none';
  const base = courtPoints(p, r, 'letter', s);
  assert.equal(base, 12 + 3 * (p.abilities.letters - 3));
  p.abilities.letters = 6; p.abilities.charm = 3;
  assert.equal(courtPoints(p, r, 'letter', s), 12 + 9);
  assert.equal(courtPoints(p, r, 'talk', s), 10);
  p.abilities.charm = 5;
  assert.equal(courtPoints(p, r, 'feast', s), 32 + 6);
});

test('taste is a branch: talk/letter match a talk taste, gift/feast a gift taste (x2)', () => {
  const s = fresh();
  const p = person(s, 'master'), r = firstWoman(s);
  p.abilities.charm = 3; p.abilities.letters = 3;
  r.taste = 'talk';
  assert.deepEqual(courtWays.map(h => courtPoints(p, r, h, s)), [20, 24, 18, 32]);
  r.taste = 'gift';
  assert.deepEqual(courtWays.map(h => courtPoints(p, r, h, s)), [10, 12, 36, 64]);
});

// ---- 연속 금지 -------------------------------------------------------------------------
test('the same way twice in a row is off and wasted; another way and then it again works', () => {
  const s = fresh();
  stand(s, 'master', 'market');
  const r = firstWoman(s);
  r.taste = 'gift';
  courtOnce(s, 'talk', {resident: r.id});
  const first = r.court.progress, xp = person(s, 'master').growth.xp;
  const o = opt(s, 'master', 'court', {resident: r.id});
  assert.equal(o.enabled, false);
  assert.equal(o.detail, '방금 같은 방법을 썼습니다.');
  assert.equal(command(s, 'master', 'court', {resident: r.id}).ok, false);
  applyCourt(s, person(s, 'master'), {resident: r.id, how: 'talk'});             // 헛걸음
  assert.equal(r.court.progress, first);
  assert.equal(person(s, 'master').growth.xp, xp);
  assert.equal(opt(s, 'master', 'letter', {resident: r.id}).enabled, true);
  courtOnce(s, 'letter', {resident: r.id});
  assert.equal(r.court.last, 'letter');
  assert.equal(opt(s, 'master', 'court', {resident: r.id}).enabled, true);
});

test('paid ways cost grain up front, give it back on cancel, and raise the resident opinion by courtGift', () => {
  const s = fresh();
  stand(s, 'master', 'market');
  const r = firstWoman(s);
  s.families.player.purse = 20;
  ok(s, 'master', 'feast', {resident: r.id});
  assert.equal(s.families.player.purse, 12);
  ok(s, 'master', 'cancel');
  assert.equal(s.families.player.purse, 20);
  courtOnce(s, 'feast', {resident: r.id});
  assert.equal(s.families.player.purse, 12);
  assert.equal(opinionOf(s, r.id, 'player'), relationRules.courtGift);
  assert.equal(opt(s, 'master', 'letter', {resident: r.id}).enabled, true);
  s.families.player.purse = 2;
  assert.equal(opt(s, 'master', 'gift', {resident: r.id}).detail, '곡식이 모자랍니다.');
  assert.equal(opt(s, 'master', 'gift', {resident: r.id}).enabled, false);
});

// ---- 다른 가문 인물 --------------------------------------------------------------------
test('another family person shows up as a target: same place, opposite sex, unmarried; head and heir are off', () => {
  const {s, q} = withRival();
  const o = opt(s, 'master', 'court', {person: q.id});
  assert.equal(o.enabled, true);
  assert.equal(o.label, '나린 덕담 건네기');
  assert.ok(o.detail.includes('(박 가문)'));
  // 다른 장소의 사람은 없다
  stand(s, 'kin-0', 'rival');
  assert.equal(opt(s, 'master', 'court', {person: q.id}), undefined);
  stand(s, 'kin-0', 'market');
  // 가주
  stand(s, 'rival', 'market');
  const head = person(s, 'rival');
  head.kin.sex = 'f';
  const h = opt(s, 'master', 'court', {person: 'rival'});
  assert.equal(h.enabled, false);
  assert.equal(h.detail, '가주는 혼담 상대가 될 수 없습니다.');
  head.kin.sex = 'm';
  // 후계(다음 가주)
  s.families.rival.heir = 'kin-0';
  const e = opt(s, 'master', 'court', {person: q.id});
  assert.equal(e.enabled, false);
  assert.equal(e.detail, '그 집안 후계라 보낼 수 없다고 합니다.');
  assert.equal(command(s, 'master', 'court', {person: q.id}).ok, false);
});

test('a person someone else courts is busy; a full heart says so', () => {
  const {s, q} = withRival();
  const brother = addKin(s, 'kin-2', {name: '아우'}, {sex: 'm', born: 1582});
  stand(s, 'kin-2', 'market');
  courtOnce(s, 'talk', {person: q.id});
  assert.deepEqual(q.kin.court, {by: 'master', progress: 13, last: 'talk'});
  const o = opt(s, 'kin-2', 'court', {person: q.id});
  assert.equal(o.enabled, false);
  assert.equal(o.detail, '다른 집안과 혼담 중');
  assert.equal(brother.plans.length, 0);
  fullHeart(s, q);
  assert.equal(opt(s, 'master', 'letter', {person: q.id}).detail, '마음을 얻었습니다. 혼례를 올릴 수 있습니다.');
  // 후보와 달리 취향이 없어 x1
  q.kin.court = null;
  assert.equal(courtPoints(person(s, 'master'), q, 'talk', s), 13);
});

// ---- 인물 혼례 -------------------------------------------------------------------------
test('person wedding: the person joins our family, from is recorded, both houses warm up, the goal is cleared, she walks home', () => {
  const {s, q} = withRival();
  s.families.player.purse = 30;
  s.families.rival.goal = {action: 'court', target: {resident: 'res-0'}, at: 'market', person: 'kin-0'};
  fullHeart(s, q);
  const before = s.families.player.purse;
  assert.equal(opt(s, 'master', 'wedding', {person: q.id}).enabled, true);
  ok(s, 'master', 'wedding', {person: q.id});
  assert.equal(s.families.player.purse, before - rules.wedding.cost);
  assert.equal(q.family, 'player');
  assert.equal(q.kin.from, 'rival');
  assert.equal(q.kin.spouse, 'master');
  assert.equal(person(s, 'master').kin.spouse, 'kin-0');
  assert.equal(q.kin.court, null);
  assert.equal(s.families.rival.goal, null);
  assert.equal(q.plans[0].steps[0].to, 'home');
  // 두 가문 가족끼리 서로 +20
  for (const m of s.people.filter(p => p.family === 'rival' && p.kin)) assert.equal(opinionOf(s, m.id, 'player'), relationRules.marriage, m.name);
  for (const m of s.people.filter(p => p.family === 'player' && p.kin && p !== q)) assert.equal(opinionOf(s, m.id, 'rival'), relationRules.marriage, m.name);
  assert.ok(s.rumors.some(r => r.kind === 'wedding' && r.actor === 'player'));
  assert.ok(s.log.some(l => l.text.includes('박 가문 나린') && l.text.includes('혼례')));
  assert.ok(loadGame(JSON.stringify(s)));
  tick(s, 60);
  assert.equal(q.at, 'home');
  assert.ok(familyView(s, 'player').members.some(m => m.name === '나린' && m.from === '박 가문'));
});

test('person wedding is off for consent, a post, a load, a head or heir; the state of a moved holder stays valid', () => {
  const {s, q} = withRival();
  s.families.player.purse = 30;
  fullHeart(s, q);
  const w = () => opt(s, 'master', 'wedding', {person: q.id});
  assert.equal(w().enabled, true);
  addOpinion(s, 'rival', 'player', -5);
  assert.equal(w().enabled, false);
  assert.equal(w().detail, '그 집안 가주가 허락하지 않습니다.');
  assert.equal(command(s, 'master', 'wedding', {person: q.id}).ok, false);
  addOpinion(s, 'rival', 'player', 5);
  q.job = {place: 'rival', as: 'crafter'};
  assert.equal(w().detail, '맡은 일을 내려놓아야 합니다.');
  delete q.job;
  s.ledger.produce(carryAddress(q, 'paper'), 1);
  assert.equal(w().detail, '짐을 내려놓아야 합니다.');
  s.ledger.consume(carryAddress(q, 'paper'), 1);
  s.families.rival.heir = 'kin-0';
  assert.equal(w().detail, '그 집안 후계라 보낼 수 없다고 합니다.');
  s.families.rival.heir = null;
  s.families.player.purse = rules.wedding.cost - 1;
  assert.equal(w().enabled, false);
  s.families.player.purse = 30;
  assert.equal(w().enabled, true);
  // 혼례 전 q가 내게 준 호감 칸은 같은 가문이 되면 지운다
  addOpinion(s, 'kin-0', 'player', 15);
  s.gifted['kin-0'] = {player: 1};
  ok(s, 'master', 'wedding', {person: q.id});
  assert.equal(s.opinions['kin-0']?.player, undefined);
  assert.equal(s.gifted['kin-0'], undefined);
  assert.ok(loadGame(JSON.stringify(s)));
});

// ---- 파혼 ------------------------------------------------------------------------------
test('breakOff: an engaged person costs -20 from her whole family, a plain courtship costs nothing', () => {
  const {s, q} = withRival();
  courtOnce(s, 'talk', {person: q.id});
  const plain = opt(s, 'master', 'breakOff', {person: q.id});
  assert.equal(plain.label, '나린 혼담 접기');
  assert.equal(plain.detail, '혼담을 접습니다.');
  ok(s, 'master', 'breakOff', {person: q.id});
  assert.equal(q.kin.court, null);
  assert.deepEqual(rivalOp(s), [0, 0, 0]);
  fullHeart(s, q);
  const engaged = opt(s, 'master', 'breakOff', {person: q.id});
  assert.equal(engaged.detail, '정혼을 깹니다. 박 가문 호감 -20.');
  ok(s, 'master', 'breakOff', {person: q.id});
  assert.equal(q.kin.court, null);
  assert.deepEqual(rivalOp(s), [-20, -20, -20]);
  assert.ok(s.log.some(l => l.text.includes('정혼을 깼다')));
  assert.equal(opt(s, 'master', 'breakOff'), undefined);
  assert.equal(command(s, 'master', 'breakOff', {person: q.id}).ok, false);
});

test('breakOff also folds a resident courtship (anywhere) with no cost', () => {
  const s = fresh();
  stand(s, 'master', 'market');
  const r = firstWoman(s);
  courtOnce(s, 'talk', {resident: r.id});
  stand(s, 'master', 'home');
  const o = opt(s, 'master', 'breakOff', {resident: r.id});
  assert.equal(o.enabled, true);
  ok(s, 'master', 'breakOff', {resident: r.id});
  assert.equal(r.court, null);
  assert.equal(opinionOf(s, r.id, 'player'), 0);
});

test('a wedding folds the suitor\'s other courtships; an engaged person among them counts as a broken engagement', () => {
  const {s, q} = withRival();
  s.families.player.purse = 30;
  const r = firstWoman(s);
  fullHeart(s, q);
  r.court = {by: 'master', progress: rules.court.need, last: 'talk'};
  stand(s, 'master', 'market');
  ok(s, 'master', 'wedding', {resident: r.id});
  assert.equal(q.kin.court, null);
  for (const id of ['rival', 'kin-1']) assert.equal(opinionOf(s, id, 'player'), -20, id);   // 시장에 없던 사람(혼례 소문 +6을 보지 않음)
  // 마음이 덜 찬 쪽은 하락 없음
  const t = withRival();
  t.s.families.player.purse = 30;
  const r2 = firstWoman(t.s);
  t.q.kin.court = {by: 'master', progress: 10, last: 'talk'};
  r2.court = {by: 'master', progress: rules.court.need, last: 'talk'};
  ok(t.s, 'master', 'wedding', {resident: r2.id});
  assert.equal(t.q.kin.court, null);
  for (const id of ['rival', 'kin-1']) assert.equal(opinionOf(t.s, id, 'player'), 0, id);
});

test('a dead suitor drops the courtships he started; a dead target leaves nothing behind', () => {
  const {s, q} = withRival();
  courtOnce(s, 'talk', {person: q.id});
  const master = person(s, 'master');
  master.kin.lifespan = 1;                         // 새 날에 죽는다
  const heir = addKin(s, 'kin-5', {name: '이을이', family: 'player'}, {born: 1578, sex: 'm', parents: ['x', 'y']});
  lifeDay(s);
  assert.ok(!s.people.includes(master));
  assert.equal(q.kin.court, null);
  assert.ok(heir);
});

// ---- AI --------------------------------------------------------------------------------
test('AI picks the best way that is not the last and affordable, and never repeats one in a row', () => {
  const s = fresh();
  s.time = 700; s.families.rival.purse = 200;
  const seen = [];
  setAiTrace(() => {});
  let lastProgress = 0, lastWay = null;
  try {
    for (let i = 0; i < 3000 && person(s, 'rival').kin.spouse === null; i++) {
      tick(s, 1);
      const r = s.residents.find(x => x.court?.by === 'rival');
      if (r && r.court.progress !== lastProgress) { seen.push(r.court.last); assert.notEqual(r.court.last, lastWay); lastWay = r.court.last; lastProgress = r.court.progress; }
      if (!r) { lastProgress = 0; lastWay = null; }
    }
  } finally { setAiTrace(null); }
  assert.ok(seen.length >= 2, 'courted at least twice: ' + seen);
  assert.ok(seen.every(w => courtWays.includes(w)));
  assert.notEqual(person(s, 'rival').kin.spouse, null);
});

test('AI with a short purse uses only free ways', () => {
  const s = fresh();
  s.time = 700;
  s.families.rival.purse = rules.wedding.cost + 2 * rules.court.ways.gift.cost + 10;
  const used = new Set();
  setAiTrace(() => {});
  try {
    for (let i = 0; i < 400; i++) {
      s.families.rival.purse = Math.min(s.families.rival.purse, rules.wedding.cost + rules.court.ways.gift.cost + 10);
      tick(s, 1);
      const r = s.residents.find(x => x.court?.by === 'rival');
      if (r?.court.last) used.add(r.court.last);
    }
  } finally { setAiTrace(null); }
  assert.ok(!used.has('feast'));
});

// ---- 저장 v11 --------------------------------------------------------------------------
test('save v11: kin.court and kin.from round-trip and bad ones are refused', () => {
  const {s, q} = withRival();
  courtOnce(s, 'talk', {person: q.id});
  const back = loadGame(JSON.stringify(s));
  assert.ok(back);
  assert.deepEqual(person(back, 'kin-0').kin.court, {by: 'master', progress: 13, last: 'talk'});
  const edit = fn => { const raw = JSON.parse(JSON.stringify(s)); fn(raw); return loadGame(JSON.stringify(raw)); };
  const kinOf = (raw, id) => raw.people.find(p => p.id === id).kin;
  assert.ok(edit(raw => { kinOf(raw, 'kin-0').court.last = 'feast'; }));
  assert.equal(edit(raw => { kinOf(raw, 'kin-0').court.last = 'sing'; }), null);
  assert.equal(edit(raw => { kinOf(raw, 'kin-0').court.by = 'nobody'; }), null);
  assert.equal(edit(raw => { kinOf(raw, 'kin-0').court.by = 'rival'; }), null);          // 같은 가문
  assert.equal(edit(raw => { kinOf(raw, 'kin-0').court.progress = -1; }), null);
  assert.equal(edit(raw => { kinOf(raw, 'kin-0').court.extra = 1; }), null);
  assert.equal(edit(raw => { delete kinOf(raw, 'kin-0').court; }), null);
  assert.equal(edit(raw => { delete kinOf(raw, 'kin-0').from; }), null);
  assert.ok(edit(raw => { kinOf(raw, 'kin-0').from = 'choe'; }));
  assert.equal(edit(raw => { kinOf(raw, 'kin-0').from = 'rival'; }), null);                 // 자기 가문
  assert.equal(edit(raw => { kinOf(raw, 'kin-0').from = 'nowhere'; }), null);
  const r = firstWoman(s);
  courtOnce(s, 'letter', {resident: r.id});
  assert.ok(loadGame(JSON.stringify(s)));
  assert.equal(JSON.parse(JSON.stringify(s)).residents.find(x => x.id === r.id).court.last, 'letter');
});

test('save v11: a married-in person (from set) and a person plan mid-court load back', () => {
  const {s, q} = withRival();
  s.families.player.purse = 30;
  ok(s, 'master', 'feast', {person: q.id});
  tick(s, 10);
  const mid = loadGame(JSON.stringify(s));
  assert.ok(mid);
  tick(mid, 31); tick(s, 31);
  assert.deepEqual(person(mid, 'kin-0').kin.court, person(s, 'kin-0').kin.court);
  fullHeart(s, q);
  ok(s, 'master', 'wedding', {person: q.id});
  const back = loadGame(JSON.stringify(s));
  assert.equal(person(back, 'kin-0').kin.from, 'rival');
  assert.equal(JSON.stringify(back), JSON.stringify(s));
});
