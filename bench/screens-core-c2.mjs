// C-2 살아 있는 시장 화면 점검: NODE_PATH=$(npm root -g) node bench/screens-core-c2.mjs  (정적 서버 python3 -m http.server 8000 먼저)
// 세로 390×844·가로 844×390에서 장면·시장 시트 스크린샷 4장(docs/screens/core-c2-*.png), 덤핑 더미를 만든 장면, 엽전·콘솔 오류를 JSON으로 낸다.
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
const {chromium} = createRequire(import.meta.url)('playwright');
const out = new URL('../docs/screens/', import.meta.url).pathname;
mkdirSync(out, {recursive: true});
const base = 'http://localhost:' + (process.env.PORT ?? 8000) + '/index.html?bench' + (process.env.QUERY ?? '');
const browser = await chromium.launch();
const views = [['portrait', {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 1}], ['landscape', {viewport: {width: 844, height: 390}, deviceScaleFactor: 1}]];
const result = [];
for (const [name, options] of views) {
  const context = await browser.newContext(options), page = await context.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(base);
  await page.waitForFunction(() => globalThis.hanseongBench?.visual);
  await page.waitForTimeout(1200);
  // 시장 상황을 만든다: 표본이 쌓이게 시간을 빨리 흘린 뒤, 경쟁 지물전 앞을 보며 경쟁 가문이 시장에 한지를 크게 푼다(장부로 옮김).
  await page.evaluate(() => { const b = globalThis.hanseongBench; b.game().speed = 8; b.visual.zoom(.73); b.visual.focusPlace('rival'); });
  await page.waitForTimeout(5000);
  await page.evaluate(() => {
    const g = globalThis.hanseongBench.game();
    g.ledger.produce('rival:rival:shelf:paper', 40);
  });
  await page.waitForTimeout(2600);   // 표본 하나가 이 보유량을 기록한 뒤
  await page.evaluate(() => {
    const g = globalThis.hanseongBench.game();
    g.ledger.move('rival:rival:shelf:paper', 'market:market:seller:paper', 30);
  });
  await page.waitForFunction(() => globalThis.hanseongBench.pulse.dumps.length > 0, null, {timeout: 20000});
  await page.evaluate(() => { globalThis.hanseongBench.game().speed = 1; });
  await page.waitForTimeout(600);
  await page.screenshot({path: out + 'core-c2-' + name + '-rival.png'});
  await page.evaluate(() => { const v = globalThis.hanseongBench.visual; v.reset(); v.zoom(.73); v.focusPlace('market'); if (innerWidth > innerHeight) v.focusPlace('home'); });
  await page.waitForTimeout(1500);
  await page.screenshot({path: out + 'core-c2-' + name + '-scene.png'});
  await page.click('.pocket-bar [data-pocket="market"]');
  await page.waitForSelector('#dialog-content .ms-pcard');
  await page.waitForTimeout(500);
  const info = await page.evaluate(() => ({
    scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    scrollY: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    cards: [...document.querySelectorAll('#dialog-content .ms-pcard')].map(b => b.querySelector('.ms-pcard-name').textContent + ' | ' + b.querySelector('.ms-pcard-line').textContent + ' | pts ' + (b.querySelector('polyline').getAttribute('points') ?? '').split(' ').length),
    hiddenOld: ['.ms-grid', '.ms-folks', '.ms-legend'].map(sel => [sel, getComputedStyle(document.querySelector('#dialog-content ' + sel)).display]),
    dock: [...document.querySelectorAll('.pocket-bar button')].filter(b => getComputedStyle(b).display !== 'none').map(b => b.getAttribute('aria-label'))
  }));
  await page.screenshot({path: out + 'core-c2-' + name + '-market.png'});
  result.push({view: name, errors, ...info});
  await context.close();
}
await browser.close();
console.log(JSON.stringify(result, null, 1));
