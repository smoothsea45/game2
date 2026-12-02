// 관직(5단계): 빈자리·다음 낙점 시각, 천거인, 지원, 출석·발언·점수, 삼망·낙점(일회용 난수), 임기 만료·사망·사직, 권한(edicts).
// 상태 s.offices[id] = {holder, outsider, since, until, next, applicants, used, last}, s.edicts = 그날 권한 효과.
// 이 모듈은 actions.mjs·kin.mjs를 부르지 않는다(둘이 이 모듈을 부른다). 행동 등록은 actions.mjs.
import {offices, appoint, powers} from '../data/offices.mjs';
import {ranks, fameGain} from '../data/ranks.mjs';
import {markets} from '../data/markets.mjs';
import {items} from '../data/items.mjs';
import {activeScenario, places} from '../world.mjs';
import {neighborOf, neighborsOfTown, opinionOf} from './relations.mjs';
import {spread} from './rumors.mjs';
import {clock, headOf, josa, note} from './steps.mjs';
import {next as draw, seedOf} from './random.mjs';
import {edictOn} from './market.mjs';
import {isCore} from './mode.mjs';

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = n => Number.isSafeInteger(n);
const str = v => typeof v === 'string' && v.length > 0;
const exact = (o, keys) => isObj(o) && Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o, k));

export const vacantOffice = id => ({holder: null, outsider: null, since: null, until: null, next: appoint.first[id], applicants: [], used: null, last: null});
export const freshOffices = () => Object.fromEntries(Object.keys(offices).map(id => [id, vacantOffice(id)]));

const OFFICE_KEYS = ['holder', 'outsider', 'since', 'until', 'next', 'applicants', 'used', 'last'];
function validLast(last) {
  if (last === null) return true;
  if (!exact(last, ['at', 'list', 'chosen']) || !Number.isFinite(last.at) || !Array.isArray(last.list)) return false;
  if (last.list.length > appoint.shortlist || !isInt(last.chosen) || last.chosen < 0 || last.chosen >= last.list.length) return false;
  return last.list.every(e => exact(e, ['person', 'name', 'family', 'score', 'yes', 'no']) && (e.person === null || str(e.person)) && str(e.name)
    && (e.family === null || str(e.family)) && isInt(e.score) && isInt(e.yes) && e.yes >= 0 && isInt(e.no) && e.no >= 0);
}
export function validOffices(s) {
  const o = s.offices, ids = Object.keys(offices);
  if (!isObj(o) || Object.keys(o).length !== ids.length || !ids.every(id => Object.hasOwn(o, id))) return false;
  const alive = id => s.people.some(p => p.id === id && p.kin);
  const holders = new Set(), frozen = isCore(s);   // 핵심 모드는 관직 시계가 멈춰 next·until이 지난 값으로 남는다(C-5에서 고침)
  return ids.every(id => {
    const r = o[id], def = offices[id];
    if (!exact(r, OFFICE_KEYS) || !validLast(r.last) || !(r.used === null || (isInt(r.used) && r.used >= 1))) return false;
    if (r.holder !== null && r.outsider !== null) return false;
    if (r.holder !== null || r.outsider !== null) {   // 재직
      if (r.holder !== null) {
        if (!str(r.holder) || !alive(r.holder) || holders.has(r.holder)) return false;
        holders.add(r.holder);
      } else if (!str(r.outsider)) return false;
      return isInt(r.since) && isInt(r.until) && r.since <= s.time && (frozen || s.time < r.until) && r.next === null && Array.isArray(r.applicants) && r.applicants.length === 0;
    }
    // 빈자리
    if (r.since !== null || r.until !== null || !isInt(r.next) || !(frozen || r.next > s.time - 1) || !Array.isArray(r.applicants)) return false;
    const people = new Set(), families = new Set();
    return r.applicants.every(a => {
      if (!exact(a, ['person', 'sponsor']) || !str(a.person) || people.has(a.person) || neighborOf(a.sponsor)?.town !== def.town) return false;
      const p = s.people.find(q => q.id === a.person && q.kin);
      if (!p || families.has(p.family)) return false;
      people.add(a.person); families.add(p.family);
      return true;
    });
  });
}
export function validEdicts(s) {
  if (!Array.isArray(s.edicts)) return false;
  const day = clock(s).day;
  return s.edicts.every(e => exact(e, ['kind', 'office', 'family', 'market', 'item', 'day']) && Object.hasOwn(offices, e.office)
    && offices[e.office].power === e.kind && typeof e.family === 'string' && Object.hasOwn(s.families, e.family)
    && Object.hasOwn(markets, e.market) && typeof e.item === 'string' && markets[e.market][e.item]?.base !== undefined && e.day === day);
}

// 빈자리가 난 뒤 `lead`초 이상 지난 첫 낮 12:00(= (일−1)×360 + 75).
export const nextAppointment = t => Math.ceil((t + appoint.lead - 75) / 360) * 360 + 75;

// ---- 읽기 도우미 ----------------------------------------------------------------
const playerOf = s => Object.keys(s.families).find(id => !s.families[id].ai) ?? null;
const personOf = (s, id) => s.people.find(p => p.id === id && p.kin) ?? null;
const lettersOf = p => p.abilities?.letters ?? 3;
const seated = r => r.holder !== null || r.outsider !== null;
// 그 사람이 지금 맡은 관직 id(없으면 null).
export const officeOf = (s, person) => Object.keys(offices).find(id => s.offices[id].holder === person) ?? null;
export const vacantAt = (s, place) => Object.keys(offices).filter(id => offices[id].place === place && !seated(s.offices[id]));
const holderName = (s, r) => (r.holder !== null ? personOf(s, r.holder)?.name : r.outsider) ?? '';

// 자격 꺼짐 문구(신분 → 학식 → 이미 관직), 되면 null.
function eligibleBar(s, p, id) {
  const def = offices[id];
  if (s.families[p.family].rank < def.rank) return ranks[def.rank].name + ' 이상만 지원할 수 있습니다.';
  if (lettersOf(p) < def.letters) return '학식 ' + def.letters + ' 이상이어야 합니다.';
  if (officeOf(s, p.id)) return '이미 관직에 있습니다.';
  return null;
}
// 천거인: 그 고을 이웃 중 그 가문 호감 ≥ sponsor인 사람 중 최고(동점은 이웃 순서). 없으면 null.
export function sponsorOf(s, town, family) {
  let best = null;
  for (const n of neighborsOfTown(town)) {
    const v = opinionOf(s, n.id, family);
    if (v >= appoint.sponsor && (!best || v > best.v)) best = {n, v};
  }
  return best?.n ?? null;
}
const applicantOf = (s, id, family) => s.offices[id].applicants.find(a => personOf(s, a.person)?.family === family) ?? null;
export const appointText = t => { const c = clock({time: t}); return c.day + '일째 ' + c.text; };

// ---- 지원(apply) -------------------------------------------------------------------
// 꺼짐 순서: 신분 → 학식 → 이미 관직 → 같은 가문 지원자 → 천거인.
export function applyBar(s, p, id) {
  const bar = eligibleBar(s, p, id);
  if (bar) return bar;
  const same = applicantOf(s, id, p.family);
  if (same) { const name = personOf(s, same.person).name; return name + josa(name, '이/가') + ' 이미 지원했습니다.'; }
  if (!sponsorOf(s, offices[id].town, p.family)) return '천거해 줄 사람이 없습니다(이웃 호감 ' + appoint.sponsor + ' 이상).';
  return null;
}
export function applyChoices(s, p) {
  return vacantAt(s, p.at).map(id => {
    const bar = applyBar(s, p, id), sponsor = sponsorOf(s, offices[id].town, p.family);
    return {target: {office: id}, label: offices[id].name + ' 지원',
      detail: bar ?? '천거 ' + sponsor.name + ' · 낙점 ' + appointText(s.offices[id].next), enabled: bar === null};
  });
}
export function applyFor(s, p, id) {
  if (!Object.hasOwn(offices, id) || seated(s.offices[id]) || offices[id].place !== p.at) return {ok: false, message: '빈 관직을 고르세요.'};
  const bar = applyBar(s, p, id);
  if (bar) return {ok: false, message: bar};
  const sponsor = sponsorOf(s, offices[id].town, p.family);
  s.offices[id].applicants.push({person: p.id, sponsor: sponsor.id});
  const name = offices[id].name, text = p.name + josa(p.name, '이/가') + ' ' + name + '에 지원했다. 천거: ' + sponsor.name + '.';
  note(s, text);
  return {ok: true, message: text};
}

// ---- 낙점 ----------------------------------------------------------------------
// 발언자: 그 고을 이웃 + 다른 관직 재직 인물 + 다른 가문 가주(후보 가문 사람은 뺀다, 중복 없음).
function speakersFor(s, id, family) {
  const out = neighborsOfTown(offices[id].town).map(n => n.id);
  for (const other of Object.keys(offices)) {
    const h = other !== id && s.offices[other].holder;
    if (h && personOf(s, h)?.family !== family && !out.includes(h)) out.push(h);
  }
  for (const f of Object.keys(s.families)) {
    const head = f !== family ? headOf(s, f) : null;
    if (head && !out.includes(head.id)) out.push(head.id);
  }
  return out;
}
// 후보 한 사람의 점수·찬반: 점수 = 기본 3 + trunc(발언자 호감 합 / 10) + 2(학식−3) + min(가문 명성, 4)(5-3, 7-3) − 연임 2.
export function scoreOf(s, id, p) {
  let sum = 0, yes = 0, no = 0;
  for (const holder of speakersFor(s, id, p.family)) {
    const v = opinionOf(s, holder, p.family);
    sum += v;
    if (v >= appoint.speak) yes++;
    else if (v <= -appoint.speak) no++;
  }
  const last = s.offices[id].last, again = last !== null && last.list[last.chosen]?.family === p.family ? appoint.again : 0;
  return {score: appoint.base + Math.min(Math.trunc(sum / appoint.speak), appoint.speakCap) + appoint.letters * (lettersOf(p) - 3) + Math.min(s.families[p.family].fame, appoint.fameCap) - again, yes, no};
}
// 출석: 회의 장소에 서 있고(경로 없음) 아직 자격이 되는 지원자만.
const present = (s, p, id) => p.at === offices[id].place && p.path.length === 0 && eligibleBar(s, p, id) === null;
// 삼망: 점수 내림차순(동점은 지원 순) 3명, 모자라면 바깥 후보(다른 자리에 앉지 않은 이름, 목록 순서)로 채운다.
function shortlist(s, id, list) {
  const ranked = list.map((e, i) => ({e, i})).sort((a, b) => b.e.score - a.e.score || a.i - b.i).map(x => x.e).slice(0, appoint.shortlist);
  const taken = new Set(Object.values(s.offices).map(r => r.outsider).filter(Boolean));
  for (const name of appoint.outsider.names) {
    if (ranked.length >= appoint.shortlist) break;
    if (!taken.has(name)) ranked.push({person: null, name, family: null, score: appoint.outsider.score, yes: 0, no: 0});
  }
  return ranked;
}
// 낙점 난수는 s.rng를 쓰지 않는다: 시나리오 씨앗 + 낙점 순번으로 만든 일회용 상태(부탁과 같은 방식, 곱수만 다르다).
function chooseFrom(s, list) {
  const state = {rng: (seedOf(activeScenario) + Math.imul(s.counters.appointments + 1, 0x85EBCA6B)) >>> 0};
  s.counters.appointments += 1;
  const weights = list.map(e => Math.max(1, e.score)), total = weights.reduce((a, b) => a + b, 0);
  let roll = draw(state) * total;
  for (let i = 0; i < list.length; i++) { roll -= weights[i]; if (roll < 0) return i; }
  return list.length - 1;
}
function appointNow(s, id) {
  const r = s.offices[id], def = offices[id], player = playerOf(s), list = [];
  for (const a of r.applicants) {
    const p = personOf(s, a.person);
    if (!p) continue;
    if (!present(s, p, id)) {
      if (p.family === player) note(s, p.name + josa(p.name, '이/가') + ' 낙점 자리에 없어 후보에서 빠졌다.');
      continue;
    }
    list.push({person: p.id, name: p.name, family: p.family, ...scoreOf(s, id, p)});
  }
  const three = shortlist(s, id, list), chosen = chooseFrom(s, three), pick = three[chosen];
  const since = Math.floor(s.time);   // 저장 검사는 정수 시각(단계 시각은 1/64초)
  Object.assign(r, {since, until: since + def.term, next: null, applicants: [], used: null, last: {at: s.time, list: three, chosen}});
  if (pick.person !== null) {
    r.holder = pick.person;
    note(s, pick.name + josa(pick.name, '이/가') + ' ' + def.name + '에 낙점되었다. 임명: ' + def.appointer + '.');
    spread(s, 'appointed', {actor: pick.family, place: def.place});
  } else {
    r.outsider = pick.name;
    note(s, def.name + '에 ' + pick.name + josa(pick.name, '이/가') + ' 낙점되었다.');
  }
}
// 자리를 비운다(퇴임 공통). 다음 낙점은 지금부터 lead초 이상 지난 첫 12:00.
function vacate(s, id) {
  Object.assign(s.offices[id], {holder: null, outsider: null, since: null, until: null, next: nextAppointment(s.time), applicants: [], used: null});
}
// tick 6-c: 임기 만료(명성 +3) → 빈자리 낙점.
export function officeTick(s) {
  for (const id of Object.keys(offices)) {
    const r = s.offices[id];
    if (seated(r) && s.time >= r.until) {
      const name = holderName(s, r);
      if (r.holder !== null) {
        const p = personOf(s, r.holder);
        s.families[p.family].fame += fameGain.term;
        note(s, name + josa(name, '이/가') + ' ' + offices[id].name + ' 임기를 마쳤다.');
      }
      vacate(s, id);
    }
    if (!seated(r) && s.time >= r.next) appointNow(s, id);
  }
}

// 사망(kin die): 그 사람이 앉은 자리는 비우고(명성 없음) 지원자 명단에서도 지운다. 혼인으로 가문이 바뀐 사람도 명단에서 지운다(dropApplicant).
export function vacatePerson(s, person) {
  const id = officeOf(s, person);
  if (id) vacate(s, id);
  dropApplicant(s, person);
}
export function dropApplicant(s, person) {
  for (const r of Object.values(s.offices)) r.applicants = r.applicants.filter(a => a.person !== person);
}
// 사직(재직 인물, 위치 무관, 즉시). 명성 없음.
export function resignChoices(s, p) {
  const id = officeOf(s, p.id);
  return id ? {target: {office: id}, label: offices[id].short + ' 사직', detail: offices[id].name + '에서 물러납니다. 명성은 오르지 않습니다.', enabled: true} : null;
}
export function resign(s, p, id) {
  if (!Object.hasOwn(offices, id ?? '') || s.offices[id].holder !== p.id) return {ok: false, message: '관직에 있지 않습니다.'};
  vacate(s, id);
  const text = p.name + josa(p.name, '이/가') + ' ' + offices[id].name + '에서 물러났다.';
  note(s, text);
  return {ok: true, message: text};
}

// ---- 권한 ------------------------------------------------------------------------
// 재직 중 하루 한 번(used = 오늘), 그 권한 장소에 서 있을 때. 퇴임하면 선택지가 없다.
const powerOffice = (s, p, power) => { const id = officeOf(s, p.id); return id && offices[id].power === power ? id : null; };
const parkedAt = (p, place) => p.plans.length === 0 && p.at === place;
// command 거부 문구: 관직이 없으면 "관직에 있지 않습니다.", 장소가 아니면 장소 안내.
export function powerRefusal(s, p, power) {
  if (!powerOffice(s, p, power)) return '관직에 있지 않습니다.';
  if (!parkedAt(p, powers[power].at)) return places[powers[power].at].name + '에 서 있어야 합니다.';
  return null;
}
const tradable = market => Object.keys(markets[market]).filter(item => markets[market][item]?.base !== undefined);
const usedToday = (s, id) => s.offices[id].used === clock(s).day;
export function powerChoices(s, p, power) {
  const id = powerOffice(s, p, power), at = powers[power].at;
  if (!id || !parkedAt(p, at)) return null;
  const done = usedToday(s, id) ? '오늘은 이미 ' + powers[power].name + josa(powers[power].name, '을/를') + ' 했습니다.' : null;
  const local = power === 'ban' || power === 'toll';      // 쓰는 시장 하나에 묶인 권한
  const pairs = local ? tradable(at).map(item => ({item})) : Object.keys(markets).flatMap(m => tradable(m).map(item => ({market: m, item})));
  return pairs.map(t => {
    const market = t.market ?? at, place = places[market].name, name = items[t.item].name;
    const detail = power === 'toll' ? '오늘 ' + place + '에서 ' + name + ' 파는 값을 1말 올려 받게 합니다(장세 감면).'
      : power === 'ban' ? '오늘 ' + place + '에서 다른 가문의 ' + name + ' 판매를 막습니다.'
      : '오늘 ' + place + ' ' + name + ' 파는 값을 ' + markets[market][t.item].base + '말로 고시합니다.';
    return {target: t, label: power === 'ban' ? name + ' 금난전' : power === 'toll' ? name + ' 장세 감면' : place + ' ' + name + ' 고시', detail: done ?? detail, enabled: done === null};
  });
}
export function usePower(s, p, power, target = {}) {
  const why = powerRefusal(s, p, power);
  if (why) return {ok: false, message: why};
  const id = powerOffice(s, p, power), def = offices[id];
  const market = power === 'ban' || power === 'toll' ? powers[power].at : target.market, item = target.item;
  if (!Object.hasOwn(markets, market ?? '') || !tradable(market).includes(item)) return {ok: false, message: '물품을 고르세요.'};
  if (usedToday(s, id)) return {ok: false, message: '오늘은 이미 ' + powers[power].name + josa(powers[power].name, '을/를') + ' 했습니다.'};
  const day = clock(s).day, place = places[market].name, name = items[item].name;
  s.edicts.push({kind: power, office: id, family: p.family, market, item, day});
  s.offices[id].used = day;
  let text;
  if (power === 'ban') {
    text = def.name + ' ' + p.name + josa(p.name, '이/가') + ' 오늘 ' + place + '의 ' + name + ' 난전을 금했다.';
    spread(s, 'ban', {actor: p.family, place: market});
  } else if (power === 'toll') text = def.name + ' ' + p.name + josa(p.name, '이/가') + ' 오늘 ' + place + ' ' + name + ' 장세를 감면했다.';
  else text = def.name + ' ' + p.name + josa(p.name, '이/가') + ' 오늘 ' + place + ' ' + name + '값을 고시했다.';
  note(s, text);
  return {ok: true, message: text};
}
// 새 날(requestDay 다음): 권한 효과를 비운다.
export function edictDay(s) { s.edicts = []; }
// 금난전 판매 막기 문구(막히면), 아니면 null. 금한 가문 자신은 막지 않는다.
export function banBar(s, family, market, item) {
  const e = edictOn(s, 'ban', market, item);
  return e && e.family !== family ? '금난전: 오늘 ' + places[market].name + '에서 ' + items[item].name + josa(items[item].name, '을/를') + ' 팔 수 없습니다.' : null;
}

// ---- 읽기 ------------------------------------------------------------------------
export function officesView(s) {
  const day = clock(s).day;
  return Object.keys(offices).map(id => {
    const def = offices[id], r = s.offices[id], h = r.holder !== null ? personOf(s, r.holder) : null;
    return {id, name: def.name, short: def.short, place: def.place, power: def.power, powerName: powers[def.power].name, rank: def.rank,
      rankName: ranks[def.rank].name, letters: def.letters, appointer: def.appointer,
      holder: h ? {id: h.id, name: h.name, family: h.family} : r.outsider !== null ? {outsider: r.outsider} : null,
      since: r.since, until: r.until, next: r.next,
      applicants: r.applicants.map(a => {
        const p = personOf(s, a.person);
        return {id: p.id, name: p.name, family: p.family, sponsor: neighborOf(a.sponsor)?.name ?? '', ...scoreOf(s, id, p)};
      }),
      last: r.last, usedToday: r.used === day};
  });
}
export const edictsAt = (s, market) => s.edicts.filter(e => e.market === market).map(e => ({item: e.item, kind: e.kind, family: e.family}));
