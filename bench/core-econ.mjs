// node bench/core-econ.mjs [일수=30] [idle] [--craft N] [--upgrade] [--origin artisan|tavern|cake|trader]
// --origin X: 출신(E-6) 시작 상태로 돌린다. 생산 출신(장인·술집·떡집)은 위임 봇 그대로(술집 누룩·탁주는 E-8 엔진 연쇄 생산이 알아서 번갈아 만든다).
//   (환경 변수 BUY_BELOW=0.9 등으로 상인 봇의 "싼 값" 기준 ask/base를 바꿔 볼 수 있다. 기본 1.1 — E-8 좌판 웃돈 20%가 있어 평소 값의 1.1배까지는 이문이 남는다)
//   상인은 생산이 없어 되팔기 봇: 가주·짐꾼이 07~19시 시전에서 오늘 값(ask)이 평소(base)의 80%보다 싼 물건을 지갑의 일부(30%)만 사 좌판에 내려놓고, 좌판이 차면 시전에 판다.
// --upgrade: 주 공방이 다음 단 별을 갖추면 그 단 값을 모으고(E-8 목표 지향), 아니면 가장 싼 것부터. 생산품 봇(E-8, 이문/공수가 가장 큰 생산품으로 바꿈)도 함께 켠다. 봇이 매 게임분마다 살 수 있는 것 중 값이 가장 싼 개선·단 올리기를 산다(E-5, 위임 운영비 보충분 5냥은 지갑에 남김). 처음 개선·단 2·단 3·별 시각을 찍는다.
// --build [type]: 봇이 (주 공방 2단 뒤에) 지갑이 가장 싼 빈터의 짓기 값 + 5냥에 닿으면 그 빈터에 type(기본: 상인은 paperShop, 나머지는 출신 건물 유형)을 짓고 위임을 켠다(E-7). 지은 시각·두 건물 순자산을 찍는다.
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
import {recipes} from '../data/recipes.mjs';
import {productsOf, outputsOf} from '../engine/buildings.mjs';
import {lockedProduct} from '../engine/mode.mjs';
import {crewScale} from '../engine/crew.mjs';

const KEEP = 500;   // 위임 운영비 보충분 5냥은 남긴다
// 가장 싼 살 수 있는 것 하나를 산다. 돌려주는 값: {t, kind, id, cost} 또는 null.
const mainOf = s => shopsOf(s, 'player')[0] ?? null;   // 출신 공방(상인은 처음 지은 건물)
const tierReady = (s, place) => { const next = treeOf(s.buildings[place].type).tiers[s.buildings[place].level + 1]; return Boolean(next) && (s.renown?.star ?? 0) >= next.star; };
let buildWanted = false;
function upgradeBot(s) {
  const purse = s.families.player.purse, list = [];
  for (const place of shopsOf(s, 'player')) {   // 좌판(상인)은 나무가 없어 빠진다 · 지은 건물(E-7)도 들어간다
    const tree = treeOf(s.buildings[place].type);
    for (const [id, def] of Object.entries(tree.upgrades)) if (!hasUpgrade(s, place, id) && upgradeBlock(s, place, id) === null) list.push({kind: 'upgrade', place, id, cost: def.cost});
    const next = tree.tiers[s.buildings[place].level + 1];
    if (next && tierBlock(s, place) === null) list.push({kind: 'tier', place, id: s.buildings[place].level + 1, cost: next.cost + hireWage(s)});
  }
  // 목표 지향(E-8): 주 공방이 다음 단 자격(별)을 갖췄으면 다른 것은 사지 않고 그 단 값을 모은다.
  // 3단 저축은 두 번째 사업을 지은 뒤(--build일 때)에(목표 순서: 2단 → 짓기 → 3단).
  const main = mainOf(s), save = main && tierReady(s, main) && (s.buildings[main].level >= 2 ? !buildWanted || builtLots(s).length > 0 : true);
  const wages = s.people.filter(p => p.family === 'player' && p.wage > 0 && !p.head).reduce((n, p) => n + p.wage, 0);   // 내일 자정 일급은 남긴다(E-8)
  // 2단 뒤 --build면 두 번째 사업 값을 먼저 모은다(목표 순서).
  if (buildWanted && main && s.buildings[main].level >= 2 && !builtLots(s).length) return null;
  const pick = list.filter(o => purse - o.cost >= KEEP + wages && (!save || (o.kind === 'tier' && o.place === main))).sort((a, b) => a.cost - b.cost)[0];
  if (!pick) return null;
  const r = pick.kind === 'tier' ? command(s, 'master', 'raiseTier', {place: pick.place}) : command(s, 'master', 'buyUpgrade', {place: pick.place, id: pick.id});
  return r.ok ? {t: s.time, ...pick} : null;
}

// 생산품 봇(E-8): 게임 한 시간마다 건물마다 쓸 수 있는 생산품 중 (산출 시전 파는 값 − 사 오는 재료 값) / 연쇄 공수가 가장 큰 것으로 바꾼다.
// 같은 건물이 만드는 중간재(누룩·한지·약주·참기름)는 그 생산법 공수·재료로 셈한다(engine 연쇄 생산과 같은 뜻). 지금 것보다 PICK_GAIN배 넘게 나을 때만 바꾼다.
const PICK_GAIN = 1.1;
const usable = (s, place) => productsOf(s.buildings[place].type, s).filter(([key, d]) => d.level <= s.buildings[place].level && !lockedProduct(s, key, place)).map(([key]) => key);
function chainCost(s, place, key, keys, depth = 0) {
  const rec = recipes[key];
  let cost = 0, cs = rec.seconds * crewScale();
  for (const [item, qty] of Object.entries(rec.inputs)) {
    const feeder = depth < 3 && keys.find(k => k !== key && recipes[k].outputs[item]);
    if (feeder) { const f = chainCost(s, place, feeder, keys.filter(k => k !== key), depth + 1), per = qty / recipes[feeder].outputs[item]; cost += per * f.cost; cs += per * f.cs; }
    else cost += qty * ask(s, 'market', item);
  }
  return {cost, cs};
}
export function productScore(s, place, key) {
  const {cost, cs} = chainCost(s, place, key, usable(s, place));
  return (Object.entries(recipes[key].outputs).reduce((n, [item, qty]) => n + qty * bid(s, 'market', item), 0) - cost) / cs;
}
function productBot(s) {
  if (s.time % 60 !== 0) return;
  for (const place of shopsOf(s, 'player')) {
    const b = s.buildings[place], keys = usable(s, place);
    if (keys.length < 2) continue;
    const best = keys.map(key => ({key, score: productScore(s, place, key)})).sort((a, z) => z.score - a.score)[0];
    if (best.key !== b.product && best.score > PICK_GAIN * productScore(s, place, b.product)) command(s, 'master', 'setProduct', {place, product: best.key});
  }
}

// 짓기 봇(E-7): 아직 지은 빈터가 없고 지갑이 가장 싼 빈터 짓기 값 + KEEP에 닿으면 짓고, 그 건물 위임·판매칸을 켠다.
function buildBot(s, type) {
  if (builtLots(s).length) return null;
  const main = mainOf(s);   // 목표 순서(E-8): 주 공방 2단 뒤에 짓는다(상인은 주 공방이 없어 바로)
  if (main && s.buildings[main].level < 2) return null;
  const lot = openLots(s).map(place => ({place, ...buildCost(s, place, type)})).sort((a, b) => a.total - b.total)[0];
  if (!lot || s.families.player.purse - lot.total < KEEP + 2 * hireWage(s)) return null;
  if (!command(s, 'master', 'buildShop', {place: lot.place, type}).ok) return null;
  workshopCommand(s, 'start', undefined, lot.place);
  workshopCommand(s, 'refill', true, lot.place);
  // 자정 일급(새 일꾼 둘)은 가산에서 나가므로 그만큼은 운영비로 옮기지 않는다(E-8: 못 주면 품삯이 밀려 하루를 쉰다).
  const fund = Math.min(600, s.families.player.purse - 2 * hireWage(s));
  if (fund > 0) workshopCommand(s, 'fund', fund, lot.place);
  setCounterOpen(s, lot.place, true);
  return {t: s.time, kind: 'build', place: lot.place, id: type, cost: lot.total};
}

const stallValue = s => outputsOf(s, 'workshop').reduce((n, item) => n + s.ledger.get(counterAddress(s, 'workshop', item)) * bid(s, 'market', item), 0);
const cheapestBuild = s => Math.min(...openLots(s).map(place => buildCost(s, place, 'paperShop').total));
// 상인 되팔기 봇: 07~19시, 가주·짐꾼이 각자 한 번에 하나씩 시전 ↔ 좌판을 오간다. 값이 평소(base)의 BUY_BELOW배 미만인 물건 중 좌판에 덜 채워진 것을 산다.
const BUY_BELOW = Number(process.env.BUY_BELOW ?? 1.1), SPEND = 0.3, RESERVE = 1500;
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
    // 공방을 지은 뒤(E-8): 공방 운영비 보충분(RESERVE)은 남기고, 공방이 사는 재료는 좌판용으로 사지 않는다(시전 재고 다툼).
    const built = builtLots(s), budget = Math.max(0, s.families.player.purse - (built.length ? RESERVE : 0)) * SPEND;
    // 첫 공방을 지을 돈(가산 + 좌판 재고 값)이 모였으면 새로 사지 않고 좌판을 팔아 돈으로 바꾼다(E-8 목표 지향).
    if (!built.length && s.families.player.purse + stallValue(s) >= cheapestBuild(s) + KEEP + 2 * hireWage(s)) continue;
    const shopInputs = new Set(built.flatMap(place => Object.keys(recipes[s.buildings[place].product]?.inputs ?? {})));
    // 한 물건으로 좌판이 차지 않게: 손님이 찾는 비율(수요)만큼만 둔다(최소 3).
    const want = wantedList('stall', 1, 'market', s, 'workshop'), share = item => Math.max(3, Math.ceil(counterCap(s, 'workshop') * want.filter(w => w === item).length / want.length));
    const pick = options(s, id).filter(o => o.id === 'buy' && o.enabled && o.qty <= room && s.ledger.get(counterAddress(s, 'workshop', o.target.item)) + o.qty <= share(o.target.item)).map(o => {
      const item = o.target.item, base = coreMarkets.market[item].base;
      // 손님이 찾는 몫 대비 좌판에 덜 채워진 물건 먼저(E-8: 손님이 빈손으로 가는 물건을 채운다), 같으면 싼 것.
      return {item, ratio: ask(s, 'market', item) / base, fill: s.ledger.get(counterAddress(s, 'workshop', item)) / share(item), cost: quoteBuy(s, 'market', item, o.qty)};
    }).filter(o => o.ratio < BUY_BELOW && o.cost <= budget && !shopInputs.has(o.item)).sort((a, z) => a.fill - z.fill || a.ratio - z.ratio)[0];
    if (pick) command(s, id, 'buy', {item: pick.item});
  }
}

export function runCoreEcon(days = 30, {idle = false, craft = null, upgrade = false, origin = null, build = null, pick = upgrade} = {}) {
  const s = fresh(undefined, 'core', origin ? {origin} : {});
  const trader = origin === 'trader';
  buildWanted = Boolean(build);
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
    if (!idle && build) { const b = buildBot(s, build); if (b) bought.push(b); }
    if (upgrade) { const b = upgradeBot(s); if (b) bought.push(b); if (pick) productBot(s); }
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
