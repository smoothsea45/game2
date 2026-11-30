// 5-3 AI 관직 규칙: 납속(명성 조건 없는 다음 칸, 지갑 ≥ 값 + 80) · 지원·출석(낙점 120초 전부터, 낙점까지 머묾) ·
// 금난전(다른 가문도 종로에 파는 물품 중 자기 매대 재고 최다) · 물가 고시(자기 생산품 중 base − bid 최대) · 615초 전엔 안 함.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {clock, fresh, loadGame, tick} from '../simulation.mjs';
import {setAiTrace} from '../engine/ai.mjs';
import {appoint, offices} from '../data/offices.mjs';
import {markets} from '../data/markets.mjs';
import {ranks} from '../data/ranks.mjs';
import {address} from '../engine/ledger.mjs';
import {bid} from '../engine/market.mjs';
import {headOf} from '../engine/steps.mjs';
import {scoreOf} from '../engine/offices.mjs';

const OFFICE = ['napsok', 'apply', 'attend', 'ban', 'fixPrice'];
const run = (s, seconds, each) => { const end = s.time + seconds; while (s.time < end - 1e-9) { tick(s, 1); if (each?.(s)) return true; } return false; };
const like = (s, family, value, ids = ['nb-0', 'nb-1', 'nb-2', 'nb-3']) => { for (const id of ids) (s.opinions[id] ??= {})[family] = value; };
const seat = (s, id, holder) => Object.assign(s.offices[id], {holder, outsider: null, since: Math.floor(s.time), until: Math.floor(s.time) + offices[id].term, next: null, applicants: []});
const traced = fn => { const log = []; setAiTrace(e => log.push(e)); try { fn(); } finally { setAiTrace(null); } return log; };

test('before 615 seconds no AI family sets an office goal, buys rank or applies', () => {
  const s = fresh();
  for (const f of ['rival', 'choe']) s.families[f].purse = 900;
  like(s, 'rival', 40);
  like(s, 'choe', 40);
  run(s, 614 - s.time, t => { for (const f of ['rival', 'choe']) assert.equal(OFFICE.includes(t.families[f].goal?.action), false, f + ' @' + t.time); });
  assert.deepEqual([s.families.rival.rank, s.families.choe.rank], [1, 0]);
  assert.ok(Object.values(s.offices).every(r => r.applicants.length === 0));
});

test('napsok: a family with purse ≥ cost + 80 sends its head to the office and climbs one rank; noble (fame) is never bought', () => {
  const s = fresh();
  run(s, 640 - s.time);
  s.families.choe.purse = ranks[1].buy.cost + appoint.ai.napsokSpare + 400;
  s.families.choe.goal = null;
  const log = traced(() => run(s, 300, t => t.families.choe.rank >= 2));
  assert.equal(s.families.choe.rank, 2, log.filter(e => e.family === 'choe').map(e => e.text).join(' / '));
  assert.ok(log.some(e => e.family === 'choe' && e.text.startsWith('납속 goal: 첩지')));
  assert.ok(log.some(e => e.family === 'choe' && e.text.startsWith('납속 goal: 향품')));
  // 사족은 명성이 필요해 규칙이 걸지 않는다
  s.families.choe.purse = 2000;
  const more = traced(() => run(s, 60));
  assert.equal(s.families.choe.rank, 2);
  assert.equal(more.some(e => e.family === 'choe' && e.text.startsWith('납속')), false);
});

test('napsok waits until the purse holds cost + 80', () => {
  const s = fresh();
  run(s, 640 - s.time);
  s.families.choe.purse = ranks[1].buy.cost + appoint.ai.napsokSpare - 30;
  s.families.choe.goal = null;
  const log = traced(() => run(s, 30));
  assert.equal(log.some(e => e.family === 'choe' && e.text.startsWith('납속')), false);
  assert.equal(s.families.choe.rank, 0);
});

test('apply and attend: from 120 seconds before 12:00 the rival head applies at the market, stays there and is on the shortlist', () => {
  const s = fresh();
  run(s, 650 - s.time);
  like(s, 'rival', 40);
  s.families.rival.purse = 30;              // 납속 규칙이 먼저 걸리지 않게
  const next = s.offices.haengsu.next, head = headOf(s, 'rival');
  let applied = null, away = 0;
  const log = traced(() => run(s, next + 2 - s.time, t => {
    const a = t.offices.haengsu.applicants.find(x => x.person === head.id);
    if (a && applied === null) applied = t.time;
    if (applied !== null && t.time < next && head.at !== 'market') away++;
    if (t.time < next - appoint.ai.attendLead) assert.equal(['apply', 'attend'].includes(t.families.rival.goal?.action), false, '@' + t.time);
  }));
  const said = log.filter(e => e.family === 'rival').map(e => e.text).join(' / ');
  assert.ok(applied !== null && applied >= next - appoint.ai.attendLead, said);
  assert.equal(away, 0, 'stays at the market until the draw');
  const last = s.offices.haengsu.last;
  assert.ok(last.list.some(e => e.person === head.id), JSON.stringify(last.list));
  assert.equal(['apply', 'attend'].includes(s.families.rival.goal?.action), false, 'goal released after the draw');
});

test('attend survives a save', () => {
  const s = fresh();
  run(s, 650 - s.time);
  like(s, 'rival', 40);
  s.families.rival.purse = 30;
  run(s, 760 - s.time, t => t.families.rival.goal?.action === 'attend');
  assert.equal(s.families.rival.goal?.action, 'attend');
  const t = loadGame(JSON.stringify(s));
  assert.deepEqual(t.families.rival.goal, s.families.rival.goal);
});

test('ban: the rival holder bans the item others also sell at Jongno that its stall holds most of, once a day', () => {
  const s = fresh();
  run(s, 700 - s.time);
  const head = headOf(s, 'rival');
  seat(s, 'haengsu', head.id);
  s.ledger.move(null, address('rival', 'market', 'stall', 'paper'), 6);
  s.families.rival.goal = null;
  const log = traced(() => run(s, 200, t => t.edicts.length > 0));
  assert.deepEqual(s.edicts.map(e => [e.kind, e.family, e.market, e.item]), [['ban', 'rival', 'market', 'paper']], log.filter(e => e.family === 'rival').map(e => e.text).join(' / '));
  assert.equal(s.offices.haengsu.used, clock(s).day);
  const again = traced(() => run(s, 60));
  assert.equal(s.edicts.length, 1);
  assert.equal(again.some(e => e.family === 'rival' && e.text.startsWith('금난전 goal')), false);
});

test('ban is not called without own stall stock of an item others sell at Jongno', () => {
  const s = fresh();
  run(s, 700 - s.time);
  seat(s, 'haengsu', headOf(s, 'choe').id);
  s.families.choe.goal = null;
  const log = traced(() => run(s, 60));
  assert.equal(log.some(e => e.family === 'choe' && e.text.startsWith('금난전')), false);
  assert.equal(s.edicts.length, 0);
});

test('fixPrice: the holder fixes its own product where base − bid is largest, only when it is above zero', () => {
  const s = fresh();
  run(s, 700 - s.time);
  const head = headOf(s, 'rival');
  seat(s, 'pyeongsi', head.id);
  s.families.rival.goal = null;
  // 종로 한지 시장 재고를 늘려 bid를 낮춘다
  s.ledger.move(null, address('market', 'market', 'seller', 'paper'), 15);
  assert.ok(markets.market.paper.base - bid(s, 'market', 'paper') > 0);
  const log = traced(() => run(s, 200, t => t.edicts.length > 0));
  assert.deepEqual(s.edicts.map(e => [e.kind, e.family, e.market, e.item]), [['fixPrice', 'rival', 'market', 'paper']], log.filter(e => e.family === 'rival').map(e => e.text).join(' / '));
  assert.equal(bid(s, 'market', 'paper'), markets.market.paper.base);
  assert.equal(head.at, 'gwana');
});

test('balance 2: against two outsiders an applicant liked at +20 draws at least half the time, a neutral one about 30%', () => {
  const share = value => {
    const s = fresh();
    s.families.player.rank = 1;
    like(s, 'player', value);
    const {score} = scoreOf(s, 'haengsu', s.people.find(p => p.id === 'master'));
    const w = Math.max(1, score), o = Math.max(1, appoint.outsider.score);
    return w / (w + 2 * o);
  };
  assert.ok(share(20) >= 0.5, 'liked ' + share(20));
  const neutral = share(0);
  assert.ok(neutral >= 0.25 && neutral <= 0.4, 'neutral ' + neutral);
});
