// 4-4 화면 스크린샷·스크롤 점검: NODE_PATH=$(npm root -g) node bench/screens-stage4.mjs
// 정적 서버(python3 -m http.server 8000)를 먼저 띄운다. 세로 390×844, 가로 844×390에서 같은 대본을 돌리고
// docs/screens/stage4-*.png 를 남긴다. 헐뜯기 → 본 칩 → 60초 뒤 들은 칩의 시간차도 같은 대본에서 찍는다.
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
  const shot = async label => { await page.mouse.move(2, 2); await page.waitForTimeout(350); await page.evaluate(() => document.activeElement?.blur?.()); await page.screenshot({path: out + 'stage4-' + label + suffix + '.png'}); };
  const scroll = label => page.evaluate(l => {
    const d = document.documentElement;
    return {label: l, h: d.scrollHeight, ih: innerHeight, w: d.scrollWidth, iw: innerWidth, ok: d.scrollHeight <= innerHeight && d.scrollWidth <= innerWidth};
  }, label);
  const checks = [];
  const chips = () => page.evaluate(() => [...document.querySelectorAll('.float-chip')].map(n => {
    const r = n.getBoundingClientRect();
    return (n.dataset.kind ?? 'stock') + ':' + n.textContent + '@' + Math.round(r.x) + ',' + Math.round(r.y) + ' op ' + (+getComputedStyle(n).opacity).toFixed(2);
  }));

  // 1. 가주를 시장에 세우고, 부탁이 나올 때까지(그리고 이웃이 장터 문 가까이 올 때까지) 시간을 보낸다. 화면은 멈춘 채 엔진만 돌린다.
  await page.evaluate(async () => {
    const sim = await import('/simulation.mjs');
    const game = globalThis.hanseongBench.game();
    // tick은 speed 0이면 멈춘다: 엔진을 돌리는 동안만 speed 1로 두고 곧바로 0으로 되돌린다(화면 루프가 따로 흘리지 않게)
    const step = (n, dt = 0.5) => { game.speed = 1; for (let i = 0; i < n; i++) sim.tick(game, dt); game.speed = 0; };
    globalThis.__step = step;
    game.speed = 1;
    sim.command(game, 'master', 'move', 'market');
    const head = () => game.people.find(p => p.id === 'master');
    for (let i = 0; i < 4000 && !(head().at === 'market' && sim.options(game, 'master').some(c => c.id === 'slander') && game.requests.length > 0 && sim.neighborsAt(game, 'market').filter(n => n.here).length >= 2); i++) sim.tick(game, 0.5);
    game.speed = 0;
    globalThis.__sim = sim;
  });
  await page.waitForTimeout(600);
  checks.push(await scroll('home'));

  // 2. 시장 시트: 이웃 줄 + 부탁 카드
  await page.click('#roster .person >> nth=0');   // 가주를 고른 채 시트를 연다(선물·약속·납품 선택지는 고른 인물의 것)
  await page.click('[data-pocket="market"]');
  await page.waitForTimeout(500);
  await page.click('.ms-folk:not([data-here="false"])');
  await page.waitForTimeout(300);
  await shot('sheet');
  checks.push(await scroll('sheet'));
  await page.click('#close');

  // 3. 행동 바(선물·헐뜯기): 가주 초상을 누른다
  await page.click('#roster .person >> nth=0');
  await page.waitForTimeout(500);
  await shot('bar');
  checks.push(await scroll('bar'));
  const barCaps = await page.evaluate(() => [...document.querySelectorAll('#action-bar .ab-cap')].map(n => n.textContent));
  // 더 보기가 열려 있어야 4종이 모두 보인다(세로는 5칸)
  const more = page.locator('#action-bar button[aria-label="더 보기"]');
  if (await more.count()) { await more.click(); await page.waitForTimeout(300); await shot('bar-more'); checks.push(await scroll('bar-more')); await more.click(); }

  // 3-b. 선물: 행동 바 `선물` → 시장 시트 이웃 줄에서 대상 고르기(장터에 있는 이웃이 맥박으로 표시된다)
  const purse0 = await page.evaluate(() => globalThis.hanseongBench.game().families.player.purse);
  if (await more.count()) await more.click();
  await page.click('#action-bar button:has(.ab-cap:text-is("선물"))');
  await page.waitForTimeout(500);
  const hinted = await page.evaluate(() => [...document.querySelectorAll('.ms-folk[data-hint="true"]')].map(n => n.dataset.folk));
  await shot('gift-pick');
  checks.push(await scroll('gift-pick'));
  await page.click('.ms-folk[data-hint="true"]');
  await page.evaluate(() => globalThis.__step(25));
  await page.waitForTimeout(450);
  const gift = await page.evaluate(() => ({purse: globalThis.hanseongBench.game().families.player.purse, op: globalThis.hanseongBench.game().opinions}));
  gift.hinted = hinted; gift.purse0 = purse0; gift.chips = await chips();
  await shot('gift-done');
  await page.click('#close');
  await page.click('#roster .person >> nth=0');
  await page.waitForTimeout(300);

  // 4. 헐뜯기 → 다음 단계(가문 아이콘)
  await page.click('#action-bar button:has(.ab-cap:text-is("헐뜯기"))').catch(async () => { await more.click(); await page.click('#action-bar .ab-more button:has(.ab-cap:text-is("헐뜯기"))'); });
  await page.waitForTimeout(300);
  await shot('bar-slander');
  checks.push(await scroll('bar-slander'));
  const stepCaps = await page.evaluate(() => [...document.querySelectorAll('#action-bar .ab-cap')].map(n => n.textContent));
  await page.click('#action-bar button:has(.ab-cap:text-is("박 가문"))');
  // 20초 일하는 동안 시간을 보낸다 → 소문이 생겨 본 사람 칩이 뜬다
  await page.evaluate(() => { globalThis.__step(44); });
  await page.waitForTimeout(450);
  const seenChips = await chips();
  await shot('chip-seen');
  checks.push(await scroll('chip-seen'));
  await page.waitForTimeout(7000);
  const gone = await chips();
  // 60초 뒤: 같은 고을의 나머지가 들은 칩
  await page.evaluate(() => { globalThis.__step(122); });
  await page.waitForTimeout(450);
  const heardChips = await chips();
  await shot('chip-heard');
  checks.push(await scroll('chip-heard'));
  await page.waitForTimeout(7000);

  // 5. 가문 패널: 평판 줄 + 최근 소문
  await page.click('[data-pocket="family"]');
  await page.waitForTimeout(500);
  await shot('family');
  checks.push(await scroll('family'));
  await page.evaluate(() => document.querySelector('.family-rumors')?.scrollIntoView({block: 'end'}));
  await page.waitForTimeout(200);
  await shot('family-rumors');
  await page.click('#close');

  // 6. 장면의 이웃 장식 인물을 눌러 시장 시트의 그 이웃 칸 열기
  const hit = await page.evaluate(() => {
    const v = globalThis.hanseongBench.visual, rect = document.querySelector('#scene canvas').getBoundingClientRect();
    // 표찰 단추가 위에 덮인 이웃은 건너뛴다(표찰이 먼저 눌린다)
    for (const id of ['nb-0', 'nb-1', 'nb-2', 'nb-3']) {
      const at = v.projectNeighbor?.(id); if (!at) continue;
      const x = rect.left + at.x, y = rect.top + at.y + 14;
      if (document.elementFromPoint(x, y)?.tagName === 'CANVAS') return {id, x, y};
    }
    return null;
  });
  let neighborClick = null;
  if (hit) {
    report[name + 'Hit'] = hit;
    await page.mouse.click(hit.x, hit.y);
    await page.waitForTimeout(500);
    neighborClick = await page.evaluate(() => ({title: document.querySelector('#dialog-title')?.textContent, open: document.querySelector('#book-dialog')?.open, pressed: [...document.querySelectorAll('.ms-folk[aria-pressed="true"]')].map(n => n.textContent)}));
    await shot('neighbor-click');
    checks.push(await scroll('neighbor-click'));
  }

  // 7. 시점 열 펼침(시전 표찰 가림 확인)
  await page.keyboard.press('Escape');
  await page.click('#camera-toggle');
  await page.waitForTimeout(300);
  await shot('camera-open');
  checks.push(await scroll('camera-open'));
  report[name] = {checks, gift, barCaps, stepCaps, seenChips, gone, heardChips, neighborClick, errors};
  await context.close();
}
console.log(JSON.stringify(report, null, 1));
await browser.close();
