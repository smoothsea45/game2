// core 일꾼 후보(E-3). 날마다 시전 "일꾼 시장"에 후보 3명이 선다. 후보는 씨앗 + 날짜로만 정한다(순수, 상태 rng를 쓰지 않는다).
// 상태 s.hiring = {day, taken: [i…]}(core 전용, 저장 v14 그대로: 없으면 기본값·full에 있으면 저장 거부). 날이 바뀌면 taken을 비운다.
import {activeScenario} from '../world.mjs';
import {coreMoney} from '../data/core-economy.mjs';
import {coreAbilities, coreAbilityKeys} from '../data/core-abilities.mjs';
import {defaultAbilities} from '../data/kin.mjs';
import {labor} from '../data/labor.mjs';
import {next, seedOf} from './random.mjs';
import {clock} from './steps.mjs';

// 원형 = (날 + i) % 3: 주 능력·모습·특성 후보
export const archetypes = [
  {kind: 'crafter', main: 'craft', look: 'apprentice', traits: ['deft', 'bright']},
  {kind: 'hauler', main: 'vigor', look: 'porter', traits: ['sturdy', 'swift']},
  {kind: 'trader', main: 'trade', look: 'porter', traits: ['shrewd', 'bright']}
];
const rules = coreAbilities.hire;

// 일당(푼) = wage × (1 + up·Σ(a−3)+ − down·Σ(3−a)+ + trait·특성 수), round 단위 반올림, 최소 wage × minWage.
export function wageOf(abilities, traits) {
  let up = 0, down = 0;
  for (const k of coreAbilityKeys) { const a = abilities[k] ?? 3; if (a > 3) up += a - 3; else down += 3 - a; }
  const raw = coreMoney.wage * (1 + rules.up * up - rules.down * down + rules.trait * traits.length);
  return Math.max(Math.round(coreMoney.wage * rules.minWage), Math.round(raw / rules.round) * rules.round);
}

export function candidatesOf(s, day = clock(s).day) {
  const state = {rng: (seedOf(activeScenario) + Math.imul(day, 0x3A5F1B27) + 0x7F4A7C15) >>> 0};
  const draw = n => Math.floor(next(state) * n);
  const names = [...labor.names];
  const out = [];
  for (let i = 0; i < rules.count; i++) {
    const arch = archetypes[(day + i) % archetypes.length];
    const abilities = defaultAbilities();
    abilities[arch.main] += 1 + draw(4);
    const others = coreAbilityKeys.filter(k => k !== arch.main);
    const second = others[draw(others.length)], secondGain = draw(3);
    const worse = draw(4) === 0, rest = others.filter(k => k !== second), third = rest[draw(rest.length)];
    abilities[second] += secondGain;
    if (worse) abilities[third] -= 1;
    const traits = draw(rules.traitChance) === 0 ? [arch.traits[draw(arch.traits.length)]] : [];
    const name = names.splice(draw(names.length), 1)[0];
    out.push({i, name, kind: arch.kind, look: arch.look, abilities, traits, wage: wageOf(abilities, traits)});
  }
  return out;
}

// ---- 상태 ---------------------------------------------------------------------
export const freshHiring = () => ({day: 1, taken: []});
// 오늘 이미 뽑힌 후보 번호(날이 바뀌었으면 없음). 읽기 전용.
export const takenToday = s => (s.hiring && s.hiring.day === clock(s).day ? s.hiring.taken : []);
// 오늘의 후보에서 아직 안 뽑힌 사람.
export const openCandidates = s => candidatesOf(s).filter(c => !takenToday(s).includes(c.i));
// 새 날이면 비운다(tick의 새 날 처리).
export function tickHiring(s) {
  const day = clock(s).day;
  if (!s.hiring) s.hiring = freshHiring();
  if (s.hiring.day !== day) s.hiring = {day, taken: []};
}
const isCount = n => Number.isSafeInteger(n) && n >= 0;
export function validHiring(s) {
  const core = s.mode === 'core';
  if (!core) return s.hiring === undefined;
  if (s.hiring === undefined) { s.hiring = {day: clock(s).day, taken: []}; return true; }
  const h = s.hiring;
  return Boolean(h) && typeof h === 'object' && Object.keys(h).length === 2 && Number.isSafeInteger(h.day) && h.day >= 1 && h.day <= clock(s).day
    && Array.isArray(h.taken) && h.taken.every(i => isCount(i) && i < rules.count) && new Set(h.taken).size === h.taken.length;
}
