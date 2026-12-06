// 인물·세대: 나이, 능력 효과, 혼처 후보·혼례, 자녀·출생, 사망·후계·승계, 새 날의 생애(lifeDay).
// 능력 값 3은 기준이라 곱셈·덧셈을 하지 않는다(부동소수 결과까지 기존과 같게).
import {coreAbilities, shiftOf} from '../data/core-abilities.mjs';
import {abilityKeys, callings, callingKeys, defaultAbilities, defaultGrowth, kin as rules, traitKeys, traitRules} from '../data/kin.mjs';
import {towns} from '../data/towns.mjs';
import {activeScenario, doorstep} from '../world.mjs';
import {freshBody} from './body.mjs';
import {assign, cargoCount, clock, interruptible, josa, makePlan, note, runUndo} from './steps.mjs';
import {releaseCarter, shelveCargo} from './payroll.mjs';
import {int, next, pick} from './random.mjs';
import {addOpinion, forgetHolder, opinionOf} from './relations.mjs';
import {spread} from './rumors.mjs';
import {gainXp, raiseAbility, raiseBlock} from './growth.mjs';
import {relations as relationRules} from '../data/relations.mjs';
import {marriageRise, seatsOf} from './rank.mjs';
import {dropApplicant, officeOf, vacatePerson} from './offices.mjs';

export const ageOf = (s, p) => s.year - p.kin.born;
export const ability = (p, key) => p?.abilities?.[key] ?? 3;

const hasTrait = (p, key) => Boolean(p?.traits?.includes(key));
// 제작 work 초: 손재주 a → × (1 − 0.05(a−3)), 잰손이면 × 0.9(보정 뒤)
// core(E-3): 손재주 1 → +20% … 10 → −35%(data/core-abilities.mjs), 잰손은 그 뒤 × 0.9.
const coreMode = s => s?.mode === 'core';
export function craftSeconds(p, seconds, s = null) {
  const a = ability(p, 'craft');
  if (a !== 3) seconds = coreMode(s) ? seconds * (1 + shiftOf(a, coreAbilities.shift.craft)) : seconds * (1 - rules.effects.craft * (a - 3));
  return hasTrait(p, 'deft') ? seconds * traitRules.deft : seconds;
}
// 판매 합계: 셈 a → + floor(합계 × 0.03(a−3)), 0 아래로 내려가지 않는다. 셈밝음이면 + floor(합계 × 0.05)(보정 뒤).
export function tradeTotal(p, total, s = null) {
  const a = ability(p, 'trade');
  if (a !== 3) total = Math.max(0, total + Math.floor(coreMode(s) ? total * shiftOf(a, coreAbilities.shift.sell) : total * rules.effects.trade * (a - 3)));
  return hasTrait(p, 'shrewd') ? total + Math.floor(total * traitRules.shrewd) : total;
}
// 걷는 속도: 힘 a → × (1 + 0.03(a−3)), 발빠름이면 × 1.1
export function walkPace(p, pace, s = null) {
  const a = ability(p, 'vigor');
  if (a !== 3) pace = pace * (1 + (coreMode(s) ? shiftOf(a, coreAbilities.shift.walk) : rules.effects.walk * (a - 3)));
  return hasTrait(p, 'swift') ? pace * traitRules.swift : pace;
}
// 수명 보정: 체질 a → + (a−3)년. kin.lifespan은 보정 전 기본 수명이고, 사망·쇠약 판정 때 이 값으로 센다.
export function lifespanFor(base, stamina) { return stamina === 3 ? base : base + (stamina - 3); }
export const lifespanOf = p => lifespanFor(p.kin.lifespan, ability(p, 'stamina'));
// 구혼 얻는 마음(구혼은 3-2): 말솜씨 a → + 3(a−3), 최소 1
export function courtGain(base, charm) { return charm === 3 ? base : Math.max(1, base + rules.effects.charm * (charm - 3)); }

// ---- 조작 가족 정원 ---------------------------------------------------------------
// 정원 셈: 그 가문 살아 있는 성인 가족 중 seat 'in'(가주 포함).
export const seatsUsed = (s, family) => s.people.filter(p => p.family === family && p.kin && ageOf(s, p) >= rules.adult && p.kin.seat === 'in').length;
// 어른이 되었거나 혼인으로 들어온 사람: 플레이어 가문은 자리가 있으면 조작 가족, 없으면 기다린다. AI 가문은 정원을 쓰지 않는다.
export function seatJoin(s, p) {
  if (s.families[p.family].ai) { p.kin.seat = 'in'; return; }
  if (seatsUsed(s, p.family) < seatsOf(s, p.family)) {
    p.kin.seat = 'in';
    note(s, p.name + josa(p.name, '이/가') + ' 조작 가족이 되었다.');
  } else {
    p.kin.seat = 'wait';
    note(s, '조작 가족 정원이 차서 ' + p.name + josa(p.name, '은/는') + ' 기다린다.');
  }
}

// ---- 혼처 후보 ------------------------------------------------------------------
const clamp = n => Math.min(rules.abilityRange.max, Math.max(rules.abilityRange.min, n));
const isAdult = (s, p) => Boolean(p.kin) && ageOf(s, p) >= rules.adult;
export const isSuitor = (s, p) => isAdult(s, p) && p.kin.spouse === null;
export const spouseOf = (s, p) => (p.kin?.spouse ? s.people.find(q => q.id === p.kin.spouse) ?? null : null);
// 후보가 사는 고을의 시장 장소(= 구혼하는 곳)
export const marketOf = r => towns[r.town].markets[0];
export const residentsAt = (s, place) => s.residents.filter(r => marketOf(r) === place);
// 후보 하나: 이름·나이·능력(3 ± 1 → 2~4)·취향을 rng로 뽑는다. 뽑는 순서: 이름, 나이, 능력 8, 취향.
function newResident(s, town, sex) {
  const id = 'res-' + s.counters.residents++, [lo, hi] = rules.residents.age;
  const taken = new Set(s.residents.filter(r => r.town === town).map(r => r.name)), free = rules.names[sex].filter(n => !taken.has(n));
  const name = pick(s, free.length ? free : rules.names[sex]), born = s.year - int(s, lo, hi);   // 같은 고을 후보와 이름이 겹치지 않게(rng 한 번)
  const abilities = {};
  for (const key of abilityKeys) abilities[key] = clamp(rules.abilityRange.base + int(s, -1, 1));
  return {id, name, sex, born, abilities, taste: pick(s, ['talk', 'gift']), town, court: null};
}
// 고을마다 perTown명이 되도록 채운다. 적은 성별 쪽(같으면 남자)부터.
export function fillResidents(s) {
  for (const town of Object.keys(towns)) {
    for (;;) {
      const here = s.residents.filter(r => r.town === town), men = here.filter(r => r.sex === 'm').length;
      if (here.length >= rules.residents.perTown) break;
      s.residents.push(newResident(s, town, men <= here.length - men ? 'm' : 'f'));
    }
  }
}
// 새 날: 나이 든 후보는 떠난다(구혼 중이면 남는다). 빈자리는 새 후보로 채운다. 기록은 남기지 않는다.
function refreshResidents(s) {
  for (const r of s.residents) if (r.court === null && s.year - r.born >= rules.residents.leaveAt) forgetHolder(s, r.id);
  s.residents = s.residents.filter(r => r.court !== null || s.year - r.born < rules.residents.leaveAt);
  fillResidents(s);
}

// ---- 구혼과 혼례 -----------------------------------------------------------------
export const residentOf = (s, id) => s.residents.find(r => r.id === id) ?? null;
// 혼담 상태: 후보는 r.court, 인물(다른 가문)은 q.kin.court. 모양은 {by, progress, last} | null.
export const courtOf = x => (x.kin ? x.kin.court : x.court);
export const setCourt = (x, v) => { if (x.kin) x.kin.court = v; else x.court = v; };
const liveFamily = (s, family) => s.people.filter(m => m.family === family && m.kin);
const headOfFamily = (s, family) => s.people.find(m => m.family === family && m.head === true) ?? null;
export const isRepeat = (p, x, how) => courtOf(x)?.by === p.id && courtOf(x).last === how;
// 상대(후보 또는 다른 가문 인물 x)에게 how로 얻는 마음. 후보 취향은 갈래(말·물건)로 읽고, 다른 가문 인물은 취향이 없다.
export function courtPoints(p, x, how, s) {
  const way = rules.court.ways[how];
  let gain = courtGain(way.gain, ability(p, way.ability));
  if (x.taste === way.taste) gain *= rules.court.taste;
  const liking = s ? Math.trunc(opinionOf(s, x.id, p.family) / relationRules.courtBonus) : 0;   // 상대 호감 보정(0이면 생략)
  if (liking !== 0) gain += liking;
  return Math.max(1, gain);
}
// 다른 가문 인물이 혼담 상대가 될 수 없는 까닭(없으면 null): 가주, 후계(지명·다음·승계 후보)
export function heirBlock(s, q) {
  if (q.head === true) return '가주는 혼담 상대가 될 수 없습니다.';
  const fam = s.families[q.family];
  if (nextHeir(s, q.family) === q.id || fam.heir === q.id || fam.succession?.candidates.includes(q.id)) return '그 집안 후계라 보낼 수 없다고 합니다.';
  return null;
}
// 혼담을 걸 수 있는 다른 가문 인물(p와 같은 장소에 서 있는 미혼 이성). 가주·후계는 선택지에서 꺼진다.
export const personTargets = (s, p) => s.people.filter(q => q !== p && q.kin && q.family !== p.family && isSuitor(s, q) && q.kin.sex !== p.kin.sex && q.at === p.at && p.at !== null);
export const personOf = (s, id) => s.people.find(q => q.id === id && q.kin) ?? null;
const targetOf = (s, {resident, person}) => (resident !== undefined ? residentOf(s, resident) : personOf(s, person));
const wayNote = {talk: '덕담을 건넸다.', letter: '시문을 보냈다.', gift: '선물을 건넸다.', feast: '한 상을 대접했다.'};
// 단계 courtGain: 즉시, rng 없음. 같은 상대를 두 사람이 동시에 시작했거나 같은 방법을 연속으로 쓰면 헛걸음.
export function applyCourt(s, p, step) {
  const x = targetOf(s, step), way = rules.court.ways[step.how];
  if (!x || !way || !isSuitor(s, p) || (x.kin ? x.kin.sex : x.sex) === p.kin.sex) return;
  const court = courtOf(x);
  if ((court && court.by !== p.id) || isRepeat(p, x, step.how)) return;
  if (x.kin && (x.family === p.family || !isSuitor(s, x) || x.at !== p.at)) return;
  const gain = courtPoints(p, x, step.how, s);
  gainXp(p, rules.xp.social, s);
  setCourt(x, {by: p.id, progress: (court?.progress ?? 0) + gain, last: step.how});
  if (way.cost > 0) addOpinion(s, x.id, p.family, relationRules.courtGift);   // 비용 든 방법은 상대 호감도 조금 올린다
  note(s, p.name + josa(p.name, '이/가') + ' ' + x.name + '에게 ' + wayNote[step.how]);
}
// by가 건 혼담을 모두 접는다(except 제외). 정혼(다른 가문 인물이고 마음을 다 얻음)이었던 것은 파혼으로 쳐 그 가문 호감을 낮춘다.
export function dropCourts(s, by, except = null) {
  for (const r of s.residents) if (r.court?.by === by.id) r.court = null;
  for (const q of s.people) {
    if (q === except || q.kin?.court?.by !== by.id) continue;
    const engaged = q.kin.court.progress >= rules.court.need;
    q.kin.court = null;
    if (engaged) for (const m of liveFamily(s, q.family)) addOpinion(s, m.id, by.family, relationRules.breakOff);
  }
}
// 행동 wedding(즉시). 후보가 가족(kin-N)이 되어 가문 집으로 걷는다.
export function marry(s, p, id) {
  const r = residentOf(s, id), place = r && marketOf(r), fam = s.families[p.family];
  if (!r || !isSuitor(s, p) || r.sex === p.kin.sex || r.court?.by !== p.id || r.court.progress < rules.court.need
    || p.at !== place || p.plans.length || fam.purse < rules.wedding.cost) {
    return {ok: false, message: '마음을 얻은 후보와 같은 시장에서, 혼례 비용(곡식 ' + rules.wedding.cost + '말)을 갖추어야 합니다.'};
  }
  fam.purse -= rules.wedding.cost;
  const kid = 'kin-' + s.counters.kin++;
  const lifespan = rules.lifespan.min + int(s, 0, rules.lifespan.span);
  const bride = {id: kid, name: r.name, role: '가족', family: p.family, look: r.sex === 'm' ? 'porter' : 'apprentice', abilities: {...r.abilities}, traits: [], growth: defaultGrowth(),
    kin: {born: r.born, sex: r.sex, lifespan, spouse: p.id, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: 'wait'},
    ...freshBody(), ...doorstep(kid, place), at: place, target: null, heading: Math.PI / 4, path: [], status: '명령 대기', plans: []};
  s.people.push(bride);
  p.kin.spouse = kid;
  s.residents = s.residents.filter(x => x !== r);
  forgetHolder(s, r.id);
  spread(s, 'wedding', {actor: p.family, place: towns[r.town].markets[0]});   // 장소 = 신부가 있던 고을 시장
  dropCourts(s, p);   // 혼인했으니 다른 구혼은 접힌다
  note(s, p.name + josa(p.name, '와/과') + ' ' + r.name + josa(r.name, '이/가') + ' 혼례를 올렸다. 곡식 ' + rules.wedding.cost + '말.');
  seatJoin(s, bride);
  assign(s, bride, makePlan('move', [{kind: 'walk', to: fam.home, tag: 'move', interruptible: true, label: '새 집으로 가는 중'}], {done: '{arrival}'}));
  return {ok: true, message: r.name + josa(r.name, '와/과') + ' 혼례를 올렸습니다.'};
}
// 다른 가문 인물 q와의 혼례가 꺼지는 까닭(없으면 null). 선택지와 실행이 같이 쓴다. 순서: 허락·가주·후계·직무·짐·멈출 수 있음.
export function personWeddingBlock(s, p, q) {
  if (officeOf(s, q.id)) return '관직을 내려놓아야 합니다.';   // 관직에 있는 사람은 다른 가문으로 혼인해 갈 수 없다(5-2)
  const head = headOfFamily(s, q.family);
  if (!head || opinionOf(s, head.id, p.family) < relationRules.consent) return '그 집안 가주가 허락하지 않습니다.';
  const heir = heirBlock(s, q);
  if (heir) return heir;
  if (q.job) return '맡은 일을 내려놓아야 합니다.';
  if (cargoCount(s, q) > 0) return '짐을 내려놓아야 합니다.';
  if (!interruptible(q)) return '하던 일을 마쳐야 합니다.';
  return null;
}
// 행동 wedding(인물 상대). 상대가 플레이어 가문으로 들어온다: 가문 이동·친정 기록·호감 상승·소문·새 집으로 걷기.
export function marryPerson(s, p, id) {
  const q = personOf(s, id), fam = s.families[p.family];
  if (!q || q.family === p.family || !isSuitor(s, p) || !isSuitor(s, q) || q.kin.sex === p.kin.sex || q.kin.court?.by !== p.id || q.kin.court.progress < rules.court.need
    || p.at !== q.at || p.plans.length || fam.purse < rules.wedding.cost) {
    return {ok: false, message: '마음을 얻은 상대와 같은 곳에서, 혼례 비용(곡식 ' + rules.wedding.cost + '말)을 갖추어야 합니다.'};
  }
  const why = personWeddingBlock(s, p, q);
  if (why) return {ok: false, message: why};
  fam.purse -= rules.wedding.cost;
  const old = q.family, oldName = s.families[old].name, fromRank = s.families[old].rank;
  dropCourts(s, p, q);                  // 건 혼담을 먼저 접는다(정혼은 파혼). q와의 혼담은 이 혼례로 끝난다.
  dropCourts(s, q);
  for (const plan of q.plans) runUndo(s, q, plan);
  q.plans = [];
  Object.assign(q, {path: [], target: null, status: '명령 대기'});
  if (s.families[old].goal?.person === q.id) s.families[old].goal = null;
  dropApplicant(s, q.id);   // 관직 지원은 가문 단위라 가문이 바뀌면 지운다
  q.family = p.family;
  q.kin.from = old;
  q.kin.court = null;
  q.kin.spouse = p.id;
  p.kin.spouse = q.id;
  p.kin.court = null;
  for (const holder of [s.opinions, s.gifted, s.gifted2]) {
    if (!holder[q.id]) continue;
    delete holder[q.id][p.family];
    if (Object.keys(holder[q.id]).length === 0) delete holder[q.id];
  }
  for (const m of liveFamily(s, old)) addOpinion(s, m.id, p.family, relationRules.marriage);
  for (const m of liveFamily(s, p.family)) if (m !== q) addOpinion(s, m.id, old, relationRules.marriage);
  spread(s, 'wedding', {actor: p.family, place: p.at});
  note(s, p.name + josa(p.name, '와/과') + ' ' + oldName + ' ' + q.name + josa(q.name, '이/가') + ' 혼례를 올렸다. 곡식 ' + rules.wedding.cost + '말.');
  q.kin.seat = 'wait';   // 이전 가문의 자리는 무시하고 새 가문 정원으로 다시 센다
  seatJoin(s, q);
  assign(s, q, makePlan('move', [{kind: 'walk', to: fam.home, tag: 'move', interruptible: true, label: '새 집으로 가는 중'}], {done: '{arrival}'}));
  marriageRise(s, p.family, fromRank);
  return {ok: true, message: q.name + josa(q.name, '와/과') + ' 혼례를 올렸습니다.'};
}
// 행동 breakOff(즉시): p가 건 혼담 하나를 접는다. 정혼이면 그 가문 호감이 내려간다.
export function breakOff(s, p, {resident, person}) {
  const x = targetOf(s, {resident, person}), court = x && courtOf(x);
  if (!x || court?.by !== p.id) return {ok: false, message: '접을 혼담이 없습니다.'};
  const engaged = x.kin && court.progress >= rules.court.need;
  setCourt(x, null);
  if (engaged) {
    for (const m of liveFamily(s, x.family)) addOpinion(s, m.id, p.family, relationRules.breakOff);
    note(s, p.name + josa(p.name, '이/가') + ' ' + s.families[x.family].name + ' ' + x.name + '과의 정혼을 깼다.');
    return {ok: true, message: x.name + '과의 정혼을 깼습니다.'};
  }
  return {ok: true, message: x.name + '과의 혼담을 접었습니다.'};
}

// 타고난 계열: 계열 대표 능력 중 혼자 가장 높은 것의 계열, 동점이면 null(rng 없음).
export function naturalCalling(abilities) {
  const top = Math.max(...callingKeys.map(k => abilities[callings[k].ability]));
  const best = callingKeys.filter(k => abilities[callings[k].ability] === top);
  return best.length === 1 ? best[0] : null;
}
// 이름 뽑기: 같은 가문 살아 있는 사람과 겹치지 않는 이름 중에서 rng 한 번. 겹침이 없으면 목록 전체(기존과 같은 결과).
export function pickName(s, family, sex) {
  const used = new Set(s.people.filter(p => p.family === family).map(p => p.name));
  const free = rules.names[sex].filter(n => !used.has(n));
  return pick(s, free.length ? free : rules.names[sex]);
}

// ---- 자녀 ----------------------------------------------------------------------
export function chanceFor(age) {
  for (const [limit, chance] of rules.fertile.chance) if (age < limit) return chance;
  return 0;
}
export const fertileAge = age => age >= rules.fertile.min && age < rules.fertile.max;
// 단계 conceive: 즉시, rng 한 번. 아내를 찾아 오늘 시도로 적는다.
export function tryConceive(s, p) {
  const mate = spouseOf(s, p), wife = p.kin.sex === 'f' ? p : mate, husband = wife === p ? mate : p;
  if (!wife || !husband || wife.kin.expecting) return;
  wife.kin.triedDay = clock(s).day;
  if (next(s) < chanceFor(ageOf(s, wife))) {
    wife.kin.expecting = true;
    note(s, wife.name + josa(wife.name, '이/가') + ' 아이를 가졌다.');
  } else note(s, wife.name + josa(wife.name, '와/과') + ' ' + husband.name + josa(husband.name, '은/는') + ' 아직 아이 소식이 없다.');
}
// 새 날 출생: expecting인 어머니마다 아이 하나. 뽑는 순서: 성별, 이름, 능력 8, 수명, 특성(25%면 하나 더 뽑는다).
function bear(s, mother) {
  const father = spouseOf(s, mother);
  const sex = int(s, 0, 1) ? 'f' : 'm', name = pickName(s, mother.family, sex), abilities = {};
  for (const key of abilityKeys) {
    const a = ability(mother, key), b = father ? ability(father, key) : a;
    abilities[key] = clamp(Math.round((a + b) / 4) + 1 + int(s, -1, 1));
  }
  const lifespan = rules.lifespan.min + int(s, 0, rules.lifespan.span);
  const traits = int(s, 0, 3) === 0 ? [pick(s, traitKeys)] : [];
  const home = s.families[mother.family].home, id = 'kin-' + s.counters.kin++;
  s.people.push({id, name, role: '자녀', family: mother.family, look: sex === 'm' ? 'porter' : 'apprentice', abilities, traits, growth: defaultGrowth(),
    kin: {born: s.year, sex, lifespan, spouse: null, parents: [father?.name ?? mother.name, mother.name], expecting: false, triedDay: 0, school: false, calling: null, natural: naturalCalling(abilities), court: null, from: null, seat: 'wait'},
    ...freshBody(), ...doorstep(id, home), at: home, target: null, heading: Math.PI / 4, path: [], status: '명령 대기', plans: []});
  mother.kin.expecting = false;
  note(s, mother.name + josa(mother.name, '이/가') + ' ' + name + josa(name, '을/를') + ' 낳았다.');
}

// ---- 읽기 ----------------------------------------------------------------------
// 이 사람이 혼담을 건 상대 하나(후보 먼저, 그다음 다른 가문 인물). 없으면 null.
function courtingOf(s, p) {
  const x = s.residents.find(r => r.court?.by === p.id) ?? s.people.find(q => q.kin?.court?.by === p.id);
  return x ? {name: x.name, family: x.family && s.families[x.family] ? s.families[x.family].name : null, progress: courtOf(x).progress, need: rules.court.need} : null;
}
// 가문 화면용: 살아 있는 가족, 족보, 승계 대기.
export function familyView(s, family) {
  const fam = s.families[family];
  const members = s.people.filter(p => p.family === family && p.kin).map(p => ({
    id: p.id, name: p.name, age: ageOf(s, p), sex: p.kin.sex, adult: ageOf(s, p) >= rules.adult, head: p.head === true,
    abilities: {...p.abilities}, traits: [...(p.traits ?? [])], xp: p.growth?.xp ?? 0, spouse: spouseOf(s, p)?.name ?? null, role: p.role, job: p.job ? {...p.job} : null,
    heir: fam.heir === p.id, expecting: p.kin.expecting, school: p.kin.school, calling: p.kin.calling, natural: p.kin.natural,
    seat: p.kin.seat, courting: courtingOf(s, p), from: p.kin.from ? s.families[p.kin.from].name : null
  }));
  return {members, calling: fam.calling, heir: fam.heir, nextHeir: nextHeir(s, family), lineage: structuredClone(fam.lineage), succession: fam.succession ? structuredClone(fam.succession) : null,
    extinct: fam.extinct, seats: seatsOf(s, family)};
}
// 장소의 혼처 후보(취향은 감춘다). suitor: 구혼 중인 사람 이름.
export function residentsView(s, place) {
  return residentsAt(s, place).map(r => ({id: r.id, name: r.name, age: s.year - r.born, sex: r.sex, progress: r.court?.progress ?? 0,
    courted: r.court !== null, suitor: r.court ? s.people.find(q => q.id === r.court.by)?.name ?? null : null, need: rules.court.need}));
}

// ---- 후계·승계 -------------------------------------------------------------------
const adultsOf = (s, family) => s.people.filter(p => p.family === family && p.kin && !p.head && ageOf(s, p) >= rules.adult);
// 기본 후계 순서: ① 집안에서 난 성인(나이 많은 순) ② 죽은 가주의 배우자 ③ 나머지 성인 가족(나이 많은 순). 같은 나이는 s.people 순서.
// dead는 가주였던 인물(제거되었어도 kin.spouse는 남아 있다). 가주 제외, 살아 있는 성인 가족만 돌려준다(id 목록).
export function defaultHeirOrder(s, family, dead) {
  const adults = adultsOf(s, family), byAge = list => [...list].sort((a, b) => a.kin.born - b.kin.born);
  const born = byAge(adults.filter(p => p.kin.parents.length === 2));
  const spouse = adults.find(p => p.id === dead?.kin?.spouse && !born.includes(p));
  const rest = byAge(adults.filter(p => !born.includes(p) && p !== spouse));
  return [...born, ...(spouse ? [spouse] : []), ...rest].map(p => p.id);
}
// 읽기: 지금 가주가 죽으면 이을 사람의 id(지명 후계가 살아 있는 성인이면 그 사람, 아니면 기본 순서 첫째, 없으면 null).
export function nextHeir(s, family) {
  const fam = s.families[family], named = fam.heir && adultsOf(s, family).find(p => p.id === fam.heir);
  if (named) return named.id;
  return defaultHeirOrder(s, family, s.people.find(p => p.family === family && p.head === true))[0] ?? null;
}
// 새 가주. dead = {role, portrait}(죽은 가주에게서 이어받는 것)
export function promote(s, p, dead) {
  const fam = s.families[p.family];
  p.head = true;
  p.kin.seat = 'in';   // 가주는 늘 조작(뺀 사람이 가주가 되는 경우가 유일한 되돌림)
  p.role = dead.role;
  if (p.job) {
    for (const plan of p.plans) runUndo(s, p, plan);
    p.plans = [];
    releaseCarter(s, p);
    Object.assign(p, {path: [], target: null, status: '명령 대기'});
    delete p.job;
  }
  if (dead.portrait !== undefined) p.portrait = dead.portrait;
  fam.heir = null;
  fam.succession = null;
  note(s, p.name + josa(p.name, '이/가') + ' ' + fam.name + '의 새 가주가 되었다.');
  if (p.kin.calling !== null && p.kin.calling !== fam.calling) {   // 도제를 배우지 않았으면 가업을 잇는다
    fam.calling = p.kin.calling;
    note(s, fam.name + '의 가업이 ' + callings[fam.calling].name + josa(callings[fam.calling].name, '으로/로') + ' 바뀌었다.');
  }
}
// 죽음: 계획 undo → 수레꾼 자리 → 짐 선반 → 제거 → 배우자·구혼·후계 정리 → 족보 → 기록
function die(s, p) {
  for (const plan of p.plans) runUndo(s, p, plan);
  p.plans = [];
  releaseCarter(s, p);
  shelveCargo(s, p);
  s.people.splice(s.people.indexOf(p), 1);
  forgetHolder(s, p.id);
  vacatePerson(s, p.id);   // 관직은 빈자리로(명성 없음), 지원자 명단에서도 지운다
  const fam = s.families[p.family], mate = p.kin.spouse && s.people.find(q => q.id === p.kin.spouse);
  if (mate) mate.kin.spouse = null;
  for (const r of s.residents) if (r.court?.by === p.id) r.court = null;
  for (const q of s.people) if (q.kin?.court?.by === p.id) q.kin.court = null;
  if (fam.heir === p.id) fam.heir = null;
  fam.lineage.push({name: p.name, born: p.kin.born, died: s.year, head: p.head === true});
  if (fam.lineage.length > 16) fam.lineage.splice(0, fam.lineage.length - 16);
  note(s, p.name + josa(p.name, '이/가') + ' ' + (s.year - p.kin.born) + '세로 세상을 떠났다.');
}
// 후계 없는 AI 가문: 먼 친척 남자(30세, 능력 3)가 가문 집에 나타난다. 뽑는 순서: 이름, 수명.
function distantRelative(s, family) {
  const fam = s.families[family], id = 'kin-' + s.counters.kin++;
  const name = pickName(s, family, 'm'), lifespan = rules.lifespan.min + int(s, 0, rules.lifespan.span);
  const p = {id, name, role: '가족', family, look: 'porter', abilities: defaultAbilities(), traits: [], growth: defaultGrowth(),
    kin: {born: s.year - 30, sex: 'm', lifespan, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: 'in'},
    ...freshBody(), ...doorstep(id, fam.home), at: fam.home, target: null, heading: Math.PI / 4, path: [], status: '명령 대기', plans: []};
  s.people.push(p);
  note(s, '먼 친척 ' + name + josa(name, '이/가') + ' ' + fam.name + josa(fam.name, '을/를') + ' 이었다.');
  return p;
}
// 가주를 잃은 가문의 승계. dead = 죽은 가주(제거된 객체).
function succeed(s, family, dead) {
  const fam = s.families[family];
  const named = fam.heir && adultsOf(s, family).find(p => p.id === fam.heir);
  if (named) return promote(s, named, dead);
  const candidates = defaultHeirOrder(s, family, dead);
  if (candidates.length) {
    if (fam.ai) return promote(s, s.people.find(p => p.id === candidates[0]), dead);
    fam.succession = {candidates};
    s.speed = 0;
    note(s, fam.name + josa(fam.name, '이/가') + ' 새 가주를 기다린다.');
    return undefined;
  }
  if (!fam.ai) {
    fam.extinct = s.time;
    note(s, fam.name + '의 대가 끊겼다.');
    return undefined;
  }
  return promote(s, distantRelative(s, family), dead);
}
// 가주를 대기 중인 플레이어 가문이 후계를 정한다(simulation.chooseSuccessor가 부른다).
export function chooseHeir(s, id) {
  const [family] = Object.entries(s.families).find(([, f]) => f.succession?.candidates.includes(id)) ?? [];
  const p = family && s.people.find(q => q.id === id);
  if (!p || p.family !== family) return {ok: false, message: '후계 후보를 고르세요.'};
  promote(s, p, {role: '가주', portrait: activeScenario.people.find(d => d.family === family && d.head)?.portrait});
  s.speed = 1;
  return {ok: true, message: p.name + josa(p.name, '이/가') + ' 새 가주가 되었습니다.'};
}

// 새 날 첫 tick(일급 다음). 순서: 연도 → 예고 → 사망 → (승계) → 출생 → 혼처 후보 → 성장 기록.
export function lifeDay(s) {
  const before = s.year, ypd = s.settings.yearsPerDay;
  s.year += ypd;
  for (const p of s.people) {
    if (!p.kin) continue;
    const was = before - p.kin.born, now = s.year - p.kin.born, life = lifespanOf(p), left = life - ypd;
    if (was < left && left <= now && now < life) note(s, p.name + josa(p.name, '이/가') + ' 기력이 쇠했다.');
  }
  const dying = s.people.filter(p => p.kin && s.year - p.kin.born >= lifespanOf(p));
  for (const p of dying) die(s, p);
  for (const p of dying) if (p.head === true) succeed(s, p.family, p);
  for (const mother of s.people.filter(p => p.kin?.expecting)) bear(s, mother);
  refreshResidents(s);
  for (const p of s.people) {
    if (!p.kin) continue;
    const was = before - p.kin.born, now = s.year - p.kin.born;
    if (was < rules.school && now >= rules.school) note(s, p.name + josa(p.name, '이/가') + ' 서당에 갈 나이가 되었다.');
    if (was < rules.apprentice && now >= rules.apprentice) note(s, p.name + josa(p.name, '이/가') + ' 도제를 배울 나이가 되었다.');
    if (was < rules.adult && now >= rules.adult) {
      note(s, p.name + josa(p.name, '이/가') + ' 어른이 되었다.');
      if (p.kin.seat === 'wait') seatJoin(s, p);
    }
  }
  spendAiXp(s);
}
// AI 가문 가족은 새 날마다 경험치를 다 쓴다. 직무가 건물이면 손재주, 가주면 셈, 그 밖은 힘. 그 능력이 최고면 가장 낮은 능력(키 순서 먼저).
export function aiPick(p) {
  const want = p.job?.place ? 'craft' : p.head === true ? 'trade' : 'vigor';
  if (p.abilities[want] < rules.abilityRange.max) return want;
  const open = abilityKeys.filter(k => p.abilities[k] < rules.abilityRange.max);
  return open.length ? open.reduce((low, k) => (p.abilities[k] < p.abilities[low] ? k : low)) : null;
}
function spendAiXp(s) {
  for (const p of s.people) {
    if (!p.kin || !p.growth || !s.families[p.family]?.ai) continue;
    for (let key = aiPick(p); key && raiseBlock(p, key) === null; key = aiPick(p)) raiseAbility(p, key);
  }
}
