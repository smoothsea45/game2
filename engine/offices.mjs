// 관직(5단계). 5-1: 빈자리 상태 만들기와 불러오기 검사만. 지원·낙점·권한은 5-2.
import {offices, appoint} from '../data/offices.mjs';
import {markets} from '../data/markets.mjs';
import {neighborOf} from './relations.mjs';
import {clock} from './steps.mjs';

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
  const holders = new Set();
  return ids.every(id => {
    const r = o[id], def = offices[id];
    if (!exact(r, OFFICE_KEYS) || !validLast(r.last) || !(r.used === null || (isInt(r.used) && r.used >= 1))) return false;
    if (r.holder !== null && r.outsider !== null) return false;
    if (r.holder !== null || r.outsider !== null) {   // 재직
      if (r.holder !== null) {
        if (!str(r.holder) || !alive(r.holder) || holders.has(r.holder)) return false;
        holders.add(r.holder);
      } else if (!str(r.outsider)) return false;
      return isInt(r.since) && isInt(r.until) && r.since <= s.time && s.time < r.until && r.next === null && Array.isArray(r.applicants) && r.applicants.length === 0;
    }
    // 빈자리
    if (r.since !== null || r.until !== null || !isInt(r.next) || !(r.next > s.time - 1) || !Array.isArray(r.applicants)) return false;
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
// tick 6-c. 5-1 임시: 낙점 시각이 지나면 다음 12:00으로 미루기만 한다(저장 검사 `next > time − 1`을 지키려고). 5-2가 지원·낙점으로 바꾼다.
export function officeTick(s) {
  for (const r of Object.values(s.offices)) {
    if (r.holder === null && r.outsider === null && s.time >= r.next) r.next = nextAppointment(s.time);
  }
}
