// node bench/core-econ.mjs [일수=30] [idle] [--craft N] [--upgrade] [--origin artisan|tavern|cake|trader]
// --origin X: 출신(E-6) 시작 상태로 돌린다. 생산 출신(장인·술집·떡집)은 위임 봇 그대로(술집 봇은 누룩이 떨어지면 누룩 띄우기로 바꿨다 탁주로 돌아온다).
//   (환경 변수 BUY_BELOW=0.95 등으로 상인 봇의 '싼 값' 기준 ask/base를 바꿔 볼 수 있다. 기본 0.8)
//   상인은 생산이 없어 되팔기 봇: 가주·짐꾼이 07~19시 시전에서 오늘 값(ask)이 평소(base)의 80%보다 싼 물건을 지갑의 일부(30%)만 사 좌판에 내려놓고, 좌판이 차면 시전에 판다.
// --upgrade: 봇이 매 게임분마다 살 수 있는 것 중 값이 가장 싼 개선·단 올리기를 산다(E-5, 위임 운영비 보충분 5냥은 지갑에 남김). 처음 개선·단 2·단 3·별 시각을 찍는다.
// --build [type]: 봇이 지갑이 가장 싼 빈터의 짓기 값 + 5냥에 닿으면 그 빈터에 type(기본: 상인은 paperShop, 나머지는 출신 건물 유형)을 짓고 위임을 켠다(E-7). 지은 시각·두 건물 순자산을 찍는다.
//   --upgrade와 함께면 개선 봇이 지은 건물에도 산다.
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
import {treeOf} from '../data/core-upgrades.mjs';
import {upgradeBlock, tierBlock, hasUpgrade} from '../engine/upgrades.mjs';
import {counterCap, counterTotal, counterAddress, wantedList} from '../engine/counter.mjs';
import {ask, quoteBuy} from '../engine/market.mjs';
import {options} from '../simulation.mjs';
import {address} from '../engine/ledger.mjs';
import {origins} from '../data/core-origins.mjs';
import {hireWage} from '../engine/payroll.mjs';
import {command, openLots, builtLots, buildCost} from '../simulation.mjs';
import {shopsOf} from '../engine/upgrades.mjs';

const KEEP = 500;   // 위임 운영비 보충분 5냥은 남긴다
// 가장 싼 살 수 있는 것 하나를 산다. 돌려주는 값: {t, kind, id, cost} 또는 null.
function upgradeBot(s) {
  const purse = s.families.player.purse, list = [];
  for (const place of shopsOf(s, 'player')) {   // 좌판(상인)은 나무가 없어 빠진다 · 지은 건물(E-7)도 들어간다
    const tree = treeOf(s.buildings[place].type);
    for (const [id, def] of Object.entries(tree.upgrades)) if (!hasUpgrade(s, place, id) && upgradeBlock(s, place, id) === null) list.push({kind: 'upgrade', place, id, cost: def.cost});
    const next = tree.tiers[s.buildings[place].level + 1];
    if (next && tierBlock(s, place) === null) list.push({kind: 'tier', place, id: s.buildings[place].level + 1, cost: next.cost + hireWage(s)});
  }
  const pick = list.filter(o => purse - o.cost >= KEEP).sort((a, b) => a.cost - b.cost)[0];
  if (!pick) return null;
  const r = pick.kind === 'tier' ? command(s, 'master', 'raiseTier', {place: pick.place}) : command(s, 'master', 'buyUpgrade', {place: pick.place, id: pick.id});
  return r.ok ? {t: s.time, ...pick} : null;
}

// 짓기 봇(E-7): 아직 지은 빈터가 없고 지갑이 가장 싼 빈터 짓기 값 + KEEP에 닿으면 짓고, 그 건물 위임·판매칸을 켠다.
function buildBot(s, type) {
  if (builtLots(s).length) return null;
  const lot = openLots(s).map(place => ({place, ...buildCost(s, place, type)})).sort((a, b) => a.total - b.total)[0];
  if (!lot || s.families.player.purse - lot.total < KEEP) return null;
  if (!command(s, 'master', 'buildShop', {place: lot.place, type}).ok) return null;
  workshopCommand(s, 'start', undefined, lot.place);
  workshopCommand(s, 'refill', true, lot.place);
  workshopCommand(s, 'fund', Math.min(600, s.families.player.purse), lot.place);
  setCounterOpen(s, lot.place, true);
  return {t: s.time, kind: 'build', place: lot.place, id: type, cost: lot.total};
}

// 술집 봇(탁주 = 쌀 + 누룩): 누룩이 하나도 없으면 누룩 띄우기로 바꿨다가 하나 생기면 탁주로 돌아온다.
function tavernBot(s, place = 'workshop') {
  const b = s.buildings[place], nuruk = ['shelf', 'reserved'].reduce((n, role) => n + s.ledger.get(address('player', place, role, 'nuruk')), 0);
  const want = nuruk === 0 ? 'makeNuruk' : b.product === 'makeNuruk' && nuruk < 2 ? 'makeNuruk' : 'brewTakju';
  if (b.product !== want) command(s, 'master', 'setProduct', {place, product: want});
}

// 상인 되팔기 봇: 07~19시, 가주·짐꾼이 각자 한 번에 하나씩 시전 ↔ 좌판을 오간다.
const BUY_BELOW = Number(process.env.BUY_BELOW ?? 0.8), SPEND = 0.3;
const carriedOf = (s, p) => Object.entries(Object.fromEntries(s.ledger.entries({place: ''}).filter(e => e.role === p.id && e.quantity > 0).map(e => [e.item, e.quantity])));
export function traderBot(s) {
  const c = clock(s);
  if (c.hour < 7 || c.hour >= 19) return;
  for (const id of ['master', 'porter']) {
    const p = s.people.find(q => q.id === id);
    if (!p || p.plans.length) continue;
    const load = carriedOf(s, p), full = counterTotal(s, 'workshop') >= counterCap(s, 'workshop');
    if (load.length) {
      if (p.at !== 'workshop' && !(full && p.at === 'market')) { command(s, id, 'move', full ? 'market' : 'workshop'); continue; }
      command(s, id, p.at === 'workshop' ? 'putDown' : 'sell', {item: load[0][0]});
      continue;
    }
    if (p.at !== 'market') { command(s, id, 'move', 'market'); continue; }
    // 좌판에 자리가 남을 때만 산다(두 사람이 이미 지고 있는 몫 포함).
    const room = counterCap(s, 'workshop') - counterTotal(s, 'workshop') - ['master', 'porter'].reduce((n, who) => n + carriedOf(s, s.people.find(q => q.id === who)).reduce((m, [, k]) => m + k, 0), 0);
    const budget = s.families.player.purse * SPEND;
    // 한 물건으로 좌판이 차지 않게: 손님이 찾는 비율(수요)만큼만 둔다(최소 3).
    const want = wantedList('stall', 1, 'market', s, 'workshop'), share = item => Math.max(3, Math.ceil(counterCap(s, 'workshop') * want.filter(w => w === item).length / want.length));
    const pick = options(s, id).filter(o => o.id === 'buy' && o.enabled && o.qty <= room && s.ledger.get(counterAddress(s, 'workshop', o.target.item)) + o.qty <= share(o.target.item)).map(o => {
      const item = o.target.item, base = coreMarkets.market[item].base;
      return {item, ratio: ask(s, 'market', item) / base, cost: quoteBuy(s, 'market', item, o.qty)};
    }).filter(o => o.ratio < BUY_BELOW && o.cost <= budget).sort((a, z) => a.ratio - z.ratio)[0];
    if (pick) command(s, id, 'buy', {item: pick.item});
  }
}

export function runCoreEcon(days = 30, {idle = false, craft = null, upgrade = false, origin = null, build = null} = {}) {
  const s = fresh(undefined, 'core', origin ? {origin} : {});
  const trader = origin === 'trader';
  if (craft !== null) for (const p of s.people) if (p.family === 'player' && !p.head && p.job?.as === 'crafter') p.abilities.craft = craft;
  if (!idle && !trader) {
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
    if (!idle && trader) traderBot(s);
    if (!idle && origin === 'tavern') tavernBot(s);
    if (!idle && build) { const b = buildBot(s, build); if (b) bought.push(b); }
    if (!idle) for (const place of builtLots(s)) if (s.buildings[place].type === 'brewery') tavernBot(s, place);
    if (upgrade) { const b = upgradeBot(s); if (b) bought.push(b); }
    starAt[s.renown.star] ??= s.time;
    const c = clock(s);
    for (const item of s.npc.seen) firstSeen[item] ??= c.day;
    if (c.hour === 12 && c.minute === 0) noon[c.day] = Object.fromEntries(items.map(i => [i, bid(s, 'market', i)]));
    if (c.day !== day) {   // 자정: s.quotes가 어제 마감값
      rows.push({day, season: seasonName(day), fair: isFairDay(day), close: {...s.quotes.market}, noon: noon[day],
        crafted: s.counters.crafted - crafted0, player: netWorth(s, 'player'), built: builtLots(s).map(id => ({id, income: s.mandates[id].income, spent: s.mandates[id].spent, wages: s.mandates[id].wages})), rival: netWorth(s, 'rival'), purse: s.families.player.purse});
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
  const final = {negative: s.ledger.entries({}).filter(e => e.quantity < 0).length, badPurse: Object.values(s.families).filter(f => !Number.isFinite(f.purse)).length};
  return {rows, cycles, ms, firstSeen, npc: npcView(s), bought, starAt, final};
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2), ci = args.indexOf('--craft');
  const craft = ci >= 0 ? Number(args[ci + 1]) : null;
  if (ci >= 0) args.splice(ci, 2);
  const oi = args.indexOf('--origin'), origin = oi >= 0 ? args[oi + 1] : null;
  if (oi >= 0) { if (!Object.hasOwn(origins, origin)) throw new Error('Unknown origin: ' + origin); args.splice(oi, 2); }
  const bi = args.indexOf('--build');
  let build = null;
  if (bi >= 0) {
    const next = args[bi + 1], typed = next && !next.startsWith('-') && Number.isNaN(Number(next)) && next !== 'idle';
    build = typed ? next : origin && origin !== 'trader' ? origins[origin].shop.type : 'paperShop';
    args.splice(bi, typed ? 2 : 1);
  }
  const ui = args.indexOf('--upgrade'), upgrade = ui >= 0;
  if (ui >= 0) args.splice(ui, 1);
  const days = Number(args[0] ?? 30);
  const idle = args[1] === 'idle';
  const {rows, cycles, ms, firstSeen, npc, bought, starAt, final} = runCoreEcon(days, {idle, craft, upgrade, origin, build});
  console.log((origin ? origins[origin].name + ' · ' : '') + (idle ? '무인(플레이어 봇 없음)' : origin === 'trader' ? '상인 되팔기 봇(좌판)' : '플레이어 공방 위임 봇'));
  const show = ['paper', 'thickPaper', 'bark', 'rice', 'liquor', 'soju', 'yakgwa'];
  console.log('일 철  장  ' + show.map(i => i.padStart(10)).join('') + '   플레이어   경쟁');
  for (const r of rows) console.log(String(r.day).padStart(2) + ' ' + r.season.padEnd(3) + (r.fair ? '장 ' : '   ') + show.map(i => String(r.close[i]).padStart(10)).join('') + String(r.player).padStart(11) + String(r.rival).padStart(8));
  const perDay = rows.length > 1 ? Math.round((rows.at(-1).player - rows[0].player) / (rows.length - 1)) : 0;
  console.log('오류: 예외 0(끝까지 돌았음) · 음수 재고 ' + final.negative + '칸 · 비정상 지갑 ' + final.badPurse + '곳');
  console.log('플레이어 순자산 하루 평균 증가 ' + perDay + '푼 (1× 24분 기준 분당 ' + Math.round(perDay / 24) + '푼)');
  if (craft !== null) console.log('도제 손재주 ' + craft + ' · 하루 만든 장수(날별) ' + rows.map(r => r.crafted).join(',') + ' · 평균 ' + (rows.reduce((n, r) => n + r.crafted, 0) / rows.length).toFixed(1) + '장');
  if (build) {
    const b = bought.find(x => x.kind === 'build');
    console.log('짓기(' + build + '): ' + (b ? b.place + ' t ' + b.t + '(' + (b.t / 1440).toFixed(2) + '일째, 1× ' + Math.round(b.t / 60) + '분) · ' + b.cost + '푼' : '못 지음') + ' (목표: 1× 약 60분)');
    const last = rows.at(-1)?.built?.[0];
    if (last) console.log('지은 건물 위임 장부(끝): 매출 ' + last.income + ' · 매입 ' + last.spent + ' · 일급 ' + last.wages + '푼');
  }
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
