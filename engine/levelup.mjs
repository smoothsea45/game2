// core 레벨업 카드(E-3). 경험치(growth.xp)는 쓰지 않고 누적만 하고, 단계(levelOf)를 넘은 만큼 카드 3장 중 하나를 고른다.
// levelChoices는 순수: 씨앗 + 사람 id + (고른 수 + 1)로만 정한다(상태 rng를 쓰지 않는다).
import {activeScenario} from '../world.mjs';
import {coreAbilityKeys, coreAbilityName} from '../data/core-abilities.mjs';
import {kin as kinRules, traits, traitKeys, traitRules} from '../data/kin.mjs';
import {next, seedOf} from './random.mjs';
import {pendingLevels} from './growth.mjs';
import {josa, note} from './steps.mjs';

const NUM_JOSA = ['', '이', '가', '이', '가', '가', '이', '이', '이', '가', '이'];   // 1~10 뒤에 붙는 이/가
const MAX = kinRules.abilityRange.max;
const hashOf = text => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0; };
const abilityOf = (p, key) => p.abilities?.[key] ?? kinRules.abilityRange.base;
// 이 사람의 "역할 능력": 가주 = 셈, 장인 = 손재주, 짐꾼 = 기력, 그 밖 = 손재주.
export const roleAbility = p => (p.head === true ? 'trade' : p.job?.as === 'hauler' ? 'vigor' : 'craft');

export function levelChoices(s, p) {
  if (!p?.growth) return [];
  const state = {rng: (seedOf(activeScenario) + hashOf(p.id) + Math.imul((p.growth.level ?? 0) + 1, 0x2C1B3C6D)) >>> 0};
  const open = coreAbilityKeys.filter(k => abilityOf(p, k) < MAX);
  const pickFrom = list => list[Math.floor(next(state) * list.length)];
  const card = key => ({kind: 'ability', key, from: abilityOf(p, key), to: abilityOf(p, key) + 1});
  const out = [];
  const role = roleAbility(p), first = open.includes(role) ? role : pickFrom(open);
  if (first === undefined) return out;
  out.push(card(first));
  const second = pickFrom(open.filter(k => k !== first));
  if (second !== undefined) out.push(card(second));
  const traitPool = traitKeys.filter(k => !p.traits?.includes(k));
  if ((p.traits?.length ?? 0) < traitRules.max && traitPool.length) out.push({kind: 'trait', key: pickFrom(traitPool)});
  else {
    const third = pickFrom(open.filter(k => k !== first && k !== second));
    if (third !== undefined) out.push(card(third));
  }
  return out;
}

// 고른 카드를 적용한다. 단계 +1(level). {ok, message}
export function applyLevelUp(s, p, pick) {
  if (pendingLevels(s, p) <= 0) return {ok: false, message: '고를 단계가 없습니다.'};
  const c = levelChoices(s, p)[pick];
  if (!c) return {ok: false, message: '카드를 고르세요.'};
  let text;
  if (c.kind === 'ability') {
    p.abilities[c.key] = c.to;
    const name = coreAbilityName[c.key];
    text = p.name + '의 ' + name + josa(name, '이/가') + ' ' + c.to + NUM_JOSA[c.to] + ' 되었다.';
  } else {
    (p.traits ??= []).push(c.key);
    const name = traits[c.key].name;
    text = p.name + josa(p.name, '이/가') + " '" + name + "' 특성을 얻었다.";
  }
  p.growth.level = (p.growth.level ?? 0) + 1;
  note(s, text);
  return {ok: true, message: text};
}
