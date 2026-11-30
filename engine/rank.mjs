// 신분(5-1): 건물 수 상한·조작 가족 정원·납속·혼인 상승·명성. 신분은 가문 단위(fam.rank)이고 내려가지 않는다.
import {ranks, fameGain} from '../data/ranks.mjs';
import {typeOf} from './buildings.mjs';
import {josa, note} from './steps.mjs';

export const rankOf = (s, family) => ranks[s.families[family].rank];
export const buildingCap = (s, family) => rankOf(s, family).buildings;
export const seatsOf = (s, family) => rankOf(s, family).seats;
// 소유 장소 중 운영 유형이거나 공사 중인 곳. 본가·빈 터는 세지 않는다.
export function ownedBuildings(s, family) {
  return Object.keys(s.properties).filter(id => s.properties[id].owner === family
    && (typeOf(s, id)?.operation || s.buildings[id]?.works)).length;
}
// 건물 수 상한 문구(막히면), 아니면 null.
export function rankBar(s, family) {
  const cap = buildingCap(s, family);
  return ownedBuildings(s, family) >= cap ? '건물은 ' + cap + '채까지입니다(' + rankOf(s, family).name + '). 신분을 올리세요.' : null;
}
export function addFame(s, family, n) { s.families[family].fame += n; }
export const schoolFame = (s, family) => addFame(s, family, fameGain.school);

// ---- 납속 --------------------------------------------------------------------
export const nextRank = (s, family) => ranks[s.families[family].rank + 1] ?? null;
export function napsokChoice(s, family) {
  const fam = s.families[family], next = nextRank(s, family);
  if (!next) return {label: '납속', detail: '더 오를 신분이 없습니다.', enabled: false};
  const {cost, fame = 0} = next.buy;
  const label = '납속 · ' + next.name, detail = '곡식 ' + cost + '말을 바치고 ' + next.name + '에 오릅니다.';
  if (fam.fame < fame) return {label, detail: '명성이 모자랍니다(' + fam.fame + '/' + fame + ').', enabled: false};
  if (fam.purse < cost) return {label, detail: '곡식이 모자랍니다.', enabled: false};
  return {label, detail, enabled: true};
}
export function napsok(s, family) {
  const choice = napsokChoice(s, family);
  if (!choice.enabled) return {ok: false, message: choice.detail};
  const fam = s.families[family], next = nextRank(s, family);
  fam.purse -= next.buy.cost;
  fam.rank += 1;
  note(s, fam.name + josa(fam.name, '이/가') + ' 곡식 ' + next.buy.cost + '말을 바쳐 ' + next.name + josa(next.name, '이/가') + ' 되었다.');
  return {ok: true, message: next.name + ' 신분이 되었습니다.'};
}

// ---- 혼인 상승 ---------------------------------------------------------------
// 친정(from) 신분이 높으면 가문 신분이 한 칸 오른다. 친정 신분을 넘지 않는다.
export function marriageRise(s, family, fromRank) {
  const fam = s.families[family];
  if (fromRank <= fam.rank) return false;
  fam.rank += 1;
  const name = ranks[fam.rank].name;
  note(s, '혼맥으로 ' + fam.name + josa(fam.name, '이/가') + ' ' + name + josa(name, '이/가') + ' 되었다.');
  return true;
}

// ---- 읽기 ----------------------------------------------------------------------
export function rankView(s, family) {
  const fam = s.families[family], r = ranks[fam.rank], next = nextRank(s, family);
  return {rank: fam.rank, name: r.name, fame: fam.fame, buildings: ownedBuildings(s, family), cap: r.buildings, seats: r.seats,
    next: next ? {name: next.name, cost: next.buy.cost, fame: next.buy.fame ?? 0} : null};
}
