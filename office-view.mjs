// 5-4 화면 뷰 모델(순수 함수, DOM 없음): 신분 칩·다음 칸 조건, 관직 패널 자리 카드, 시장 시트 금난·고시 표시, 낙점 떠오름 칩이 쓰는 상태 차이.
// 엔진 상태는 읽기만 한다. 문구는 여기서 한 곳에 둔다.
import {places} from './world.mjs';
import {items} from './data/items.mjs';
import {powers} from './data/offices.mjs';
import {clock, josa} from './engine/steps.mjs';
import {officesView, edictsAt, options, rankView} from './simulation.mjs';

// ---- 신분 칩 ----------------------------------------------------------------------
// {text: '첩지 · 명성 3', buildings: '건물 2/3', seats: 4, next: '다음: 향품 · 곡식 150말'} (맨 위면 '더 오를 신분이 없습니다.')
export function rankChips(game, family = 'player') {
  const v = rankView(game, family);
  const next = v.next ? '다음: ' + v.next.name + ' · 곡식 ' + v.next.cost + '말' + (v.next.fame ? ' · 명성 ' + v.next.fame : '') : '더 오를 신분이 없습니다.';
  return {rank: v.rank, text: v.name + ' · 명성 ' + v.fame, buildings: '건물 ' + v.buildings + '/' + v.cap, full: v.buildings >= v.cap, seats: v.seats, next,
    tip: v.name + ' 신분 · 명성 ' + v.fame + ' · 건물 ' + v.buildings + '/' + v.cap + '채 · 조작 정원 ' + v.seats + '명. ' + next};
}

// ---- 관직 패널 --------------------------------------------------------------------
const powerLine = id => powers[id].name + ' · ' + places[powers[id].at].name + '에서 하루 한 번';
const needLine = o => o.rankName + ' 이상' + (o.letters > 0 ? ' · 학식 ' + o.letters + ' 이상' : '');
const familyName = (game, id) => game.families[id]?.name ?? '';
export const nakjeomText = (game, next) => {
  const c = clock({time: next}), today = clock(game).day;
  return '낙점 ' + (c.day === today ? '' : c.day + '일 ') + c.text + ' (' + Math.max(0, Math.ceil(next - game.time)) + '초 뒤)';
};
// 자리마다 카드. mine = 내 가문 사람이 재직. 권한·사직은 재직한 내 인물의 options에서 찾는다.
export function officeCards(game, family = 'player') {
  return officesView(game).map(o => {
    const h = o.holder, person = h?.id !== undefined ? game.people.find(p => p.id === h.id) : null;
    const mine = Boolean(person && person.family === family);
    const choices = mine ? options(game, person.id) : [];
    const power = choices.filter(c => c.id === o.power), resign = choices.find(c => c.id === 'resign' && c.target?.office === o.id);
    let holder = null;
    if (h) {
      const span = o.until - o.since, left = Math.max(0, o.until - game.time);
      holder = {name: h.outsider ?? h.name, family: h.outsider !== undefined ? '바깥' : familyName(game, h.family), outsider: h.outsider !== undefined,
        fraction: span > 0 ? Math.min(1, Math.max(0, left / span)) : 0, seconds: Math.ceil(left)};
    }
    const live = power.find(c => c.enabled);
    return {id: o.id, name: o.name, short: o.short, place: o.place, power: o.power, powerLine: powerLine(o.power), need: needLine(o),
      holder, vacant: h ? null : nakjeomText(game, o.next), mine, personId: person?.id ?? null,
      applicants: o.applicants.map(a => ({id: a.id, name: a.name, family: familyName(game, a.family), mine: a.family === family, sponsor: a.sponsor, yes: a.yes, no: a.no, score: a.score,
        text: a.name + ' · ' + familyName(game, a.family) + ' · 천거 ' + a.sponsor + ' · 찬 ' + a.yes + ' 반 ' + a.no})),
      last: o.last ? o.last.list.map((e, i) => ({name: e.name, family: e.family ? familyName(game, e.family) : '바깥', score: e.score, yes: e.yes, no: e.no, chosen: i === o.last.chosen,
        text: e.name + ' · ' + e.score + '점 · 찬 ' + e.yes + ' 반 ' + e.no})) : [],
      // 권한 버튼: 켜져 있으면 행동 바로 안내(장소 조건·물품 고르기는 행동 바), 꺼졌으면 이유.
      powerButton: mine ? {label: powers[o.power].name, enabled: Boolean(live),
        reason: live ? powers[o.power].name + ' · 행동 바에서 고릅니다.' : power.length ? power[0].detail : places[powers[o.power].at].name + '에서 쉬고 있어야 합니다.'} : null,
      resign: resign ? {label: '사직', target: resign.target, enabled: resign.enabled, detail: resign.detail} : null};
  });
}

// ---- 시장 시트 금난·고시 -------------------------------------------------------------
// {물품: {ban: 가문 id|undefined, fix: true|undefined}}
export function edictBadges(game, market) {
  const out = {};
  for (const e of edictsAt(game, market)) {
    if (e.kind === 'toll') continue;      // 장세 감면은 값 표시(market.mjs bid)에 이미 들어간다
    (out[e.item] ??= {})[e.kind === 'ban' ? 'ban' : 'fix'] = e.kind === 'ban' ? e.family : true;
  }
  return out;
}
export const banTip = (game, market, item, family) => '금난전 · ' + (game.families[family]?.name ?? '') + josa(game.families[family]?.name ?? '', '이/가') + ' 오늘 ' + places[market].name + '에서 ' + items[item].name + ' 난전을 금했습니다. 다른 가문은 팔 수 없습니다.';

// ---- 오늘의 금난·고시 목록 ------------------------------------------------------------
// game.edicts(그날 권한 효과)를 읽기만 한다. [{kind: 'ban'|'fixPrice'|'toll', text, mine}]
const edictName = {ban: '금난전', fixPrice: '물가 고시', toll: '장세 감면'};
export function edictList(game, family = 'player') {
  return (game.edicts ?? []).map(e => {
    const fam = game.families[e.family]?.name ?? '', where = places[e.market]?.name ?? '', what = items[e.item]?.name ?? '';
    const text = e.kind === 'ban' ? fam + ' · ' + where + ' ' + what + ' 금난전'
      : e.kind === 'toll' ? fam + ' · ' + where + ' ' + what + ' 장세 감면' : fam + ' · ' + where + ' ' + what + ' 물가 고시';
    return {kind: e.kind, name: edictName[e.kind] ?? e.kind, text, mine: e.family === family};
  });
}

// ---- 낙점 떠오름 칩 ----------------------------------------------------------------
// 이전 상태 대비 `last.at`이 바뀐 자리마다 칩 하나: {anchor: 'place:<회의 장소>', key, text: '낙점 이름', outsider}.
export const appointSnapshot = game => Object.fromEntries(Object.entries(game.offices).map(([id, r]) => [id, r.last?.at ?? null]));
export function appointChips(prev, game) {
  const chips = [];
  for (const o of officesView(game)) {
    if (!o.last || prev[o.id] === o.last.at || prev[o.id] === undefined) continue;
    const e = o.last.list[o.last.chosen];
    chips.push({anchor: 'place:' + o.place, key: 'appoint:' + o.id, text: '낙점 ' + e.name, outsider: e.person === null});
  }
  return chips;
}
