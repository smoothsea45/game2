// 건물 내부 보기(C-7)의 순수 뷰: 어떤 내부인지, 더미 크기(장부 읽기), 안에 있는 사람의 자리·자세.
// DOM·Three 없음. 게임 상태는 읽기만 한다(엔진 규칙 변경 없음).
import {held, personView, places} from './simulation.mjs';
import {operationOf} from './engine/buildings.mjs';
import {recipes} from './data/recipes.mjs';
import {ownedUpgrades} from './engine/upgrades.mjs';

// 뜨기(지통 앞) → 말리기(건조판) 경계: 한 번 제작의 진행 비율.
export const DRY_AT = .7;
// 짐을 싣고 내리느라 문 앞에 서는 일.
const DOOR_TASKS = new Set(['waitPaper', 'delivery', 'barkDelivery', 'stock', 'toPickup', 'toBarkPickup']);

// 'workshop'(내 생산 건물) · 'rival'(남의 생산 건물) · 'market'(시전) · 'home'(본가) · null(내부 없음)
export function interiorKind(game, id) {
  const b = game.buildings?.[id];
  if (!b || !places[id] || b.type === 'lot') return null;
  if (b.type === 'home') return 'home';
  if (b.type === 'market') return 'market';
  if (!operationOf(game, id)) return null;
  return game.properties[id]?.owner === 'player' ? 'workshop' : 'rival';
}

const sum = (game, owner, place, role, list) => list.reduce((n, item) => n + held(game, {owner, place, role, item}), 0);

// 일하는 자리를 늘리는 개선: 한지 작업대 · 주막 큰 술독 · 떡집 떡판(interior.js STATION_UPS와 같은 목록).
const STATION_UPS = ['workbench', 'workbench2', 'bigJar', 'bigJar2', 'poundBoard', 'poundBoard2'];
// 지통(술독·솥) 수(E-5): 단 2부터 둘, 늘리는 개선마다 하나씩 더(최대 4).
export const vatCount = (game, id) => Math.min(4, (game.buildings[id].level >= 2 ? 2 : 1) + ownedUpgrades(game, id).filter(u => STATION_UPS.includes(u)).length);

// 더미에 쓸 수량(장부 값 그대로). level은 증축 단계(지통 개수).
export function interiorStock(game, id) {
  const kind = interiorKind(game, id);
  if (!kind) return null;
  const level = game.buildings[id].level ?? 1;
  if (kind === 'home') return {kind, level, coins: game.families.player.purse};
  if (kind === 'market') {
    return {kind, level, paper: sum(game, 'player', id, 'stall', ['paper', 'thickPaper', 'patternPaper']),
      bark: held(game, {owner: 'player', place: id, role: 'pickup', item: 'bark'})};
  }
  const ups = ownedUpgrades(game, id);
  const op = operationOf(game, id), owner = game.properties[id]?.owner, outputs = Object.keys(recipes[op.recipe].outputs);
  const products = [...new Set([...outputs, 'paper', 'thickPaper'])];
  return {kind, level, bark: held(game, {owner, place: id, role: 'shelf', item: op.buy.item}),
    paper: sum(game, owner, id, 'shelf', products), vats: vatCount(game, id), upgrades: [...ups], upKey: ups.join(',')};
}

// 안에 있는 사람(at === id)의 자리와 자세. slot: vat(지통 앞 뜨기) · dry(건조판 말리기) · counter(판매대) · door(문 앞 싣고 내리기) · rest
// index는 같은 자리 안 순번(지통 여러 개·여러 사람). mode는 3D 몸동작('work' 팔 흔들기 · 'idle').
export function interiorPoses(game, id) {
  const kind = interiorKind(game, id);
  if (!kind) return [];
  const out = [], count = {};
  const here = game.people.filter(p => p.at === id && p.sentence?.grade !== 'exile');
  // 공방 공동 작업(핵심 모드): 함께 일하면 번갈아 지통(뜨기)·건조판(말리기)에 선다. 혼자면 공수 70% 전엔 지통, 뒤엔 건조판.
  const crewCount = here.filter(p => personView(game, p).task === 'crew').length;
  let crewIndex = 0;
  for (const p of here) {
    const v = personView(game, p);
    let slot = 'rest', mode = 'idle', phase = 0;
    if (v.task === 'crew') {
      phase = v.duration > 0 ? Math.max(0, Math.min(1, 1 - v.remaining / v.duration)) : 0;
      const i = crewIndex++;
      slot = kind !== 'workshop' ? 'counter' : crewCount > 1 ? (i % 2 ? 'dry' : 'vat') : phase >= DRY_AT ? 'dry' : 'vat';
      mode = v.mode === 'work' ? 'work' : 'idle';
    } else if (v.mode === 'work' && v.task === 'craft') {
      phase = v.duration > 0 ? Math.max(0, Math.min(1, 1 - v.remaining / v.duration)) : 0;
      slot = kind === 'workshop' ? (phase >= DRY_AT ? 'dry' : 'vat') : 'counter';
      mode = 'work';
    } else if (v.mode === 'work') { slot = kind === 'workshop' ? 'vat' : 'counter'; mode = 'work'; }
    else if (v.cargo > 0 || DOOR_TASKS.has(v.task)) slot = 'door';
    const index = count[slot] ?? 0;
    count[slot] = index + 1;
    out.push({id: p.id, slot, index, mode, phase, task: v.task, cargo: v.cargo, cargoItem: v.cargoItem});
  }
  return out;
}

// 띠 버튼(내부 위 UI): 공방은 공방 시트의 큰 버튼, 그 밖은 기존 시트를 여는 버튼 하나.
export function interiorBand(game, id) {
  const kind = interiorKind(game, id);
  if (!kind) return null;
  const name = places[id].name;
  if (kind === 'workshop') return {kind, name, sheet: 'building', open: '자세히'};
  if (kind === 'market') return {kind, name, sheet: 'market', open: '사고팔기 → 시장 시트'};
  if (kind === 'home') return {kind, name, sheet: 'home', open: '가문 금고 → 본가 시트'};
  return {kind, name, sheet: 'place', open: '살펴보기 → 장소 정보'};
}
