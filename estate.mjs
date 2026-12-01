import {places} from './world.mjs';
import {buildingTypes} from './data/buildings.mjs';
import {typeOf} from './engine/buildings.mjs';

// The world defines which sites have transferable title. This register contains
// the deeds as they stand in this family save, independent of the goods on site.
const dayLength = 360;
export const plotRentPerDay = buildingTypes.lot.rentPerDay;
const hasTitle = place => Object.hasOwn(place,'initialOwner');
const rentOf = (s, id) => typeOf(s,id)?.rentPerDay ?? 0;
const knownFamily = (s, id) => typeof id === 'string' && Object.hasOwn(s.families,id);

export function freshProperties() {
  const titles = {};
  for (const [id,place] of Object.entries(places)) {
    if (hasTitle(place)) titles[id] = {owner:place.initialOwner, acquiredAt:null, rentDays:0, asking:null};
  }
  return titles;
}

function validDeed(s, deed, place, time) {
  if (!deed || !Number.isSafeInteger(deed.rentDays) || deed.rentDays < 0) return false;
  // asking: null 또는 다시 내놓은 매물 값(양의 정수). 값이 있으면 주인이 없는 터다.
  if (deed.asking !== null && !(Number.isSafeInteger(deed.asking) && deed.asking > 0 && deed.owner === null)) return false;
  if (deed.owner !== null && !knownFamily(s, deed.owner)) return false;
  // 다시 내놓은 매물(7-3 건물 매각): 주인 없음 + asking, 판 가문 seller(선택). 취득 시각은 없고 사용료 일수 0.
  if (deed.owner === null && deed.asking !== null) {
    return deed.acquiredAt === null && deed.rentDays === 0 && (deed.seller === undefined || knownFamily(s, deed.seller)) && Object.keys(deed).length === (deed.seller === undefined ? 4 : 5);
  }
  if (deed.seller !== undefined) return false;
  if (deed.acquiredAt === null) return deed.owner === place.initialOwner && deed.rentDays === 0;
  return deed.owner !== null && Number.isFinite(deed.acquiredAt)
    && deed.acquiredAt >= 0 && deed.acquiredAt <= time
    // 업종이 바뀌어도 지난 사용료 일수는 인정한다.
    && deed.rentDays <= Math.floor((time - deed.acquiredAt) / dayLength);
}

export function validProperties(s) {
  const titles = s.properties;
  if (!titles || typeof titles !== 'object' || Array.isArray(titles)) return false;
  for (const [id,place] of Object.entries(places)) {
    if (hasTitle(place) && !validDeed(s,titles[id],place,s.time)) return false;
  }
  return Object.keys(titles).every(id => Object.hasOwn(places,id) && hasTitle(places[id]));
}

export function propertyView(s, placeId) {
  if (!Object.hasOwn(places,placeId)) return null;
  const place = places[placeId];
  if (!hasTitle(place)) {
    return {placeId,kind:'public',owner:null,ownerLabel:'공용 장터',acquiredAt:null,rentPerDay:0,nextRentAt:null};
  }
  const title = s.properties[placeId];
  return {
    placeId,
    kind:title.owner ? 'family' : 'unowned',
    owner:title.owner,
    ownerLabel:title.owner ? s.families[title.owner].name : '매각 전',
    acquiredAt:title.acquiredAt,
    rentPerDay:rentOf(s,placeId),
    nextRentAt:rentOf(s,placeId) && title.acquiredAt !== null ? title.acquiredAt + (title.rentDays + 1) * dayLength : null
  };
}

export function settlePlotRent(s, note) {
  for (const id in s.properties) {
    const deed = s.properties[id],place = places[id],rent = rentOf(s,id);
    if (!rent || deed.acquiredAt === null) continue;
    const days = Math.floor((s.time - deed.acquiredAt) / dayLength);
    if (days <= deed.rentDays) continue;
    const payment = (days - deed.rentDays) * rent;
    deed.rentDays = days;
    s.families[deed.owner].purse += payment;
    note(s, s.families[deed.owner].name+'의 '+place.name+'에 짐을 부린 객주가 사용료 '+payment+'말을 치렀다.');
  }
}
