// C-3 핵심 모드 공방 시트 점검: NODE_PATH=$(npm root -g) node bench/screens-core-c3.mjs  (정적 서버 python3 -m http.server 8000 먼저)
// 세로 390×844·가로 844×390: 시트 스크린샷, 큰 버튼 "한지 뜨기" 실제 클릭 → DOM 변화까지 ms, 진행 원, 완성 +4·종이 더미 장면. ?full 시트 한 장.
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
const {chromium} = createRequire(import.meta.url)('playwright');
const out = new URL('../docs/screens/', import.meta.url).pathname;
mkdirSync(out, {recursive: true});
const base = 'http://localhost:' + (process.env.PORT ?? 8000) + '/index.html?bench';
const browser = await chromium.launch();
const views = [['portrait', {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 1}], ['landscape', {viewport: {width: 844, height: 390}, deviceScaleFactor: 1}]];
const scroll = page => page.evaluate(() => ({x: document.documentElement.scrollWidth - document.documentElement.clientWidth, y: document.documentElement.scrollHeight - document.documentElement.clientHeight}));
const result = [];
async function open(context, url) {
  const page = await context.newPage(), errors = [];
  page.on('console', m => { if (m.type() === 'error' && !/저장|storage/i.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => globalThis.hanseongBench?.visual);
  await page.waitForTimeout(1200);
  return {page, errors};
}
for (const [name, options] of views) {
  const context = await browser.newContext(options);
  const {page, errors} = await open(context, base);
  await page.evaluate(() => { const b = globalThis.hanseongBench; b.game().ledger.produce('player:workshop:shelf:bark', 8); b.openBuilding('workshop'); });
  await page.waitForSelector('#dialog-content .ws-big');
  await page.waitForTimeout(500);
  const sheet = await page.evaluate(() => ({
    buttons: [...document.querySelectorAll('#dialog-content .ws-big')].map(b => b.querySelector('.ws-verb').textContent + ' ' + b.querySelector('.ws-result').textContent + ' h=' + Math.round(b.getBoundingClientRect().height) + ' disabled=' + b.getAttribute('aria-disabled')),
    chips: [...document.querySelectorAll('#dialog-content .ws-chip')].map(c => c.getAttribute('aria-label')),
    detailsOpen: document.querySelector('#dialog-content .ws-details').open
  }));
  await page.screenshot({path: out + 'core-c3-' + name + '-sheet.png'});
  // 가주 칩이 아닌 기본 선택(도제)으로 "한지 뜨기" 실제 클릭.
  const before = await page.evaluate(() => globalThis.hanseongBench.game().ledger.get('player:workshop:shelf:paper'));
  const t = await page.evaluate(() => new Promise(resolve => {
    const root = document.querySelector('#dialog-content'), btn = root.querySelector('.ws-big[data-big="produce"]');
    const start = performance.now(); let done = false;
    const obs = new MutationObserver(() => {
      if (done) return;
      const chipWork = root.querySelector('.ws-chip[data-mode="work"]');
      if (chipWork || btn.classList.contains('ws-pressed')) { done = true; obs.disconnect(); resolve(Math.round(performance.now() - start)); }
    });
    obs.observe(root, {subtree: true, attributes: true, childList: true});
    btn.click();
    setTimeout(() => { if (!done) { obs.disconnect(); resolve(-1); } }, 2000);
  }));
  await page.waitForTimeout(1500);
  await page.screenshot({path: out + 'core-c3-' + name + '-working.png'});
  const working = await page.evaluate(() => ({ring: [...document.querySelectorAll('#dialog-content .ws-chip[data-mode="work"] .ws-ring-arc')].map(a => a.getAttribute('stroke-dashoffset'))}));
  // 완성까지 빨리 흘린 뒤 +4와 장면의 종이 더미.
  await page.evaluate(() => { globalThis.hanseongBench.game().speed = 8; });
  let plus = false;
  for (let i = 0; i < 40 && !plus; i++) { await page.waitForTimeout(150); plus = await page.evaluate(() => Boolean(document.querySelector('#dialog-content .ws-plus'))); }
  await page.screenshot({path: out + 'core-c3-' + name + '-plusfloat.png'});
  await page.evaluate(() => { globalThis.hanseongBench.game().speed = 1; });
  const after = await page.evaluate(() => globalThis.hanseongBench.game().ledger.get('player:workshop:shelf:paper'));
  await page.keyboard.press('Escape');
  await page.evaluate(() => { const v = globalThis.hanseongBench.visual; v.reset(); v.zoom(.9); v.focusPlace('workshop'); });
  await page.waitForTimeout(1500);
  await page.screenshot({path: out + 'core-c3-' + name + '-pile.png'});
  const sc = await scroll(page);
  result.push({view: name, reactMs: t, paperBefore: before, paperAfter: after, plusSeen: plus, working, sheet, scrollX: sc.x, errors});
  await context.close();
}
{
  const context = await browser.newContext(views[0][1]);
  const {page, errors} = await open(context, base + '&full');
  await page.evaluate(() => globalThis.hanseongBench.openBuilding('workshop'));
  await page.waitForSelector('#dialog-content .bs-acts');
  await page.waitForTimeout(400);
  await page.screenshot({path: out + 'core-c3-full-sheet.png'});
  result.push({view: 'full', oldActsVisible: await page.evaluate(() => { const a = document.querySelector('#dialog-content .bs-acts'); return a.getBoundingClientRect().height > 0; }),
    bigButtons: await page.evaluate(() => document.querySelectorAll('#dialog-content .ws-big').length), errors});
  await context.close();
}
await browser.close();
console.log(JSON.stringify(result, null, 1));
