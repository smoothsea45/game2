// 공작(6단계): 습격 판정(일회용 난수), 부상, 사건 기록(s.cases), 본 사람 모으기, 훼방, 호위 tick.
// 사건 s.cases[] = {id, crime, at, town, place, pos, culprit, family, victim, victimFamily, building, harm, loot, ruined, caught,
//   seen, found, inspected, suit, verdict}. 송사(탐문·검험·고소·재판)는 6-2의 court.mjs가 inspected·suit·verdict를 채운다.
// 이 모듈은 단계 assault·wreck을 등록한다(steps.mjs가 이 모듈을 부르지 않는다: 순환 방지). actions.mjs가 이 모듈을 불러 단계가 등록된다.
import {activeScenario, distance, places} from '../world.mjs';
import {neighbors} from '../data/neighbors.mjs';
import {law, words} from '../data/law.mjs';
import {walkerPoint} from '../walkers.mjs';
import {next as draw, seedOf} from './random.mjs';
import {exiled, hurt, sick} from './body.mjs';
import {address} from './ledger.mjs';
import {operationOf, outputsOf} from './buildings.mjs';
import {room} from './pack.mjs';
import {witnesses} from './relations.mjs';
import {spread} from './rumors.mjs';
import {recallGuard} from './payroll.mjs';
import {isPatrol, patrolsNear} from './patrol.mjs';
import {bindSlanderCase, carried, carryAddress, fillText, makePlan, assign, note, registerStep} from './steps.mjs';

const text = v => typeof v === 'string' && v.length > 0;
const personOf = (s, id) => s.people.find(p => p.id === id);
const playerFamily = s => Object.keys(s.families).find(id => !s.families[id].ai) ?? null;
const livingFamily = (s, id) => Object.hasOwn(s.families, id) && !Number.isFinite(s.families[id].extinct);

// ---- 읽기 도우미 ----------------------------------------------------------------
export const martialOf = p => p?.abilities?.martial ?? 3;
export const serving = p => Boolean(p.sentence);                      // 형 집행 중(court.mjs가 채운다)
// 지금 가장 가까운 장소의 id(길 위 사건의 고을을 정할 때).
export function nearestPlace(pos) {
  let best = null, least = Infinity;
  for (const id of Object.keys(places)) {
    const d = distance(pos, places[id]);
    if (d < least) { best = id; least = d; }
  }
  return best;
}
// 대상 가문의 호위꾼(job.as가 guard·escort, 앓지 않고 형 집행 중이 아님) 가운데 pos에서 guardRadius 안인 사람.
export function guardsNear(s, target, pos = target) {
  return s.people.filter(q => q !== target && q.family === target.family && ['guard', 'escort'].includes(q.job?.as)
    && !sick(q) && !serving(q) && distance(q, pos) <= law.fight.guardRadius);
}
// 습격 성공 확률. attack = 범인 무예, defense = 대상 무예 + 호위꾼 무예 합.
export function assaultOdds(s, thief, target) {
  const f = law.fight, guards = guardsNear(s, target);
  const attack = martialOf(thief), defense = martialOf(target) + guards.reduce((sum, g) => sum + martialOf(g), 0);
  const chance = Math.max(f.min, Math.min(f.max, f.base + f.step * (attack - defense)));
  return {attack, defense, guards, chance};
}
// 일회용 난수 한 번: 시나리오 씨앗 + 사건 순번. s.rng는 쓰지 않는다(낙점과 같은 방식, 곱수만 다르다).
export function assaultRoll(s) {
  return draw({rng: (seedOf(activeScenario) + Math.imul(s.counters.cases + 1, 0x27D4EB2F)) >>> 0});
}

// ---- 본 사람 --------------------------------------------------------------------
// 그 자리를 본 사람 id(순서 고정, 중복 없음). 장소면 witnesses, 길(place null)이면 반경 안 인물 + 이웃(walker 위치).
export function seenAt(s, {place, pos}, exclude = []) {
  let ids;
  if (place) ids = witnesses(s, place);
  else {
    const radius = law.fight.seenRadius;
    ids = s.people.filter(p => !exiled(p) && distance(p, pos) <= radius).map(p => p.id);
    for (const n of neighbors) {
      const w = walkerPoint(n.town, n.walker, s.time);
      if (w && distance(w, pos) <= radius) ids.push(n.id);
    }
  }
  ids.push(...patrolsNear(s, pos ?? places[place], law.patrol.seen));     // 포졸(7-2): 반경 안이면 본 사람
  return [...new Set(ids)].filter(id => !exclude.includes(id));
}

// ---- 사건 기록 --------------------------------------------------------------------
// 새 사건을 만들어 s.cases에 넣는다. seen·found를 모으고 소문 crime을 낸다. counters.cases는 난수를 쓴 뒤 올린다.
// rumor: false면 소문 crime을 내지 않는다(헐뜯기 사건은 소문 slander가 이미 있다).
export function recordCase(s, {crime, culprit, victim = null, victimFamily, building = null, harm = 0, loot = null, ruined = null, caught = false, rumor = true}) {
  const place = culprit.at ?? null, pos = {x: culprit.x, z: culprit.z};
  const raw = seenAt(s, {place, pos});
  const patrols = raw.filter(isPatrol);
  const near = patrols.length > 0 && patrolsNear(s, pos, law.patrol.caught).length > 0;
  const own = new Set(s.people.filter(q => q.family === culprit.family || q.family === victimFamily).map(q => q.id));
  // 매리(7-3): 혼처 후보는 증인으로 세지 않는다.
  const suitors = crime === 'slander' ? new Set(s.residents.map(r => r.id)) : null;
  const seen = raw.filter(id => !own.has(id) && !suitors?.has(id));
  const found = [...s.people.filter(q => q.family === victimFamily && q.id !== victim?.id && raw.includes(q.id)).map(q => q.id), ...patrols];
  // 포졸 반경 caught 안이면 현행범(매리는 말이라 붙잡지 않는다)
  if (near && crime !== 'slander') caught = true;
  const base = place ?? nearestPlace(pos);
  const c = {id: 'case-' + s.counters.cases, crime, at: s.time, town: places[base].town, place, pos, culprit: culprit.id, family: culprit.family,
    victim: victim?.id ?? null, victimFamily, building, harm, loot, ruined, caught, seen, found, inspected: null, asked: null, stay: null, suit: null, verdict: null};
  s.counters.cases += 1;
  s.cases.push(c);
  if (near && crime !== 'slander' && [culprit.family, victimFamily].includes(playerFamily(s))) note(s, words.patrolCaught);
  const heard = seen.filter(id => !isPatrol(id));      // 소문·호감에는 포졸을 넣지 않는다
  if (rumor && heard.length) spread(s, 'crime', {actor: culprit.family, about: victimFamily, place: base, seen: heard});
  return c;
}

// 끝난 사건(판결이 났거나 고소 없이 고소 기한이 지남) 중 최근 keep개만 남긴다. 새 날 첫 tick에 부른다.
// 고소 기한: 사건 뒤 720초(범인이 면책 관직에 있으면 임기 끝 stay부터 720초).
export const deadlineOf = c => Math.max(c.at, c.stay ?? c.at) + law.sue.window;
export const finished = (s, c) => (c.verdict !== null && !c.verdict.pending) || (c.suit === null && c.verdict === null && s.time > deadlineOf(c));
export function pruneCases(s) {
  let drop = s.cases.filter(c => finished(s, c)).length - law.fight.keep;
  if (drop > 0) s.cases = s.cases.filter(c => !finished(s, c) || drop-- <= 0);
}

// 헐뜯기 → 매리 사건(615초 뒤). steps.mjs의 단계 rumor가 이 갈고리를 부른다(순환 방지).
bindSlanderCase((s, p, family) => {
  if (s.time < law.from) return;
  recordCase(s, {crime: 'slander', culprit: p, victimFamily: family, rumor: false});
});

// ---- 습격(구타·강탈) ----------------------------------------------------------------
function assault(s, thief, {person, crime}) {
  const target = personOf(s, person);
  if (!target || serving(target) || target.family === thief.family || distance(thief, target) > law.fight.radius * 2) {
    note(s, fillText(words.missed, {name: thief.name}));
    return;
  }
  const odds = assaultOdds(s, thief, target), won = assaultRoll(s) < odds.chance;
  let harm = 0, loot = null, caught = false;
  if (won && crime === 'beat') {
    harm = hurt(target, law.fight.hurt + law.fight.hurtStep * Math.max(0, odds.attack - odds.defense));
    note(s, fillText(words.beatWon, {name: thief.name, target: target.name, harm: Math.round(harm)}));
  } else if (won) {
    harm = hurt(target, law.fight.robHurt);
    const item = Object.keys(carried(s, target))[0];
    if (item) {
      const qty = Math.min(carried(s, target)[item], room(s, thief, item));
      if (qty > 0) { s.ledger.move(carryAddress(target, item), carryAddress(thief, item), qty); loot = {item, qty}; }
    }
    note(s, fillText(words.robWon, {name: thief.name, target: target.name}));
  } else {
    hurt(thief, law.fight.backfire);
    caught = odds.guards.length > 0;
    note(s, fillText(crime === 'beat' ? words.beatLost : words.robLost, {name: thief.name, target: target.name}) + (caught ? ' ' + words.caught : ''));
  }
  recordCase(s, {crime, culprit: thief, victim: target, victimFamily: target.family, harm: Math.round(harm), loot, caught});
}
registerStep('assault', {
  wait: false,
  validate: step => text(step.person) && ['beat', 'rob'].includes(step.crime),
  run: (s, p, step) => { assault(s, p, step); }
});

// ---- 훼방 ---------------------------------------------------------------------------
// 그 건물을 지키는 호위꾼(job {as:'guard', place}, 앓지 않음)이 있는가.
export const guardOf = (s, place) => s.people.find(q => q.job?.as === 'guard' && q.job.place === place && !sick(q) && !serving(q)) ?? null;
// 훼방할 수 있는 건물: 다른 가문이 가진 운영 건물.
export const wreckable = (s, p, place) => Boolean(place) && Boolean(operationOf(s, place)) && livingFamily(s, s.properties[place]?.owner)
  && s.properties[place].owner !== p.family;
// 주인 선반에서 재고가 가장 많은 생산품 하나를 최대 qty개 망친다(장부 소모).
function wreck(s, p, {place}) {
  if (!wreckable(s, p, place) || guardOf(s, place)) { note(s, fillText(words.missed, {name: p.name})); return; }
  const owner = s.properties[place].owner;
  let best = null, most = 0;
  for (const item of outputsOf(s, place)) {
    const n = s.ledger.get(address(owner, place, 'shelf', item));
    if (n > most) { best = item; most = n; }
  }
  let ruined = null;
  if (best) {
    const qty = Math.min(law.wreck.qty, most);
    s.ledger.move(address(owner, place, 'shelf', best), null, qty);
    ruined = {item: best, qty};
  }
  note(s, fillText(words.wreckDone, {name: p.name, place: places[place].name}));
  recordCase(s, {crime: 'wreck', culprit: p, victimFamily: owner, building: place, ruined});
}
registerStep('wreck', {
  wait: false,
  validate: step => text(step.place) && Object.hasOwn(places, step.place),
  run: (s, p, step) => { wreck(s, p, step); }
});

// ---- 호위 tick ----------------------------------------------------------------------
// tick 6-c officeTick 다음, AI 앞. guard는 그 건물로 걸어가 서고, escort는 대상을 따라간다. escort 대상이 사라지면 직무를 푼다.
export function guardTick(s) {
  for (const p of s.people) {
    const as = p.job?.as;
    if (as !== 'guard' && as !== 'escort') continue;
    if (p.job.lent && p.job.lent.until <= s.time) recallGuard(s, p);      // 빌린 기간이 끝나면 호위패로 돌아간다(7-1)
    if (as === 'escort' && !personOf(s, p.job.person)) {
      p.plans = p.plans.filter(plan => plan.action !== 'escort');
      delete p.job;
      Object.assign(p, {status: '명령 대기', role: p.wage !== undefined ? '일꾼' : '가족'});
      continue;
    }
    if (p.plans.length || sick(p) || serving(p) || p.owed > 0) continue;
    if (as === 'guard') {
      const place = p.job.place;
      const steps = [...(p.at === place ? [] : [{kind: 'walk', to: place, tag: 'guard', interruptible: true, label: words.guard.replace('{place}', places[place].name) + ' 가는 중'}]),
        {kind: 'hold', tag: 'guard', interruptible: true, at: place, label: words.guard.replace('{place}', places[place].name)}];
      assign(s, p, makePlan('guard', steps));
    } else {
      const target = personOf(s, p.job.person);
      assign(s, p, makePlan('escort', [{kind: 'follow', tag: 'escort', person: target.id, interruptible: true, label: fillText(words.escort, {name: target.name})}]));
    }
  }
}
