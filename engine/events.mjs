// 사건(7-2): 철·날마다 한 사건(흉년·풍년·역병·사신 행차·장마·화재). 상태는 s.incidents {active, last, history}.
// 효과는 원본 데이터 위 보정 층: 시장·걷기가 아래 읽기 함수를 부르고, 활성 사건이 없으면 곧바로 기본값이다.
import {events, eventRules, eventWords} from '../data/events.mjs';
import {towns} from '../data/towns.mjs';
import {items} from '../data/items.mjs';
import {activeScenario, places} from '../world.mjs';
import {next as draw, seedOf} from './random.mjs';
import {address} from './ledger.mjs';
import {typeOf} from './buildings.mjs';
import {exiled, hurt} from './body.mjs';
import {townOfPerson} from './relations.mjs';
import {guardOf} from './crime.mjs';
import {clock, fillText, note} from './steps.mjs';

const DAY = 360;
export const seasonIndex = day => (((day - 1) % 4) + 4) % 4;
// 화재로 탄 물품 누계(물품 → 개수). 총량 검사 도구가 앞뒤 차이를 본다.
export const burnedItems = {};

const living = (s, id) => Object.hasOwn(s.families, id) && !Number.isFinite(s.families[id].extinct);
const townName = town => (town ? towns[town].name : eventWords.everywhere);

// 화재: 주인 있는 건물 중 선반 재고가 있는 곳 하나(난수)를 골라 선반 물품마다 일부를 태운다.
export function burn(s, state, townKey) {   // townKey: 사건이 난 고을(없으면 null)
  const candidates = [];
  for (const id of Object.keys(s.buildings)) {
    const owner = s.properties[id]?.owner;
    if (!owner || !living(s, owner) || !typeOf(s, id)?.storage?.includes('shelf')) continue;
    const stock = Object.keys(items).filter(item => s.ledger.get(address(owner, id, 'shelf', item)) > 0);
    if (stock.length) candidates.push({id, owner, stock});
  }
  const rule = events.fire.effect;
  if (!candidates.length) { note(s, fillText(eventWords.fireNone, {town: townName(townKey)})); return; }
  const hit = candidates[Math.floor(draw(state) * candidates.length)];
  const share = guardOf(s, hit.id) ? rule.guarded : rule.shelfLoss;
  let total = 0;
  for (const item of hit.stock) {
    const addr = address(hit.owner, hit.id, 'shelf', item);
    const n = Math.min(Math.floor(s.ledger.get(addr) * share), rule.itemCap ?? Infinity);
    if (n <= 0) continue;
    s.ledger.consume(addr, n);
    total += n; burnedItems[item] = (burnedItems[item] ?? 0) + n;
  }
  s.counters.burned += total;
  s.incidents.fire = {place: hit.id, time: s.time};
  note(s, fillText(eventWords.fire, {place: places[hit.id].name, n: total}));
}

function startEvent(s, day) {
  const state = {rng: (seedOf(activeScenario) + Math.imul(day, 0x165667B1)) >>> 0};
  if (draw(state) >= eventRules.chance) return;
  const season = seasonIndex(day), keys = Object.keys(events);
  const weights = keys.map(k => events[k].weight[season]), sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return;
  let roll = draw(state) * sum, key = keys[keys.length - 1];
  for (let i = 0; i < keys.length; i++) { roll -= weights[i]; if (roll < 0) { key = keys[i]; break; } }
  const def = events[key], townKeys = Object.keys(towns);
  let town = def.town === true ? townKeys[Math.floor(draw(state) * townKeys.length)] : typeof def.town === 'string' ? def.town : null;
  if (key === 'fire') burn(s, state, town);
  const entry = {key, day};
  if (def.days > 0) {
    const from = DAY * (day - 1) - 105;
    s.incidents.active.push({key, town, from, until: from + def.days * DAY});
    s.incidents.last = day + def.days - 1;
    note(s, fillText(eventWords.start, {town: townName(town), name: def.name}));
  } else s.incidents.last = day;
  s.counters.incidents += 1;
  s.incidents.history.push(entry);
  if (s.incidents.history.length > eventRules.keep) s.incidents.history.splice(0, s.incidents.history.length - eventRules.keep);
}

export function eventTick(s, oldTime, newDay) {
  const inc = s.incidents;
  if (!inc.active.length && !newDay) return;
  if (newDay) {
    for (let i = inc.active.length - 1; i >= 0; i--) {
      const a = inc.active[i];
      if (s.time < a.until) continue;
      inc.active.splice(i, 1);
      note(s, fillText(eventWords.end, {town: townName(a.town), name: events[a.key].name}));
    }
    const day = clock(s).day;
    if (day >= eventRules.from && !inc.active.length && day > inc.last + eventRules.gap) startEvent(s, day);
  }
  const every = eventRules.plagueEvery;
  if (Math.floor(s.time / every) === Math.floor(oldTime / every)) return;
  for (const a of inc.active) {
    const hp = events[a.key].effect.health;
    if (!hp || !(a.from <= s.time && s.time < a.until)) continue;
    for (const p of s.people) if (townOfPerson(p) === a.town && !exiled(p)) hurt(p, hp);
  }
}

export {baseShift, restockScale, needScale, paceScale} from './event-layer.mjs';

// ---- 읽기 -----------------------------------------------------------------------
export function eventsView(s) {
  const active = s.incidents.active.map(a => ({key: a.key, name: events[a.key].name, town: a.town, townName: townName(a.town), from: a.from, until: a.until,
    daysLeft: Math.max(0, Math.ceil((a.until - s.time) / DAY)), line: eventWords.lines[a.key]}));
  const history = s.incidents.history.slice().reverse().map(h => ({key: h.key, name: events[h.key].name, day: h.day}));
  return {active, history};
}
