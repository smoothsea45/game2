// 관계: 인물·혼처 후보·이웃(holder)이 가문에 가지는 호감, 고을 평판, 본 사람, 읽기.
// 상태: s.opinions[holder][가문] 정수(0이면 칸 삭제), s.gifted[holder][가문] = 선물한 날. 이 모듈은 엔진 모듈을 부르지 않는다(순환 방지).
// 선물 행동 `present`는 actions.mjs, 단계 `opinion`은 steps.mjs가 이 모듈의 함수로 등록한다.
import {relations as rules} from '../data/relations.mjs';
import {neighbors} from '../data/neighbors.mjs';
import {towns} from '../data/towns.mjs';
import {places} from '../world.mjs';
import {nearMarket} from '../walkers.mjs';
import {exiled} from './body.mjs';

export const neighborOf = id => neighbors.find(n => n.id === id) ?? null;
export const neighborsOfTown = town => neighbors.filter(n => n.town === town);
export const townOfMarket = market => Object.keys(towns).find(id => towns[id].markets.includes(market)) ?? null;
// 인물의 고을: 서 있는 장소(없으면 가는 장소)의 고을. 둘 다 없으면 null.
export const townOfPerson = p => places[p.at ?? p.target]?.town ?? null;
// 이웃이 지금 장터 문 가까이에 있는가(시각만으로 정해진다).
export const neighborHere = (s, n) => nearMarket(n.town, n.walker, s.time);

// ---- 호감 ------------------------------------------------------------------
export const opinionOf = (s, holder, family) => s.opinions[holder]?.[family] ?? 0;
const familyOfHolder = (s, holder) => s.people.find(p => p.id === holder)?.family ?? null;
// 호감을 d만큼 바꾼다. 범위로 자르고 0이면 칸을 지운다. holder가 그 가문 사람이면 아무것도 안 한다. 바뀐 뒤의 값을 돌려준다.
export function addOpinion(s, holder, family, d) {
  if (familyOfHolder(s, holder) === family) return 0;
  const value = Math.max(rules.opinion.min, Math.min(rules.opinion.max, opinionOf(s, holder, family) + d));
  if (value === 0) {
    if (s.opinions[holder]) {
      delete s.opinions[holder][family];
      if (Object.keys(s.opinions[holder]).length === 0) delete s.opinions[holder];
    }
  } else (s.opinions[holder] ??= {})[family] = value;
  return value;
}
// 새 날: 모든 호감이 |v|를 max(1, trunc(|v|/decay))만큼 0 쪽으로 옅어진다.
export function decayDay(s) {
  for (const holder of Object.keys(s.opinions)) {
    for (const [family, v] of Object.entries(s.opinions[holder])) {
      const step = Math.max(1, Math.trunc(Math.abs(v) / rules.opinion.decay));
      addOpinion(s, holder, family, v > 0 ? -step : step);
    }
  }
}
// 사람이 떠나거나(죽음·이탈·후보 퇴장·혼례) 하면 그 holder의 항목을 지운다.
export function forgetHolder(s, holder) {
  delete s.opinions[holder];
  delete s.gifted[holder];
  delete s.gifted2[holder];
  for (const rumor of s.rumors) rumor.known = rumor.known.filter(id => id !== holder);
}
// 선물을 하루 한 번만: 오늘(day) 이미 했는가 / 했다고 적기
// 회유(7-3): 그 가문이 피고인 열린 재판(판결 전)에서 holder가 증인(c.found)이면 하루 두 번, 아니면 한 번.
// 첫 선물은 s.gifted, 둘째 선물은 s.gifted2에 그 날을 적는다(7-2 저장에는 gifted2가 없어 불러올 때 {}로 채운다).
export function giftLimit(s, holder, family) {
  for (const c of s.cases) {
    if (c.suit && c.verdict === null && c.found.includes(holder) && s.people.find(p => p.id === c.suit.accused)?.family === family) return 2;
  }
  return 1;
}
export const giftsToday = (s, holder, family, day) => (s.gifted[holder]?.[family] === day ? 1 : 0) + (s.gifted2[holder]?.[family] === day ? 1 : 0);
// 오늘 더 줄 수 없는가(이미 한도만큼 줬는가)
export const giftedToday = (s, holder, family, day) => giftsToday(s, holder, family, day) > 0 && giftsToday(s, holder, family, day) >= giftLimit(s, holder, family);
export function markGifted(s, holder, family, day) {
  if (s.gifted[holder]?.[family] === day) (s.gifted2[holder] ??= {})[family] = day;
  else (s.gifted[holder] ??= {})[family] = day;
}

// 선물이 올리는 호감: gain + 2(눈치 − 3), 취향이 선물이면 ×2. 최소 1.
export function presentGain(p, taste) {
  const r = rules.present, insight = p.abilities?.insight ?? 3;
  let gain = r.gain + r.insight * (insight - 3);
  if (taste === 'gift') gain *= r.taste;
  return Math.max(1, gain);
}

// ---- 평판 -----------------------------------------------------------------
// 그 고을 이웃과 혼처 후보의 호감 평균(trunc). 저장하지 않는 계산 값.
export function reputation(s, town, family) {
  let sum = 0, n = 0;
  for (const nb of neighbors) if (nb.town === town) { sum += opinionOf(s, nb.id, family); n++; }
  for (const r of s.residents) if (r.town === town) { sum += opinionOf(s, r.id, family); n++; }
  return n ? Math.trunc(sum / n) : 0;
}

// ---- 본 사람 ------------------------------------------------------------------
// place에 서 있는 인물(at === place, 걷지 않음) + 그 장소가 고을 시장이면 그 고을 혼처 후보 전원 + 장터 문 가까이 있는 이웃.
// 행동한 가문의 인물도 뺄 수 없다(자기 가문 칸이 없어 효과가 없을 뿐). exclude: 뺄 holder id 목록. 결정적: 시각과 상태만으로 정해진다.
export function witnesses(s, place, exclude = []) {
  const out = s.people.filter(p => p.at === place && p.path.length === 0 && !exiled(p)).map(p => p.id);
  const town = townOfMarket(place);
  if (town) {
    for (const r of s.residents) if (r.town === town) out.push(r.id);
    for (const n of neighbors) if (n.town === town && nearMarket(n.town, n.walker, s.time)) out.push(n.id);
  }
  return out.filter(id => !exclude.includes(id));
}

// ---- 읽기 -----------------------------------------------------------------------
const playerFamily = s => Object.keys(s.families).find(id => !s.families[id].ai) ?? Object.keys(s.families)[0];
// 그 가문이 actor 또는 about인 소문, 최근 순. heard = 들은 사람 수(known − 본 사람 수).
const rumorsOf = (s, family) => s.rumors.filter(x => x.actor === family || x.about === family).map(x => ({id: x.id, kind: x.kind, actor: x.actor,
  about: x.about, place: x.place, at: x.at, wave: x.wave, seen: x.seen, heard: Math.max(0, x.known.length - x.seen)})).reverse();
// 가문 화면용: 고을별 평판, 그 가문을 보는 이웃·혼처 후보·다른 가문 가주의 호감, 최근 소문.
export function relationsView(s, family) {
  const heads = s.people.filter(p => p.head === true && p.family !== family);
  return {
    reputation: Object.fromEntries(Object.keys(towns).map(town => [town, reputation(s, town, family)])),
    holders: [
      ...neighbors.map(n => ({id: n.id, kind: 'neighbor', name: n.name, town: n.town, opinion: opinionOf(s, n.id, family)})),
      ...s.residents.map(r => ({id: r.id, kind: 'suitor', name: r.name, town: r.town, opinion: opinionOf(s, r.id, family)})),
      ...heads.map(p => ({id: p.id, kind: 'head', name: p.name, town: townOfPerson(p), family: p.family, opinion: opinionOf(s, p.id, family)}))
    ],
    rumors: rumorsOf(s, family)
  };
}
// 시장 시트용: 그 시장 고을의 이웃(호감은 family 몫, 기본은 플레이어 가문), 지금 장터에 있는지.
export function neighborsAt(s, market, family = playerFamily(s)) {
  const town = townOfMarket(market);
  return town ? neighborsOfTown(town).map(n => ({id: n.id, name: n.name, opinion: opinionOf(s, n.id, family), here: neighborHere(s, n)})) : [];
}
