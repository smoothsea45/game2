// 4-4 화면 뷰 모델(순수 함수, DOM 없음): 호감 얼굴·이웃 줄·부탁 카드·평판 줄·소문 줄, 그리고 떠오름 칩이 쓰는 상태 차이.
// 엔진 상태는 읽기만 한다. 표(문구·수치)는 data/relations.mjs의 것을 그대로 쓴다.
import {places} from './world.mjs';
import {towns} from './data/towns.mjs';
import {neighbors} from './data/neighbors.mjs';
import {relations as rules, words} from './data/relations.mjs';
import {fillText, josa} from './engine/steps.mjs';

// ---- 호감 표시 ---------------------------------------------------------------------
export const FACE_AT = 10;      // |호감| ≥ 10이면 웃음·찌푸림, 그 사이는 보통
export const faceOf = opinion => opinion >= FACE_AT ? 'smile' : opinion <= -FACE_AT ? 'frown' : 'plain';
export const faceGlyphs = {smile: 'faceUp', plain: 'faceMid', frown: 'faceDown'};
export const faceGlyph = opinion => faceGlyphs[faceOf(opinion)];
export const signed = n => n === 0 ? '0' : (n > 0 ? '+' : '−') + Math.abs(n);
export const faceName = {smile: '좋게 봅니다', plain: '그저 그렇습니다', frown: '나쁘게 봅니다'};

// 평판 줄: `한성 +12 · 양주 −3`. 얼굴은 고을 평판의 평균으로 고른다.
export const reputationText = reputation => Object.keys(towns).map(t => towns[t].name + ' ' + signed(reputation[t] ?? 0)).join(' · ');
export function reputationFace(reputation) {
  const values = Object.keys(towns).map(t => reputation[t] ?? 0);
  return faceOf(Math.trunc(values.reduce((a, b) => a + b, 0) / Math.max(1, values.length)));
}
export const reputationTip = '평판 = 이웃 호감 평균. 파는 값과 혼담에 붙음';

// ---- 이웃 줄 -----------------------------------------------------------------------
// list: neighborsAt(s, market) = [{id, name, opinion, here}], choices: options(s, 선택 인물).
// gift = 그 이웃에게 건네는 present 선택지(없으면 이유가 든 비활성).
export function neighborRows(list, choices, {atMarket = true, giver = true} = {}) {
  return list.map(n => {
    const found = choices.find(c => c.id === 'present' && c.target?.holder === n.id);
    const why = found ? found.detail : !n.here ? n.name + josa(n.name, '이/가') + ' 지금 장터에 없습니다.'
      : !giver ? '성인 가족만 선물할 수 있습니다.' : !atMarket ? '선물하려면 가주가 이 시장에 있어야 합니다.' : '지금은 선물할 수 없습니다.';
    return {id: n.id, name: n.name, initial: n.name[0], opinion: n.opinion, face: faceOf(n.opinion), glyph: faceGlyph(n.opinion), text: signed(n.opinion), here: n.here,
      gift: {enabled: Boolean(found?.enabled), detail: why, target: found?.target ?? {holder: n.id}},
      tip: n.name + ' · ' + faceName[faceOf(n.opinion)] + ' ' + signed(n.opinion) + (n.here ? '' : ' · 지금 장터에 없습니다')};
  });
}

// ---- 부탁 카드 ---------------------------------------------------------------------
// r: requestsAt 한 줄, choices: options(s, 선택 인물), nameOf(가문 id) -> 이름.
export function requestCard(r, choices, nameOf, viewer = 'player') {
  const pick = id => choices.find(c => c.id === id && c.target?.request === r.id);
  const promise = pick('promise'), deliver = pick('deliver');
  const taker = r.taker === null ? null : r.taker === viewer ? '내 약속' : nameOf(r.taker) + ' 약속';
  return {
    id: r.id, neighbor: r.neighbor, initial: r.neighbor[0], from: r.from, item: r.item, itemName: r.itemName, qty: r.qty, reward: r.reward,
    fraction: Math.max(0, Math.min(1, r.left / rules.request.due)), seconds: Math.ceil(r.left), taker, mine: r.taker === viewer,
    buttons: [
      {order: 'promise', label: '약속', enabled: Boolean(promise?.enabled), target: promise?.target ?? {request: r.id},
        detail: promise ? promise.detail : r.taker !== null ? '이미 약속이 걸린 부탁입니다.' : '가주가 이 시장에 있어야 약속합니다.'},
      {order: 'deliver', label: '납품', enabled: Boolean(deliver?.enabled), target: deliver?.target ?? {request: r.id},
        detail: deliver ? deliver.detail : r.taker === viewer ? '가주나 성인 가족이 이 시장에서 납품해야 합니다.' : '내가 약속한 부탁만 납품할 수 있습니다.'}
    ],
    tip: r.neighbor + ' · ' + r.itemName + ' ' + r.qty + ' · 곡식 ' + r.reward + '말 · 남은 시간 ' + Math.ceil(r.left) + '초' + (taker ? ' · ' + taker : '')
  };
}

// ---- 소문 줄 ------------------------------------------------------------------------
// v: relationsView(...).rumors 한 줄. viewer 가문은 "우리 집안"으로 쓴다.
export function rumorLine(v, nameOf, viewer = 'player') {
  const title = f => f === viewer ? words.ownFamily : nameOf(f);
  const say = fillText(words.heard[v.kind], {actor: title(v.actor), about: v.about ? title(v.about) : ''});
  const town = towns[places[v.place].town].name;
  return {id: v.id, text: town + ' · ' + say, seen: v.seen, heard: v.heard, counts: '본 ' + v.seen + ' · 들은 ' + v.heard, open: v.wave !== 3};
}

// ---- 떠오름 칩의 상태 차이 -----------------------------------------------------------
const viewerOf = (s, family) => family ?? Object.keys(s.families).find(id => !s.families[id].ai) ?? 'player';
// 호감 칸 {holder: 호감}. 이웃은 `nb:<id>`, 혼처 후보는 고을별 한 칸 묶음으로 나중에 센다.
export function opinionSnapshot(s, family) {
  const f = viewerOf(s, family), out = {};
  for (const n of neighbors) out[n.id] = s.opinions[n.id]?.[f] ?? 0;
  for (const r of s.residents) out[r.id] = s.opinions[r.id]?.[f] ?? 0;
  return out;
}
// 변한 칸 → [{anchor, key, delta}]. 이웃은 그 이웃 인물 위(nb:), 후보는 고을 시장 위(place:)에 고을별 하나(변화 평균, 0 쪽으로 자르되 최소 1).
export function opinionChips(prev, next, s) {
  const out = [], byTown = new Map();
  for (const id of Object.keys(next)) {
    const delta = next[id] - (prev[id] ?? 0);
    if (!delta) continue;
    const nb = neighbors.find(n => n.id === id);
    if (nb) { out.push({anchor: 'nb:' + id, key: 'op:' + id, delta}); continue; }
    const res = s.residents.find(r => r.id === id);
    if (res) (byTown.get(res.town) ?? byTown.set(res.town, []).get(res.town)).push(delta);
  }
  for (const [town, list] of byTown) {
    const sum = list.reduce((a, b) => a + b, 0), mean = Math.trunc(sum / list.length) || Math.sign(sum);
    if (mean) out.push({anchor: 'place:' + towns[town].markets[0], key: 'op:suitors', delta: mean});
  }
  return out;
}

// 소문 단계 {id: wave}: 그 가문이 actor나 about인 소문만.
export function rumorSnapshot(s, family) {
  const f = viewerOf(s, family), out = {};
  for (const x of s.rumors) if (x.actor === f || x.about === f) out[x.id] = x.wave;
  return out;
}
// 새 소문(0단계 = 본 사람)·파동이 닿음(1 = 소문 고을, 3 = 다른 고을) → 칩 목록. 닿은 고을 시장 위에 `가문 머리 글자 + 값`.
// stage 0은 본 사람 칩, 1·3은 들은 사람 칩이라 시간차로 따로 뜬다(wave 1은 60초 뒤, 3은 240초 뒤). 한 번에 여러 단계를 건너뛰면 모두 낸다.
export function rumorChips(prev, s, family) {
  const f = viewerOf(s, family), out = [];
  const effect = (rumor, table) => { const [role, value] = Object.entries(table)[0]; return [rumor[role], value]; };
  for (const x of s.rumors) {
    if (x.actor !== f && x.about !== f) continue;
    const before = prev[x.id], def = rules.kinds[x.kind];
    const reached = stage => stage <= x.wave && (before === undefined || stage > before);
    const initial = family => s.families[family].name[0];
    if (reached(0)) {
      const [who, value] = effect(x, def.seen);
      out.push({anchor: 'place:' + x.place, key: 'rum:' + x.id + ':0', stage: 0, family: who, value, text: initial(who) + ' ' + signed(value), rumor: x.id});
    }
    const [hearer] = effect(x, def.heard);
    if (reached(1)) out.push({anchor: 'place:' + towns[x.town].markets[0], key: 'rum:' + x.id + ':1', stage: 1, family: hearer, value: x.heard, text: initial(hearer) + ' ' + signed(x.heard), rumor: x.id});
    if (reached(3)) for (const [id, town] of Object.entries(towns)) {
      if (id === x.town) continue;
      out.push({anchor: 'place:' + town.markets[0], key: 'rum:' + x.id + ':3:' + id, stage: 3, family: hearer, value: x.heard, text: initial(hearer) + ' ' + signed(x.heard), rumor: x.id});
    }
  }
  return out;
}
