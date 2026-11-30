// 소문: 만들기(spread, 본 사람 즉시), 파동(rumorTick, 들은 사람은 시간차), 일지, 읽기.
// 상태 s.rumors: {id, kind, actor, about, place, town, at, wave, known, seen, heard}. wave 저장 값은 0(본 사람만)·1(같은 고을까지)·3(끝).
// 이 모듈은 steps.mjs·relations.mjs만 부른다(kin.mjs·payroll.mjs가 원인 갈고리로 spread를 부르므로 순환을 피한다).
import {relations as rules, words} from '../data/relations.mjs';
import {towns} from '../data/towns.mjs';
import {neighbors} from '../data/neighbors.mjs';
import {places} from '../world.mjs';
import {addOpinion, townOfPerson, witnesses} from './relations.mjs';
import {clock, fillText, headOf, note} from './steps.mjs';

const playerOf = s => Object.keys(s.families).find(id => !s.families[id].ai) ?? null;
// 효과 대상 가문: {actor|about} 키 하나짜리 표를 소문의 실제 가문으로 푼다.
const effectOf = (rumor, table) => Object.entries(table).map(([role, value]) => [rumor[role], value])[0];

// 소문 하나가 닿을 수 있는 모든 holder: 사람 → 후보 → 이웃(순서 고정). town은 고을(없으면 null).
function holders(s) {
  return [
    ...s.people.map(p => ({id: p.id, town: townOfPerson(p)})),
    ...s.residents.map(r => ({id: r.id, town: r.town})),
    ...neighbors.map(n => ({id: n.id, town: n.town}))
  ];
}
function hear(s, rumor, pool) {
  const [family] = effectOf(rumor, rules.kinds[rumor.kind].heard);
  for (const h of pool) {
    if (rumor.known.includes(h.id)) continue;
    addOpinion(s, h.id, family, rumor.heard);
    rumor.known.push(h.id);
  }
}

// ---- 일지 ------------------------------------------------------------------------
const title = (s, family, player) => family === player ? words.ownFamily : s.families[family].name;
function involvesPlayer(s, rumor) {
  const player = playerOf(s);
  return player !== null && (rumor.actor === player || rumor.about === player);
}
function lineSeen(s, rumor, who) {
  const player = playerOf(s);
  const act = fillText(words.seen[rumor.kind], {actor: title(s, rumor.actor, player), about: rumor.about ? title(s, rumor.about, player) : ''});
  return fillText('{who|이/가} {place}에서 ' + act + ' 것을 보았다.', {who: who.name, place: places[rumor.place].name});
}
function lineHeard(s, rumor, town) {
  const say = fillText(words.heard[rumor.kind], {actor: s.families[rumor.actor].name, about: rumor.about ? s.families[rumor.about].name : ''});
  return towns[town].name + "에 '" + say + "'는 소문이 돈다.";
}
// 파동이 플레이어 가주가 있는 고을에 닿았는가(wave 1 = 소문 고을, wave 2 = 그 밖의 고을).
function reachesHead(s, rumor, wave) {
  const head = headOf(s, playerOf(s));
  const town = head ? townOfPerson(head) : null;
  if (!town) return null;
  return (wave === 1 ? town === rumor.town : town !== rumor.town) ? town : null;
}

// ---- 만들기 ----------------------------------------------------------------------
// 헐뜯기 들은 효과: 기본 − trunc(0.5(말솜씨−3)), −1 이하로 자른다.
export function slanderHeard(p) {
  const charm = p.abilities?.charm ?? 3;
  return Math.min(-1, rules.kinds.slander.heard.about - Math.trunc(rules.slander.charm * (charm - 3)));
}
// 같은 가문이 오늘(day) 이미 헐뜯었는가: 소문 목록에서 그날 actor인 slander를 찾는다.
export const slandered = (s, family, day) => s.rumors.some(x => x.kind === 'slander' && x.actor === family && clock({time: x.at}).day === day);
// seen: 본 사람 목록을 직접 정한다(공작 사건처럼 장소 인물이 아닌 사람이 본 경우). 없으면 그 장소의 witnesses.
export function spread(s, kind, {actor, about = null, place, heard, seen = null}) {
  const def = rules.kinds[kind];
  const rumor = {id: 'rum-' + s.counters.rumors++, kind, actor, about, place, town: places[place].town, at: s.time, wave: 0, known: [], seen: 0,
    heard: heard ?? Object.values(def.heard)[0]};
  const here = seen ?? witnesses(s, place);
  const [family, value] = effectOf(rumor, def.seen);
  for (const id of here) { addOpinion(s, id, family, value); rumor.known.push(id); }
  rumor.seen = here.length;
  s.rumors.push(rumor);
  if (involvesPlayer(s, rumor)) {
    const player = playerOf(s), who = s.people.find(p => here.includes(p.id) && p.family === player);
    if (who) note(s, lineSeen(s, rumor, who));
  }
  return rumor;
}

// ---- 파동 ------------------------------------------------------------------------
// tick 6-b: 열린 소문마다 시각이 지났으면 wave 1(소문 고을의 모르는 holder), 그다음 wave 2(나머지 모두)=끝. 끝난 소문은 최근 keep개만.
export function rumorTick(s) {
  const r = rules.rumor;
  let closed = 0;
  for (const rumor of s.rumors) {
    if (rumor.wave === 3) { closed++; continue; }
    if (rumor.wave === 0 && s.time >= rumor.at + r.near) {
      hear(s, rumor, holders(s).filter(h => h.town === rumor.town));
      rumor.wave = 1;
      const town = involvesPlayer(s, rumor) ? reachesHead(s, rumor, 1) : null;
      if (town) note(s, lineHeard(s, rumor, town));
    }
    if (rumor.wave === 1 && s.time >= rumor.at + r.far) {
      const town = involvesPlayer(s, rumor) ? reachesHead(s, rumor, 2) : null;
      hear(s, rumor, holders(s));
      rumor.wave = 3;
      if (town) note(s, lineHeard(s, rumor, town));
    }
    if (rumor.wave === 3) closed++;
  }
  if (closed > r.keep) {
    let drop = closed - r.keep;
    s.rumors = s.rumors.filter(x => x.wave !== 3 || drop-- <= 0);
  }
}
