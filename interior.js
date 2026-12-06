// 건물 내부 보기(C-7): 단면(cutaway) 셸 + 종류별 소품 + 일꾼 자리.
// 셸은 지붕·앞벽이 없는 한옥 몸채(뒷벽은 그대로, 옆벽은 반 높이로 잘림). 좌표는 architecture.js makeHanok과 같은 지역 좌표
// (앞 = +z, 뒤 = back). 그룹을 장소 모델 위치·회전에 놓는다. 더미 높이는 장부 수량(interiorStock)만 읽는다.
import * as T from './vendor/three.module.js';
import {places} from './world.mjs';

const C = {
  stone: 0xa8a18b, plaster: 0xe7d6ae, lowerWall: 0xbcb09a, aged: 0x634735, chestnut: 0x996946, wood: 0x865c3c,
  pale: 0xb58d60, cut: 0x4c3a2b, earth: 0xa18c6c, maru: 0xc49a66, water: 0x7f9a98, paper: 0xf5ecd2, paperEdge: 0xe2d4ae,
  bark: 0x8a6a44, barkTie: 0x5b4630, brass: 0xc7ab6e, jar: 0x795746, jarRim: 0x564333, cloth: 0x9d5448, sage: 0x687d64, coin: 0xb8934a,
  nuruk: 0xcdb87a, cake: 0xf1e4d0, cakeEdge: 0xd9a6a0, sack: 0xe0d3ac, sackTie: 0x7b6a45, liquorTop: 0xd8cfa6, soot: 0x3b3430, flame: 0xd9822b
};
const mats = new Map();
const mat = c => { if (!mats.has(c)) mats.set(c, new T.MeshLambertMaterial({color: c})); return mats.get(c); };
const cube = new T.BoxGeometry(1, 1, 1), drum = new T.CylinderGeometry(1, 1, 1, 10);
function box(g, x, y, z, w, h, d, c) {
  const m = new T.Mesh(cube, mat(c));
  m.position.set(x, y, z); m.scale.set(w, h, d); m.castShadow = true; m.receiveShadow = true; g.add(m);
  return m;
}
function cyl(g, x, y, z, r, h, c) {
  const m = new T.Mesh(drum, mat(c));
  m.position.set(x, y, z); m.scale.set(r, h, r);
  m.castShadow = true; m.receiveShadow = true; g.add(m);
  return m;
}

// 장소 모델 틀(architecture/landscape와 같은 값).
export function frameOf(id) {
  const p = places[id];
  if (p?.model) return {x: p.model.x, z: p.model.z, w: p.model.width, d: p.model.depth, r: p.model.rotation};
  if (p?.site) { const [x, z, w, d, r] = p.site; return {x, z, w, d, r}; }
  return null;
}
// makeHanok과 같은 몸채 치수.
const dims = f => {
  const solid = f.d * .73, back = -f.d * .42, front = back + solid, h = Math.max(1.43, Math.min(2.28, 1.43 + f.d * .105));
  return {solid, back, front, h, plinth: .23, floor: .27};
};

function shell(g, f, kind) {
  const {solid, back, front, h, plinth} = dims(f), w = f.w, mid = back + solid / 2, side = h * .42;
  box(g, 0, plinth / 2, 0, w + .1, plinth, f.d + .12, C.stone);
  box(g, 0, plinth + .02, mid, w - .14, .04, solid, kind === 'workshop' || kind === 'rival' ? C.earth : C.maru);
  box(g, 0, plinth + .02, front + (f.d / 2 - front) / 2, w, .06, f.d / 2 - front, C.pale);   // 툇마루
  // 뒷벽(높이 그대로) + 아래 돌띠 + 위 보
  box(g, 0, plinth + h / 2, back + .07, w - .14, h, .14, C.plaster);
  box(g, 0, plinth + .14, back + .09, w - .1, .28, .14, C.lowerWall);
  box(g, 0, plinth + h - .06, back + .07, w + .02, .16, .2, C.aged);
  // 옆벽은 반 높이로 잘림(잘린 면은 짙은 띠)
  for (const s of [-1, 1]) {
    box(g, s * (w / 2 - .14), plinth + side / 2, mid, .14, side, solid, C.plaster);
    box(g, s * (w / 2 - .14), plinth + side + .02, mid, .16, .04, solid + .02, C.cut);
    box(g, s * (w / 2 - .14), plinth + .14, mid, .16, .28, solid + .02, C.lowerWall);
  }
  // 기둥: 뒤는 끝까지, 앞은 앞벽이 걷힌 자리에 낮게 잘린 기둥
  const bays = Math.max(2, Math.round(w / 1.9)), gap = w / bays;
  for (let i = 0; i <= bays; i++) {
    const x = -w / 2 + i * gap;
    box(g, x, plinth + h / 2, back, .13, h, .14, C.chestnut);
    box(g, x, plinth + .3, front, .13, .6, .14, C.chestnut);
    box(g, x, plinth + .62, front, .16, .04, .17, C.cut);
  }
  return {back, front, w, floor: plinth + .04, h};
}

// 쌓는 더미: 같은 상자 여러 개를 높이만 바꾼다.
function stacks(g, spots, size, color, edge) {
  return spots.map(([x, z]) => {
    const s = box(g, x, 0, z, size[0], 1, size[1], color);
    const band = box(g, x, 0, z, size[0] + .02, .03, size[1] + .02, edge);
    s.visible = band.visible = false;
    return {s, band, y0: 0};
  });
}
function setStacks(list, qty, per, perHeight, floor) {
  let left = qty;
  for (const st of list) {
    const n = Math.min(per, Math.max(0, left)); left -= n;
    const h = n * perHeight;
    st.s.visible = st.band.visible = n > 0;
    if (n > 0) { st.s.scale.y = h; st.s.position.y = floor + h / 2; st.band.position.y = floor + h * .55; }
  }
}
// 닥 묶음: 누운 원기둥을 한 층 3개씩 쌓는다.
function bundles(g, x0, z0, count) {
  const list = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / 3), col = i % 3;
    const b = new T.Group(); b.position.set(x0 + (col - 1) * .27 + (row % 2) * .13, 0, z0); g.add(b);
    for (const [z, r, h, c] of [[0, .12, .72, C.bark], [.18, .127, .05, C.barkTie], [-.18, .127, .05, C.barkTie]])
      cyl(b, 0, 0, z, r, h, c).rotation.x = Math.PI / 2;   // 누운 묶음(앞뒤로 길게)
    b.userData.row = row; b.visible = false; list.push(b);
  }
  return list;
}
// 쌀자루(주막·떡집 재료): 닥 묶음 자리에 한 층 3개씩 쌓는다.
function sacks(g, x0, z0, count) {
  const list = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / 3), col = i % 3;
    const b = new T.Group(); b.position.set(x0 + (col - 1) * .42 + (row % 2) * .1, 0, z0); g.add(b);
    box(b, 0, 0, 0, .4, .22, .32, C.sack); box(b, 0, .11, 0, .22, .03, .1, C.sackTie);
    b.userData.row = row; b.visible = false; list.push(b);
  }
  return list;
}
function chest(g, x, z, floor) {
  box(g, x, floor + .3, z, .9, .6, .55, C.wood);
  box(g, x, floor + .62, z, .94, .06, .58, C.aged);
  box(g, x, floor + .42, z + .28, .16, .14, .03, C.brass);
  for (const s of [-1, 1]) box(g, x + s * .3, floor + .3, z + .28, .05, .55, .02, C.brass);
}
function jar(g, x, z, floor, s) {
  cyl(g, x, floor + .22 * s, z, .28 * s, .42 * s, C.jar);
  cyl(g, x, floor + .48 * s, z, .2 * s, .1 * s, C.jarRim);
}

// 일하는 자리를 늘리는 개선(한지 작업대·주막 큰 술독·떡집 떡판). interior-view.mjs vatCount와 같은 목록.
const STATION_UPS = ['workbench', 'workbench2', 'bigJar', 'bigJar2', 'poundBoard', 'poundBoard2'];
// 주막·떡집 개선 소품(E-6): 누룩방·독 창고·소줏고리 / 큰 시루·쌀 광·약과판. 판매대는 props 공통.
function foodProps(g, ups, sh, style) {
  const {back, floor} = sh, has = id => ups.includes(id), wall = back + .32;
  const nurukDiscs = (y, x0) => { for (let i = 0; i < 4; i++) cyl(g, x0 + i * .3, floor + y + .06, wall, .12, .06, C.nuruk); };
  if (has('nurukRoom')) { box(g, -1.0, floor + .7, wall, 1.4, .05, .38, C.aged); nurukDiscs(.7, -1.45); for (const x of [-1.7, -.3]) box(g, x, floor + .35, wall, .06, .7, .3, C.chestnut); }
  if (has('nurukRoom2')) { box(g, -1.0, floor + 1.15, wall, 1.4, .05, .38, C.aged); nurukDiscs(1.15, -1.45); }
  if (has('jarStore')) for (const x of [-2.0, -1.5, -1.0]) jar(g, x, back + .95, floor, .8);
  if (has('jarStore2')) for (const x of [-2.0, -1.5, -1.0]) jar(g, x, back + 1.4, floor, .7);
  if (has('sojuStill')) {   // 소줏고리: 솥 위에 고리를 얹은 증류기
    box(g, .6, floor + .2, back + .8, .8, .4, .6, C.lowerWall);
    cyl(g, .6, floor + .55, back + .8, .3, .3, C.soot); cyl(g, .6, floor + .85, back + .8, .22, .32, C.jar); cyl(g, .6, floor + 1.08, back + .8, .26, .06, C.jarRim);
    cyl(g, 1.0, floor + .5, back + .8, .08, .28, C.brass).rotation.z = Math.PI / 2;
  }
  if (has('bigSiru')) { box(g, .5, floor + .17, back + .85, .9, .34, .7, C.lowerWall); cyl(g, .5, floor + .5, back + .85, .34, .32, C.soot); cyl(g, .5, floor + .85, back + .85, .3, .4, C.pale); }
  if (has('bigSiru2')) { box(g, 1.5, floor + .17, back + .85, .9, .34, .7, C.lowerWall); cyl(g, 1.5, floor + .5, back + .85, .34, .32, C.soot); cyl(g, 1.5, floor + .85, back + .85, .3, .4, C.pale); }
  if (has('riceStore')) { box(g, -1.0, floor + .55, wall, 1.5, .05, .38, C.aged); for (const x of [-1.5, -.9, -.3]) box(g, x, floor + .55 + .15, wall, .4, .24, .3, C.sack); }
  if (has('riceStore2')) { box(g, -1.0, floor + 1.0, wall, 1.5, .05, .38, C.aged); for (const x of [-1.5, -.9, -.3]) box(g, x, floor + 1.0 + .15, wall, .4, .24, .3, C.sack); }
  if (has('yakgwaMold')) {   // 약과판: 꽃무늬 틀을 새긴 나무판
    box(g, .3, floor + .85, back + .3, .9, 1.1, .08, C.chestnut);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cyl(g, .3 - .26 + j * .26, floor + .55 + i * .26, back + .36, .08, .03, C.cakeEdge).rotation.x = Math.PI / 2;
  }
}

// 개선 소품(E-5): 산 개선마다 공방 안에 놓인다. 키는 data/core-upgrades.mjs prop. 지통(작업대)은 furnish가 따로 늘린다.
function props(g, ups, sh, style) {
  const {back, front, floor} = sh, has = id => ups.includes(id), wall = back + .32;
  if (style === 'brewery' || style === 'riceCake') foodProps(g, ups, sh, style);
  // 발틀 개량: 여분의 발틀(틀 + 젖은 종이) 하나씩 뒷벽에 세워 둔다
  ['balTeul', 'balTeul2'].forEach((id, i) => {
    if (!has(id)) return;
    const frame = new T.Group(); frame.position.set(.55 + i * .55, floor, back + .75); frame.rotation.x = -.18; g.add(frame);
    box(frame, 0, .45, 0, .46, .9, .04, C.pale);
    box(frame, 0, .45, .03, .38, .8, .012, C.paper);
  });
  // 창고 확장: 뒷벽 선반(재료 묶음·항아리)
  if (has('storeroom')) {
    for (const y of [.55, .95]) box(g, -1.0, floor + y, wall, 1.5, .05, .38, C.aged);
    for (const x of [-1.6, -.4]) box(g, x, floor + .55 + .17, wall, .3, .3, .28, C.barkTie);
    jar(g, -1.0, wall, floor + .95 - .1, .6);
  }
  if (has('storeroom2')) {
    box(g, -1.0, floor + 1.35, wall, 1.5, .05, .38, C.aged);
    for (const x of [-1.5, -.9, -.3]) box(g, x, floor + 1.35 + .15, wall, .3, .26, .28, C.paper);
    for (const x of [-1.7, -.3]) box(g, x, floor + .5 * .5, wall, .06, .5, .3, C.chestnut);
  }
  // 능화판: 무늬를 새긴 판(뒷벽에 세움)
  if (has('patternBoard')) {
    box(g, .3, floor + .85, back + .3, .9, 1.1, .08, C.chestnut);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) box(g, .3 - .26 + j * .26, floor + .52 + i * .26, back + .36, .14, .14, .02, C.cut);
  }
  // 판매칸·큰 판매대: 툇마루 앞 판매대
  const counter = (x, w) => {
    box(g, x, floor + .45, front + .5, w, .08, .5, C.pale);
    for (const s of [-1, 1]) box(g, x + s * (w / 2 - .1), floor + .22, front + .5, .08, .44, .44, C.aged);
    box(g, x, floor + .5, front + .5, w - .12, .02, .4, C.cloth);
    for (let i = 0; i < 3; i++) box(g, x - w / 3 + i * (w / 3), floor + .55, front + .5, .3, .06, .24, C.paper);
  };
  if (has('counterStall')) counter(-2.2, 1.3);
  if (has('bigCounter')) counter(-.95, 1.3);
}

// kind별 소품과 자리(지역 좌표). slots[slot](index) → [x, z, heading(지역)]
function furnish(g, kind, sh, level, ups = [], style = 'paperShop') {
  const {back, front, w, floor} = sh, parts = {kind, floor, moulds: [], boards: [], bundles: [], paper: [], coins: [], rocking: []};
  const rest = i => [-w / 2 + .8 + i * .6, front - .45, 0];
  const door = i => [.2 + i * .6, front + .35, 0];
  const brew = style === 'brewery', cake = style === 'riceCake';
  if (kind === 'workshop') {
    // 지통: 단 2부터 둘, 작업대(E-5)마다 하나씩 더(최대 4). 많으면 좁게.
    const extra = ups.filter(u => STATION_UPS.includes(u)).length, count = Math.min(4, (level >= 2 ? 2 : 1) + extra);
    const vats = [[-1.0], [-1.75, -.25], [-2.45, -1.3, -.15], [-2.55, -1.6, -.65, .3]][count - 1], vw = [1.35, 1.35, 1.1, .9][count - 1], k = vw / 1.35;
    for (const vx of vats) {
      if (brew) {   // 술독: 큰 독 + 젓는 막대
        cyl(g, vx, floor + .4, -.1, .42 * k, .8, C.jar); cyl(g, vx, floor + .82, -.1, .36 * k, .08, C.jarRim); cyl(g, vx, floor + .84, -.1, .3 * k, .02, C.liquorTop);
        const rod = new T.Group(); rod.position.set(vx, floor + .92, .1); g.add(rod); box(rod, 0, .3, 0, .06, .9, .06, C.wood);
        rod.userData = {rx: 0, y: floor + .92, z: .1, wy: floor + .92, wz: .1}; parts.moulds.push(rod);
        continue;
      }
      if (cake) {   // 솥 위에 시루: 쪄낼 때 뚜껑이 들썩인다
        box(g, vx, floor + .18, -.1, .95 * k, .36, .8, C.lowerWall); cyl(g, vx, floor + .5, -.1, .4 * k, .28, C.soot);
        cyl(g, vx, floor + .84, -.1, .37 * k, .4, C.pale); cyl(g, vx, floor + .66, -.1, .39 * k, .04, C.sackTie);
        const lid = new T.Group(); lid.position.set(vx, floor + 1.06, -.1); g.add(lid); cyl(lid, 0, 0, 0, .4 * k, .06, C.aged); cyl(lid, 0, .06, 0, .06, .06, C.chestnut);
        lid.userData = {rx: 0, y: floor + 1.06, z: -.1, wy: floor + 1.06, wz: -.1}; parts.moulds.push(lid);
        continue;
      }
      box(g, vx, floor + .35, -.1, vw, .7, .9, C.wood);
      for (const y of [.14, .56]) box(g, vx, floor + y, -.1, vw + .03, .05, .93, C.aged);
      box(g, vx, floor + .68, -.1, vw - .15, .02, .76, C.water);
      const mould = new T.Group(); mould.position.set(vx, floor + .74, .3); g.add(mould);
      box(mould, 0, 0, 0, .92 * k, .045, .56, C.pale);
      box(mould, 0, .025, 0, .82 * k, .01, .46, C.paper);
      mould.rotation.x = -.5; mould.userData = {rx: -.5, y: floor + .74, z: .3, wy: floor + .76, wz: -.4}; parts.moulds.push(mould);
    }
    // 건조판: 뒷벽에 기댄 판 두 장, 마르는 종이
    const bx = [w / 2 - 1.9, w / 2 - .9];
    for (const x of bx) {
      const board = new T.Group(); board.position.set(x, floor, back + .3); board.rotation.x = -.12; g.add(board);
      box(board, 0, .7, 0, .82, 1.3, .05, C.pale);
      if (brew || cake) {   // 주막: 누룩 선반 / 떡집: 떡 식힘 선반
        const sheet = new T.Group(); sheet.visible = false; board.add(sheet);
        for (const y of [.35, .75, 1.15]) {
          box(board, 0, y, .1, .8, .04, .24, C.aged);
          for (let j = 0; j < 3; j++) box(sheet, -.25 + j * .25, y + .08, .1, .2, .1, .18, brew ? C.nuruk : C.cake);
        }
        parts.boards.push(sheet);
        continue;
      }
      const sheet = box(board, 0, .78, .04, .66, .9, .012, C.paper); sheet.visible = false;
      parts.boards.push(sheet);
    }
    parts.bundles = brew || cake ? sacks(g, -w / 2 + .75, back + .55, 15) : bundles(g, -w / 2 + .75, back + .55, 15);
    parts.paper = brew ? stacks(g, [[w / 2 - .7, front - .55], [w / 2 - 1.4, front - .55], [w / 2 - .7, front - 1.15]], [.4, .4], C.jar, C.jarRim)
      : cake ? stacks(g, [[w / 2 - .7, front - .55], [w / 2 - 1.4, front - .55], [w / 2 - .7, front - 1.15]], [.58, .42], C.cake, C.cakeEdge)
      : stacks(g, [[w / 2 - .7, front - .55], [w / 2 - 1.4, front - .55], [w / 2 - .7, front - 1.15]], [.58, .42], C.paper, C.paperEdge);
    if (brew) { box(g, -w / 2 + 1.9, floor + .2, front - .7, 1.0, .4, .6, C.lowerWall); cyl(g, -w / 2 + 1.9, floor + .55, front - .7, .36, .3, C.soot); }   // 솥
    if (cake) { box(g, -w / 2 + 1.6, floor + .22, front - .75, 1.3, .22, .6, C.wood); cyl(g, -w / 2 + 1.0, floor + .5, front - .75, .06, .6, C.chestnut).rotation.z = Math.PI / 2; }   // 안반과 떡메
    props(g, ups, sh, style);
    parts.slots = {
      vat: i => [vats[Math.min(i, vats.length - 1)] + Math.max(0, i - vats.length + 1) * .5, -.95, 0],   // 지통 뒤에서 앞(카메라)을 보고 뜬다
      dry: i => [bx[i % 2] - .05, back + 1.05, Math.PI],
      counter: i => [vats[0] + .6 * i, -.95, 0],
      door, rest
    };
  } else if (kind === 'market' || kind === 'rival') {
    const tw = Math.min(3.4, w * .55);
    box(g, 0, floor + .42, front - .55, tw, .08, .62, C.pale);
    for (const s of [-1, 1]) box(g, s * (tw / 2 - .12), floor + .2, front - .55, .1, .4, .5, C.aged);
    box(g, 0, floor + .47, front - .55, tw - .2, .02, .5, kind === 'market' ? C.cloth : C.sage);
    parts.paper = stacks(g, [[-tw / 4, front - .55], [tw / 4, front - .55], [0, front - .55]], [.55, .4], C.paper, C.paperEdge);
    parts.paperFloor = floor + .48;
    chest(g, w / 2 - .9, back + .55, floor);
    parts.bundles = kind === 'market' ? bundles(g, -w / 2 + .8, back + .55, 9) : [];
    if (kind === 'rival') { // 뒤편 선반에 종이 두루마리
      box(g, -w / 2 + 1.2, floor + .9, back + .3, 1.4, .06, .4, C.aged);
      box(g, -w / 2 + 1.2, floor + .45, back + .3, 1.4, .06, .4, C.aged);
    }
    parts.slots = {counter: i => [-.5 + i * .8, front - 1.25, 0], vat: i => [-.5 + i * .8, front - 1.25, 0], dry: i => [.4 + i * .6, front - 1.25, 0], door, rest};
  } else {
    // 본가: 금고(엽전 더미), 장독대, 밥상과 방석
    chest(g, w / 2 - 1.0, back + .5, floor);
    for (let i = 0; i < 12; i++) {
      const c = cyl(g, w / 2 - 1.75 + (i % 4) * .14, floor + .04 + Math.floor(i / 4) * .05, back + .75 + (i % 2) * .05, .1, .04, C.coin);
      c.visible = false; parts.coins.push(c);
    }
    jar(g, -w / 2 + .7, back + .55, floor, 1); jar(g, -w / 2 + 1.3, back + .5, floor, .8);
    box(g, -.2, floor + .22, -.1, 1.1, .05, .7, C.wood);
    for (const s of [-1, 1]) box(g, -.2 + s * .45, floor + .1, -.1, .06, .2, .6, C.aged);
    for (const [x, z] of [[-.2, .55], [-1.05, -.1], [.65, -.1]]) box(g, x, floor + .03, z, .5, .05, .5, C.cloth);
    parts.slots = {rest: i => [[-.2, .55, Math.PI], [-1.05, -.1, Math.PI / 2], [.65, -.1, -Math.PI / 2]][i % 3].map((v, k) => k === 0 && i >= 3 ? v + .4 : v), counter: i => [w / 2 - 1.0 + i * .5, back + 1.1, Math.PI], door};
    parts.slots.vat = parts.slots.dry = parts.slots.counter;
  }
  return parts;
}

export function createInterior(scene) {
  const root = new T.Group(); root.name = 'interior'; root.visible = false; scene.add(root);
  let current = null;
  function build(id, kind, level, ups = [], style) {
    const f = frameOf(id);
    if (!f) return null;
    const g = new T.Group(); g.position.set(f.x, .03, f.z); g.rotation.y = f.r;
    const sh = shell(g, f, kind), parts = furnish(g, kind, sh, level, ups, style);
    return {id, kind, level, style, upKey: ups.join(','), f, g, parts};
  }
  function clear() {
    if (!current) return;
    root.remove(current.g);
    current.g.traverse(o => { if (o.geometry && o.geometry !== cube && o.geometry !== drum) o.geometry.dispose(); });
    current = null;
  }
  // 지역 → 세계 좌표(장소 모델 회전과 같은 식).
  function world(lx, lz, lh = 0) {
    const {x, z, r} = current.f, c = Math.cos(r), s = Math.sin(r);
    return {x: x + lx * c + lz * s, z: z - lx * s + lz * c, heading: lh + r};
  }
  return {
    enter(id, kind, level = 1, ups = [], style) {
      if (current && current.id === id && current.level === level && current.upKey === ups.join(',') && current.style === style) { root.visible = true; return frameOf(id); }
      clear();
      current = build(id, kind, level, ups, style);
      if (!current) return null;
      root.add(current.g); root.visible = true;
      return current.f;
    },
    leave() { clear(); root.visible = false; },
    get id() { return current?.id ?? null; },
    // stock: interiorStock, poses: interiorPoses, actors: 장면에 그릴 인물(자리 덮어씀)
    update(stock, poses, actors, seconds) {
      if (!current) return;
      const p = current.parts;
      if (stock && (stock.level !== current.level || (stock.upKey ?? '') !== current.upKey) && (p.kind === 'workshop')) { this.enter(current.id, current.kind, stock.level, stock.upgrades ?? [], current.style); return this.update(stock, poses, actors, seconds); }
      if (p.paper.length) {
        if (p.kind === 'workshop') setStacks(p.paper, stock?.paper ?? 0, 32, .022, p.floor);
        else setStacks(p.paper, stock?.paper ?? 0, 24, .02, p.paperFloor);
      }
      const bark = stock?.bark ?? 0;
      p.bundles.forEach((b, i) => {
        b.visible = i < Math.min(bark, p.bundles.length);
        b.position.y = p.floor + .13 + b.userData.row * .22;
      });
      const coins = Math.min(p.coins.length, Math.ceil((stock?.coins ?? 0) / 60));
      p.coins.forEach((c, i) => { c.visible = i < coins; });
      // 일꾼 자리·자세. 뜨는 사람 앞 발틀은 흔들고, 말리는 사람 앞 판엔 종이를 붙인다.
      const dipping = new Set(), drying = new Set();
      for (const pose of poses ?? []) {
        const a = actors.find(x => x.id === pose.id);
        if (!a) continue;
        const slot = p.slots[pose.slot] ?? p.slots.rest, [lx, lz, lh] = slot(pose.index);
        Object.assign(a, world(lx, lz, lh), {mode: pose.mode, inside: true});
        if (pose.slot === 'vat') dipping.add(Math.min(pose.index, p.moulds.length - 1));
        if (pose.slot === 'dry') drying.add(pose.index % 2);
      }
      p.moulds.forEach((m, i) => {
        // 뜨기: 발틀을 물에 담갔다 들어 앞뒤로 흔든다(일꾼 팔 박자와 같은 3.65).
        const u = m.userData;
        if (dipping.has(i)) { const beat = Math.sin(seconds * 3.65); m.rotation.x = beat * .18; m.position.y = u.wy + Math.max(0, beat) * .14; m.position.z = u.wz; }
        else { m.rotation.x = u.rx; m.position.y = u.y; m.position.z = u.z; }
      });
      p.boards.forEach((s, i) => { s.visible = drying.has(i) || (stock?.paper ?? 0) > i * 6; });
    }
  };
}
