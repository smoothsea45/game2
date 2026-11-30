// 5-4 화면 스크린샷·스크롤 점검 + 브라우저 완료 기준 대본: NODE_PATH=$(npm root -g) node bench/screens-stage5.mjs
// 정적 서버(python3 -m http.server 8000)를 먼저 띄운다. 세로 390×844, 가로 844×390에서 같은 대본을 돌리고 docs/screens/stage5-*.png 를 남긴다.
// 완료 기준: 플레이어 가주가 시전 행수(시험 준비로 상태를 맞춤) → 금난전 → 다른 가문 판매 꺼짐 → 사직 → 선택지 없음. 결과는 콘솔 JSON.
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
  // 칩(수명 1.2초)이 스크린샷 동안 살아 있게: 수명 타이머만 6초로 늘리고, 애니메이션은 가장 또렷한 순간에 멈춘다.
  await page.addInitScript(() => { const st = setTimeout; window.setTimeout = (fn, ms, ...a) => st(fn, ms === 1200 ? 6000 : ms, ...a); });
  await page.goto(base);
  await page.addStyleTag({content: '.float-chip{animation-play-state:paused!important;animation-delay:-.4s!important}'});
  await page.waitForFunction(() => globalThis.hanseongBench?.visual, null, {timeout: 60000});
  await page.waitForTimeout(1500);
  const shot = async label => { await page.mouse.move(2, 2); await page.waitForTimeout(350); await page.evaluate(() => document.activeElement?.blur?.()); await page.screenshot({path: out + 'stage5-' + label + suffix + '.png'}); };
  const checks = [];
  const scroll = label => page.evaluate(l => {
    const d = document.documentElement;
    return {label: l, h: d.scrollHeight, ih: innerHeight, w: d.scrollWidth, iw: innerWidth, ok: d.scrollHeight <= innerHeight && d.scrollWidth <= innerWidth};
  }, label).then(r => { checks.push(r); return r; });
  const barCaps = () => page.evaluate(() => [...document.querySelectorAll('#action-bar .ab-row .ab-cap, #action-bar .ab-more .ab-cap')].map(n => n.textContent));
  // 행동 바 칸 누르기: 칸 줄에 없으면 더 보기를 먼저 연다.
  const pressCap = async text => {
    const btn = page.locator('#action-bar button:has(.ab-cap:text-is("' + text + '"))').first();
    if (!(await btn.isVisible())) await page.locator('#action-bar button[aria-label="더 보기"]').click();
    await btn.click(); await page.waitForTimeout(300);
  };
  const selectHead = async () => { await page.click('#roster .person >> nth=0'); await page.waitForTimeout(400); };

  // ---- 0. 준비: 가주를 시전에 세우고 신분·호감을 맞춘 뒤 지원. 낙점 직전(790초)까지 시간을 옮긴다.
  await page.evaluate(async () => {
    const sim = await import('/simulation.mjs'), world = await import('/world.mjs');
    const game = globalThis.hanseongBench.game();
    const person = id => game.people.find(p => p.id === id);
    const stand = (id, place) => Object.assign(person(id), world.doorstep(id, place), {at: place, target: null, path: [], plans: [], status: '명령 대기', task: undefined});
    const step = (n, dt = 0.5) => { game.speed = 1; for (let i = 0; i < n; i++) sim.tick(game, dt); game.speed = 0; };
    Object.assign(globalThis, {__sim: sim, __world: world, __stand: stand, __step: step});
    game.speed = 0;
    game.families.player.rank = 1; game.families.player.fame = 3;
    for (const id of ['nb-0', 'nb-1', 'nb-2', 'nb-3']) (game.opinions[id] ??= {}).player = 40;
    game.time = 785;
    stand('master', 'market');
    const r = sim.command(game, 'master', 'apply', {office: 'haengsu'});
    globalThis.__applied = r;
  });
  await page.waitForTimeout(600);
  await scroll('home');

  // ---- 1. 가문 패널 머리: 신분 칩 "첩지 · 명성 3", 건물 n/m, 조작 n/m
  await page.click('[data-pocket="family"]');
  await page.waitForTimeout(500);
  await shot('family-head');
  await scroll('family');
  const chips = await page.evaluate(() => [...document.querySelectorAll('.family-summary .family-chip')].map(n => ({text: n.textContent, tip: n.dataset.tip})));
  await page.click('#close');

  // ---- 2. 관직 패널(지원자 줄)
  await page.click('[data-pocket="office"]');
  await page.waitForTimeout(500);
  await shot('office-panel');
  await scroll('office');
  const officeBefore = await page.evaluate(() => ({title: document.querySelector('#dialog-title')?.textContent,
    vacant: [...document.querySelectorAll('.of-vacant')].map(n => n.textContent), applicants: [...document.querySelectorAll('.of-applicant')].map(n => n.textContent)}));
  await page.click('#close');

  // ---- 3. 낙점: 12:00(795초)을 지나면 회의 장소 표찰 위에 칩이 뜬다
  await page.evaluate(() => globalThis.__step(24, 0.5));
  await page.waitForTimeout(450);
  const appointChips = await page.evaluate(() => [...document.querySelectorAll('.float-chip[data-kind=appoint]')].map(n => n.textContent + (n.dataset.outsider ? ' (바깥)' : '')));
  await shot('chip-appoint');
  await scroll('chip-appoint');
  await page.waitForTimeout(6500);
  await page.click('[data-pocket="office"]');
  await page.waitForTimeout(500);
  await shot('office-last');
  await scroll('office-last');
  const officeAfter = await page.evaluate(() => ({holder: [...document.querySelectorAll('.of-holder')].map(n => n.textContent), picks: [...document.querySelectorAll('.of-pick')].map(n => n.textContent + (n.dataset.chosen === 'true' ? ' *' : ''))}));
  await page.click('#close');

  // ---- 4. 시장 시트: 다른 가문(박)이 금난전을 건 날. 윤 가주는 한지를 들고 있어도 팔 수 없다. 고시 물품은 값 옆에 띠.
  await page.evaluate(() => {
    const game = globalThis.hanseongBench.game(), sim = globalThis.__sim;
    game.edicts.push({kind: 'ban', office: 'haengsu', family: 'rival', market: 'market', item: 'paper', day: 0}, {kind: 'fixPrice', office: 'pyeongsi', family: 'rival', market: 'market', item: 'bark', day: 0});
    const day = sim.clock(game).day; for (const e of game.edicts) e.day = day;
    globalThis.__stand('master', 'market');
    game.ledger.produce('player:market:stall:paper', 4);
    sim.command(game, 'master', 'pickUp', {holder: 'stall', item: 'paper'});
  });
  await selectHead();
  await page.click('[data-pocket="market"]');
  await page.waitForTimeout(500);
  await shot('market-ban');
  await scroll('market-ban');
  const grid = await page.evaluate(() => [...document.querySelectorAll('.ms-item')].map(n => ({item: n.dataset.item, ban: n.dataset.ban, band: n.querySelector('.ms-edict')?.textContent, fix: [...n.querySelectorAll('.ms-stat')].some(s => s.dataset.fix === 'true')})).filter(r => r.ban === 'true' || r.fix));
  await page.click('.ms-tab[data-tab="sell"]');
  await page.waitForTimeout(400);
  await shot('market-ban-sell');
  await scroll('market-ban-sell');
  const sellLine = await page.evaluate(() => ({note: document.querySelector('.ms-line-note')?.textContent, disabled: document.querySelector('.ms-line .ms-btn[data-kind=sell]')?.getAttribute('aria-disabled')}));
  const officeButton = await page.evaluate(() => { const b = document.querySelector('.ms .of-open'); return b && !b.hidden ? b.textContent : null; });
  await page.click('.ms .of-open');
  await page.waitForTimeout(400);
  const fromMarket = await page.evaluate(() => document.querySelector('#dialog-title')?.textContent);
  await page.click('#close');

  // ---- 5. 완료 기준 대본: 윤 가주가 시전 행수(시험 준비) → 금난전 → 다른 가문 판매 꺼짐 → 사직 → 선택지 없음
  const done = {};
  await page.evaluate(() => {
    const game = globalThis.hanseongBench.game(), sim = globalThis.__sim;
    game.edicts.length = 0;
    // 박 가주는 한지를 들고 시전에 서 있다. 짐 칸이 비도록 가주 자신의 몫을 먼저 내려놓는다.
    for (const id of Object.keys(game.offices)) if (game.offices[id].holder === 'master') sim.command(game, 'master', 'resign', {office: id});
    const o = game.offices.haengsu, t = Math.floor(game.time);
    Object.assign(o, {holder: 'master', outsider: null, since: t, until: t + 720, next: null, applicants: [], used: null});
    globalThis.__stand('master', 'market');
  });
  await selectHead();
  done.barBefore = await barCaps();
  await shot('bar-office');
  await scroll('bar-office');
  await pressCap('금난전');
  done.barStep = await barCaps();
  await shot('bar-ban');
  await scroll('bar-ban');
  await pressCap('한지');
  done.edicts = await page.evaluate(() => globalThis.hanseongBench.game().edicts.map(e => [e.kind, e.family, e.market, e.item]));
  done.toast = await page.evaluate(() => document.querySelector('#toast')?.textContent);
  await shot('bar-banned');
  // 다른 가문(박)이 한지를 시전에 팔 길: 엔진 판정(금난전 막기)은 박에게 이유 문구를, 금한 윤 가문에는 null을 준다. 박 가주 재고는 그대로(총량 불변).
  done.rival = await page.evaluate(async () => {
    const game = globalThis.hanseongBench.game(), {banBar} = await import('/engine/offices.mjs');
    const count = family => game.ledger.entries({owner: family}).reduce((n, e) => n + (e.item === 'paper' ? e.quantity : 0), 0);
    return {rivalBar: banBar(game, 'rival', 'market', 'paper'), choeBar: banBar(game, 'choe', 'market', 'paper'), ownBar: banBar(game, 'player', 'market', 'paper'),
      otherItemBar: banBar(game, 'rival', 'market', 'bark'), yangjuBar: banBar(game, 'rival', 'yangju', 'paper'), rivalPaper: count('rival')};
  });
  // 윤 가주는 오늘 이미 썼다
  done.again = await page.evaluate(() => globalThis.__sim.options(globalThis.hanseongBench.game(), 'master').filter(o => o.id === 'ban').map(o => [o.enabled, o.detail]).slice(0, 1));
  // 사직: 행동 바 `사직`
  await selectHead();
  await pressCap('사직');
  done.afterResign = await page.evaluate(() => {
    const game = globalThis.hanseongBench.game(), sim = globalThis.__sim;
    const opts = sim.options(game, 'master');
    return {holder: game.offices.haengsu.holder, banOptions: opts.filter(o => o.id === 'ban' || o.id === 'fixPrice' || o.id === 'resign').length,
      command: sim.command(game, 'master', 'ban', {item: 'paper'}), toast: document.querySelector('#toast')?.textContent};
  });
  done.barAfter = await barCaps();
  await shot('bar-resigned');
  await scroll('bar-resigned');
  // 고시 둘째·셋째 단계(평시서 관원, 한성 관아)
  await page.evaluate(() => {
    const game = globalThis.hanseongBench.game(), t = Math.floor(game.time);
    game.families.player.rank = 2;
    Object.assign(game.offices.pyeongsi, {holder: 'master', outsider: null, since: t, until: t + 720, next: null, applicants: [], used: null});
    globalThis.__stand('master', 'gwana');
  });
  await selectHead();
  await pressCap('고시');
  done.fixMarkets = await barCaps();
  await shot('bar-fix-market');
  await scroll('bar-fix-market');
  await pressCap('양주장터');
  done.fixItems = await barCaps();
  await shot('bar-fix-item');
  await scroll('bar-fix-item');
  await page.evaluate(() => { document.querySelector('#action-bar button[data-act=close]')?.click(); });
  // 관아 장소 시트의 관직 보기
  done.gwanaSheet = await page.evaluate(async () => {
    const v = globalThis.hanseongBench.visual, rect = document.querySelector('#scene canvas').getBoundingClientRect(), at = v.projectPlace?.('gwana');
    return at ? {x: rect.left + at.x, y: rect.top + at.y + 24} : null;
  });
  if (done.gwanaSheet) {
    await page.mouse.click(done.gwanaSheet.x, done.gwanaSheet.y);
    await page.waitForTimeout(500);
    done.gwanaSheet.dialog = await page.evaluate(() => ({title: document.querySelector('#dialog-title')?.textContent, button: [...document.querySelectorAll('.place-panel .of-open')].map(b => b.hidden ? 'hidden' : b.textContent)}));
    await shot('gwana-sheet');
    await scroll('gwana-sheet');
    const btn = page.locator('.place-panel .of-open');
    if (await btn.isVisible()) { await btn.click(); await page.waitForTimeout(400); done.gwanaSheet.opened = await page.evaluate(() => document.querySelector('#dialog-title')?.textContent); await shot('office-mine'); await scroll('office-mine'); }
  }
  report[name] = {checks, chips, officeBefore, appointChips, officeAfter, grid, sellLine, officeButton, fromMarket, done, errors};
  await context.close();
}
console.log(JSON.stringify(report, null, 1));
await browser.close();
const bad = Object.entries(report).flatMap(([n, r]) => [...r.checks.filter(c => !c.ok).map(c => n + ' 스크롤 ' + c.label), ...r.errors.map(e => n + ' 오류 ' + e)]);
if (bad.length) { console.error('실패:', bad); process.exitCode = 1; }
