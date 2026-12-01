// 7-3 균형: 관직·송사 쪽(낙점 점수 상한·연임 감점, 최 납속 문턱, 매리 증인, 매리 고소 조건, 회유 두 번·침묵 16).
import assert from 'node:assert/strict';
import {describe, test} from 'node:test';
import {command, fresh, loadGame, options, tick} from '../simulation.mjs';
import {setAiTrace} from '../engine/ai.mjs';
import {scoreParts} from '../engine/court.mjs';
import {recordCase} from '../engine/crime.mjs';
import {scoreOf} from '../engine/offices.mjs';
import {nextRank} from '../engine/rank.mjs';
import {giftLimit, giftedToday, giftsToday} from '../engine/relations.mjs';
import {clock, headOf} from '../engine/steps.mjs';
import {appoint} from '../data/offices.mjs';
import {law} from '../data/law.mjs';
import {doorstep} from '../world.mjs';
import {person} from './support/operating.mjs';

const stand = (s, id, place, offset) => {
  const p = person(s, id);
  if (offset !== undefined) p.doorOffset = offset;
  return Object.assign(p, doorstep(id, place), {at: place, target: null, path: [], plans: [], status: '명령 대기'});
};
const run = (s, seconds, each, step = 1) => {
  const end = s.time + seconds;
  while (s.time < end - 1e-9) { tick(s, step); if (each?.(s)) return true; }
  return false;
};
const traced = fn => { const log = []; setAiTrace(e => log.push(e)); try { fn(); } finally { setAiTrace(null); } return log; };
const text = (log, family) => log.filter(e => e.family === family).map(e => e.text).join(' / ');
function mk(s, over = {}) {
  const c = {id: 'case-' + s.counters.cases, crime: 'rob', at: s.time, town: 'hanseong', place: 'market', pos: {x: 16, z: 4}, culprit: 'rival', family: 'rival',
    victim: 'choeHauler', victimFamily: 'choe', building: null, harm: 10, loot: null, ruined: null, caught: false, seen: [], found: [], inspected: null, asked: null, stay: null,
    suit: null, verdict: null, ...over};
  s.counters.cases += 1;
  s.cases.push(c);
  return c;
}
function bench(time = 640) {
  const s = fresh();
  run(s, time - s.time, undefined, 5);
  for (const f of ['rival', 'choe']) s.families[f].goal = null;
  stand(s, 'rival', 'market', -1.2);
  stand(s, 'choe', 'market', 1.2);
  s.families.choe.purse = 40;
  return s;
}

describe('7-3 관직·송사', () => {
  test('scoreOf: fame share is capped at 4, and the family chosen last time for that seat loses 3', () => {
    const s = fresh(), master = person(s, 'master');
    s.families.player.fame = 4;
    const at4 = scoreOf(s, 'haengsu', master).score;
    s.families.player.fame = 50;
    assert.equal(scoreOf(s, 'haengsu', master).score, at4, 'fame above 4 adds nothing');
    s.families.player.fame = 3;
    assert.equal(scoreOf(s, 'haengsu', master).score, at4 - 1, 'below the cap it still counts');
    s.families.player.fame = 50;
    const entry = (id, family) => ({person: id, name: 'x', family, score: 1, yes: 0, no: 0});
    s.offices.haengsu.last = {at: 0, list: [entry('rival', 'rival'), entry('kin-9', 'player')], chosen: 1};   // 다른 사람이어도 같은 가문
    assert.equal(scoreOf(s, 'haengsu', master).score, at4 - appoint.again);
    s.offices.haengsu.last.chosen = 0;
    assert.equal(scoreOf(s, 'haengsu', master).score, at4, 'another family was chosen last time');
    assert.deepEqual([appoint.fameCap, appoint.again], [4, 3]);
  });

  test('Choe napsok needs purse >= price + 120', () => {
    const goalWith = extra => {
      const s = bench();
      s.families.choe.purse = nextRank(s, 'choe').buy.cost + extra;
      const log = traced(() => run(s, 5));
      return text(log, 'choe').includes('납속 goal');
    };
    assert.equal(goalWith(119), false);
    assert.equal(goalWith(120), true);
  });

  test('slander case: suitors are not witnesses, other witnesses stay', () => {
    const s = fresh();
    run(s, 640, undefined, 5);
    stand(s, 'rival', 'market', 0);
    const res = s.residents.filter(r => r.town === 'hanseong');
    assert.ok(res.length > 0, 'suitors live at the Hanseong market');
    stand(s, 'master', 'market', 0.4);
    const slander = recordCase(s, {crime: 'slander', culprit: person(s, 'rival'), victimFamily: 'player', rumor: false});
    for (const r of res) assert.equal(slander.seen.includes(r.id), false, r.id);
    assert.ok(slander.found.includes('master'), 'victim family member still found');
    const rob = recordCase(s, {crime: 'rob', culprit: person(s, 'rival'), victim: person(s, 'master'), victimFamily: 'player'});
    assert.ok(res.every(r => rob.seen.includes(r.id)), 'other crimes keep suitors as witnesses');
  });

  test('AI sues a slander only when the head opinion of the culprit family is <= -10', () => {
    const build = opinion => {
      const s = bench();
      s.cases.length = 0; s.rumors.length = 0;
      const c = mk(s, {crime: 'slander', seen: ['master', 'porter'], found: ['master', 'porter'], caught: true});
      s.opinions.choe = {rival: opinion};
      return {s, c};
    };
    assert.equal(law.ai.slanderOpinion, -10);
    const cool = build(-5);
    const l1 = traced(() => run(cool.s, 200));
    assert.equal(cool.c.suit, null);
    assert.equal(cool.c.asked, null, 'no inquiry either');
    assert.equal(/탐문|고소/.test(text(l1, 'choe')), false, text(l1, 'choe'));
    const cold = build(-10);
    const l2 = traced(() => run(cold.s, 300, t => cold.c.suit !== null));
    assert.ok(cold.c.suit, text(l2, 'choe'));
  });

  test('silence line is 16: a witness at 15 testifies, at 16 stays silent', () => {
    assert.equal(law.silence, 16);
    const s = bench();
    const c = mk(s, {found: ['master'], seen: ['master']});
    c.suit = {plaintiff: 'choe', accused: 'rival', filed: 640, trial: 1110};
    const parts = () => scoreParts(s, c, headOf(s, 'choe'), person(s, 'rival'), true).witness;
    s.opinions.master = {rival: 15};
    assert.equal(parts(), 3);
    s.opinions.master = {rival: 16};
    assert.equal(parts(), 0);
  });

  test('soothe gifts: twice a day to a witness of the trial the family is defendant in, a third is refused; save stays v14', () => {
    const s = bench();
    s.families.player.purse = 60;
    s.cases.length = 0; s.rumors.length = 0;
    const c = mk(s, {culprit: 'master', family: 'player', victim: 'choeHauler', victimFamily: 'choe', seen: ['choeHauler'], found: ['choeHauler']});
    c.suit = {plaintiff: 'choe', accused: 'master', filed: 640, trial: 1110};
    s.opinions.choeHauler = {player: 0};
    const day = clock(s).day;
    assert.equal(giftLimit(s, 'choeHauler', 'player'), 2);
    assert.equal(giftLimit(s, 'choeHauler', 'rival'), 1);
    assert.equal(giftLimit(s, 'rival', 'player'), 1);
    const gift = () => {
      stand(s, 'master', 'market', -1.2); stand(s, 'choeHauler', 'market', 0.3);
      const r = command(s, 'master', 'present', {holder: 'choeHauler'});
      if (r.ok) run(s, 12, undefined, 0.5);
      return r;
    };
    const opt = () => options(s, 'master').find(o => o.id === 'present' && o.target?.holder === 'choeHauler');
    for (let n = 1; n <= 2; n++) {
      const r = gift();
      assert.ok(r.ok, r.message);
      assert.equal(giftsToday(s, 'choeHauler', 'player', day), n);
      assert.equal(giftedToday(s, 'choeHauler', 'player', day), n === 2);
    }
    stand(s, 'master', 'market', -1.2); stand(s, 'choeHauler', 'market', 0.3);
    assert.equal(opt()?.enabled, false, 'third gift refused');
    const before = s.opinions.choeHauler.player;
    gift();
    assert.equal(s.opinions.choeHauler.player, before, 'no third effect');
    // 판결이 나면 일반 선물(하루 한 번)
    c.verdict = {pending: null};
    assert.equal(giftLimit(s, 'choeHauler', 'player'), 1);
    c.verdict = null;
    // 저장 왕복, 7-2 저장(gifted2 없음)도 읽힌다
    assert.equal(s.version, 14);
    const back = loadGame(JSON.stringify(s));
    assert.ok(back, 'round trip');
    assert.deepEqual(back.gifted2, s.gifted2);
    const old = JSON.parse(JSON.stringify(s));
    delete old.gifted2;
    const loaded = loadGame(JSON.stringify(old));
    assert.ok(loaded, 'v14 save without gifted2');
    assert.deepEqual(loaded.gifted2, {});
  });

  test('AI soothe goal carries the case id and logs 회유 성공', () => {
    const s = bench();
    s.families.rival.purse = 60;
    s.cases.length = 0; s.rumors.length = 0;
    const c = mk(s, {seen: ['master'], found: ['master'], victimFamily: 'choe'});
    c.suit = {plaintiff: 'choe', accused: 'rival', filed: 640, trial: 1110};
    s.opinions.master = {rival: 10};
    stand(s, 'master', 'market', 0.3);
    let target = null;
    const log = traced(() => run(s, 100, t => { if (t.families.rival.goal?.action === 'present') target = t.families.rival.goal.target; return (t.opinions.master?.rival ?? 0) > 10; }));
    assert.deepEqual(target, {holder: 'master', soothe: c.id});
    assert.ok(text(log, 'rival').includes('회유 성공'), text(log, 'rival'));
  });
});
