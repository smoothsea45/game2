// 송사(6-2): 탐문·검험·고소·속전 행동, 재판 tick(출석·판결 점수·형 집행·반좌·장물 반환·배상·파직), 읽기 casesView·courtView.
// 사건 s.cases[]의 inspected·asked·stay·suit·verdict를 채운다(사건 자체는 crime.mjs가 만든다). 판결에 난수는 없다.
// 이 모듈은 actions.mjs를 부르지만 actions.mjs는 이 모듈을 부르지 않는다(simulation.mjs가 불러 행동이 등록된다).
import {doorstep, places} from '../world.mjs';
import {towns} from '../data/towns.mjs';
import {markets} from '../data/markets.mjs';
import {offices} from '../data/offices.mjs';
import {kin as kinRules} from '../data/kin.mjs';
import {crimes, evidence, grades, law, words} from '../data/law.mjs';
import {exiled, hurt, sick} from './body.mjs';
import {registerAction, parked, ownerOf} from './actions.mjs';
import {deadlineOf, recordCase, serving} from './crime.mjs';
import {ageOf} from './kin.mjs';
import {appointText, officeOf, vacatePerson} from './offices.mjs';
import {room} from './pack.mjs';
import {neighborOf, opinionOf, townOfMarket} from './relations.mjs';
import {isPatrol, patrolsNear} from './patrol.mjs';
import {spread} from './rumors.mjs';
import {carried, carryAddress, clock, fillText, interruptible, makePlan, note, registerStep, runUndo} from './steps.mjs';

const text = v => typeof v === 'string' && v.length > 0;
const personOf = (s, id) => s.people.find(p => p.id === id) ?? null;
const caseOf = (s, id) => s.cases.find(c => c.id === id) ?? null;
const playerOf = s => Object.keys(s.families).find(id => !s.families[id].ai) ?? null;
const livingFamily = (s, id) => Object.hasOwn(s.families, id) && !Number.isFinite(s.families[id].extinct);
const grown = (p, s) => Boolean(p.kin) && ageOf(s, p) >= kinRules.adult;
const gradeOf = key => grades.find(g => g.key === key);
const nextGrade = key => grades[Math.min(grades.length - 1, grades.findIndex(g => g.key === key) + 1)].key;
// 그 사건에 매길 형: 구타는 검험 상처가 hurt 이상이면 hurtGrade.
const gradeFor = c => (c.crime === 'beat' && (c.inspected ?? 0) >= crimes.beat.hurt ? crimes.beat.hurtGrade : crimes[c.crime].grade);
const charmOf = p => p?.abilities?.charm ?? 3;
// 변론 말솜씨(7-1): max(본인 말솜씨, 그 가문 서사(scribe) 건물에 장인(crafter)으로 있는 직원의 학식). 앓거나 형 집행 중인 직원은 뺀다.
export function pleaOf(s, p) {
  let best = charmOf(p);
  for (const id of Object.keys(s.buildings)) {
    if (s.buildings[id].type !== 'scribe' || ownerOf(s, id) !== p.family) continue;
    for (const q of s.people) {
      if (q.job?.place === id && q.job.as === 'crafter' && !sick(q) && !serving(q)) best = Math.max(best, q.abilities?.letters ?? 3);
    }
  }
  return best;
}
const insightOf = p => p?.abilities?.insight ?? 3;
// 재판 장소·판결 관원 = 그 사건 고을의 관아(7-2).
export const courtOf = c => towns[c.town].court.place;
export const judgeOf = c => towns[c.town].court.judge;
const attends = (p, c) => p.at === courtOf(c) && p.path.length === 0;
// 일지는 플레이어 가문이 얽힌 일만 적는다.
const involves = (s, ...families) => families.includes(playerOf(s));
// 재판 시각: k×360 + 30(09:00) 가운데 접수 + 180 이상인 가장 이른 값.
export const trialAfter = filed => Math.ceil((filed + law.sue.lead - 30) / 360) * 360 + 30;
// 그 고을 시장의 base 값(없으면 다른 시장). 곡식 환산에 쓴다.
function baseOf(town, item) {
  for (const m of [...(towns[town]?.markets ?? []), ...Object.keys(markets)]) {
    const b = markets[m]?.[item]?.base;
    if (b !== undefined) return b;
  }
  return 0;
}
// 곡식 지갑에서 지갑으로(있는 만큼). 옮긴 양을 돌려준다.
function pay(s, from, to, amount) {
  const n = Math.max(0, Math.min(Math.floor(amount), s.families[from].purse));
  s.families[from].purse -= n;
  s.families[to].purse += n;
  return n;
}
const crimeName = c => crimes[c.crime].name;

// ---- 탐문(피해 가문 조작 성인 가족) --------------------------------------------------
export const askLeft = c => c.seen.filter(id => !c.found.includes(id));
const askBar = (s, p, c) => {
  if (!p.at || p.path.length) return '사건 장소나 그 고을 시장에 서 있어야 합니다.';
  if (p.at !== c.place && townOfMarket(p.at) !== c.town) return '사건 장소나 그 고을 시장에서 물어야 합니다.';
  if (!interruptible(p)) return '하던 일을 마친 뒤 할 수 있습니다.';
  if (c.asked === clock(s).day) return '오늘은 이미 물었습니다.';
  if (!askLeft(c).length) return '더 알아낼 사람이 없습니다.';
  return null;
};
// 탐문으로 알아내는 사람 수: 2 + trunc((눈치 − 3) / 2), 최소 1.
export const askCount = p => Math.max(1, law.inquire.find + Math.trunc((insightOf(p) - 3) / 2));
registerAction('inquire', {
  who: grown,
  option(s, p) {
    const out = [];
    for (const c of s.cases) {
      if (c.victimFamily !== p.family || c.verdict !== null || (c.suit === null && s.time > deadlineOf(c))) continue;
      const why = askBar(s, p, c);
      out.push({target: {case: c.id}, label: '탐문 · ' + crimeName(c) + ' ' + clock({time: c.at}).day + '일째', enabled: why === null,
        detail: why ?? law.inquire.seconds + '초 · 본 사람 ' + askCount(p) + '명까지 알아냅니다 · 하루 한 번'});
    }
    return out.length ? out : null;
  },
  plan: (s, p, {case: id}) => makePlan('inquire', [
    {kind: 'work', tag: 'inquire', ...(p.at ? {at: p.at} : {}), seconds: law.inquire.seconds, label: words.inquire.work},
    {kind: 'inquire', case: id},
    {kind: 'xp', amount: kinRules.xp.social}
  ], {args: {case: id}, done: '탐문을 마침', cancel: {detail: '탐문을 멈춥니다.'}})
});
registerStep('inquire', {
  wait: false,
  validate: step => text(step.case),
  run(s, p, step) {
    const c = caseOf(s, step.case);
    if (!c || c.verdict !== null || c.asked === clock(s).day) return;
    c.asked = clock(s).day;
    const got = askLeft(c).slice(0, askCount(p));
    c.found.push(...got);
    if (involves(s, p.family)) note(s, fillText(got.length ? words.inquire.found : words.inquire.none, {name: p.name, n: got.length}));
  }
});

// ---- 검험(피해자 본인, 관아, 사건 뒤 360초 안, 즉시) ----------------------------------------
registerAction('inspect', {
  who: () => true, management: true,
  option(s, p) {
    const out = [];
    for (const c of s.cases) {
      if (c.victim !== p.id || !['beat', 'rob'].includes(c.crime) || c.verdict !== null || c.inspected !== null || !parked(p, courtOf(c))) continue;
      const late = s.time > c.at + law.inspect.window;
      out.push({target: {case: c.id}, label: '검험 · ' + crimeName(c) + ' ' + clock({time: c.at}).day + '일째', enabled: !late,
        detail: late ? '검험 기한(사건 뒤 ' + law.inspect.window + '초)이 지났습니다.' : '입은 상처를 ' + places[courtOf(c)].name + '에 알립니다 · 구타는 상처가 크면 형이 무거워집니다'});
    }
    return out.length ? out : null;
  },
  exec(s, p, {case: id}) {
    const c = caseOf(s, id);
    if (!c || c.victim !== p.id || c.inspected !== null || !parked(p, courtOf(c)) || s.time > c.at + law.inspect.window) return {ok: false, message: '검험할 수 없습니다.'};
    c.inspected = c.harm;
    const line = fillText(words.inspected, {name: p.name});
    note(s, line);
    return {ok: true, message: line};
  }
});

// ---- 고소(피해 가문 가주·조작 성인 가족, 관아, 즉시) ------------------------------------------
// 꺼진 이유(없으면 null). q = 피고.
export function sueBar(s, c, q) {
  if (c.suit !== null) return '이미 고소했습니다.';
  if (s.time < law.from) return '아직 고소할 수 없습니다.';
  if (s.time > deadlineOf(c)) return '고소 기한이 지났습니다.';
  const office = officeOf(s, q.id);
  if (office && offices[office].immune) return fillText(words.immune, {office: offices[office].name});
  return null;
}
registerAction('sue', {
  who: grown, management: true,
  option(s, p) {
    if (p.plans.length || !p.at) return null;
    const accused = s.people.filter(q => q.family !== p.family && livingFamily(s, q.family) && grown(q, s));
    const out = [];
    for (const c of s.cases) {
      if (c.victimFamily !== p.family || c.verdict !== null || !parked(p, courtOf(c))) continue;
      for (const q of accused) {
        const why = sueBar(s, c, q);
        out.push({target: {case: c.id, accused: q.id}, label: q.name + ' 고소 · ' + crimeName(c), enabled: why === null,
          detail: why ?? s.families[q.family].name + ' · ' + clock({time: c.at}).day + '일째 사건 · 재판은 ' + law.sue.lead + '초 이상 뒤 아침 09:00 · 틀린 고소는 고소한 쪽이 벌을 받습니다'});
      }
    }
    return out.length ? out : null;
  },
  exec(s, p, {case: id, accused: aid}) {
    const c = caseOf(s, id), q = personOf(s, aid);
    if (!c || !q || c.victimFamily !== p.family || q.family === p.family || !parked(p, courtOf(c))) return {ok: false, message: '고소할 수 없습니다.'};
    const why = c.verdict !== null ? '이미 판결이 났습니다.' : sueBar(s, c, q);
    if (why) return {ok: false, message: why};
    const filed = Math.floor(s.time);
    c.suit = {plaintiff: p.id, accused: q.id, filed, trial: trialAfter(filed)};
    const line = fillText(words.sued, {plaintiff: p.name, accused: q.name, crime: crimeName(c), when: appointText(c.suit.trial)});
    if (involves(s, p.family, q.family)) note(s, line);
    return {ok: true, message: line};
  }
});

// ---- 익명 투서(7-2, 성인 가족, 밤 관아 문 앞) --------------------------------------------------
// 관아(type office) 문 앞에서 10초 일하고 다른 가문 하나를 헐뜯는 소문을 낸다(본 사람 없음, 들은 사람만 호감 하락). 재판은 열리지 않는다.
// 그 순간 관아에 다른 가문 사람이 있거나 포졸이 곁이면 투서가 들켜 사건 denounce가 된다(피해 = 대상 가문).
const night = s => { const h = clock(s).hour; return h >= 18 || h < 6; };
const atOffice = p => Boolean(p.at) && places[p.at]?.initialType === 'office';
registerAction('denounce', {
  who: grown,
  option(s, p) {
    if (!atOffice(p) || !parked(p, p.at) || !night(s)) return null;
    return Object.keys(s.families).filter(f => f !== p.family && livingFamily(s, f)).map(f => ({
      target: {family: f}, label: s.families[f].name + ' 투서',
      detail: s.families[f].name + ' · ' + law.denounce.seconds + '초 · 밤에만 · 들키면 벌을 받을 수 있습니다', enabled: true}));
  },
  plan: (s, p, {family}) => makePlan('denounce', [
    {kind: 'work', tag: 'denounce', at: p.at, seconds: law.denounce.seconds, interruptible: true, label: words.denounceWork},
    {kind: 'denounce', family}
  ], {args: {family}, done: '투서를 마침', cancel: {detail: '투서를 멈춥니다.'}})
});
registerStep('denounce', {
  wait: false,
  validate: (step, s) => text(step.family) && Object.hasOwn(s.families, step.family),
  run(s, p, step) {
    const family = step.family;
    if (!atOffice(p) || !livingFamily(s, family) || family === p.family) return;
    spread(s, 'slander', {actor: p.family, about: family, place: p.at, seen: [], heard: law.denounce.heard});
    note(s, fillText(words.denounced, {place: places[p.at].name, family: s.families[family].name}));
    const others = s.people.some(q => q !== p && q.family !== p.family && q.at === p.at && q.path.length === 0 && !exiled(q));
    if (others || patrolsNear(s, p, law.patrol.seen).length) {
      recordCase(s, {crime: 'denounce', culprit: p, victimFamily: family, rumor: false});
      note(s, fillText(words.denounceSeen, {name: p.name}));
    }
  }
});

// ---- 속전(벌받는 사람 가문의 조작 성인 가족, 즉시) ---------------------------------------------
const ransomOf = v => gradeOf(v.grade)?.ransom ?? null;
registerAction('ransom', {
  who: grown, management: true,
  option(s, p) {
    const out = [];
    for (const c of s.cases) {
      const v = c.verdict;
      if (!v || v.pending === null || personOf(s, v.against)?.family !== p.family) continue;
      const need = ransomOf(v), poor = s.families[p.family].purse < need;
      out.push({target: {case: c.id}, label: '속전 · ' + gradeOf(v.grade).name, enabled: !poor,
        detail: poor ? '곡식이 모자랍니다.' : '곡식 ' + need + '말을 내고 매를 면합니다 · ' + Math.max(0, Math.ceil(v.pending - s.time)) + '초 안에'});
    }
    return out.length ? out : null;
  },
  exec(s, p, {case: id}) {
    const c = caseOf(s, id), v = c?.verdict;
    if (!v || v.pending === null || personOf(s, v.against)?.family !== p.family) return {ok: false, message: '속전을 낼 수 없습니다.'};
    const need = ransomOf(v);
    if (s.families[p.family].purse < need) return {ok: false, message: '곡식이 모자랍니다.'};
    s.families[p.family].purse -= need;
    Object.assign(v, {pending: null, paid: true});
    const line = fillText(words.ransomPaid, {name: personOf(s, v.against).name, n: need});
    note(s, line);
    return {ok: true, message: line};
  }
});

// ---- 재판 --------------------------------------------------------------------------------
// 증인: found 가운데 아직 있는 holder, 피고 가문 사람이 아니고 피고 가문 호감이 침묵 문턱 미만인 사람 수.
function witnessCount(s, c, family) {
  let n = 0;
  for (const id of c.found) {
    const q = personOf(s, id);
    if (isPatrol(id)) { n++; continue; }      // 포졸은 늘 증인(호감·침묵 없음)
    const here = q ? !exiled(q) && q.family !== family : s.residents.some(r => r.id === id) || neighborOf(id) !== null;
    if (here && opinionOf(s, id, family) < law.silence) n++;
  }
  return n;
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// 장물 반환(피고 본인 짐 → 피해자 짐, 모자라면 곡식)과 훼방 배상(곡식).
function restore(s, c, accused) {
  if (c.loot) {
    const {item, qty} = c.loot, victim = c.victim ? personOf(s, c.victim) : null;
    const give = victim ? Math.min(carried(s, accused)[item] ?? 0, qty, room(s, victim, item)) : 0;
    if (give > 0) s.ledger.move(carryAddress(accused, item), carryAddress(victim, item), give);
    const short = qty - give;
    if (short > 0) pay(s, accused.family, c.victimFamily, short * baseOf(c.town, item));
  }
  if (crimes[c.crime].repay && c.ruined) {
    const paid = pay(s, accused.family, c.victimFamily, c.ruined.qty * baseOf(c.town, c.ruined.item));
    if (paid > 0 && involves(s, accused.family, c.victimFamily)) note(s, fillText(words.restitution, {name: s.families[accused.family].name, n: paid}));
  }
}
// 형 집행 중으로 만든다(도: 관아 노역, 유: 본가 문 앞에서 화면 밖).
function lockUp(s, p, g, c) {
  for (const plan of p.plans) runUndo(s, p, plan);
  const place = g.key === 'labor' ? courtOf(c) : null, at = place ?? s.families[p.family].home;
  Object.assign(p, doorstep(p.id, at), {at, target: null, path: [], plans: [], status: place ? words.laboring : words.exiled});
  p.sentence = {grade: g.key, until: s.time + g.days * 360, place};
  note(s, fillText(place ? words.laborStart : words.exileStart, {name: p.name}));
}
// 매 집행: 체력 감소.
function beaten(s, p, g) {
  hurt(p, g.hp);
  if (involves(s, p.family)) note(s, fillText(words.beaten, {name: p.name, grade: g.name}));
}
// 벌을 받는 사람 하나에게 형을 집행하고(파직·소문 포함) 판결 기록에 적는다.
function punish(s, p, key, v, c) {
  const g = gradeOf(key), fam = s.families[p.family];
  Object.assign(v, {grade: key, against: p.id});
  if (g.ransom !== undefined) {
    if (!fam.ai) v.pending = s.time + law.ransom.window;
    else if (fam.purse >= g.ransom + law.ransom.reserve) { fam.purse -= g.ransom; v.paid = true; }
    else beaten(s, p, g);
  } else {
    hurt(p, g.hp);
    lockUp(s, p, g, c);
  }
  const office = officeOf(s, p.id);
  if (office) {
    vacatePerson(s, p.id);
    note(s, fillText(words.removed, {name: p.name, office: offices[office].name}));
  }
  spread(s, 'verdict', {actor: p.family, place: courtOf(c)});
}
// 판결 점수 네 부분(증인·현행범·장물·변론). 판결과 AI 예상 점수가 같이 쓴다. here: 피고가 관아에 설 것인가(안 서면 변론 최대).
export function scoreParts(s, c, plaintiff, accused, here = true) {
  const truth = accused.id === c.culprit;
  return {
    witness: truth ? witnessCount(s, c, accused.family) * evidence.witness : 0,
    caught: truth && c.caught ? evidence.caught : 0,
    loot: c.loot && (carried(s, accused)[c.loot.item] ?? 0) > 0 ? evidence.loot : 0,
    plea: here ? clamp(pleaOf(s, plaintiff) - pleaOf(s, accused), -evidence.plea, evidence.plea) : evidence.plea
  };
}
function judge(s, c) {
  const plaintiff = personOf(s, c.suit.plaintiff), accused = personOf(s, c.suit.accused);
  s.counters.trials += 1;
  const v = {at: s.time, guilty: false, dismissed: false, score: 0, parts: {witness: 0, caught: 0, loot: 0, plea: 0}, grade: null, against: null,
    falseAccuser: false, pending: null, paid: false};
  c.verdict = v;
  if (!plaintiff || !accused || !attends(plaintiff, c)) {
    v.dismissed = true;
    if (plaintiff && involves(s, plaintiff.family)) note(s, fillText(words.trialDismissed, {plaintiff: plaintiff.name}));
    return;
  }
  const truth = accused.id === c.culprit;
  v.parts = scoreParts(s, c, plaintiff, accused, attends(accused, c));
  v.score = v.parts.witness + v.parts.caught + v.parts.loot + v.parts.plea;
  v.guilty = v.score >= evidence.verdict;
  const key = gradeFor(c), players = [plaintiff.family, accused.family];
  if (v.guilty) {
    restore(s, c, accused);
    punish(s, accused, key, v, c);
    if (involves(s, ...players)) note(s, fillText(words.trialGuilty, {accused: accused.name, crime: crimeName(c), grade: gradeOf(key).name}));
  } else if (!truth) {
    v.falseAccuser = true;
    const up = nextGrade(key);
    punish(s, plaintiff, up, v, c);
    if (involves(s, ...players)) note(s, fillText(words.trialFalse, {accused: accused.name, plaintiff: plaintiff.name, grade: gradeOf(up).name}));
  } else if (involves(s, ...players)) note(s, fillText(words.trialClear, {accused: accused.name}));
}

// tick 6-d: 형 기간 끝 → 면책 재직 범인의 stay → 재판 시각이면 판결 → 속전 창이 끝난 매. 사건·형 집행이 없으면 거의 비용이 없다.
export function courtTick(s) {
  for (const p of s.people) {
    if (p.sentence && s.time >= p.sentence.until) {
      delete p.sentence;
      p.status = '명령 대기';
      if (involves(s, p.family)) note(s, fillText(words.served, {name: p.name}));
    }
  }
  for (const c of s.cases) {
    if (c.verdict === null) {
      if (c.suit === null) {
        if (s.time > deadlineOf(c)) continue;
        const office = officeOf(s, c.culprit);
        if (office && offices[office].immune) c.stay = s.offices[office].until;
      } else if (s.time >= c.suit.trial) judge(s, c);
    } else if (c.verdict.pending !== null && s.time >= c.verdict.pending) {
      const p = personOf(s, c.verdict.against);
      if (p) beaten(s, p, gradeOf(c.verdict.grade));
      c.verdict.pending = null;
    }
  }
}

// ---- 읽기 ------------------------------------------------------------------------------------
const nameOf = (s, id) => personOf(s, id)?.name ?? '떠난 사람';
// 판결 한 줄: "장 100 · 윤서진 · 증인 2 + 장물 = 8"
export function verdictLine(s, c) {
  const v = c.verdict;
  if (!v) return null;
  if (v.dismissed) return '기각';
  const parts = [];
  if (v.parts.witness) parts.push('증인 ' + v.parts.witness / evidence.witness);
  if (v.parts.caught) parts.push('현행범');
  if (v.parts.loot) parts.push('장물');
  if (v.parts.plea) parts.push('변론 ' + (v.parts.plea > 0 ? '+' : '') + v.parts.plea);
  const proof = (parts.length ? parts.join(' + ') : '증거 없음') + ' = ' + v.score;
  if (v.guilty) return gradeOf(v.grade).name + ' · ' + nameOf(s, v.against) + ' · ' + proof;
  if (v.falseAccuser) return '무고 ' + gradeOf(v.grade).name + ' · ' + nameOf(s, v.against) + ' · ' + proof;
  return '무죄 · ' + nameOf(s, c.suit?.accused) + ' · ' + proof;
}
// 그 가문이 볼 수 있는 사건: 피해 가문·범인 가문·원고·피고·본 사람 가문. 가장 최근 사건이 앞.
export function casesView(s, family) {
  const out = [];
  for (const c of s.cases) {
    const roles = [];
    if (c.victimFamily === family) roles.push('victim');
    if (c.family === family) roles.push('culprit');
    if (c.suit) {
      if (personOf(s, c.suit.plaintiff)?.family === family) roles.push('plaintiff');
      if (personOf(s, c.suit.accused)?.family === family) roles.push('accused');
    }
    if ([...c.seen, ...c.found].some(id => personOf(s, id)?.family === family) && !roles.includes('victim') && !roles.includes('culprit')) roles.push('witness');
    if (!roles.length) continue;
    const open = c.verdict === null;
    const known = roles.some(r => r !== 'victim') || c.found.length > 0 || c.caught;
    out.push({
      id: c.id, crime: c.crime, name: crimeName(c), at: c.at, town: c.town, place: c.place, roles,
      culprit: known ? nameOf(s, c.culprit) : null, culpritFamily: known ? c.family : null,
      victim: c.victim ? nameOf(s, c.victim) : null, victimFamily: c.victimFamily,
      evidence: {seen: c.seen.length, witnesses: c.found.length, caught: c.caught, loot: c.loot, ruined: c.ruined, inspected: c.inspected},
      deadline: open && c.suit === null ? deadlineOf(c) : null, inspectUntil: open && c.inspected === null && ['beat', 'rob'].includes(c.crime) ? c.at + law.inspect.window : null,
      suit: c.suit ? {plaintiff: nameOf(s, c.suit.plaintiff), accused: nameOf(s, c.suit.accused), filed: c.suit.filed, trial: c.suit.trial} : null,
      verdict: c.verdict ? {line: verdictLine(s, c), guilty: c.verdict.guilty, dismissed: c.verdict.dismissed, falseAccuser: c.verdict.falseAccuser, score: c.verdict.score,
        grade: c.verdict.grade, against: c.verdict.against, pending: c.verdict.pending, paid: c.verdict.paid} : null
    });
  }
  return out.reverse();
}
// 다음 재판 목록(이른 순)과 형 집행 중인 사람.
export function courtView(s) {
  const trials = s.cases.filter(c => c.suit && c.verdict === null).map(c => ({case: c.id, name: crimeName(c), trial: c.suit.trial, place: courtOf(c), judge: judgeOf(c),
    plaintiff: {id: c.suit.plaintiff, name: nameOf(s, c.suit.plaintiff), family: personOf(s, c.suit.plaintiff)?.family ?? null},
    accused: {id: c.suit.accused, name: nameOf(s, c.suit.accused), family: personOf(s, c.suit.accused)?.family ?? null}}))
    .sort((a, b) => a.trial - b.trial);
  const sentenced = s.people.filter(p => p.sentence).map(p => ({id: p.id, name: p.name, family: p.family, grade: gradeOf(p.sentence.grade).name,
    until: p.sentence.until, days: Math.max(1, Math.ceil((p.sentence.until - s.time) / 360)), place: p.sentence.place}));
  return {trials, serving: sentenced};
}
