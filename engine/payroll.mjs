// 고용·임금·배정. 사람을 만들고 지우므로 행동의 exec가 여기를 부른다.
import {places, doorstep, distance} from '../world.mjs';
import {labor} from '../data/labor.mjs';
import {law} from '../data/law.mjs';
import {buildingOf, typeOf} from './buildings.mjs';
import {address} from './ledger.mjs';
import {freshBody} from './body.mjs';
import {defaultAbilities, defaultGrowth} from '../data/kin.mjs';
import {carried, carryAddress, cargoCount, josa, note, runUndo} from './steps.mjs';
import {forgetHolder} from './relations.mjs';
import {spread} from './rumors.mjs';

export const isHired = p => p?.wage !== undefined;
// 호위 직무의 서기·따라가기 계획만 있는 인물은 쉬는 것으로 본다(해고 가능).
export const idleDuty = p => p.plans.every(plan => ['guard', 'escort'].includes(plan.action));
const purseOf = (s, p) => s.families[p.family];

// 이 건물에서 직무(as)마다 남은 자리. 운영 건물은 현재 규모 정원, 공사 중이면 목수 정원도 더한다.
export function vacancies(s, place) {
  const b = buildingOf(s, place);
  if (!b) return [];
  const staff = {};
  if (typeOf(s, place)?.operation) Object.assign(staff, typeOf(s, place).levels?.[b.level - 1]?.staff ?? {});
  if (b.works) staff.builder = labor.builderSlots;
  return Object.entries(staff).map(([as, slots]) => ({as, free: slots - s.people.filter(q => q.job?.place === place && q.job.as === as).length}))
    .filter(v => v.free > 0);
}

// 고용: 선불 일급(첫날)은 건물 임금 장부에 넣지 않는다(아직 job이 없다). guard = true면 호위꾼(일급·무예가 다르다, 6단계).
export function hire(s, head, guard = false) {
  const purse = purseOf(s, head), wage = guard ? law.guard.wage : labor.wage;
  if (purse.purse < wage) return {ok: false, message: guard ? '곡식이 모자라 호위꾼을 들일 수 없습니다.' : '곡식이 모자라 일꾼을 들일 수 없습니다.'};
  const n = s.counters.hired++, name = labor.names[n % labor.names.length];
  purse.purse -= wage;
  const abilities = defaultAbilities();
  if (guard) abilities.martial = law.guard.martial;
  s.people.push({id: 'hire-' + n, name, role: guard ? labor.roles.guard : '일꾼', family: head.family, look: labor.looks[n % labor.looks.length],
    ...freshBody(), ...doorstep('hire-' + n, labor.hireAt), at: labor.hireAt, target: null, heading: Math.PI / 4, path: [], status: '명령 대기', plans: [],
    wage, owed: 0, abilities, traits: [], growth: defaultGrowth()});
  note(s, places[labor.hireAt].name + '에서 ' + (guard ? '호위꾼 ' : '일꾼 ') + name + josa(name, '을/를') + ' 들였다. 일급 곡식 ' + wage + '말.');
  return {ok: true, message: name + josa(name, '을/를') + ' 들였습니다.'};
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
  const job = as === 'escort' ? {as, person: target.person} : {place: target.place, as};
  Object.assign(p, {path: [], target: null, status: '명령 대기', job, role: labor.roles[as]});
  if (as === 'escort') {
    const who = s.people.find(q => q.id === target.person);
    note(s, p.name + ' · ' + (who?.name ?? '') + '의 ' + labor.roles[as] + '로 배정되었다.');
    return {ok: true, message: p.name + ' · ' + (who?.name ?? '') + ' ' + labor.roles[as] + ' 배정'};
  }
  note(s, p.name + ' · ' + places[target.place].name + '의 ' + labor.roles[as] + '로 배정되었다.');
  return {ok: true, message: p.name + ' · ' + places[target.place].name + ' ' + labor.roles[as] + ' 배정'};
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
    if (purse.purse >= due) {
      purse.purse -= due;
      if (p.owed) note(s, p.name + '에게 밀린 품삯까지 곡식 ' + due + '말을 치렀다.');
      p.owed = 0;
      const mandate = p.job && s.mandates[p.job.place];
      if (mandate) mandate.wages += due;
      if (p.job?.route) s.routes[p.job.route].wages += due;
    } else {
      p.owed += p.wage;
      note(s, p.name + '의 일급을 주지 못해 품삯이 곡식 ' + p.owed + '말 밀렸다.');
    }
  }
  for (const p of s.people.filter(q => isHired(q) && q.owed >= q.wage * 3)) leaveUnpaid(s, p);
}
