// node bench/core-econ.mjs [일수=30] [idle] [--craft N] [--upgrade]
// --upgrade: 봇이 매 게임분마다 살 수 있는 것 중 값이 가장 싼 개선·단 올리기를 산다(E-5, 위임 운영비 보충분 5냥은 지갑에 남김). 처음 개선·단 2·단 3·별 시각을 찍는다.
// --craft N: 도제(공방 장인)의 손재주를 N으로 놓고 돌린다(E-3: 손재주 7 vs 3 하루 생산량 비교, 끝에 하루 평균 만든 장수를 찍는다).
// idle: 플레이어 봇 없이(무인) — E-2 완료 기준(세 층 모든 물건이 언젠가 시전에 생김, 주기 표에 0인 물품 없음).
// E-1 핵심 모드 경제 측정: 플레이어 공방을 위임(자동 매입·제작·판매)으로 돌리는 봇 + 경쟁 지물전 AI.
// 날마다 마감값(자정 띠 기준값)·철·장날·가문 순자산을 찍고, 물품별 값 곡선의 오르내림 주기(꺾이는 점 사이 평균 일수)를 낸다.
import {fresh, tick, clock, workshopCommand} from '../simulation.mjs';
import {netWorth} from '../engine/ai.mjs';
import {bid} from '../engine/market.mjs';
import {coreMarkets} from '../data/core-economy.mjs';
import {isFairDay, seasonName} from '../engine/time.mjs';
import {setCounterOpen} from '../engine/counter.mjs';
import {npcView} from '../engine/npc.mjs';
import {coreUpgrades} from '../data/core-upgrades.mjs';
import {upgradeBlock, tierBlock, hasUpgrade} from '../engine/upgrades.mjs';
import {hireWage} from '../engine/payroll.mjs';
import {command} from '../simulation.mjs';

const KEEP = 500;   // 위임 운영비 보충분 5냥은 남긴다
// 가장 싼 살 수 있는 것 하나를 산다. 돌려주는 값: {t, kind, id, cost} 또는 null.
function upgradeBot(s) {
  const purse = s.families.player.purse, options = [];
  for (const [id, def] of Object.entries(coreUpgrades.upgrades)) if (!hasUpgrade(s, 'workshop', id) && upgradeBlock(s, 'workshop', id) === null) options.push({kind: 'upgrade', id, cost: def.cost});
  const next = coreUpgrades.tiers[s.buildings.workshop.level + 1];
  if (next && tierBlock(s, 'workshop') === null) options.push({kind: 'tier', id: s.buildings.workshop.level + 1, cost: next.cost + hireWage(s)});
  const pick = options.filter(o => purse - o.cost >= KEEP).sort((a, b) => a.cost - b.cost)[0];
  if (!pick) return null;
  const r = pick.kind === 'tier' ? command(s, 'master', 'raiseTier', {place: 'workshop'}) : command(s, 'master', 'buyUpgrade', {place: 'workshop', id: pick.id});
  return r.ok ? {t: s.time, ...pick} : null;
}

export function runCoreEcon(days = 30, {idle = false, craft = null, upgrade = false} = {}) {
  const s = fresh(undefined, 'core');
  if (craft !== null) for (const p of s.people) if (p.family === 'player' && !p.head && p.job?.as === 'crafter') p.abilities.craft = craft;
  if (!idle) {
    workshopCommand(s, 'start');
    workshopCommand(s, 'refill', true);
    workshopCommand(s, 'fund', 600);
    setCounterOpen(s, 'workshop', true);
  }
  const firstSeen = {};
  const items = Object.keys(coreMarkets.market).filter(i => coreMarkets.market[i]?.base !== undefined);
  const rows = [], noon = {};
  let crafted0 = 0;
  const start = performance.now();
  let day = 1;
  const bought = [], starAt = {};
  while (day <= days) {
    tick(s, 1);
    if (upgrade) { const b = upgradeBot(s); if (b) bought.push(b); }
    starAt[s.renown.star] ??= s.time;
    const c = clock(s);
    for (const item of s.npc.seen) firstSeen[item] ??= c.day;
    if (c.hour === 12 && c.minute === 0) noon[c.day] = Object.fromEntries(items.map(i => [i, bid(s, 'market', i)]));
    if (c.day !== day) {   // 자정: s.quotes가 어제 마감값
      rows.push({day, season: seasonName(day), fair: isFairDay(day), close: {...s.quotes.market}, noon: noon[day],
        crafted: s.counters.crafted - crafted0, player: netWorth(s, 'player'), rival: netWorth(s, 'rival'), purse: s.families.player.purse});
      crafted0 = s.counters.crafted;
      day = c.day;
    }
  }
  const ms = Math.round(performance.now() - start);
  // 꺾이는 점: 마감값이 오르다 내리거나 내리다 오르는 날. 주기 = 같은 방향 꺾임 사이 평균 일수.
  const cycles = {};
  for (const item of items) {
    const v = rows.map(r => r.close[item]), turns = [];
    let dir = 0;
    for (let i = 1; i < v.length; i++) {
      const d = Math.sign(v[i] - v[i - 1]);
      if (d && dir && d !== dir) turns.push(i);
      if (d) dir = d;
    }
    const maxStep = Math.max(0, ...v.slice(1).map((x, i) => Math.abs(x - v[i]) / v[i]));
    cycles[item] = {turns: turns.length, period: turns.length >= 2 ? +(2 * (turns.at(-1) - turns[0]) / (turns.length - 1)).toFixed(1) : null,
      min: Math.min(...v), max: Math.max(...v), maxStep: +(100 * maxStep).toFixed(1)};
  }
  return {rows, cycles, ms, firstSeen, npc: npcView(s), bought, starAt};
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2), ci = args.indexOf('--craft');
  const craft = ci >= 0 ? Number(args[ci + 1]) : null;
  if (ci >= 0) args.splice(ci, 2);
  const ui = args.indexOf('--upgrade'), upgrade = ui >= 0;
  if (ui >= 0) args.splice(ui, 1);
  const days = Number(args[0] ?? 30);
  const idle = args[1] === 'idle';
  const {rows, cycles, ms, firstSeen, npc, bought, starAt} = runCoreEcon(days, {idle, craft, upgrade});
  console.log(idle ? '무인(플레이어 봇 없음)' : '플레이어 공방 위임 봇');
  const show = ['paper', 'thickPaper', 'bark', 'rice', 'liquor', 'soju', 'yakgwa'];
  console.log('일 철  장  ' + show.map(i => i.padStart(10)).join('') + '   플레이어   경쟁');
  for (const r of rows) console.log(String(r.day).padStart(2) + ' ' + r.season.padEnd(3) + (r.fair ? '장 ' : '   ') + show.map(i => String(r.close[i]).padStart(10)).join('') + String(r.player).padStart(11) + String(r.rival).padStart(8));
  const perDay = rows.length > 1 ? Math.round((rows.at(-1).player - rows[0].player) / (rows.length - 1)) : 0;
  console.log('플레이어 순자산 하루 평균 증가 ' + perDay + '푼 (1× 24분 기준 분당 ' + Math.round(perDay / 24) + '푼)');
  if (craft !== null) console.log('도제 손재주 ' + craft + ' · 하루 만든 장수(날별) ' + rows.map(r => r.crafted).join(',') + ' · 평균 ' + (rows.reduce((n, r) => n + r.crafted, 0) / rows.length).toFixed(1) + '장');
  if (upgrade) {
    const first = bought.find(b => b.kind === 'upgrade'), tier = n => bought.find(b => b.kind === 'tier' && b.id === n);
    console.log('별 시각(게임초): ' + Object.entries(starAt).map(([k, t]) => '별 ' + k + ' = ' + t).join(' · '));
    console.log('산 차례: ' + bought.map(b => b.t + ' ' + (b.kind === 'tier' ? '단' + b.id : b.id) + '(' + b.cost + ')').join(' · '));
    const spent = bought.reduce((n, b) => n + b.cost, 0), gain = rows.length > 1 ? Math.round((rows.at(-1).player + spent - rows[0].player) / (rows.length - 1)) : 0;
    console.log('개선·단에 쓴 돈 ' + spent + '푼(' + bought.length + '건) · 쓴 돈을 더한 하루 평균 증가 ' + gain + '푼');
    console.log('처음 개선 ' + (first?.t ?? '없음') + ' · 단 2 ' + (tier(2)?.t ?? '없음') + ' · 단 3 ' + (tier(3)?.t ?? '없음') + ' (목표: 첫 개선 ≤ 600, 단 2 ≤ 2400)');
  }
  console.log('물품별 마감값 주기(꺾임 사이 왕복 일수) · 최저~최고 · 하루 최대 변동%');
  for (const [i, c] of Object.entries(cycles)) console.log('  ' + i.padEnd(11) + ' 꺾임 ' + String(c.turns).padStart(2) + ' · 주기 ' + String(c.period ?? '-').padStart(5) + '일 · ' + c.min + '~' + c.max + ' · ' + c.maxStep + '%');
  console.log('처음 시전에 나온 날: ' + Object.keys(cycles).map(i => i + ' ' + (firstSeen[i] ?? '없음')).join(' · '));
  console.log('NPC 가게 마지막 지갑: ' + npc.map(v => v.name + ' ' + v.purse + '푼').join(' · '));
  console.log(`실행 시간 ${(ms / 1000).toFixed(1)}초`);
}
