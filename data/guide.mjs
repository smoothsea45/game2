// 길잡이 장(章) 11개(7-4). 장마다 {key, title, goal(s), done(s), step(s), hint(s)}.
//   done(s)  -> bool   플레이어 가문(player) 기준 완료 조건. 일지·저장에 남는 것은 engine/guide.mjs의 guideTick이 한다.
//   goal(s)  -> 문구   목표 상자 한 줄
//   step(s)  -> {places, acts, head, panel} | null   화면 강조(장소 표찰·행동 아이콘·가주 선택·패널 탭). panel: 'building'(건물 시트) · 'family' · 'office' · 'court' · 'succession'
//   hint(s)  -> {call, args} | null   봇·테스트용 명령 하나(화면은 쓰지 않는다). call: 'command'(command) · 'workshop'(workshopCommand) · 'route'(routeCommand) · 'successor'(chooseSuccessor).
//            사람이 바쁘면(계획 수행 중) null — 같은 명령을 매초 되풀이하지 않는다. 기다릴 때도 null.
// 이 파일은 simulation.mjs를 부르지 않는다(순환). 읽기만 하고 상태를 바꾸지 않는다.
import {kin as kinRules} from './kin.mjs';
import {offices} from './offices.mjs';
import {law} from './law.mjs';
import {labor} from './labor.mjs';
import {address} from '../engine/ledger.mjs';
import {clock, headOf, personView} from '../engine/steps.mjs';
import {ageOf, courtOf, residentsAt, fertileAge} from '../engine/kin.mjs';
import {ownedBuildings, nextRank} from '../engine/rank.mjs';
import {officeOf, sponsorOf} from '../engine/offices.mjs';
import {neighborHere, neighborsOfTown, giftedToday} from '../engine/relations.mjs';
import {typeOf} from '../engine/buildings.mjs';

const FAMILY = 'player';
const cmd = (id, name, target) => ({call: 'command', args: target === undefined ? [id, name] : [id, name, target]});
const head = s => headOf(s, FAMILY);
const mine = s => s.people.filter(p => p.family === FAMILY);
const idle = p => Boolean(p) && p.plans.length === 0;
const purse = s => s.families[FAMILY].purse;
const byJob = (s, as, place = 'workshop') => s.people.find(p => p.family === FAMILY && p.job?.as === as && p.job.place === place);
const shelf = (s, place, item) => s.ledger.get(address(FAMILY, place, 'shelf', item));
const carry = (s, p, item) => s.ledger.get(address(FAMILY, '', p.id, item));
// 가주를 place로: 바쁘거나 이미 그곳이면 null.
const goto = (s, p, place) => (!p || p.plans.length || p.at === place ? null : cmd(p.id, 'move', place));
const first = (...list) => { for (const v of list) if (v) return v; return null; };
const ownedIds = s => Object.keys(s.properties).filter(id => s.properties[id].owner === FAMILY);
const playerRoutes = s => Object.entries(s.routes).filter(([, r]) => r.family === FAMILY);
const day = s => clock(s).day;

// ---- 1장 첫 거래: app.js의 3단계 목표(생산·운송·판매) ----------------------------------------
function firstGoal(s) {
  const {crafted, delivered, sold} = s.counters, done = [crafted > 0, delivered > 0, sold > 0].filter(Boolean).length;
  const h = head(s) ?? s.people.find(p => p.family === FAMILY), crafter = byJob(s, 'crafter') ?? h, hauler = byJob(s, 'hauler') ?? h;
  const toMarket = {places: ['market'], head: true, acts: ['@here']};
  let goal = '공방 건물을 눌러 도제 ' + crafter.name + '를 고르고 한 번 뜨기 또는 최대 생산을 지시하세요.', step = {places: ['workshop'], acts: ['produce']};
  if (done === 0 && ['toCraft', 'craft'].includes(personView(s, crafter).task)) { goal = '도제가 일하는 동안 가주를 고르고 종로 시전을 눌러 "여기로"를 누르세요.'; step = toMarket; }
  if (done === 1) {
    const delivering = personView(s, hauler).task === 'delivery';
    goal = delivering ? '짐꾼이 시전으로 향합니다. 가주를 시전에 보내세요.' : '공방 건물에서 짐꾼 ' + hauler.name + '에게 한지 운송을 지시하세요.';
    step = delivering ? toMarket : {places: ['workshop'], acts: ['haul']};
  }
  if (done === 2) {
    const stall = s.ledger.get(address(FAMILY, 'market', 'stall', 'paper')), pack = s.ledger.get(address(FAMILY, '', h.id, 'paper'));
    goal = h.at === 'market' ? '시전 매대의 한지를 집기로 가주 짐에 넣고 팔기를 누르세요(매대 ' + stall + '장, 짐 ' + pack + '장).'
      : '가주 ' + h.name + '을 고르고 종로 시전 건물을 눌러 "여기로"를 누르세요. 건물 안에 서야 팔 수 있습니다.';
    step = h.at === 'market' ? {head: true, acts: ['@shop', 'pickUp', 'sell']} : toMarket;
  }
  if (done === 3) { goal = '첫 거래를 성사시켰습니다. 공방을 계속 운영해 보세요.'; step = null; }
  return {goal, step: done === 3 ? null : step};
}
function firstHint(s) {
  const h = head(s), crafter = byJob(s, 'crafter'), hauler = byJob(s, 'hauler'), {crafted, delivered, sold} = s.counters;
  if (crafted === 0 && idle(crafter) && shelf(s, 'workshop', 'bark') >= 1) return cmd(crafter.id, 'produce');
  if (delivered === 0 && idle(hauler) && crafted > 0) return cmd(hauler.id, 'haul');
  if (sold === 0 && idle(h)) {
    if (h.at !== 'market') return cmd(h.id, 'move', 'market');
    if (carry(s, h, 'paper') > 0) return cmd(h.id, 'sell', {item: 'paper'});
    if (s.ledger.get(address(FAMILY, 'market', 'stall', 'paper')) > 0) return cmd(h.id, 'pickUp', {holder: 'stall', item: 'paper'});
  }
  return null;
}

// ---- 2장 맡기기: 공방 위임 켜짐 + 운영비 > 0 --------------------------------------------------
const mandated = s => Object.keys(s.mandates).some(id => s.properties[id]?.owner === FAMILY && s.mandates[id].enabled && s.mandates[id].budget > 0);
const MANDATE_FUND = 24;
function mandateHint(s) {
  const m = s.mandates.workshop;
  if (!m || s.properties.workshop?.owner !== FAMILY) return null;
  if (m.budget === 0 && purse(s) >= 1) return {call: 'workshop', args: ['fund', Math.min(MANDATE_FUND, purse(s))]};
  if (!m.enabled && m.budget > 0) return {call: 'workshop', args: ['start', 0]};
  return null;
}

// ---- 3장 수레 노선: 노선 하나로 양주 판매 1회 ---------------------------------------------------
// 지속 기록: 노선의 trips(운행 한 번을 마칠 때마다 +1)와 income(판매 합). 양주가 한 끝이고 한 번 판 노선이 있으면 완료.
const routed = s => playerRoutes(s).some(([, r]) => r.trips > 0 && r.income > 0 && (r.to === 'yangju' || r.from === 'yangju' || r.back !== null && r.to === 'yangju'));
function routeHint(s) {
  const h = head(s);
  const [id, r] = playerRoutes(s).find(([, x]) => x.base === 'workshop') ?? [];
  if (!r) return null;
  const driver = r.driver ? s.people.find(p => p.id === r.driver) : null;
  if (!driver) {
    // 수레꾼: 일 없는 일꾼(고용인) 하나. 없으면 가주가 시전에서 들인다.
    const worker = s.people.find(p => p.family === FAMILY && p.wage !== undefined && !p.job && p.plans.length === 0 && p.role === '일꾼');
    if (worker) return {call: 'route', args: [id, 'driver', {person: worker.id}]};
    if (purse(s) >= labor.wage) {
      if (h.at === labor.hireAt && idle(h)) return cmd(h.id, 'hire');
      return goto(s, h, labor.hireAt);
    }
    return null;
  }
  if (r.from === null) return {call: 'route', args: [id, 'goods', {from: 'workshop', to: 'yangju', item: 'paper', qty: 20}]};
  if (!r.enabled) return {call: 'route', args: [id, 'start', {}]};
  return null;
}

// ---- 4장 키우기: 건물 2등급 또는 두 번째 생산 건물 ------------------------------------------------
const grown = s => ownedIds(s).some(id => {
  const b = s.buildings[id];
  return b && !b.works && b.level >= 2;
}) || ownedIds(s).filter(id => s.buildings[id] && !s.buildings[id].works && typeOf(s, id)?.operation).length >= 2;
function growHint(s) {
  const h = head(s), b = s.buildings.workshop;
  if (!b || s.properties.workshop?.owner !== FAMILY) return null;
  if (b.works) return h.at === 'workshop' && idle(h) ? cmd(h.id, 'helpBuild') : first(goto(s, h, 'workshop'));
  const cost = typeOf(s, 'workshop').levels?.[b.level]?.cost;
  if (cost === undefined) return null;
  if (purse(s) < cost) return null;
  if (h.at !== 'workshop') return goto(s, h, 'workshop');
  return idle(h) ? cmd(h.id, 'commission', {expand: true}) : null;
}

// ---- 5장 혼인: 플레이어 가족 혼인 ------------------------------------------------------------------
const married = s => mine(s).some(p => p.kin?.spouse);
function marryHint(s) {
  const h = head(s);
  if (!h || h.kin.spouse) return null;
  const at = 'market';
  const bride = residentsAt(s, at).filter(r => r.sex !== h.kin.sex).sort((a, b) => ((courtOf(b)?.by === h.id ? 1 : 0) - (courtOf(a)?.by === h.id ? 1 : 0)) || a.born - b.born)[0];
  if (!bride) return h.at === at ? null : goto(s, h, at);
  if (h.at !== at) return goto(s, h, at);
  if (!idle(h)) return null;
  const court = courtOf(bride);
  if (court && court.progress >= kinRules.court.need) return purse(s) >= kinRules.wedding.cost ? cmd(h.id, 'wedding', {resident: bride.id}) : null;
  // 취향에 맞는 방법 두 개를 번갈아 쓴다(같은 방법 연속 금지). 값비싼 것은 지갑이 허락할 때만.
  const ways = bride.taste === 'gift' ? ['feast', 'gift'] : ['talk', 'letter'];
  const order = court?.last === ways[0] ? [ways[1], ways[0]] : ways;
  for (const how of order) {
    const way = kinRules.court.ways[how];
    if (court?.last === how || purse(s) < way.cost + kinRules.wedding.cost) continue;
    return cmd(h.id, how === 'talk' ? 'court' : how, {resident: bride.id});   // 행동 이름: 덕담(talk)은 court
  }
  const free = ['talk', 'letter'].find(k => court?.last !== k);
  return free ? cmd(h.id, free === 'talk' ? 'court' : free, {resident: bride.id}) : null;
}

// ---- 6장 자녀: 플레이어 가문에서 태어난 자녀가 서당 또는 도제 ------------------------------------------
const educated = s => mine(s).some(p => p.kin && p.kin.parents.length === 2 && (p.kin.school || p.kin.calling !== null));
function childHint(s) {
  const h = head(s);
  if (!h) return null;
  const kids = mine(s).filter(p => p.kin && p.kin.parents.length === 2 && !p.head);
  for (const c of kids) {
    const age = ageOf(s, c);
    if (age >= kinRules.school && age < kinRules.apprentice && !c.kin.school && purse(s) >= kinRules.educate.school.cost) return cmd(h.id, 'educate', {child: c.id, kind: 'school'});
    if (age >= kinRules.apprentice && age < kinRules.adult && c.kin.calling === null) return cmd(h.id, 'educate', {child: c.id, kind: 'apprentice', choice: 'artisan'});
  }
  // 아이가 아직 없으면 집에서 아이 갖기를 되풀이한다.
  const wife = mine(s).find(p => p.kin?.sex === 'f' && p.kin.spouse === h.id);
  if (!wife || wife.kin.expecting || kids.length) return null;
  if (!fertileAge(ageOf(s, wife)) || wife.kin.triedDay === day(s)) return null;
  const home = s.families[FAMILY].home;
  if (h.at !== home) return goto(s, h, home);
  if (wife.at !== home || wife.plans.length) return null;
  return idle(h) ? cmd(h.id, 'seekChild') : null;
}

// ---- 7장 신분: 첩지(rank 1) 이상 ---------------------------------------------------------------------
function rankHint(s) {
  const h = head(s), next = nextRank(s, FAMILY);
  if (!h || !next || purse(s) < next.buy.cost || (next.buy.fame ?? 0) > s.families[FAMILY].fame) return null;
  if (h.at !== 'gwana') return goto(s, h, 'gwana');
  return idle(h) ? cmd(h.id, 'napsok') : null;
}

// ---- 8장 관직: 관직 지원 1회(낙점 결과 무관) --------------------------------------------------------------
const applied = s => Object.keys(offices).some(id => {
  const o = s.offices[id], fam = pid => s.people.find(p => p.id === pid)?.family;
  return o.applicants.some(a => fam(a.person) === FAMILY) || (o.holder !== null && fam(o.holder) === FAMILY);
});
function applyHint(s) {
  const h = head(s);
  if (!h || !h.kin) return null;
  const rank = s.families[FAMILY].rank, letters = h.abilities.letters ?? 3;
  const open = Object.keys(offices).filter(id => !(s.offices[id].holder !== null || s.offices[id].outsider !== null) && offices[id].rank <= rank && offices[id].letters <= letters);
  if (!open.length || officeOf(s, h.id)) return null;
  // 천거인이 없으면 그 고을 이웃에게 선물한다(호감 20 이상). 시장에 이웃이 있을 때만.
  const id = open.find(o => sponsorOf(s, offices[o].town, FAMILY)) ?? open[0], town = offices[id].town;
  if (!sponsorOf(s, town, FAMILY)) return presentHint(s, h, town);
  const at = offices[id].place;
  if (h.at !== at) return goto(s, h, at);
  return idle(h) ? cmd(h.id, 'apply', {office: id}) : null;
}
const marketOfTown = town => (town === 'yangju' ? 'yangju' : 'market');
function presentHint(s, h, town) {
  const market = marketOfTown(town);
  if (purse(s) < 3 + 12) return null;
  if (h.at !== market) return goto(s, h, market);
  if (!idle(h)) return null;
  const d = day(s), n = neighborsOfTown(town).filter(x => neighborHere(s, x) && !giftedToday(s, x.id, FAMILY, d)).sort((a, b) => (a.taste === 'gift' ? 0 : 1) - (b.taste === 'gift' ? 0 : 1))[0];
  return n ? cmd(h.id, 'present', {holder: n.id}) : null;
}

// ---- 9장 지키기: 호위 직무(호위꾼·수행) 또는 탐문 1회 ---------------------------------------------------------
const guarded = s => mine(s).some(p => p.job?.as === 'guard' || p.job?.as === 'escort')
  || s.cases.some(c => c.victimFamily === FAMILY && c.asked !== null);
function guardHint(s) {
  const h = head(s);
  if (!h || s.time < law.from) return null;
  const hired = mine(s).find(p => p.wage !== undefined && !p.job && p.plans.length === 0);
  if (hired) return cmd(hired.id, 'assignJob', {place: 'workshop', as: 'guard'});
  if (purse(s) < law.guard.wage) return null;
  if (h.at !== labor.hireAt) return goto(s, h, labor.hireAt);
  return idle(h) ? cmd(h.id, 'hireGuard') : null;
}

// ---- 10장 대 잇기: 첫 가주 사망 → 후계 상속 -----------------------------------------------------------------
const succeeded = s => {
  const fam = s.families[FAMILY];
  return fam.lineage.some(l => l.head) && !fam.succession && !Number.isFinite(fam.extinct);
};
function heirHint(s) {
  const fam = s.families[FAMILY];
  if (!fam.succession) return null;
  return {call: 'successor', args: [fam.succession.candidates[0]]};
}

// ---- 11장 다음 대: 사족 되기 · 평시서 관원 맡기 · 소유 건물 4개 중 아무거나 하나 ----------------------------------------
const holdsOffice = s => Object.keys(offices).some(id => {
  const h = s.offices[id].holder;
  return h !== null && s.people.find(p => p.id === h)?.family === FAMILY;
});
const nextDone = s => s.families[FAMILY].rank >= 2 || holdsOffice(s)
  || (s.offices.pyeongsi.holder !== null && s.people.find(p => p.id === s.offices.pyeongsi.holder)?.family === FAMILY)
  || ownedBuildings(s, FAMILY) >= 4;

export const chapters = [
  {key: 'first', title: '첫 거래', goal: s => firstGoal(s).goal, done: s => s.counters.crafted > 0 && s.counters.delivered > 0 && s.counters.sold > 0,
    step: s => firstGoal(s).step, hint: firstHint},
  {key: 'mandate', title: '맡기기', goal: () => '공방 건물 시트에서 운영비를 넉넉히(10말 이상) 맡기고 위임을 켜 보세요.', done: mandated,
    step: () => ({places: ['workshop'], acts: [], panel: 'building'}), hint: mandateHint},
  {key: 'route', title: '수레 노선', goal: () => '종로 시전에서 일꾼을 고용해 공방 수레의 수레꾼으로 세우고, 양주로 한지를 싣는 노선을 시작하세요.', done: routed,
    step: () => ({places: ['market', 'workshop'], acts: ['hire'], head: true, panel: 'building'}), hint: routeHint},
  {key: 'grow', title: '키우기', goal: () => '가주를 한지 공방에 세워 건물 시트의 "증축"을 누르고(곡식이 들어요), 가주 행동 줄의 "거들기"로 공사를 마치세요.', done: grown,
    step: () => ({places: ['workshop', 'plot'], acts: ['commission', 'helpBuild'], head: true}), hint: growHint},
  {key: 'marry', title: '혼인', goal: () => '가주를 종로 시전에 세우고 행동 줄(더 → 혼담)에서 후보를 골라 덕담·시문·예물·대접을 번갈아 건네 마음을 채운 뒤 "혼례"를 누르세요.', done: married,
    step: () => ({places: ['market'], acts: ['court', 'letter', 'gift', 'feast', 'wedding'], head: true, panel: 'family'}), hint: marryHint},
  {key: 'child', title: '자녀', goal: () => '본가에서 가주의 "아이"로 자녀를 얻고, 자라면(서당 8세 · 도제 12세) 가문 패널의 "교육"으로 서당이나 도제를 보내세요.', done: educated,
    step: () => ({places: ['home'], acts: ['seekChild', 'educate'], head: true, panel: 'family'}), hint: childHint},
  {key: 'rank', title: '신분', goal: () => '가주를 한성 관아에 세워 "납속"으로 곡식 60말을 바치고 첩지를 받으세요.', done: s => s.families[FAMILY].rank >= 1,
    step: () => ({places: ['gwana'], acts: ['napsok'], head: true}), hint: rankHint},
  {key: 'office', title: '관직', goal: () => '관직 패널에서 빈자리를 찾고 그 장소(한성 시전·양주 관아)에 가주를 세워 "지원"을 누르세요. 천거인이 없으면 그 고을 시장 이웃에게 "선물"해 호감 20을 쌓으세요(하루 한 번).', done: applied,
    step: () => ({places: ['market', 'gwana', 'yangjuGwana'], acts: ['apply'], head: true, panel: 'office'}), hint: applyHint},
  {key: 'guard', title: '지키기', goal: () => '시전에서 가주의 "호위"로 호위꾼을 고용하고, 명단에 새로 뜬 그 사람을 골라 "한지 공방 호위꾼 배정"을 누르세요.', done: guarded,
    step: () => ({places: ['market', 'workshop'], acts: ['hireGuard', 'assignJob', 'inquire'], head: true, panel: 'court'}), hint: guardHint},
  {key: 'heir', title: '대 잇기', goal: () => '가주는 하루에 4년씩 늙어 곧 세상을 떠납니다. 가문 패널에서 후계를 지명해 두고, 떠난 뒤 뜨는 창에서 새 가주를 세우세요.', done: succeeded,
    step: s => (s.families[FAMILY].succession ? {places: [], acts: [], panel: 'succession'} : null), hint: heirHint},
  {key: 'next', title: '다음 대', goal: () => '향품이 되거나(납속), 아무 관직이나 맡거나, 사족이 되거나, 건물 4채를 소유하세요. 관직은 한성 관아에서 "납속"으로 향품이 되고 천거를 얻어 빈자리에 "지원"합니다. 평시서는 학식 4 이상인 가주가 "납속"으로 향품이 된 뒤 한성 이웃의 천거를 얻어 빈자리에 한성 관아에서 "지원"합니다(낙점은 추첨이라 안 되면 다음 임기에 다시 지원합니다. 설정에서 하루에 흐르는 해를 1년으로 늦추면 가주가 오래 삽니다).', done: nextDone,
    step: () => ({places: ['gwana'], acts: ['napsok'], head: true, panel: 'office'}), hint: s => rankHint(s) ?? applyHint(s)}
];
export const chapterKeys = chapters.map(c => c.key);

// 패널 첫 열기 한 줄 안내(7-4 화면). 키 = app.js openBook의 패널 키. 말풍선 4초.
export const panelTips = {
  building: '건물 시트: 직원 · 생산 · 재고 · 운영 · 수레를 한곳에서 다룹니다.',
  home: '본가 시트: 금고와 가족, 본가의 수레를 봅니다.',
  place: '장소를 살피고 "여기로"로 인물을 보낼 수 있습니다.',
  buildings: '내 건물 카드를 누르면 그곳으로 가 시트가 열립니다.',
  market: '시세를 보고 사고팔며, 운송으로 시장 사이 값 차이를 노려 보세요.',
  family: '가족의 나이 · 혼인 · 자녀 · 교육을 한눈에 보고 가주가 이끕니다.',
  office: '관직에 지원하려면 신분과 글공부, 천거인이 필요합니다.',
  court: '다툼과 범죄를 고소하고 재판 결과를 확인하는 곳입니다.',
  goal: '가주 일정: 약속한 면담과 매입을 접수합니다.',
  log: '가문에 일어난 일이 시간 순서로 남습니다.',
  settings: '하루에 흐르는 해와 길잡이 켬/끔을 바꿉니다.',
  help: '장 목록과 기본 조작을 볼 수 있습니다.'
};
export const basicControls = [
  '인물 초상을 눌러 고르고, 건물을 누르면 "여기로"와 "살펴보기"가 나옵니다.',
  '지도를 끌어 옮기고, 휠이나 두 손가락으로 확대합니다.',
  '스페이스는 일시정지, 숫자 1–4는 인물 선택입니다.',
  '진행 상황은 이 브라우저에 자동 저장됩니다.'
];
