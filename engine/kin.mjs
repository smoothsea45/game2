// 인물·세대: 나이, 능력 효과, 혼처 후보·혼례, 자녀·출생, 새 날의 생애(lifeDay). 사망·승계는 3-3.
// 능력 값 3은 기준이라 곱셈·덧셈을 하지 않는다(부동소수 결과까지 기존과 같게).
import {abilityKeys, kin as rules} from '../data/kin.mjs';
import {towns} from '../data/towns.mjs';
import {doorstep} from '../world.mjs';
import {assign, clock, josa, makePlan, note} from './steps.mjs';
import {int, next, pick} from './random.mjs';

export const ageOf = (s, p) => s.year - p.kin.born;
export const ability = (p, key) => p?.abilities?.[key] ?? 3;

// 제작 work 초: 손재주 a → × (1 − 0.08(a−3))
export function craftSeconds(p, seconds) {
  const a = ability(p, 'craft');
  return a === 3 ? seconds : seconds * (1 - 0.08 * (a - 3));
}
// 판매 합계: 셈 a → + floor(합계 × 0.05(a−3)), 0 아래로 내려가지 않는다.
export function tradeTotal(p, total) {
  const a = ability(p, 'trade');
  return a === 3 ? total : Math.max(0, total + Math.floor(total * 0.05 * (a - 3)));
}
// 걷는 속도: 기력 a → × (1 + 0.05(a−3))
export function walkPace(p, pace) {
  const a = ability(p, 'vigor');
  return a === 3 ? pace : pace * (1 + 0.05 * (a - 3));
}
// 수명 보정(출생은 3-2): 기력 a → + 2(a−3)년
export function lifespanFor(base, vigor) { return vigor === 3 ? base : base + 2 * (vigor - 3); }
// 구혼 얻는 마음(구혼은 3-2): 말솜씨 a → + 5(a−3)
export function courtGain(base, charm) { return charm === 3 ? base : base + 5 * (charm - 3); }

// ---- 혼처 후보 ------------------------------------------------------------------
const clamp = n => Math.min(rules.abilityRange.max, Math.max(rules.abilityRange.min, n));
const isAdult = (s, p) => Boolean(p.kin) && ageOf(s, p) >= rules.adult;
export const isSuitor = (s, p) => isAdult(s, p) && p.kin.spouse === null;
export const spouseOf = (s, p) => (p.kin?.spouse ? s.people.find(q => q.id === p.kin.spouse) ?? null : null);
// 후보가 사는 고을의 시장 장소(= 구혼하는 곳)
export const marketOf = r => towns[r.town].markets[0];
export const residentsAt = (s, place) => s.residents.filter(r => marketOf(r) === place);
// 후보 하나: 이름·나이·능력(3 ± 1 → 2~4)·취향을 rng로 뽑는다. 뽑는 순서: 이름, 나이, 능력 4, 취향.
function newResident(s, town, sex) {
  const id = 'res-' + s.counters.residents++, [lo, hi] = rules.residents.age;
  const name = pick(s, rules.names[sex]), born = s.year - int(s, lo, hi);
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
  s.residents = s.residents.filter(r => r.court !== null || s.year - r.born < rules.residents.leaveAt);
  fillResidents(s);
}

// ---- 구혼과 혼례 -----------------------------------------------------------------
export const residentOf = (s, id) => s.residents.find(r => r.id === id) ?? null;
export function courtPoints(p, r, how) {
  let gain = courtGain(rules.court[how].gain, ability(p, 'charm'));
  if (r.taste === how) gain *= rules.court.taste;
  if (r.court?.last === how) gain = Math.floor(gain * rules.court.repeat);
  return Math.max(1, gain);
}
// 단계 courtGain: 즉시, rng 없음. 같은 후보를 두 사람이 동시에 시작했으면 나중 사람은 헛걸음.
export function applyCourt(s, p, {resident, how}) {
  const r = residentOf(s, resident);
  if (!r || !isSuitor(s, p) || r.sex === p.kin.sex || (r.court && r.court.by !== p.id)) return;
  const gain = courtPoints(p, r, how);
  r.court = {by: p.id, progress: (r.court?.progress ?? 0) + gain, last: how};
  note(s, p.name + josa(p.name, '이/가') + ' ' + r.name + '에게 ' + (how === 'talk' ? '덕담을 건넸다.' : '선물을 건넸다.'));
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
  const lifespan = lifespanFor(rules.lifespan.min + int(s, 0, rules.lifespan.span), r.abilities.vigor);
  const bride = {id: kid, name: r.name, role: '가족', family: p.family, look: r.sex === 'm' ? 'porter' : 'apprentice', abilities: {...r.abilities},
    kin: {born: r.born, sex: r.sex, lifespan, spouse: p.id, parents: [], expecting: false, triedDay: 0, school: false, trade: null},
    ...doorstep(kid, place), at: place, target: null, heading: Math.PI / 4, path: [], status: '명령 대기', plans: []};
  s.people.push(bride);
  p.kin.spouse = kid;
  s.residents = s.residents.filter(x => x !== r);
  for (const x of s.residents) if (x.court?.by === p.id) x.court = null;   // 혼인했으니 다른 구혼은 접힌다
  note(s, p.name + josa(p.name, '와/과') + ' ' + r.name + josa(r.name, '이/가') + ' 혼례를 올렸다. 곡식 ' + rules.wedding.cost + '말.');
  assign(s, bride, makePlan('move', [{kind: 'walk', to: fam.home, tag: 'move', interruptible: true, label: '새 집으로 가는 중'}], {done: '{arrival}'}));
  return {ok: true, message: r.name + josa(r.name, '와/과') + ' 혼례를 올렸습니다.'};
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
// 새 날 출생: expecting인 어머니마다 아이 하나. 뽑는 순서: 성별, 이름, 능력 4, 수명.
function bear(s, mother) {
  const father = spouseOf(s, mother);
  const sex = int(s, 0, 1) ? 'f' : 'm', name = pick(s, rules.names[sex]), abilities = {};
  for (const key of abilityKeys) {
    const a = ability(mother, key), b = father ? ability(father, key) : a;
    abilities[key] = clamp(Math.round((a + b) / 2) + int(s, -1, 1));
  }
  const lifespan = lifespanFor(rules.lifespan.min + int(s, 0, rules.lifespan.span), abilities.vigor);
  const home = s.families[mother.family].home, id = 'kin-' + s.counters.kin++;
  s.people.push({id, name, role: '자녀', family: mother.family, look: sex === 'm' ? 'porter' : 'apprentice', abilities,
    kin: {born: s.year, sex, lifespan, spouse: null, parents: [father?.name ?? mother.name, mother.name], expecting: false, triedDay: 0, school: false, trade: null},
    ...doorstep(id, home), at: home, target: null, heading: Math.PI / 4, path: [], status: '명령 대기', plans: []});
  mother.kin.expecting = false;
  note(s, mother.name + josa(mother.name, '이/가') + ' ' + name + josa(name, '을/를') + ' 낳았다.');
}

// ---- 읽기 ----------------------------------------------------------------------
// 가문 화면용: 살아 있는 가족, 족보, 승계 대기.
export function familyView(s, family) {
  const fam = s.families[family];
  const members = s.people.filter(p => p.family === family && p.kin).map(p => ({
    id: p.id, name: p.name, age: ageOf(s, p), sex: p.kin.sex, adult: ageOf(s, p) >= rules.adult, head: p.head === true,
    abilities: {...p.abilities}, spouse: spouseOf(s, p)?.name ?? null, role: p.role, job: p.job ? {...p.job} : null,
    heir: fam.heir === p.id, expecting: p.kin.expecting, school: p.kin.school, trade: p.kin.trade
  }));
  return {members, heir: fam.heir, lineage: structuredClone(fam.lineage), succession: fam.succession ? structuredClone(fam.succession) : null,
    extinct: fam.extinct};
}
// 장소의 혼처 후보(취향은 감춘다). suitor: 구혼 중인 사람 이름.
export function residentsView(s, place) {
  return residentsAt(s, place).map(r => ({id: r.id, name: r.name, age: s.year - r.born, sex: r.sex, progress: r.court?.progress ?? 0,
    courted: r.court !== null, suitor: r.court ? s.people.find(q => q.id === r.court.by)?.name ?? null : null, need: rules.court.need}));
}

// 새 날 첫 tick(일급 다음). 순서: 연도 → [사망] → [출생] → [혼처 후보] → 성장 기록.
export function lifeDay(s) {
  const before = s.year;
  s.year += s.settings.yearsPerDay;
  // 3-3: 사망
  for (const mother of s.people.filter(p => p.kin?.expecting)) bear(s, mother);
  refreshResidents(s);
  for (const p of s.people) {
    if (!p.kin) continue;
    const was = before - p.kin.born, now = s.year - p.kin.born;
    if (was < rules.school && now >= rules.school) note(s, p.name + josa(p.name, '이/가') + ' 서당에 갈 나이가 되었다.');
    if (was < rules.apprentice && now >= rules.apprentice) note(s, p.name + josa(p.name, '이/가') + ' 도제를 배울 나이가 되었다.');
    if (was < rules.adult && now >= rules.adult) note(s, p.name + josa(p.name, '이/가') + ' 어른이 되었다.');
  }
}
