// 고용·임금·배정. 사람을 만들고 지우므로 행동의 exec가 여기를 부른다.
import {coreMoney} from '../data/core-economy.mjs';
import {places, doorstep, distance} from '../world.mjs';
import {labor} from '../data/labor.mjs';
import {law} from '../data/law.mjs';
import {buildingOf, typeOf} from './buildings.mjs';
import {address} from './ledger.mjs';
import {freshBody, sick} from './body.mjs';
import {defaultAbilities, defaultGrowth} from '../data/kin.mjs';
import {carried, carryAddress, cargoCount, josa, note, runUndo} from './steps.mjs';
import {forgetHolder} from './relations.mjs';
import {spread} from './rumors.mjs';
import {isCore} from './mode.mjs';
import {candidatesOf, takenToday, tickHiring} from './hiring.mjs';

export const isHired = p => p?.wage !== undefined;
// 호위 직무의 서기·따라가기 계획만 있는 인물은 쉬는 것으로 본다(해고 가능).
export const idleDuty = p => p.plans.every(plan => ['guard', 'escort'].includes(plan.action));
const purseOf = (s, p) => s.families[p.family];

// 이 건물에서 직무(as)마다 남은 자리. 운영 건물은 현재 규모 정원, 공사 중이면 목수 정원도 더한다.
// 호위패(guardHouse, 운영 없음)는 직원을 job.house로 센다: 다른 건물을 지키러 나갔거나 빌려 간 사람도 그 호위패 정원이다.
export const isHouse = (s, place) => buildingOf(s, place)?.type === 'guardHouse';
export function vacancies(s, place) {
  const b = buildingOf(s, place);
  if (!b) return [];
  const staff = {};
  if (typeOf(s, place)?.operation || isHouse(s, place)) Object.assign(staff, typeOf(s, place).levels?.[b.level - 1]?.staff ?? {});
  if (b.works) staff.builder = labor.builderSlots;
  const count = (as, q) => (isHouse(s, place) && as === 'guard' ? q.job?.house === place : q.job?.place === place && q.job.as === as);
  // 핵심 모드(C-1): 일에 나선 가주는 자리를 차지하지 않는다(도제·짐꾼과 함께 일한다).
  const seat = q => !(isCore(s) && q.head === true);
  return Object.entries(staff).map(([as, slots]) => ({as, free: slots - s.people.filter(q => count(as, q) && seat(q)).length}))
    .filter(v => v.free > 0);
}

// 고용: 선불 일급(첫날)은 건물 임금 장부에 넣지 않는다(아직 job이 없다). guard = true면 호위꾼(일급·무예가 다르다, 6단계).
// house(호위패 장소 id)가 있으면 그 호위패에서 호위꾼을 들인다(7-1): 무예 law.guardHouse.martial, 그 자리에서 대기하는 직무 {place:house, as:'guard', house}.
// 일꾼 일급: core(E-1)는 푼(data/core-economy.mjs), full은 말.
export const hireWage = s => (isCore(s) ? coreMoney.wage : labor.wage);
export function hire(s, head, guard = false, house = null) {
  const purse = purseOf(s, head), wage = guard ? law.guard.wage : hireWage(s), where = house ?? labor.hireAt;
  if (purse.purse < wage) return {ok: false, message: guard ? '곡식이 모자라 호위꾼을 들일 수 없습니다.' : '곡식이 모자라 일꾼을 들일 수 없습니다.'};
  if (house !== null && !vacancies(s, house).some(v => v.as === 'guard')) return {ok: false, message: '호위패 정원이 찼습니다.'};
  const n = s.counters.hired++, name = labor.names[n % labor.names.length];
  purse.purse -= wage;
  const abilities = defaultAbilities();
  if (guard) abilities.martial = house !== null ? law.guardHouse.martial : law.guard.martial;
  s.people.push({id: 'hire-' + n, name, role: guard ? labor.roles.guard : '일꾼', family: head.family, look: labor.looks[n % labor.looks.length],
    ...freshBody(), ...doorstep('hire-' + n, where), at: where, target: null, heading: Math.PI / 4, path: [], status: '명령 대기', plans: [],
    ...(house !== null ? {job: {place: house, as: 'guard', house}} : {}),
    wage, owed: 0, abilities, traits: [], growth: isCore(s) ? {...defaultGrowth(), level: 0} : defaultGrowth()});
  note(s, places[where].name + '에서 ' + (guard ? '호위꾼 ' : '일꾼 ') + name + josa(name, '을/를') + ' 들였다. 일급 곡식 ' + wage + '말.');
  return {ok: true, message: name + josa(name, '을/를') + ' 들였습니다.'};
}

// core 후보 고용(E-3): 오늘의 후보 i를 그대로 사람으로 들인다(능력·특성·일당). 뽑힌 번호는 s.hiring.taken에 적는다.
export function hireCandidate(s, head, i) {
  tickHiring(s);
  const cand = candidatesOf(s).find(c => c.i === i);
  if (!cand || takenToday(s).includes(i)) return {ok: false, message: '오늘 고를 수 있는 후보가 아닙니다.'};
  const purse = purseOf(s, head), where = labor.hireAt;
  if (purse.purse < cand.wage) return {ok: false, message: '곡식이 모자라 ' + cand.name + josa(cand.name, '을/를') + ' 들일 수 없습니다.'};
  const n = s.counters.hired++, id = 'hire-' + n;
  purse.purse -= cand.wage;
  s.people.push({id, name: cand.name, role: '일꾼', family: head.family, look: cand.look,
    ...freshBody(), ...doorstep(id, where), at: where, target: null, heading: Math.PI / 4, path: [], status: '명령 대기', plans: [],
    wage: cand.wage, owed: 0, abilities: cand.abilities, traits: [...cand.traits], growth: {...defaultGrowth(), level: 0}});
  s.hiring.taken.push(i);
  note(s, places[where].name + '에서 일꾼 ' + cand.name + josa(cand.name, '을/를') + ' 들였다. 일급 곡식 ' + cand.wage + '말.');
  return {ok: true, message: cand.name + josa(cand.name, '을/를') + ' 들였습니다.'};
}

// 배정: 하던 계획을 취소하고 일자리를 바꾼다.
// 수레꾼이었으면 그 노선의 운전자 자리를 비운다.
export function releaseCarter(s, p) {
  if (p.job?.route && s.routes[p.job.route]?.driver === p.id) s.routes[p.job.route].driver = null;
}
// 직무 배정. 건물 직무는 {place, as}, 호위 수행은 {person, as:'escort'}(건물이 없다).
export function assignJob(s, p, target) {
  const {as} = target;
  releaseCarter(s, p);
  for (const plan of p.plans) runUndo(s, p, plan);
  p.plans = [];
  // 호위패 직원(house)은 어디에 배치돼도 house를 유지하고(빌려 간 표시 lent는 풀린다), 호위패 자리에 배정하면 그 호위패가 새 house다.
  const house = as === 'escort' || as === 'guard' ? (as === 'guard' && isHouse(s, target.place) ? target.place : p.job?.house) : undefined;
  const job = as === 'escort' ? {as, person: target.person} : {place: target.place, as};
  if (house !== undefined) job.house = house;
  Object.assign(p, {path: [], target: null, status: '명령 대기', job, ...(p.head === true ? {} : {role: labor.roles[as]})});   // 가주(핵심 모드)는 직함을 바꾸지 않는다
  if (as === 'escort') {
    const who = s.people.find(q => q.id === target.person);
    note(s, p.name + ' · ' + (who?.name ?? '') + '의 ' + labor.roles[as] + '로 배정되었다.');
    return {ok: true, message: p.name + ' · ' + (who?.name ?? '') + ' ' + labor.roles[as] + ' 배정'};
  }
  note(s, p.name + ' · ' + places[target.place].name + '의 ' + labor.roles[as] + '로 배정되었다.');
  return {ok: true, message: p.name + ' · ' + places[target.place].name + ' ' + labor.roles[as] + ' 배정'};
}

// 가주가 일자리에서 물러난다(핵심 모드). 직무 칸을 지우고 하던 계획을 취소한다.
export function releaseJob(s, p) {
  const where = places[p.job.place].name, as = labor.roles[p.job.as];
  for (const plan of p.plans) runUndo(s, p, plan);
  p.plans = [];
  delete p.job;
  Object.assign(p, {path: [], target: null, status: '명령 대기'});
  note(s, p.name + ' · ' + where + ' ' + as + ' 일에서 물러났다.');
  return {ok: true, message: p.name + ' · ' + where + ' ' + as + ' 일에서 물러남'};
}

// 해고: 밀린 품삯을 치르고 명단에서 뺀다.
export function dismiss(s, p) {
  const purse = purseOf(s, p);
  if (!isHired(p) || !idleDuty(p) || cargoCount(s, p) || purse.purse < p.owed) {
    return {ok: false, message: '일을 마치고 짐이 없으며, 밀린 품삯을 치를 곡식이 있어야 합니다.'};
  }
  purse.purse -= p.owed;
  p.plans = [];
  releaseCarter(s, p);
  s.people.splice(s.people.indexOf(p), 1);
  forgetHolder(s, p.id);
  note(s, p.name + josa(p.name, '을/를') + ' 내보냈다.' + (p.owed ? ' 밀린 품삯 곡식 ' + p.owed + '말을 치렀다.' : ''));
  return {ok: true, message: p.name + josa(p.name, '을/를') + ' 내보냈습니다.'};
}

// 이탈한 인물의 짐을 둘 곳: 선반이 있는 장소 중 인물 위치(길 위면 가장 가까운 문)에 가장 가까운 곳.
// 서 있던 장소가 선반이 있으면 그곳, 아니면 그 가문 소유 장소 중 가장 가까운 곳(없으면 아무 선반 장소).
function shelfPlaceNear(s, p) {
  const shelved = id => Boolean(typeOf(s, id)?.storage.includes('shelf'));
  if (p.at && shelved(p.at)) return p.at;
  const nearest = ids => ids.filter(shelved).reduce((best, id) => (best === null || distance(p, places[id]) < distance(p, places[best]) ? id : best), null);
  const all = Object.keys(places);
  return nearest(all.filter(id => s.properties[id]?.owner === p.family)) ?? nearest(all);
}
// 떠나는 인물(체불 이탈·사망)이 든 짐을 가까운 선반으로 옮긴다.
export function shelveCargo(s, p) {
  const place = shelfPlaceNear(s, p);
  for (const item of Object.keys(carried(s, p))) {
    s.ledger.move(carryAddress(p, item), address(p.family, place, 'shelf', item), s.ledger.get(carryAddress(p, item)));
  }
}
// 장기 체불 이탈: 밀린 품삯이 일급 3일치 이상이면 하던 계획을 취소하고 떠난다(밀린 품삯은 없어진다). 짐은 가까운 선반으로.
function leaveUnpaid(s, p) {
  for (const plan of p.plans) runUndo(s, p, plan);
  p.plans = [];
  releaseCarter(s, p);
  shelveCargo(s, p);
  s.people.splice(s.people.indexOf(p), 1);
  forgetHolder(s, p.id);
  // 소문 장소: 건물 직무는 그 건물, 수레꾼은 노선 출발 장소, 그 밖은 서 있던(가던) 곳. 못 구하면 소문 없음.
  const place = p.job?.route ? s.routes[p.job.route]?.from : p.job?.place ?? p.at ?? p.target;
  if (place && places[place]) spread(s, 'wageFlight', {actor: p.family, place});
  note(s, p.name + josa(p.name, '이/가') + ' 품삯을 받지 못해 곡식 ' + p.owed + '말을 포기하고 떠났다.');
}

// 새 날 일급: 고용 인물 순서대로. 모자라면 밀리고 그날 지급은 없다. 마지막에 장기 체불 인물이 떠난다.
export function payDay(s) {
  for (const p of s.people) {
    if (!isHired(p)) continue;
    const purse = purseOf(s, p), due = p.owed + p.wage;
    // core(E-8): 가산이 모자라면 그 사람이 일하는 건물의 위임 운영비에서 모자란 몫을 먼저 옮겨 치른다.
    const fund = isCore(s) && p.job && !p.job.lent ? s.mandates[p.job.place] : null;
    if (fund && purse.purse < due && purse.purse + fund.budget >= due) { const take = due - purse.purse; fund.budget -= take; purse.purse += take; }
    if (purse.purse >= due) {
      purse.purse -= due;
      if (p.owed) note(s, p.name + '에게 밀린 품삯까지 곡식 ' + due + '말을 치렀다.');
      p.owed = 0;
      const mandate = p.job && !p.job.lent && s.mandates[p.job.place];
      if (mandate) mandate.wages += due;
      if (p.job?.route) s.routes[p.job.route].wages += due;
    } else {
      p.owed += p.wage;
      note(s, p.name + '의 일급을 주지 못해 품삯이 곡식 ' + p.owed + '말 밀렸다.');
    }
  }
  for (const p of s.people.filter(q => isHired(q) && q.owed >= q.wage * 3)) leaveUnpaid(s, p);
}

// ---- 호위패 대여(7-1) ----------------------------------------------------------
// 호위패에서 대기 중인 직원: house 자리에 서 있고(job.place === house), 빌려 가지 않았으며, 앓지도 형 집행 중도 아니다.
export const waitingGuard = (s, house) => s.people.find(q => q.job?.as === 'guard' && q.job.house === house && q.job.place === house && !q.job.lent
  && !sick(q) && !q.sentence) ?? null;
// 빌리는 값(일급 × fee). 빌리는 가문 지갑에서 호위패 주인 지갑으로 간다.
export const lendFee = () => law.guard.wage * law.guardHouse.fee;
// 호위패 직원 하나를 가문 family의 건물 place 호위로 빌려 준다. 호출하는 쪽이 조건(지갑·대기 직원)을 본다.
export function lendGuard(s, guard, place, family) {
  const owner = s.families[guard.family], renter = s.families[family], fee = lendFee();
  renter.purse -= fee;
  owner.purse += fee;
  for (const plan of guard.plans) runUndo(s, guard, plan);
  guard.plans = [];
  const house = guard.job.house;
  Object.assign(guard, {path: [], target: null, status: '명령 대기', job: {place, as: 'guard', house, lent: {family, until: Math.floor(s.time) + law.guardHouse.lendSeconds}}});
  note(s, renter.name + josa(renter.name, '이/가') + ' ' + places[house].name + '의 ' + guard.name + josa(guard.name, '을/를') + ' ' + places[place].name + ' 호위로 빌렸다. 곡식 ' + fee + '말.');
}
// 빌린 기간이 끝난 직원은 호위패로 돌아간다.
export function recallGuard(s, guard) {
  const house = guard.job.house;
  for (const plan of guard.plans) runUndo(s, guard, plan);
  guard.plans = [];
  Object.assign(guard, {path: [], target: null, status: '명령 대기', job: {place: house, as: 'guard', house}});
  note(s, guard.name + josa(guard.name, '이/가') + ' 빌린 기간이 끝나 ' + places[house].name + '로 돌아갔다.');
}
