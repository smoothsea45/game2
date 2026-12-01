// 6-4 화면 뷰 모델(순수 함수, DOM 없음): 송사 패널 사건 카드·재판 일정·형 집행 목록, 다툼·판결 떠오름 칩이 쓰는 상태 차이.
// 엔진 상태는 읽기만 한다(규칙은 engine/court.mjs). 문구는 여기서 한 곳에 둔다.
import {places} from './world.mjs';
import {items} from './data/items.mjs';
import {grades, law} from './data/law.mjs';
import {towns} from './data/towns.mjs';
import {clock} from './engine/steps.mjs';
import {casesView, courtView, options} from './simulation.mjs';

export const roleNames = {victim: '피해', culprit: '범인', plaintiff: '원고', accused: '피고', witness: '목격'};
export const crimeIcon = {beat: 'fist', rob: 'snatch', wreck: 'jar', slander: 'thorn', denounce: 'scroll'};
// 그 사건 고을 관아 이름(7-2).
const courtName = card => places[towns[card.town].court.place].name;
const gradeName = key => grades.find(g => g.key === key)?.name ?? '';
export const noSpace = text => text.replace(/ /g, '');
const clamp01 = v => Math.max(0, Math.min(1, v));
export const whenText = t => { const c = clock({time: t}); return c.day + '일째 ' + c.text; };
const personOf = (game, id) => game.people.find(p => p.id === id) ?? null;
const familyName = (game, id) => game.families[id]?.name ?? '';

// 사건 카드에 달 버튼(탐문·검험·고소·속전): 그 가문 사람들의 options에서 같은 사건을 찾는다.
// 켜진 선택지가 있으면 그 사람이, 없으면 첫 꺼진 선택지의 이유가 나온다. 선택지가 아예 없는 검험·고소는 서야 할 곳을 안내한다.
function buttonsFor(game, card, opts) {
  const out = [];
  const mine = (id, extra) => opts.flatMap(o => o.list.filter(c => c.id === id && c.target?.case === card.id && (extra ? extra(c) : true)).map(c => ({...c, person: o.person})));
  const pick = (id, label, glyph) => {
    const list = mine(id), live = list.find(c => c.enabled);
    if (!list.length) return null;
    const c = live ?? list[0];
    return {id, label, glyph, enabled: Boolean(live), detail: c.detail, target: c.target, person: c.person};
  };
  const open = !card.verdict;
  if (open) {
    const ask = pick('inquire', '탐문', 'ear');
    if (ask) out.push(ask);
    if (card.roles.includes('victim') && ['beat', 'rob'].includes(card.crime) && card.evidence.inspected === null) {
      const insp = pick('inspect', '검험', 'lens');
      if (insp) out.push(insp);
      else {
        const late = card.inspectUntil !== null && game.time > card.inspectUntil;
        out.push({id: 'inspect', label: '검험', glyph: 'lens', enabled: false, target: {case: card.id}, person: null,
          detail: late ? '검험 기한(사건 뒤 ' + law.inspect.window + '초)이 지났습니다.' : '피해자 본인이 ' + courtName(card) + '에 서 있어야 합니다.'});
      }
    }
    if (card.roles.includes('victim') && card.suit === null) {
      const list = mine('sue');
      if (list.length) {
        const live = list.find(c => c.enabled);
        out.push({id: 'sue', label: '고소', glyph: 'drum', enabled: Boolean(live), detail: (live ?? list[0]).detail, target: null, person: (live ?? list[0]).person});
      } else {
        const late = card.deadline !== null && game.time > card.deadline;
        out.push({id: 'sue', label: '고소', glyph: 'drum', enabled: false, target: null, person: null,
          detail: late ? '고소 기한이 지났습니다.' : game.time < law.from ? '아직 고소할 수 없습니다.' : courtName(card) + '에 서 있는 우리 가문 성인이 있어야 고소할 수 있습니다.'});
      }
    }
  } else if (card.verdict.pending !== null) {
    const pay = pick('ransom', '속전', 'ransom');
    if (pay) out.push(pay);
  }
  return out;
}
// 고소 피고 후보: 이 사건에서 켜져 있거나 꺼진 sue 선택지의 피고(중복 없이). {id, name, family, familyName, portrait, enabled, detail, person}
export function accusedChoices(game, caseId, opts) {
  const map = new Map();
  for (const o of opts) for (const c of o.list) {
    if (c.id !== 'sue' || c.target.case !== caseId) continue;
    const q = personOf(game, c.target.accused);
    if (!q) continue;
    const row = map.get(q.id) ?? map.set(q.id, {id: q.id, name: q.name, family: q.family, familyName: familyName(game, q.family), portrait: q.portrait ?? q.look, enabled: false, detail: c.detail, person: o.person}).get(q.id);
    if (c.enabled && !row.enabled) Object.assign(row, {enabled: true, detail: c.detail, person: o.person});
  }
  return [...map.values()];
}
// 우리 가문 조작 가능 성인의 선택지 목록(송사 관련만).
const COURT_OPTS = new Set(['inquire', 'inspect', 'sue', 'ransom']);
function courtOptions(game, family) {
  return game.people.filter(p => p.family === family && p.kin).map(p => ({person: p.id, list: options(game, p.id).filter(c => COURT_OPTS.has(c.id))})).filter(o => o.list.length);
}

// 송사 패널 전체 뷰: {cards, trials, serving, empty, accused(caseId -> 후보 목록)}
export function courtPanel(game, family = 'player') {
  const cases = casesView(game, family), cv = courtView(game), opts = cases.some(c => !c.verdict || c.verdict.pending !== null) ? courtOptions(game, family) : [];
  const cards = cases.map(c => {
    const e = c.evidence, culpritFamily = c.culpritFamily ? familyName(game, c.culpritFamily) : '';
    const card = {
      id: c.id, crime: c.crime, name: c.name, icon: crimeIcon[c.crime] ?? 'scrollSeal', when: whenText(c.at), town: c.town, place: places[c.place]?.name ?? '길 위', roles: c.roles,
      roleText: c.roles.map(r => roleNames[r]).join(' · '), culprit: c.culprit ? c.culprit + (culpritFamily ? ' · ' + culpritFamily : '') : '모름', culpritKnown: c.culprit !== null,
      victim: c.victim, suit: c.suit, evidence: e, deadline: c.deadline, inspectUntil: c.inspectUntil,
      chips: [
        {key: 'witness', label: '증인 ' + e.witnesses + '/' + e.seen, on: e.witnesses > 0, tip: '본 사람 ' + e.seen + '명 가운데 ' + e.witnesses + '명을 알아냈습니다. 탐문으로 더 알아냅니다.'},
        {key: 'caught', label: '현행범', on: e.caught, tip: e.caught ? '범인이 그 자리에서 붙잡혔습니다.' : '붙잡히지 않았습니다.'},
        {key: 'loot', label: '장물', on: Boolean(e.loot || e.ruined), tip: e.loot ? items[e.loot.item].name + ' ' + e.loot.qty + ' · 범인 짐에 남아 있으면 증거입니다.' : e.ruined ? items[e.ruined.item].name + ' ' + e.ruined.qty + '개를 망쳤습니다.' : '빼앗기거나 망친 물건이 없습니다.'},
        {key: 'inspect', label: e.inspected === null ? '검험 전' : '검험 ' + Math.round(e.inspected), on: e.inspected !== null, tip: e.inspected === null ? '피해자가 ' + places[towns[c.town].court.place].name + '에서 검험하지 않았습니다.' : '검험으로 상처 ' + Math.round(e.inspected) + '을 알렸습니다.'}
      ],
      bars: [],
      verdict: c.verdict
    };
    if (c.deadline !== null) card.bars.push({key: 'deadline', label: '고소 기한', fraction: clamp01((c.deadline - game.time) / law.sue.window), seconds: Math.max(0, Math.ceil(c.deadline - game.time)), expired: game.time > c.deadline});
    if (c.inspectUntil !== null) card.bars.push({key: 'inspect', label: '검험 기한', fraction: clamp01((c.inspectUntil - game.time) / law.inspect.window), seconds: Math.max(0, Math.ceil(c.inspectUntil - game.time)), expired: game.time > c.inspectUntil});
    card.buttons = buttonsFor(game, card, opts);
    card.accusable = card.buttons.some(b => b.id === 'sue') ? accusedChoices(game, c.id, opts) : [];
    card.trial = c.suit && !c.verdict ? '재판 ' + whenText(c.suit.trial) + ' · ' + courtName(card) + ' · 원고 ' + c.suit.plaintiff + ' · 피고 ' + c.suit.accused : null;
    card.verdictLine = c.verdict ? c.verdict.line : null;
    card.verdictKind = c.verdict ? (c.verdict.dismissed ? 'dismissed' : c.verdict.guilty ? 'guilty' : c.verdict.falseAccuser ? 'false' : 'clear') : null;
    return card;
  });
  const trials = cv.trials.filter(t => cases.some(c => c.id === t.case)).map(t => ({case: t.case, text: whenText(t.trial) + ' · ' + places[t.place].name + ' · ' + t.name + ' · 원고 ' + t.plaintiff.name + ' · 피고 ' + t.accused.name}));
  const serving = cv.serving.filter(p => p.family === family).map(p => ({id: p.id, text: p.name + ' · ' + p.grade + ' · 남은 ' + p.days + '일', days: p.days, grade: p.grade}));
  return {cards, trials, serving, empty: cards.length === 0 && trials.length === 0 && serving.length === 0};
}

// 가문 패널 형 집행 칩: "노역 n일"/"유배 n일". 형 집행 중이 아니면 null.
export function sentenceChip(game, person) {
  const s = person.sentence;
  if (!s) return null;
  const days = Math.max(1, Math.ceil((s.until - game.time) / 360));
  return {text: (s.grade === 'exile' ? '유배 ' : '노역 ') + days + '일', tip: (s.grade === 'exile' ? '유배 중 · 화면 밖에서 ' : '관아에서 노역하는 중 · ') + '남은 ' + days + '일. 명령을 받지 않습니다.', exile: s.grade === 'exile'};
}

// ---- 떠오름 칩 ----------------------------------------------------------------------
// 스냅숏 = {사건 id: 판결이 났는가(0|1)}. 이전 대비 새 사건(구타·강탈)이면 범인·피해자 위에 "다툼", 판결이 새로 났으면 벌받는 쪽 위에 판결 칩.
export const caseSnapshot = game => Object.fromEntries(game.cases.map(c => [c.id, c.verdict ? 1 : 0]));
export function verdictChipText(v, c) {
  if (v.dismissed) return '기각';
  if (v.guilty) return '유죄 ' + noSpace(gradeName(v.grade));
  if (v.falseAccuser) return '무고 ' + noSpace(gradeName(v.grade));
  return '무죄';
}
export function courtChips(prev, game, family = 'player') {
  const chips = [];
  let view = null;
  for (const c of game.cases) {
    const before = prev[c.id], now = c.verdict ? 1 : 0;
    if (before === now) continue;
    view ??= new Set(casesView(game, family).map(v => v.id));
    if (!view.has(c.id)) continue;
    if (before === undefined) {
      if (!['beat', 'rob'].includes(c.crime)) continue;
      for (const id of new Set([c.culprit, c.victim].filter(Boolean))) chips.push({anchor: 'person:' + id, key: 'quarrel:' + c.id + ':' + id, text: '다툼', kind: 'quarrel'});
    } else if (c.verdict) {
      const target = c.verdict.against ?? c.suit?.accused;
      if (!target) continue;
      const kind = c.verdict.dismissed ? 'dismissed' : c.verdict.guilty ? 'guilty' : c.verdict.falseAccuser ? 'false' : 'clear';
      chips.push({anchor: 'person:' + target, key: 'verdict:' + c.id, text: verdictChipText(c.verdict, c), kind: 'verdict', verdict: kind});
    }
  }
  return chips;
}
// 장면이 흔들 인물: 지금 새로 생긴 다툼 사건 양쪽(이전 대비). 반환 = 인물 id 배열.
export function quarrelPeople(prev, game) {
  const out = [];
  for (const c of game.cases) if (prev[c.id] === undefined && ['beat', 'rob'].includes(c.crime)) for (const id of [c.culprit, c.victim]) if (id) out.push(id);
  return out;
}
