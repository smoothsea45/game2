// node bench/unattended.mjs [일수=100] [모드=full|core]
// 플레이어 무행동으로 AI 가문이 일수만큼 돌린다. 가문별 순자산(1일·5일·마지막 날 끝), 지갑 + 운영비 최솟값,
// 시장 x 물품 bid가 min에 붙은 시간 비율, 실행 시간, 예외·총량 오류를 출력한다(STAGE2 8절 K: 100일 60초 이내).
import {fresh, tick, clock, headOf, chooseSuccessor} from '../simulation.mjs';
import {netWorth, setAiTrace} from '../engine/ai.mjs';
import {bid} from '../engine/market.mjs';
import {markets as fullMarkets} from '../data/markets.mjs';
import {coreMarkets} from '../data/core-economy.mjs';
import {items} from '../data/items.mjs';
import {recipes} from '../data/recipes.mjs';
import {reputation} from '../engine/relations.mjs';
import {towns} from '../data/towns.mjs';
import {relations as relRules} from '../data/relations.mjs';
import {conservationErrors} from '../engine/ledger.mjs';
import {ranks} from '../data/ranks.mjs';
import {offices} from '../data/offices.mjs';

import {events} from '../data/events.mjs';
import {burnedItems} from '../engine/events.mjs';
import {fileURLToPath} from 'node:url';

// 계산: 일수만큼 돌려 {worth:{'0','1','5','last'}, low, atMin(시장:물품 → 비율), lives(가문별 세대·가족·먼 친척·단절), errors, ms, people, routes, aiFamilies, names, samples}를 돌려준다.
// 세대 수 = 실행 중 가주가 바뀐 횟수 + 처음 가주 1(1초 표본마다 가주 id 변화를 센다). 가족 수 상한 8(data/kin.mjs ai.familyCap).
export function runUnattended(days = 100, mode = 'full') {
  const CHUNK = 1;                       // 표본 간격(초). tick 안쪽 단계는 1/64초 그대로다.
  const s = fresh(undefined, mode);
  const aiFamilies = Object.keys(s.families).filter(id => s.families[id].ai);
  const initial = s.ledger.totals(), burnedStart = {...burnedItems}, incidentKinds = {};
  let incidentSeen = 0;

  // 총량 추적: 장부 이동은 총량을 바꾸지 않는다. 생산·소비(from/to가 null)만 모아 수요 소모·입고·제작으로 가른다.
  const made = {market: {}, craft: {}}, eaten = {market: {}, craft: {}, customer: {}, request: {}};   // customer: 판매 칸 손님 소비(4.6-5), request: 부탁 납품(짐·판매대에서 소비, 7-1)
  const move = s.ledger.move.bind(s.ledger);
  s.ledger.move = (from, to, count) => {
    if (from === null && to !== null) { const a = s.ledger.check(to).split(':'); const kind = a[0] === 'market' ? 'market' : 'craft'; made[kind][a[3]] = (made[kind][a[3]] ?? 0) + count; }
    if (to === null && from !== null) { const a = s.ledger.check(from).split(':'); const kind = a[0] === 'market' ? 'market' : a[2] === 'counter' ? 'customer' : a[2] === 'stall' || a[1] === '' ? 'request' : 'craft'; eaten[kind][a[3]] = (eaten[kind][a[3]] ?? 0) + count; }
    return move(from, to, count);
  };

  const markets = mode === 'core' ? coreMarkets : fullMarkets;   // E-1: core는 core 시장 규칙
  const priced = Object.entries(markets).flatMap(([m, rules]) => Object.keys(items).filter(i => rules[i]?.base !== undefined).map(i => [m, i]));
  const atMin = Object.fromEntries(priced.map(([m, i]) => [m + ':' + i, 0]));
  const worth = {}, low = Object.fromEntries(aiFamilies.map(f => [f, Infinity]));
  const liquid = f => s.families[f].purse + Object.entries(s.mandates).filter(([id]) => s.properties[id]?.owner === f).reduce((a, [, m]) => a + m.budget, 0)
    + Object.values(s.routes).filter(r => r.family === f).reduce((a, r) => a + r.budget, 0);
  const mark = day => { worth[day] = Object.fromEntries(aiFamilies.map(f => [f, netWorth(s, f)])); };
  // 세대·가족 수 추적(모든 가문). 먼 친척 승계는 기록 줄("먼 친척 …이 {가문 이름}을 이었다.")을 한 번씩 센다.
  const lives = Object.fromEntries(Object.keys(s.families).map(f => [f, {name: s.families[f].name, generations: 1, alive: 0, maxAlive: 0, relatives: 0, extinct: false, lastHead: headOf(s, f)?.id ?? null}]));
  const seenLog = new WeakSet();
  const watch = () => {
    for (const [f, life] of Object.entries(lives)) {
      const head = headOf(s, f)?.id ?? null;
      if (head !== null && head !== life.lastHead) { life.generations++; life.lastHead = head; }
      life.alive = s.people.filter(p => p.family === f && p.kin).length;
      life.maxAlive = Math.max(life.maxAlive, life.alive);
      life.extinct = s.families[f].extinct !== null;
    }
    for (const e of s.log) {
      if (seenLog.has(e)) continue;
      seenLog.add(e);
      if (e.text.startsWith('먼 친척 ')) for (const life of Object.values(lives)) if (/[을를] 이었다\.$/.test(e.text) && e.text.includes(' ' + life.name + e.text.slice(-6, -5) + ' 이었다.')) life.relatives++;
    }
  };
  // 관계 표본: 평판 범위·극단 비율, 소문 종류별 수(actor 기준, 처음 보는 id만), 선물 횟수, 소문 목록 길이
  const townIds = Object.keys(towns), kinds = ['slander', 'promiseKept', 'promiseBroken', 'wedding', 'wageFlight'];
  const rel = Object.fromEntries(Object.keys(s.families).map(f => [f, {end: {}, min: Infinity, max: -Infinity, extreme: 0, rumors: Object.fromEntries(kinds.map(k => [k, 0])), gifts: 0}]));
  const seenRumor = new Set(), seenGift = new Set();
  let maxRumors = 0, maxClosedExtra = 0, relSamples = 0;
  const watchRelations = () => {
    relSamples++;
    for (const f of Object.keys(rel)) {
      for (const t of townIds) {
        const v = reputation(s, t, f), r = rel[f];
        r.min = Math.min(r.min, v); r.max = Math.max(r.max, v);
        if (Math.abs(v) >= 90) r.extreme++;
      }
    }
    for (const x of s.rumors) if (!seenRumor.has(x.id)) { seenRumor.add(x.id); if (rel[x.actor] && x.kind in rel[x.actor].rumors) rel[x.actor].rumors[x.kind]++; }
    for (const [holder, row] of Object.entries(s.gifted)) for (const [f, day] of Object.entries(row)) {
      const key = holder + '|' + f + '|' + day;
      if (!seenGift.has(key)) { seenGift.add(key); if (rel[f]) rel[f].gifts++; }
    }
    maxRumors = Math.max(maxRumors, s.rumors.length);
    maxClosedExtra = Math.max(maxClosedExtra, s.rumors.length - s.rumors.filter(x => x.wave !== 3).length);
  };
  // 관직 표본(5-3): 새 낙점(since 변화)마다 가문 또는 바깥 후보, 권한 행사(edicts 새 항목) 가문별 수.
  const officeIds = Object.keys(s.offices);
  const office = {byFamily: Object.fromEntries(Object.keys(s.families).map(f => [f, {appointed: 0, powers: 0}])), outsiders: 0, total: 0,
    seats: Object.fromEntries(officeIds.map(id => [id, {ai: 0, outsider: 0, player: 0}]))};
  const lastSince = Object.fromEntries(officeIds.map(id => [id, null])), seenEdict = new Set();
  const watchOffices = () => {
    for (const id of officeIds) {
      const r = s.offices[id];
      if (r.since !== null && r.since !== lastSince[id]) {
        office.total++;
        if (r.outsider !== null) { office.outsiders++; office.seats[id].outsider++; } else {
          const f = s.people.find(p => p.id === r.holder)?.family;
          if (office.byFamily[f]) office.byFamily[f].appointed++;
          office.seats[id][s.families[f]?.ai ? 'ai' : 'player']++;
        }
      }
      lastSince[id] = r.since;
    }
    for (const e of s.edicts) { const key = e.day + '|' + e.office; if (!seenEdict.has(key)) { seenEdict.add(key); if (office.byFamily[e.family]) office.byFamily[e.family].powers++; } }
  };
  // 공작·송사 표본(6-3): 사건 id를 처음 볼 때·suit/verdict가 처음 생길 때 센다.
  const crime = {byFamily: Object.fromEntries(Object.keys(s.families).map(f => [f, {ops: 0, won: 0, harmed: 0, slander: 0, sued: 0, guilty: 0, false: 0}])), trials: 0, rob: {tries: 0, won: 0}};
  const ruinedItems = {};
  const seenCase = new Set(), seenSuit = new Set(), seenVerdict = new Set();
  const familyOf = id => s.people.find(p => p.id === id)?.family;
  const watchCrime = () => {
    for (const c of s.cases) {
      const row = crime.byFamily[c.family], victim = crime.byFamily[c.victimFamily];
      if (!seenCase.has(c.id)) {
        seenCase.add(c.id);
        if (c.ruined) ruinedItems[c.ruined.item] = (ruinedItems[c.ruined.item] ?? 0) + c.ruined.qty;
        if (c.crime === 'slander') { if (row) row.slander++; } else {
          const won = c.crime === 'wreck' || c.harm > 0 || c.loot !== null || c.ruined !== null;
          if (row) { row.ops++; if (won) row.won++; }
          if (victim) victim.harmed++;
          if (c.crime === 'rob') { crime.rob.tries++; if (won) crime.rob.won++; }
        }
      }
      if (c.suit && !seenSuit.has(c.id)) { seenSuit.add(c.id); const f = familyOf(c.suit.plaintiff); if (crime.byFamily[f]) crime.byFamily[f].sued++; }
      if (c.verdict && !seenVerdict.has(c.id)) {
        seenVerdict.add(c.id);
        crime.trials++;
        const f = familyOf(c.verdict.against);
        if (crime.byFamily[f]) { if (c.verdict.falseAccuser) crime.byFamily[f].false++; else if (c.verdict.guilty) crime.byFamily[f].guilty++; }
      }
    }
  };
  // 7-3 AI 판단 기록(setAiTrace): 회유 성공·증축 시작·두 번째 수레·매각·장물 판매를 가문별로 센다.
  const traceKeys = {'회유 성공': 'soothe', '증축 시작': 'expand', '두 번째 수레': 'cart', '매각': 'sell', '장물 판매': 'fence'};
  const acts = Object.fromEntries(Object.keys(s.families).map(f => [f, Object.fromEntries(Object.values(traceKeys).map(k => [k, 0]))]));
  setAiTrace(({family, text}) => { for (const [head, k] of Object.entries(traceKeys)) if (text.startsWith(head) && acts[family]) acts[family][k]++; });
  // 매리 고소 비중·자리별 가문 낙점(7-3 기준: 매리 고소 ≤ 50%, 행수 한 가문 ≤ 60%)
  const suits = {all: 0, slander: 0}, seatFamily = Object.fromEntries(Object.keys(s.offices).map(id => [id, {}])), seatSince = {};
  const watchBalance = () => {
    for (const c of s.cases) if (c.suit && !seenSuit.has(c.id)) { suits.all++; if (c.crime === 'slander') suits.slander++; }
    for (const [id, r] of Object.entries(s.offices)) {
      if (r.since === null || r.since === seatSince[id]) continue;
      seatSince[id] = r.since;
      const who = r.outsider !== null ? '바깥' : s.people.find(p => p.id === r.holder)?.family ?? '?';
      seatFamily[id][who] = (seatFamily[id][who] ?? 0) + 1;
    }
  };
  const start = performance.now();
  let samples = 0, marked = new Set();
  mark('0');
  while (clock(s).day <= days) {
    if (s.speed === 0) for (const fam of Object.values(s.families)) if (fam.succession) chooseSuccessor(s, fam.succession.candidates[0]);   // 플레이어 가문이 후계를 기다리면 첫째로
    tick(s, CHUNK);
    samples++;
    watch();
    watchRelations();
    watchOffices();
    watchBalance();
    watchCrime();
    if (s.counters.incidents !== incidentSeen) { incidentSeen = s.counters.incidents; const h = s.incidents.history.at(-1); incidentKinds[h.key] = (incidentKinds[h.key] ?? 0) + 1; }   // 사건 종류별 수(1초 표본마다 하나까지)
    for (const [m, i] of priced) if (bid(s, m, i) === markets[m][i].min) atMin[m + ':' + i]++;
    for (const f of aiFamilies) low[f] = Math.min(low[f], liquid(f));
    const d = clock(s).day - 1;               // 끝난 날 수
    if ((d === 1 || d === 5) && !marked.has(d)) { marked.add(d); mark(String(d)); }
  }
  mark('last');
  for (const f of Object.keys(rel)) { for (const t of townIds) rel[f].end[t] = reputation(s, t, f); rel[f].extremeRate = rel[f].extreme / (relSamples * townIds.length); }
  const ms = Math.round(performance.now() - start);
  setAiTrace(null);

  // 총량: 제작 입출력이 재료 물품별로 생산법 비율에 맞는지(같은 재료를 쓰는 생산법들의 산출을 합친다. 진행 중인 제작은 한 번 분량씩 어긋날 수 있다) + 장부 행이 모두 양의 정수인지
  // 화재 소실(7-2)은 선반 소비라 제작 소비에 섞여 들어왔다: 재료 비율 검사 전에 빼서 따로 소비로 센다
  const burned = Object.fromEntries(Object.entries(burnedItems).map(([item, n]) => [item, n - (burnedStart[item] ?? 0)]));
  for (const [item, n] of Object.entries(burned)) eaten.craft[item] = (eaten.craft[item] ?? 0) - n;
  // 훼방으로 망친 선반 물건(7-3부터 실제로 일어남)도 제작 소비에 섞여 들어왔다: 사건 c.ruined를 모아 같은 방식으로 뺀다(판결 정리로 지워진 사건은 seenRuin에 남김)
  for (const [item, n] of Object.entries(ruinedItems)) { eaten.craft[item] = (eaten.craft[item] ?? 0) - n; burned[item] = (burned[item] ?? 0) + n; }
  const errors = [];
  const byMaterial = {};
  // E-1: core 생산법(재료 여럿)은 core에서만, 옛 생산법은 full에서만 센다(같은 산출물을 다른 비율로 만든다). core도 한지 뜨기는 옛 생산법이다.
  const inMode = r => (mode === 'core' ? r.core || r === recipes.hanji : !r.core);
  for (const r of Object.values(recipes).filter(inMode)) {
    const [[outItem, outQty]] = Object.entries(r.outputs);
    for (const [inItem, inQty] of Object.entries(r.inputs)) {
      const row = byMaterial[inItem] ??= {used: 0, step: 0};
      row.used += (made.craft[outItem] ?? 0) * inQty / outQty;
      row.step = Math.max(row.step, inQty);
    }
  }
  for (const [material, row] of Object.entries(byMaterial)) {
    const slack = (eaten.craft[material] ?? 0) - row.used;
    if (slack < 0 || slack > 12 * row.step) errors.push({material, slack});
  }
  const expected = {};
  for (const item of Object.keys(items)) expected[item] = (made.market[item] ?? 0) + (made.craft[item] ?? 0) - (burned[item] ?? 0) - (eaten.market[item] ?? 0) - (eaten.craft[item] ?? 0) - (eaten.customer[item] ?? 0) - (eaten.request[item] ?? 0);
  errors.push(...conservationErrors(initial, s.ledger, expected));
  for (const [key, n] of s.ledger.rows) if (!Number.isSafeInteger(n) || n <= 0) errors.push({key, n});
  for (const [f, life] of Object.entries(lives)) {
    if (life.maxAlive > 8) errors.push({family: f, maxAlive: life.maxAlive});
    if (life.extinct && s.families[f].ai) errors.push({family: f, extinct: true});
  }
  if (maxClosedExtra > relRules.rumor.keep) errors.push({rumorsKept: maxClosedExtra, keep: relRules.rumor.keep});
  for (const f of Object.keys(s.families)) if (!Number.isSafeInteger(s.families[f].purse) || s.families[f].purse < 0) errors.push({family: f, purse: s.families[f].purse});
  for (const f of Object.keys(office.byFamily)) Object.assign(office.byFamily[f], {rank: s.families[f].rank, fame: s.families[f].fame});
  return {acts, suits, seatFamily, office, crime, relations: {byFamily: rel, maxRumors, maxClosedExtra, towns: townIds}, lives, worth, low, atMin: Object.fromEntries(Object.entries(atMin).map(([k, n]) => [k, n / samples])), errors, ms, incidents: {total: s.counters.incidents, kinds: incidentKinds, burned: s.counters.burned},
    people: s.people.length, routes: Object.keys(s.routes).length, aiFamilies, names: Object.fromEntries(Object.keys(s.families).map(f => [f, s.families[f].name]))};
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const days = Number(process.argv[2] ?? 100);
  const r = runUnattended(days, process.argv[3] ?? 'full');
  const {worth, low, errors, ms} = r;
  console.log(`무인 ${days}일, 인물 ${r.people}명, 노선 ${r.routes}개`);
  console.log('가문별 순자산(말)            시작   1일 끝   5일 끝   ' + days + '일 끝   지갑+운영비 최솟값');
  for (const f of r.aiFamilies) {
    const w = k => String(worth[k]?.[f] ?? '-').padStart(7);
    console.log(r.names[f].padEnd(14) + w('0') + w('1') + w('5') + w('last') + String(low[f]).padStart(12));
  }
  console.log('가문별 세대·가족(살아 있는 가족은 끝 시점, 최댓값은 실행 중)');
  console.log('가문'.padEnd(12) + '세대 수  가족(끝)  가족 최댓값  먼 친척 승계  단절');
  for (const [f, l] of Object.entries(r.lives)) {
    console.log((l.name + (r.aiFamilies.includes(f) ? '' : ' (플레이어)')).padEnd(14) + String(l.generations).padStart(4) + String(l.alive).padStart(9) + String(l.maxAlive).padStart(11)
      + String(l.relatives).padStart(12) + '      ' + (l.extinct ? '예' : '아니오'));
  }
  console.log('가문별 평판(한성·양주): 끝 시점, 실행 중 최솟값·최댓값, |평판| >= 90 표본 비율(%)');
  console.log('가문'.padEnd(12) + '한성 끝  양주 끝    최솟값  최댓값  극단 %');
  for (const [f, v] of Object.entries(r.relations.byFamily)) {
    console.log((r.names[f]).padEnd(14) + String(v.end.hanseong).padStart(6) + String(v.end.yangju).padStart(9) + String(v.min).padStart(10) + String(v.max).padStart(8) + (100 * v.extremeRate).toFixed(1).padStart(8));
  }
  console.log('가문별 소문 수(actor)와 선물 횟수');
  console.log('가문'.padEnd(12) + '헐뜯기  지킴  어김  혼례  체불이탈  선물');
  for (const [f, v] of Object.entries(r.relations.byFamily)) {
    const k = v.rumors;
    console.log(r.names[f].padEnd(14) + String(k.slander).padStart(5) + String(k.promiseKept).padStart(6) + String(k.promiseBroken).padStart(6) + String(k.wedding).padStart(6) + String(k.wageFlight).padStart(8) + String(v.gifts).padStart(7));
  }
  console.log('가문별 신분·명성(끝)과 관직 낙점·권한 행사 수');
  console.log('가문'.padEnd(12) + '신분  명성  낙점  권한');
  for (const [f, v] of Object.entries(r.office.byFamily)) {
    console.log(r.names[f].padEnd(14) + ranks[v.rank].name.padStart(4) + String(v.fame).padStart(6) + String(v.appointed).padStart(6) + String(v.powers).padStart(6));
  }
  const o = r.office;
  console.log('낙점 ' + o.total + '번, 바깥 후보 ' + o.outsiders + '번(' + (o.total ? Math.round(100 * o.outsiders / o.total) : 0) + '%), 자리별 AI/바깥/플레이어: '
    + Object.entries(o.seats).map(([id, x]) => offices[id].short + ' ' + x.ai + '/' + x.outsider + '/' + x.player).join(', '));
  console.log('가문별 공작(성공)·피해·매리·고소(원고)·유죄(벌받음)·무고(반좌)');
  console.log('가문'.padEnd(12) + '공작(성공)  피해  매리  고소  유죄  무고');
  for (const [f, v] of Object.entries(r.crime.byFamily)) {
    console.log(r.names[f].padEnd(14) + (v.ops + '(' + v.won + ')').padStart(8) + String(v.harmed).padStart(6) + String(v.slander).padStart(6) + String(v.sued).padStart(6) + String(v.guilty).padStart(6) + String(v.false).padStart(6));
  }
  console.log('재판 ' + r.crime.trials + '번, 강탈 성공률 ' + (r.crime.rob.tries ? Math.round(100 * r.crime.rob.won / r.crime.rob.tries) + '% (' + r.crime.rob.won + '/' + r.crime.rob.tries + ')' : '- (강탈 없음)'));
  console.log('가문별 회유·증축·두 번째 수레·매각·장물 판매(AI 판단 기록)');
  console.log('가문'.padEnd(12) + '회유  증축  수레2  매각  장물');
  for (const f of r.aiFamilies) { const a = r.acts[f]; console.log(r.names[f].padEnd(14) + [a.soothe, a.expand, a.cart, a.sell, a.fence].map((n, i) => String(n).padStart(i === 2 ? 7 : 6)).join('')); }
  console.log('매리 고소 비중 ' + (r.suits.all ? Math.round(100 * r.suits.slander / r.suits.all) : 0) + '% (' + r.suits.slander + '/' + r.suits.all + '), 자리별 낙점: '
    + Object.entries(r.seatFamily).map(([id, row]) => offices[id].short + ' ' + Object.entries(row).map(([k, n]) => (r.names[k] ?? k) + ' ' + n).join('·')).join(' / '));
  console.log('소문 목록 길이 최댓값 ' + r.relations.maxRumors + ', 끝난 소문 최댓값 ' + r.relations.maxClosedExtra + ' (상한 ' + relRules.rumor.keep + ')');
  console.log('시장 x 물품: bid가 min에 붙은 시간 비율(%)');
  for (const [m, rules] of Object.entries(process.argv[3] === 'core' ? coreMarkets : fullMarkets)) {
    console.log('  ' + m.padEnd(7) + Object.keys(items).filter(i => rules[i]?.base !== undefined).map(i => i + ' ' + String(Math.round(100 * r.atMin[m + ':' + i])).padStart(3)).join('  '));
  }
  console.log('사건 ' + r.incidents.total + '개 (' + Object.entries(r.incidents.kinds).map(([k, n]) => events[k].name + ' ' + n).join(', ') + '), 화재 소실 ' + r.incidents.burned + '개');
  console.log('총량·장부 오류: ' + (errors.length ? JSON.stringify(errors) : '없음'));
  console.log(`실행 시간 ${(ms / 1000).toFixed(1)}초 (기준 60초)`);
  if (errors.length) process.exitCode = 1;
}
