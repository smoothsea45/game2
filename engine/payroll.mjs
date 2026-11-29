// 고용·임금·배정. 사람을 만들고 지우므로 행동의 exec가 여기를 부른다.
import {places, doorstep} from '../world.mjs';
import {labor} from '../data/labor.mjs';
import {buildingOf, typeOf} from './buildings.mjs';
import {cargoCount, josa, note, runUndo} from './steps.mjs';

export const isHired = p => p?.wage !== undefined;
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

// 고용: 선불 일급(첫날)은 건물 임금 장부에 넣지 않는다(아직 job이 없다).
export function hire(s, head) {
  const purse = purseOf(s, head);
  if (purse.purse < labor.wage) return {ok: false, message: '곡식이 모자라 일꾼을 들일 수 없습니다.'};
  const n = s.counters.hired++, name = labor.names[n % labor.names.length];
  purse.purse -= labor.wage;
  s.people.push({id: 'hire-' + n, name, role: '일꾼', family: head.family, look: labor.looks[n % labor.looks.length],
    ...doorstep('hire-' + n, labor.hireAt), at: labor.hireAt, target: null, heading: Math.PI / 4, path: [], status: '명령 대기', plans: [],
    wage: labor.wage, owed: 0});
  note(s, places[labor.hireAt].name + '에서 일꾼 ' + name + josa(name, '을/를') + ' 들였다. 일급 곡식 ' + labor.wage + '말.');
  return {ok: true, message: name + josa(name, '을/를') + ' 들였습니다.'};
}

// 배정: 하던 계획을 취소하고 일자리를 바꾼다.
// 수레꾼이었으면 그 노선의 운전자 자리를 비운다.
export function releaseCarter(s, p) {
  if (p.job?.route && s.routes[p.job.route]?.driver === p.id) s.routes[p.job.route].driver = null;
}
export function assignJob(s, p, {place, as}) {
  releaseCarter(s, p);
  for (const plan of p.plans) runUndo(s, p, plan);
  p.plans = [];
  Object.assign(p, {path: [], target: null, status: '명령 대기', job: {place, as}, role: labor.roles[as]});
  note(s, p.name + ' · ' + places[place].name + '의 ' + labor.roles[as] + '로 배정되었다.');
  return {ok: true, message: p.name + ' · ' + places[place].name + ' ' + labor.roles[as] + ' 배정'};
}

// 해고: 밀린 품삯을 치르고 명단에서 뺀다.
export function dismiss(s, p) {
  const purse = purseOf(s, p);
  if (!isHired(p) || p.plans.length || cargoCount(s, p) || purse.purse < p.owed) {
    return {ok: false, message: '일을 마치고 짐이 없으며, 밀린 품삯을 치를 곡식이 있어야 합니다.'};
  }
  purse.purse -= p.owed;
  releaseCarter(s, p);
  s.people.splice(s.people.indexOf(p), 1);
  note(s, p.name + josa(p.name, '을/를') + ' 내보냈다.' + (p.owed ? ' 밀린 품삯 곡식 ' + p.owed + '말을 치렀다.' : ''));
  return {ok: true, message: p.name + josa(p.name, '을/를') + ' 내보냈습니다.'};
}

// 새 날 일급: 고용 인물 순서대로. 모자라면 밀리고 그날 지급은 없다.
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
}
