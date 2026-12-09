// 핵심 모드 인물 카드·레벨업 카드·일꾼 후보의 순수 뷰(E-3). DOM 없음, 게임 상태는 읽기만 한다.
import {personView, tradeShiftOf, levelChoices, pendingLevels, candidatesOf, hiredToday, coreAbilities, coreAbilityName, shiftOf, insightOf} from './simulation.mjs';
import {operationOf} from './engine/buildings.mjs';
import {crewNeedOf, crewRate} from './engine/crew.mjs';
import {slotsOf} from './engine/pack.mjs';
import {traits as traitData} from './data/kin.mjs';

export const abilityOrder = ['craft', 'trade', 'vigor', 'stamina', 'charm', 'insight', 'letters', 'martial'];
const MINUS = '−';
export const pct = x => { const n = Math.round(x * 100); return n === 0 ? '0%' : (n > 0 ? '+' : MINUS) + Math.abs(n) + '%'; };
import {portraitKeyOf as portraitOf} from './art.mjs';

// 플레이어의 공방(생산법이 있는 건물). 없으면 null.
export function workshopOf(game) {
  return Object.keys(game.buildings).find(id => game.properties[id]?.owner === 'player' && operationOf(game, id)) ?? null;
}
// 이 사람 혼자 공방 1회분을 뜨는 데 걸리는 초(공방이 없으면 null).
export function craftSecondsOf(game, p) {
  const shop = workshopOf(game);
  if (!shop) return null;
  const rate = crewRate(game, p, shop);
  return rate > 0 ? Math.round(crewNeedOf(operationOf(game, shop).recipe, game, shop) / rate) : null;
}
// 능력 key의 효과 한 줄(없으면 ''). p는 능력 값을 바꾼 복사본이어도 된다.
export function effectLine(game, p, key) {
  const a = p.abilities[key];
  if (key === 'craft') { const n = craftSecondsOf(game, p); return n === null ? '' : '뜨기 ' + n + '초'; }
  if (key === 'trade') { const t = tradeShiftOf(game, p); return '사기 ' + pct(t.buy) + ' · 팔기 ' + pct(t.sell); }
  if (key === 'vigor') return '짐 칸 ' + slotsOf(p);
  if (key === 'charm') return p.head ? '손님 ' + pct(shiftOf(a, coreAbilities.shift.charm)) : '';
  if (key === 'insight') return a >= coreAbilities.forecast.insight ? '내일 시세 보임' : '';
  return '';
}
const withAbility = (p, key, value) => ({...p, abilities: {...p.abilities, [key]: value}});
const withTrait = (p, key) => ({...p, traits: [...(p.traits ?? []), key]});

export function personCard(game, id) {
  const p = game.people.find(q => q.id === id);
  if (!p) return null;
  const g = personView(game, p).growth ?? null;
  const abilities = abilityOrder.map(key => ({key, name: coreAbilityName[key], value: p.abilities[key] ?? 3, effect: effectLine(game, p, key)}));
  const traits = (p.traits ?? []).map(k => ({key: k, name: traitData[k].name, effect: traitData[k].effect}));
  let level = null;
  if (g) {
    const left = Math.max(0, g.next - g.xp);
    level = {n: g.level + 1, xp: g.xp, next: g.next, pending: g.pending, text: '단계 ' + (g.level + 1) + ' · ' + (g.pending > 0 ? '고를 카드 ' + g.pending + '장' : '다음 단계까지 경험치 ' + left)};
  }
  return {id: p.id, name: p.name, role: p.role, portrait: portraitOf(p), head: Boolean(p.head), abilities, traits, level,
    effects: abilities.filter(a => a.effect).map(a => ({key: a.key, text: a.name + ' ' + a.value + ' → ' + a.effect}))};
}

// 레벨업 카드: 카드를 골라야 하는 플레이어 가문 사람 하나(없으면 null). 순서는 사람 순서.
export function levelCard(game) {
  const p = game.people.find(q => q.family === 'player' && pendingLevels(game, q) > 0);
  if (!p) return null;
  const cards = levelChoices(game, p).map((c, pick) => {
    if (c.kind === 'ability') {
      const effect = effectLine(game, withAbility(p, c.key, c.to), c.key);
      return {pick, kind: 'ability', key: c.key, title: coreAbilityName[c.key] + ' ' + c.from + ' → ' + c.to, line: effect};
    }
    return {pick, kind: 'trait', key: c.key, title: traitData[c.key].name + ' 특성', line: traitData[c.key].effect};
  });
  return {person: p.id, name: p.name, portrait: portraitOf(p), stage: (p.growth.level ?? 0) + 2, left: pendingLevels(game, p), cards};
}

// 일꾼 후보 시트: 후보 3명 + 뽑힘 여부.
export function hireCards(game) {
  const taken = hiredToday(game);
  return candidatesOf(game).map(c => ({
    i: c.i, name: c.name, kind: c.kind, portrait: c.look, wage: c.wage, taken: taken.includes(c.i),
    abilities: abilityOrder.map(key => ({key, name: coreAbilityName[key], value: c.abilities[key] ?? 3})),
    traits: c.traits.map(k => ({key: k, name: traitData[k].name, effect: traitData[k].effect}))
  }));
}

// 시장 시트 셈 줄(0이면 null)과 눈치 안내.
export function tradeLine(game, who) {
  const t = tradeShiftOf(game, who);
  if (!t.buy && !t.sell) return null;
  return {buy: t.buy ? '셈 ' + pct(t.buy) : '', sell: t.sell ? '셈 ' + pct(t.sell) : '', text: '사기 ' + pct(t.buy) + ' · 팔기 ' + pct(t.sell)};
}
export const forecastText = f => (f === 'up' ? '내일 오를 듯 ↑' : f === 'down' ? '내일 내릴 듯 ↓' : '');
export const canForecast = game => insightOf(game, 'player') >= coreAbilities.forecast.insight;
