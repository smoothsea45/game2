// 6-4 화면 스크린샷·스크롤 점검: NODE_PATH=$(npm root -g) node bench/screens-stage6.mjs
// 정적 서버(python3 -m http.server 8000)를 먼저 띄운다. 세로 390×844, 가로 844×390에서 같은 대본을 돌리고 docs/screens/stage6-*.png 를 남긴다.
// 대본: 행동 바(구타·강탈 접힘 → 둘째 단계) → 다툼 칩 → 송사 패널 → 고소(피고 고르기) → 고소 → 재판·판결 칩 → 판결 뒤 패널 → 유배 중 인물 숨김.
// 시험 준비로 상태를 직접 맞춘다(사건 기록·인물 위치). 결과는 콘솔 JSON(스크롤 ok·오류).
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
const {chromium} = createRequire(import.meta.url)('playwright');
const out = new URL('../docs/screens/', import.meta.url).pathname;
mkdirSync(out, {recursive: true});
const base = 'http://localhost:' + (process.env.PORT ?? 8000) + '/index.html?bench';

const browser = await chromium.launch();
const report = {};
for (const [name, viewport, suffix] of [['portrait', {width: 390, height: 844}, ''], ['landscape', {width: 844, height: 390}, '-land']]) {
  const context = await browser.newContext({viewport, deviceScaleFactor: 1, isMobile: true, hasTouch: true});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => { const st = setTimeout; window.setTimeout = (fn, ms, ...a) => st(fn, ms === 1200 ? 6000 : ms, ...a); });
  await page.goto(base);
  await page.addStyleTag({content: '.float-chip{animation-play-state:paused!important;animation-delay:-.4s!important}'});
  await page.waitForFunction(() => globalThis.hanseongBench?.visual, null, {timeout: 60000});
  await page.waitForTimeout(1500);
  const shot = async label => { await page.mouse.move(2, 2); await page.waitForTimeout(350); await page.evaluate(() => document.activeElement?.blur?.()); await page.screenshot({path: out + 'stage6-' + label + suffix + '.png'}); };
  const checks = [];
  const scroll = label => page.evaluate(l => {
    const d = document.documentElement;
    return {label: l, h: d.scrollHeight, ih: innerHeight, w: d.scrollWidth, iw: innerWidth, ok: d.scrollHeight <= innerHeight && d.scrollWidth <= innerWidth};
  }, label).then(r => { checks.push(r); return r; });
  const barCaps = () => page.evaluate(() => [...document.querySelectorAll('#action-bar .ab-row .ab-cap, #action-bar .ab-more .ab-cap')].map(n => n.textContent));
  const pressCap = async text => {
    const btn = page.locator('#action-bar button:has(.ab-cap:text-is("' + text + '"))').first();
    if (!(await btn.isVisible())) await page.locator('#action-bar button[aria-label="더 보기"]').click();
    await btn.click(); await page.waitForTimeout(300);
  };
  const selectHead = async () => { await page.click('#roster .person >> nth=0'); await page.waitForTimeout(400); };
  const done = {};

  // ---- 0. 준비: 시각 700, 윤 가주·돌석(윤 가문)과 박만길(박 가문)·최 가문 사람이 한 곳에 선다. 가주를 시전에서 고른다.
  await page.evaluate(async () => {
    const sim = await import('/simulation.mjs'), world = await import('/world.mjs');
    const game = globalThis.hanseongBench.game();
    const person = id => game.people.find(p => p.id === id);
    const stand = (id, place) => Object.assign(person(id), world.doorstep(id, place), {at: place, target: null, path: [], plans: [], status: '명령 대기', task: undefined});
    const step = (n, dt = 0.5) => { game.speed = 1; for (let i = 0; i < n; i++) sim.tick(game, dt); game.speed = 0; };
    Object.assign(globalThis, {__sim: sim, __world: world, __stand: stand, __step: step});
    game.speed = 0; game.time = 700;
    for (const id of ['porter']) delete person(id).job;
    stand('master', 'market'); stand('rival', 'market'); stand('choeHauler', 'market'); stand('porter', 'market');
  });
  await page.waitForTimeout(600);
  await scroll('home');
  await selectHead();

  // ---- 1. 행동 바: 구타·강탈이 한 칸씩으로 접힌다. 구타를 누르면 근처 사람 고르기(둘째 단계).
  done.barFolded = await barCaps();
  await shot('bar');
  await scroll('bar');
  await pressCap('구타');
  done.barStep = await barCaps();
  await shot('bar-step');
  await scroll('bar-step');
  await pressCap('뒤로');

  // ---- 2. 다툼 사건이 생긴 순간: 범인(박만길)·피해자(돌석) 위에 "다툼" 칩. 가주는 관아에 선다.
  await page.evaluate(() => {
    const game = globalThis.hanseongBench.game();
    const c = {id: 'case-' + game.counters.cases, crime: 'rob', at: game.time - 20, town: 'hanseong', place: 'market', pos: {x: 16, z: 4}, culprit: 'rival', family: 'rival',
      victim: 'porter', victimFamily: 'player', building: null, harm: 12, loot: {item: 'paper', qty: 3}, ruined: null, caught: false, seen: ['choeHauler', 'choeCrafter', 'choe'], found: [], inspected: null, asked: null, stay: null,
      suit: null, verdict: null};
    game.counters.cases += 1;
    game.cases.push(c);
    globalThis.__case = c.id;
  });
  await page.waitForTimeout(500);
  done.quarrelChips = await page.evaluate(() => [...document.querySelectorAll('.float-chip[data-kind=quarrel]')].map(n => n.textContent));
  await shot('chip-quarrel');
  await scroll('chip-quarrel');
  await page.waitForTimeout(6300);

  // ---- 3. 송사 패널(고소 전): 가주는 시전에 서 있어 고소 꺼짐. 탐문으로 증인 2명을 알아낸다.
  await page.click('[data-pocket="court"]');
  await page.waitForTimeout(500);
  await shot('court-off');
  await scroll('court-off');
  done.sueOff = await page.evaluate(() => { const b = document.querySelector('.cp-btn[data-act=sue]'); return b && {disabled: b.getAttribute('aria-disabled'), tip: b.dataset.tip}; });
  await page.click('#close');
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(); globalThis.__sim.command(g, 'master', 'inquire', {case: globalThis.__case}); globalThis.__step(50, 0.5); globalThis.__stand('master', 'gwana'); globalThis.__stand('rival', 'gwana'); globalThis.__stand('porter', 'gwana'); });
  await page.waitForTimeout(500);
  await page.click('[data-pocket="court"]');
  await page.waitForTimeout(500);
  await shot('court');
  await scroll('court');
  done.card = await page.evaluate(() => ({title: document.querySelector('#dialog-title')?.textContent, text: document.querySelector('.cp-card')?.innerText.replace(/\n+/g, ' | '),
    chips: [...document.querySelectorAll('.cp-chip')].map(n => n.textContent + (n.dataset.on === 'true' ? '*' : '')), buttons: [...document.querySelectorAll('.cp-card .cp-btn')].map(n => n.textContent + ':' + n.getAttribute('aria-disabled'))}));

  // ---- 4. 고소: 피고 고르기(다른 가문 성인 초상 줄)
  await page.click('.cp-btn[data-act=sue]');
  await page.waitForTimeout(500);
  await shot('sue');
  await scroll('sue');
  done.faces = await page.evaluate(() => [...document.querySelectorAll('.cp-face')].map(n => n.textContent + ':' + n.getAttribute('aria-disabled')));
  await page.click('.cp-face[data-accused=rival]');
  await page.waitForTimeout(500);
  done.afterSue = await page.evaluate(() => ({toast: document.querySelector('#toast')?.textContent, trial: document.querySelector('.cp-trial')?.textContent, schedule: [...document.querySelectorAll('.cp-box li')].map(n => n.textContent)}));
  await shot('trial');
  await scroll('trial');
  await page.click('#close');

  // ---- 5. 재판 시각(다음 아침 09:00) 직전까지 옮기고 판결. 피고(박만길) 위에 판결 칩. 카메라를 관아 쪽으로.
  await page.evaluate(() => {
    const g = globalThis.hanseongBench.game(), c = g.cases.find(x => x.id === globalThis.__case);
    c.found = ['choeHauler', 'choeCrafter']; c.caught = true;
    g.time = c.suit.trial - 3;
    globalThis.hanseongBench.visual.focusPlace?.('home');
    globalThis.__stand('master', 'gwana'); globalThis.__stand('rival', 'gwana');
  });
  await page.waitForTimeout(500);
  await page.evaluate(() => globalThis.__step(14, 0.5));
  await page.waitForTimeout(450);
  done.verdict = await page.evaluate(() => {
    const g = globalThis.hanseongBench.game(), c = g.cases.find(x => x.id === globalThis.__case);
    return {verdict: c.verdict && {guilty: c.verdict.guilty, grade: c.verdict.grade, score: c.verdict.score, against: c.verdict.against, pending: c.verdict.pending},
      chips: [...document.querySelectorAll('.float-chip[data-kind=verdict]')].map(n => n.textContent), health: g.people.find(p => p.id === 'rival').health, sentence: g.people.find(p => p.id === 'rival').sentence ?? null};
  });
  await shot('verdict');
  await scroll('verdict');
  await page.waitForTimeout(6300);

  // ---- 6. 판결 뒤 송사 패널(판결 한 줄, 형 집행 목록) · 가문 패널 형 집행 칩(박 가문은 상대라 내 가문 사람이 벌받는 경우를 따로 준비)
  await page.click('[data-pocket="court"]');
  await page.waitForTimeout(500);
  await shot('court-verdict');
  await scroll('court-verdict');
  done.after = await page.evaluate(() => ({verdictLine: document.querySelector('.cp-verdict')?.textContent, serving: [...document.querySelectorAll('.cp-box li')].map(n => n.textContent)}));
  await page.click('#close');
  await page.evaluate(() => {
    const g = globalThis.hanseongBench.game(), p = g.people.find(x => x.id === 'porter');
    p.sentence = {grade: 'exile', until: g.time + 4 * 360, place: null};
    const m = g.people.find(x => x.id === 'master'); m.sentence = {grade: 'labor', until: g.time + 2 * 360, place: 'gwana'};
  });
  await page.waitForTimeout(500);
  await page.click('[data-pocket="family"]');
  await page.waitForTimeout(500);
  await shot('family-sentence');
  await scroll('family-sentence');
  done.familyChips = await page.evaluate(() => [...document.querySelectorAll('.family-chip[data-kind=sentence]')].map(n => n.textContent));
  await page.click('#close');
  done.exileHidden = await page.evaluate(() => { const v = globalThis.hanseongBench.visual; return {porter: v.projectActor?.('porter') ?? null}; });
  await shot('scene-after');
  report[name] = {checks, done, errors};
  await context.close();
}
console.log(JSON.stringify(report, null, 1));
await browser.close();
const bad = Object.entries(report).flatMap(([n, r]) => [...r.checks.filter(c => !c.ok).map(c => n + ' 스크롤 ' + c.label), ...r.errors.map(e => n + ' 오류 ' + e)]);
if (bad.length) { console.error('실패:', bad); process.exitCode = 1; }
