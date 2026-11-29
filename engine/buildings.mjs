// 장소마다 서 있는 건물의 상태: s.buildings[장소 id] = {type, level, invested, works}.
// 업종의 자리는 여기 하나다. places는 땅·좌표와 시작 유형(initialType)만 가진다.
import {places} from '../world.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {josa, note} from './steps.mjs';

const isCount = n => Number.isSafeInteger(n) && n >= 0;
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const sameKeys = (o, keys) => isObject(o) && Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o, k));

export function freshBuildings() {
  return Object.fromEntries(Object.keys(places).map(id => [id, {type: places[id].initialType, level: 1, invested: 0, works: null}]));
}
export const buildingOf = (s, id) => s.buildings?.[id];
export const typeOf = (s, id) => {
  const b = s.buildings && Object.hasOwn(s.buildings, id) ? s.buildings[id] : null;
  return b ? buildingTypes[b.type] : undefined;
};
const levelCount = type => buildingTypes[type].levels?.length ?? 1;

// 공사 계획: 신축(지금 빈터 -> build가 있는 유형, 규모 1) 또는 증축(같은 유형, 규모 + 1).
function validWorks(b, works) {
  if (!sameKeys(works, ['to', 'left', 'total']) || !sameKeys(works.to, ['type', 'level'])) return false;
  const {to, left, total} = works;
  if (!Number.isFinite(left) || !Number.isFinite(total) || !(left > 0 && left <= total)) return false;
  if (typeof to.type !== 'string' || !Object.hasOwn(buildingTypes, to.type)) return false;
  if (b.type === 'lot') return to.type !== 'lot' && Boolean(buildingTypes[to.type].build) && to.level === 1;
  return to.type === b.type && Number.isSafeInteger(to.level) && to.level === b.level + 1 && to.level <= levelCount(b.type);
}
function validBuilding(b) {
  if (!sameKeys(b, ['type', 'level', 'invested', 'works'])) return false;
  if (typeof b.type !== 'string' || !Object.hasOwn(buildingTypes, b.type)) return false;
  if (!Number.isSafeInteger(b.level) || b.level < 1 || b.level > levelCount(b.type) || !isCount(b.invested)) return false;
  return b.works === null || validWorks(b, b.works);
}
export function validBuildings(s) {
  const b = s.buildings;
  if (!isObject(b)) return false;
  const ids = Object.keys(places), keys = Object.keys(b);
  return keys.length === ids.length && ids.every(id => Object.hasOwn(b, id) && validBuilding(b[id]));
}

// 운영 유형 건물의 위임 장부(꺼진 상태). freshMandates와 finishWorks가 같은 모양을 쓴다.
export const newMandate = () => ({enabled: false, manualPause: false, budget: 0, sales: 0, spent: 0, income: 0, wages: 0, lastSale: null});

// 공사 시작: works만 설정한다(비용·투자액·기록은 부르는 쪽 몫). labor = 공사 노동초.
export function startWorks(s, place, to, labor) {
  const b = s.buildings[place];
  if (b.works) throw new Error('Works already under way: ' + place);
  b.works = {to: {type: to.type, level: to.level}, left: labor, total: labor};
}
// 공사 완료: 업종·규모 교체, works = null, 운영 유형이 되면 위임 장부 생성, 기록.
export function finishWorks(s, place) {
  const b = s.buildings[place], {to} = b.works, built = to.type !== b.type;
  Object.assign(b, {type: to.type, level: to.level, works: null});
  if (buildingTypes[b.type].operation && !s.mandates[place]) s.mandates[place] = newMandate();
  const name = buildingTypes[b.type].name;
  note(s, built ? places[place].name + '에 ' + name + josa(name, '이/가') + ' 지어졌다.'
    : places[place].name + '의 ' + name + ' 증축을 마쳤다(규모 ' + b.level + ').');
}
