// 7-6 장면 부가물: 수레 4종·포졸·장마 비·화재 연기·호위패 표식. 형상·재질은 한 번만 만들고 프레임마다 새로 만들지 않는다.
// 비·연기 움직임은 정점 셰이더가 하므로 CPU 비용이 없다. 낮은 화질에서는 입자 수를 줄인다.
import * as T from './vendor/three.module.js';
import {simpleGeometry, sharedMaterial, cartGeometry, cartBack, guardTokenGeometry} from './characters.js';
import {patrolAt} from './engine/patrol.mjs';
import {places} from './world.mjs';
import {carts} from './data/vehicles.mjs';
import {law} from './data/law.mjs';
import {activeCards} from './engine/cards.mjs';
import {farmCartPoses} from './engine/npc.mjs';
import {counterVisitors} from './counter-visitors.mjs';

const CART_CAP = 8, TOKEN_CAP = 32, SMOKE_SECONDS = 150;
const VISITOR_CAP = 12, CROWD_MAX = 14, SHEET_CAP = 96, WALK_SECONDS = 5.5;
// 종이 더미 색(물품별). 낱장은 얇은 판이라 InstancedMesh 하나로 그린다.
const SHEET_COLOR = {paper: '#f6efdb', thickPaper: '#d9c08c', patternPaper: '#e7d2d0', bark: '#a7835a'};
const rnd = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const ease = u => u * u * (3 - 2 * u);
const TOKEN_COLOR = {guard: new T.Color('#c0392b'), lent: new T.Color('#2f6fb8'), escort: new T.Color('#d8a31f')};

function rainMaterial() {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: {uTime: {value: 0}, uCenter: {value: new T.Vector3()}, uColor: {value: new T.Color('#d3e3f0')}},
    vertexShader: `
      attribute vec3 aSeed; attribute float aEnd;
      uniform float uTime; uniform vec3 uCenter;
      varying float vEnd;
      void main(){
        const float W = 76.0, D = 56.0, H = 30.0;
        float x = uCenter.x + mod(aSeed.x * W - uCenter.x, W) - W * .5;
        float z = uCenter.z + mod(aSeed.z * D - uCenter.z, D) - D * .5;
        float y = mod(aSeed.y * H - uTime * (17.0 + aSeed.x * 6.0), H);
        vec3 p = vec3(x + aEnd * .3, y + aEnd * 1.3, z);
        vEnd = aEnd;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uColor; varying float vEnd;
      void main(){ gl_FragColor = vec4(uColor, mix(.25, .75, vEnd)); }`
  });
}

function smokeMaterial() {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: {uTime: {value: 0}, uOrigin: {value: new T.Vector3()}, uPx: {value: 8}, uFade: {value: 1}},
    vertexShader: `
      attribute vec3 aSeed;
      uniform float uTime, uPx; uniform vec3 uOrigin;
      varying float vAge;
      void main(){
        float age = fract(uTime * .11 + aSeed.x);
        vec3 p = uOrigin + vec3((aSeed.y - .5) * 1.8 + age * 2.2 + sin(uTime + aSeed.z * 9.0) * .4, 2.6 + age * 9.0, (aSeed.z - .5) * 1.8);
        vAge = age;
        gl_PointSize = uPx * (1.4 + age * 4.2);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform float uFade; varying float vAge;
      void main(){
        float d = length(gl_PointCoord - .5) * 2.0;
        if (d > 1.0) discard;
        vec3 c = mix(vec3(.95, .5, .18), vec3(.3, .29, .28), smoothstep(.0, .35, vAge));
        gl_FragColor = vec4(c, (1.0 - vAge) * (1.0 - d * d) * .62 * uFade);
      }`
  });
}

export function createSceneExtras(scene, {low = false} = {}) {
  // 수레: 종류마다 한 InstancedMesh.
  const cartMeshes = {};
  for (const kind of Object.keys(carts)) {
    const mesh = new T.InstancedMesh(cartGeometry(kind), sharedMaterial, CART_CAP);
    mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true; mesh.count = 0; scene.add(mesh);
    cartMeshes[kind] = mesh;
  }
  const cartMat = new T.Matrix4();

  // 포졸: 고을마다 한 명. 쉬는 자세 형상을 인스턴스 하나로 그린다(걸을 때는 위아래로 가볍게 흔들림).
  const patrolTowns = Object.keys(law.patrol.routes);
  const patrolMesh = new T.InstancedMesh(simpleGeometry('patrol'), sharedMaterial, patrolTowns.length);
  patrolMesh.name = 'patrols'; patrolMesh.frustumCulled = false; patrolMesh.castShadow = true; patrolMesh.receiveShadow = true;
  patrolMesh.count = patrolTowns.length; scene.add(patrolMesh);
  const patrolMat = new T.Matrix4();

  // 호위패 표식.
  const tokens = new T.InstancedMesh(guardTokenGeometry(), sharedMaterial, TOKEN_CAP);
  tokens.frustumCulled = false; tokens.count = 0;
  tokens.setColorAt(0, TOKEN_COLOR.guard); scene.add(tokens);
  const tokenMat = new T.Matrix4(), tokenScale = new T.Vector3();

  // 비.
  const rainCount = low ? 260 : 800;
  const rainGeo = new T.BufferGeometry(), seeds = new Float32Array(rainCount * 6), ends = new Float32Array(rainCount * 2);
  for (let i = 0; i < rainCount; i++) {
    const x = Math.random(), y = Math.random(), z = Math.random();
    seeds.set([x, y, z, x, y, z], i * 6); ends[i * 2 + 1] = 1;
  }
  rainGeo.setAttribute('position', new T.BufferAttribute(new Float32Array(rainCount * 6), 3));
  rainGeo.setAttribute('aSeed', new T.BufferAttribute(seeds, 3));
  rainGeo.setAttribute('aEnd', new T.BufferAttribute(ends, 1));
  const rain = new T.LineSegments(rainGeo, rainMaterial());
  rain.frustumCulled = false; rain.visible = false; rain.renderOrder = 3; scene.add(rain);

  // 연기.
  const smokeCount = low ? 12 : 30;
  const smokeGeo = new T.BufferGeometry(), smokeSeeds = new Float32Array(smokeCount * 3);
  for (let i = 0; i < smokeCount; i++) smokeSeeds.set([i / smokeCount, Math.random(), Math.random()], i * 3);
  smokeGeo.setAttribute('position', new T.BufferAttribute(new Float32Array(smokeCount * 3), 3));
  smokeGeo.setAttribute('aSeed', new T.BufferAttribute(smokeSeeds, 3));
  const smoke = new T.Points(smokeGeo, smokeMaterial());
  smoke.frustumCulled = false; smoke.visible = false; smoke.renderOrder = 3; scene.add(smoke);

  // 시전 손님 무리(C-2): 슬롯마다 바깥 길 자리(out)에서 시전 앞 자리(home)로 걸어 들어오고 나간다. 목표 수는 setMarket이 준다.
  const crowdKinds = ['resident', 'vendor'].map(look => {
    const mesh = new T.InstancedMesh(simpleGeometry(look), sharedMaterial, CROWD_MAX);
    mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true; mesh.count = 0; scene.add(mesh);
    return mesh;
  });
  // 자리(home)는 시전 앞에 줄지어(앞줄 6·둘째 줄 5·셋째 줄 3, 간격 1m·0.85m) 겹치지 않는다. 앞줄부터 채우고, 줄 안에서는 가운데부터.
  // (전에는 무작위 자리라 몸이 겹치고, 시전을 등지고 서서 "끼어 있는" 것처럼 보였다.)
  const rows = [[18.0, [2, 3, 1, 4, 0, 5], 2.3, 1.0], [17.15, [2, 1, 3, 0, 4], 2.8, 1.0], [16.3, [1, 0, 2], 3.8, 1.0]];
  const seats = rows.flatMap(([x, order, z0, dz], r) => order.map(c => ({x: x + (rnd(r * 10 + c) - .5) * .16, z: z0 + c * dz + (rnd(r * 10 + c + 60) - .5) * .2})));
  const tintOf = k => new T.Color().setHSL(0.08 + rnd(k + 5) * 0.1, 0.1, 0.78 + rnd(k + 9) * 0.22);
  const outOf = k => ({x: 11.5 + rnd(k + 80) * 4.5, z: -0.5 + rnd(k + 120) * 1.3});
  // 손님은 한 자리에 계속 서 있지 않는다: 멀리(away) → 걸어 옴(in) → 고르며 머묾(stay 12~32초) → 떠남(out) → 다른 손님으로 다시.
  // (C-2는 하루 내내 같은 자리에 서 있어 "끼어 있는" 것처럼 보였다.) 길은 길가 → 줄 옆 통로(x 15.4) → 자리, 두 토막이라 선 사람을 가로지르지 않는다.
  const slots = Array.from({length: CROWD_MAX}, (_, i) => ({
    home: seats[i], out: outOf(i), visit: i, state: 'away', wait: rnd(i + 400) * 8, p: 0, heading: Math.PI / 2, tint: tintOf(i)
  }));
  const AISLE = 15.4;
  function crowdPoint(slot, u) {
    const a = {x: AISLE, z: slot.home.z}, from = u < .5 ? slot.out : a, to = u < .5 ? a : slot.home, k = ease(u < .5 ? u * 2 : (u - .5) * 2);
    return {x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k, dx: to.x - from.x, dz: to.z - from.z};
  }
  const crowdMat = new T.Matrix4();
  let crowdTarget = 0, crowdFirst = true, crowdAt = null;

  // 덤핑 종이 더미: 경쟁 지물전 문 앞. 낱장 수 = 남은 물량.
  const sheetGeo = new T.BoxGeometry(1.25, 0.08, 0.9);
  sheetGeo.setAttribute('color', new T.BufferAttribute(new Float32Array(sheetGeo.attributes.position.count * 3).fill(1), 3));
  const sheets = new T.InstancedMesh(sheetGeo, sharedMaterial, SHEET_CAP);
  sheets.frustumCulled = false; sheets.castShadow = true; sheets.receiveShadow = true; sheets.count = 0; sheets.setColorAt(0, new T.Color('#fff')); scene.add(sheets);
  const sheetMat = new T.Matrix4(), sheetColors = Object.fromEntries(Object.entries(SHEET_COLOR).map(([k, c]) => [k, new T.Color(c)]));
  let pileKey = '', pileState = {}, shopState = {};

  // 내 판매 칸(좌판·공방) 손님: 손님 번호가 오는 시각(counter-visitors.mjs)대로 걸어와 서서 사고 떠난다. 산 손님은 보따리를 든다.
  const visitorMesh = new T.InstancedMesh(simpleGeometry('resident'), sharedMaterial, VISITOR_CAP);
  visitorMesh.frustumCulled = false; visitorMesh.castShadow = true; visitorMesh.receiveShadow = true; visitorMesh.count = 0; scene.add(visitorMesh);
  const parcelGeo = new T.BoxGeometry(.34, .24, .26);
  parcelGeo.setAttribute('color', new T.BufferAttribute(new Float32Array(parcelGeo.attributes.position.count * 3).fill(1), 3));
  const parcels = new T.InstancedMesh(parcelGeo, sharedMaterial, VISITOR_CAP);
  parcels.frustumCulled = false; parcels.castShadow = true; parcels.count = 0; parcels.setColorAt(0, new T.Color('#b8864e')); scene.add(parcels);
  const visitorMat = new T.Matrix4(), visitorTint = new T.Color(), parcelColor = new T.Color('#b8864e');
  let visitorBought = null;
  function updateVisitors(game, seconds) {
    const list = counterVisitors(game, {bought: visitorBought});
    let n = 0, m = 0;
    for (const v of list) {
      if (n >= VISITOR_CAP) break;
      const bob = v.walking ? Math.abs(Math.sin(seconds * 6.8 + v.k)) * .05 : 0;
      visitorMesh.setMatrixAt(n, visitorMat.makeRotationY(v.heading).setPosition(v.x, bob, v.z));
      visitorMesh.setColorAt(n++, visitorTint.setHSL(0.08 + rnd(v.k + 505) * 0.1, 0.1, 0.78 + rnd(v.k + 509) * 0.22));
      if (v.bought) {
        parcels.setMatrixAt(m, visitorMat.makeRotationY(v.heading).setPosition(v.x + Math.sin(v.heading) * .32, 1.0 + bob, v.z + Math.cos(v.heading) * .32));
        parcels.setColorAt(m++, parcelColor);
      }
    }
    visitorMesh.count = n; parcels.count = m;
    visitorMesh.instanceMatrix.needsUpdate = true; parcels.instanceMatrix.needsUpdate = true;
    if (n && visitorMesh.instanceColor) visitorMesh.instanceColor.needsUpdate = true;
    if (m && parcels.instanceColor) parcels.instanceColor.needsUpdate = true;
  }

  // 화면용 시장 상태: {crowd: 손님 수, piles: {물품: 낱장}, bought: 산 판매 칸 손님 key}. 없으면 아무것도 안 그린다(전체 게임).
  function setMarket(state) { crowdTarget = state ? Math.min(CROWD_MAX, state.crowd) : 0; pileState = state?.piles ?? {}; shopState = state?.shop ?? {}; visitorBought = state?.bought ?? null; }

  function updateMarketLife(seconds) {
    const dt = crowdAt === null ? 0 : Math.max(0, Math.min(0.25, seconds - crowdAt));
    crowdAt = seconds;
    const counts = [0, 0];
    // 손님 수(crowdTarget)는 "지금 서 있는 사람" 평균이 되도록 순환 자리를 1.4배 연다.
    const open = Math.min(CROWD_MAX, Math.ceil(crowdTarget * 1.4));
    slots.forEach((slot, i) => {
      const wanted = i < open;
      if (crowdFirst && wanted && rnd(i + 200) < .72) { slot.state = 'stay'; slot.p = 1; slot.wait = 4 + rnd(i + 300) * 24; }
      if (slot.state === 'away') {
        slot.wait -= dt;
        if (wanted && slot.wait <= 0) { slot.state = 'in'; slot.visit += CROWD_MAX; slot.out = outOf(slot.visit); slot.tint = tintOf(slot.visit); }
      } else if (slot.state === 'in') {
        slot.p = Math.min(1, slot.p + dt / WALK_SECONDS);
        if (slot.p >= 1) { slot.state = 'stay'; slot.wait = 12 + rnd(slot.visit + 7) * 20; }
        if (!wanted) slot.state = 'out';
      } else if (slot.state === 'stay') {
        slot.wait -= dt;
        if (slot.wait <= 0 || !wanted) slot.state = 'out';
      } else {
        slot.p = Math.max(0, slot.p - dt / WALK_SECONDS);
        if (slot.p <= 0) { slot.state = 'away'; slot.wait = 3 + rnd(slot.visit + 11) * 9; }
      }
      if (slot.p <= 0) return;
      const moving = slot.state === 'in' || slot.state === 'out', at = crowdPoint(slot, slot.p), back = slot.state === 'out' ? -1 : 1;
      // 자리에 선 손님은 시전(+x)을 보고, 물건을 고르듯 옆으로 조금씩 오간다(±0.12m, 이웃 간격 1m라 안 겹침).
      const browse = moving ? 0 : Math.sin(seconds * 0.25 + i * 1.7) * 0.12;
      if (moving) slot.heading = Math.atan2(at.dx * back, at.dz * back);
      else slot.heading = Math.PI / 2 + Math.sin(i * 2.1) * 0.35 + Math.sin(seconds * 0.4 + i) * 0.08;
      const k = i % 2, mesh = crowdKinds[k], n = counts[k]++;
      mesh.setMatrixAt(n, crowdMat.makeRotationY(slot.heading).setPosition(at.x, moving ? Math.abs(Math.sin(seconds * 6.8 + i)) * 0.05 : 0, at.z + browse));
      mesh.setColorAt(n, slot.tint);
    });
    crowdFirst = false;
    crowdKinds.forEach((mesh, k) => { mesh.count = counts[k]; mesh.instanceMatrix.needsUpdate = true; if (counts[k] && mesh.instanceColor) mesh.instanceColor.needsUpdate = true; });

    // 종이 더미: 한 더미에 10장씩 쌓고 더미를 옆으로 늘어놓는다.
    const key = JSON.stringify([pileState, shopState]);
    if (key === pileKey) return;
    pileKey = key;
    // 더미 두 곳: 경쟁 지물전 문 앞(덤핑)과 내 공방 문 앞(선반 한지·닥). 한 곳에 낱장 36장까지.
    const spots = [
      {door: places.rival ?? {x: -16, z: 5}, dx: 1.6, dz: 1.4, state: pileState},
      {door: places.workshop ?? {x: 0, z: 0}, dx: 1.6, dz: 1.9, state: {paper: shopState.paper ?? 0, bark: shopState.bark ?? 0}}
    ];
    let n = 0;
    for (const {door, dx, dz, state} of spots) {
      const base = {x: door.x + dx, z: door.z + dz}, room = n + 48;
      let stack = 0;
      for (const [item, qty] of Object.entries(state)) {
        for (let i = 0; i < Math.min(qty, 36, Math.min(SHEET_CAP, room) - n); i++) {
          const col = stack + Math.floor(i / 10), layer = i % 10;
          sheets.setMatrixAt(n, sheetMat.makeRotationY((rnd(n) - 0.5) * 0.35).setPosition(base.x + (col % 3) * 1.45, 0.05 + layer * 0.085, base.z + Math.floor(col / 3) * 1.1));
          sheets.setColorAt(n, sheetColors[item] ?? sheetColors.paper);
          n++;
        }
        stack += Math.ceil(Math.min(qty, 36) / 10);
      }
    }
    sheets.count = n;
    sheets.instanceMatrix.needsUpdate = true; if (sheets.instanceColor) sheets.instanceColor.needsUpdate = true;
  }

  function update(game, actors, seconds, target, pxPerMeter, pixelRatio) {
    updateMarketLife(seconds);
    updateVisitors(game, seconds);
    // 수레
    for (const kind in cartMeshes) cartMeshes[kind].count = 0;
    for (const a of actors) {
      if (a.job?.as !== 'carter') continue;
      const kind = game.routes?.[a.job.route]?.kind, mesh = cartMeshes[kind];
      if (!mesh || mesh.count >= CART_CAP) continue;
      const h = a.heading || 0, back = cartBack[kind];
      mesh.setMatrixAt(mesh.count++, cartMat.makeRotationY(h).setPosition(a.x - Math.sin(h) * back, 0, a.z - Math.cos(h) * back));
    }
    // E-2 새벽 농가 소달구지(core): 04~05시 동쪽 큰길에서 시전으로 들어와 07시까지 서 있다가 돌아간다. 자리는 시각만 본다.
    for (const c of farmCartPoses(game)) {
      const mesh = cartMeshes.oxcart;
      if (mesh && mesh.count < CART_CAP) mesh.setMatrixAt(mesh.count++, cartMat.makeRotationY(c.heading).setPosition(c.x, 0, c.z));
    }
    for (const kind in cartMeshes) cartMeshes[kind].instanceMatrix.needsUpdate = true;

    // 포졸
    patrolTowns.forEach((town, i) => {
      const at = patrolAt(game, town);
      patrolMesh.setMatrixAt(i, patrolMat.makeRotationY(at.heading).setPosition(at.x, at.walking ? Math.abs(Math.sin(seconds * 6.8 + i)) * 0.05 : 0, at.z));
    });
    patrolMesh.instanceMatrix.needsUpdate = true;

    // 호위패 표식: 호위꾼(job.as guard), 대여 중(job.lent), 수행(job.as escort)
    let n = 0;
    for (const a of actors) {
      const as = a.job?.as;
      if ((as !== 'guard' && as !== 'escort') || a.sentence?.grade === 'exile' || n >= TOKEN_CAP) continue;
      const k = as === 'escort' ? 'escort' : a.job.lent ? 'lent' : 'guard', sc = a.scale || 1;
      tokens.setColorAt(n, TOKEN_COLOR[k]);
      tokenMat.makeRotationY(a.heading || 0).setPosition(a.x, 0, a.z).scale(tokenScale.set(sc, sc, sc));
      tokens.setMatrixAt(n++, tokenMat);
    }
    tokens.count = n;
    if (n) { tokens.instanceMatrix.needsUpdate = true; tokens.instanceColor.needsUpdate = true; }

    // 장마 비
    let raining = false;
    for (const a of game.incidents?.active ?? []) if (a.key === 'monsoon' && a.from <= game.time && game.time < a.until) raining = true;
    if (!raining && game.cards) for (const a of activeCards(game)) if (a.key === 'rain') raining = true;
    rain.visible = raining;
    const wall = performance.now() / 1000;
    if (raining) { rain.material.uniforms.uTime.value = wall; rain.material.uniforms.uCenter.value.set(target.x, 0, target.z); }

    // 화재 연기
    const fire = game.incidents?.fire && places[game.incidents.fire.place] ? game.incidents.fire : null;
    const age = fire ? seconds - fire.time : -1;
    smoke.visible = Boolean(fire) && age >= 0 && age < SMOKE_SECONDS;
    if (smoke.visible) {
      const u = smoke.material.uniforms, fp = places[fire.place].footprint;
      u.uTime.value = wall; u.uOrigin.value.set(fp.x, 0, fp.z);
      u.uPx.value = pxPerMeter * pixelRatio; u.uFade.value = Math.min(1, (SMOKE_SECONDS - age) / 30);
    }
  }
  return {update, setMarket};
}
