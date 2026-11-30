// 변동 떠오름(3.7-1). 장부 스냅숏의 차이를 장면 위 칩(아이콘 + ±수치)으로 보여 준다. 화면만, 엔진·저장 불변.
// 앵커: place:<건물id>(그 장소의 내 재고), person:<인물id>(든 짐 + 가주는 곡식 지갑).
import {icon, itemIcon} from './icons.js';

export const PURSE = 'purse';
export const anchorIcon = item => item === PURSE ? 'grain' : itemIcon(item);

// {앵커: {물품|purse: 수량}}. 장부는 내 가문 몫만 읽는다(한 번에 entries 한 번 + 지갑).
export function snapshotOf(game, headId = null) {
  const out = {};
  const put = (anchor, item, n) => { const row = out[anchor] ??= {}; row[item] = (row[item] ?? 0) + n; };
  for (const e of game.ledger.entries({owner: 'player'})) {
    if (e.place) put('place:' + e.place, e.item, e.quantity);
    else put('person:' + e.role, e.item, e.quantity);
  }
  if (headId) put('person:' + headId, PURSE, game.families.player.purse);
  return out;
}

// 이전 -> 지금 변동 목록. 앵커 이름순·물품 이름순이라 항상 같은 순서.
export function diffSnapshots(prev, next) {
  const out = [];
  for (const anchor of [...new Set([...Object.keys(prev), ...Object.keys(next)])].sort()) {
    const a = prev[anchor] ?? {}, b = next[anchor] ?? {};
    for (const item of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
      const delta = (b[item] ?? 0) - (a[item] ?? 0);
      if (delta) out.push({anchor, item, delta});
    }
  }
  return out;
}
export const deltaText = n => (n > 0 ? '+' : '−') + Math.abs(n);

const LIFE = 1200, MAX_GROUPS = 10, EDGE_L = 4, EDGE_R = 52;

// layer: 장면 위 겹침 층(pointer-events 없음). locate(anchor) -> {x, y} | null (화면 밖이면 null).
export function createFloaters(layer, locate, {clock = () => performance.now(), setTimer = setTimeout, clearTimer = clearTimeout} = {}) {
  const groups = new Map();      // anchor -> {node, chips: Map(item -> {node, delta}), timer, x, y}
  let prev = null, who = null, whoHead = null;
  const drop = anchor => {
    const g = groups.get(anchor); if (!g) return;
    clearTimer(g.timer); g.node.remove(); groups.delete(anchor);
  };
  // 이미 떠 있는 다른 묶음과 겹치면 위로 쌓는다.
  const place = (anchor, x, y) => {
    for (let i = 0; i < 4; i++) {
      const hit = [...groups].some(([a, g]) => a !== anchor && Math.abs(g.x - x) < 80 && Math.abs(g.y - y) < 22);
      if (!hit) break;
      y -= 24;
    }
    return y;
  };
  function emit(anchor, deltas) {
    const at = locate(anchor);
    if (!at) return;
    let g = groups.get(anchor);
    if (!g) {
      if (groups.size >= MAX_GROUPS) drop(groups.keys().next().value);
      const node = document.createElement('div'); node.className = 'float-group';
      layer.append(node);
      g = {node, chips: new Map(), timer: null, x: 0, y: 0};
      groups.set(anchor, g);
    }
    for (const {item, delta} of deltas) {
      let chip = g.chips.get(item);
      if (!chip) {
        const node = document.createElement('span'); node.className = 'float-chip';
        node.append(icon(anchorIcon(item)), document.createElement('b'));
        g.node.append(node);
        chip = {node, delta: 0}; g.chips.set(item, chip);
      }
      chip.delta += delta;
      if (!chip.delta) { chip.node.remove(); g.chips.delete(item); continue; }
      chip.node.dataset.sign = chip.delta > 0 ? 'up' : 'down';
      chip.node.lastChild.textContent = deltaText(chip.delta);
      chip.node.style.animation = 'none'; void chip.node.offsetWidth; chip.node.style.animation = '';
    }
    clearTimer(g.timer);
    if (!g.chips.size) { drop(anchor); return; }
    // 묶음이 화면 가장자리·오른쪽 시점 조작 열에 잘리지 않게 x를 맞추고, 겹치면 위로 쌓는다.
    const half = (g.node.offsetWidth || 0) / 2, room = layer.clientWidth || Infinity;
    g.x = Math.min(Math.max(at.x, half + EDGE_L), room - half - EDGE_R);
    g.y = place(anchor, g.x, at.y);
    g.node.style.left = Math.round(g.x) + 'px'; g.node.style.top = Math.round(g.y) + 'px';
    g.timer = setTimer(() => drop(anchor), LIFE);
  }
  return {
    // 기준만 잡고 그리지 않는다(불러오기·새 게임·체험 전환 직후).
    reset(game, headId) {
      for (const a of [...groups.keys()]) drop(a);
      prev = game ? snapshotOf(game, headId) : null; who = game ?? null; whoHead = headId ?? null;
    },
    update(game, headId) {
      if (game !== who || !prev || headId !== whoHead) { this.reset(game, headId); return 0; }
      const next = snapshotOf(game, headId), diff = diffSnapshots(prev, next);
      prev = next;
      const byAnchor = new Map();
      for (const d of diff) (byAnchor.get(d.anchor) ?? byAnchor.set(d.anchor, []).get(d.anchor)).push(d);
      for (const [anchor, list] of byAnchor) emit(anchor, list);
      return diff.length;
    },
    count: () => groups.size,
    now: clock
  };
}
