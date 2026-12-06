// E-1 하루 리듬·냥 점검: NODE_PATH=$(npm root -g) PORT=8765 node bench/screens-core-e1.mjs  (정적 서버 먼저)
// 세로 390×844·가로 844×390: 아침 HUD(달력·냥 지갑) → 시전 시트(냥·푼 값) → 저녁 19:30(시전 닫힘) → 정산 카드. 콘솔 오류·가로 스크롤·'n말' 표기 0. ?full은 옛 시계·말.
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
const {chromium} = createRequire(import.meta.url)('playwright');
const out = new URL('../docs/screens/', import.meta.url).pathname;
mkdirSync(out, {recursive: true});
const host = 'http://localhost:' + (process.env.PORT ?? 8000) + '/index.html';
const browser = await chromium.launch();
const views = [['portrait', {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 1}], ['landscape', {viewport: {width: 844, height: 390}, deviceScaleFactor: 1}]];
const scroll = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
async function open(context, url) {
  const page = await context.newPage(), errors = [];
  page.on('console', m => { if (m.type() === 'error' && !/저장|storage/i.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => globalThis.hanseongBench?.visual);
  await page.waitForTimeout(1200);
  return {page, errors};
}
const hud = page => page.evaluate(() => ({year: document.getElementById('year').textContent, day: document.getElementById('day').textContent,
  time: document.getElementById('time').textContent, purse: document.querySelector('#inventory .resource b')?.textContent,
  mal: /\d말/.test(document.body.innerText)}));
const result = {};
for (const [name, options] of views) {
  const context = await browser.newContext(options);
  const {page, errors} = await open(context, host + '?bench');
  const r = result[name] = {};
  r.morning = await hud(page);
  await page.screenshot({path: out + 'core-e1-' + name + '-morning.png'});
  await page.click('.pocket-bar [data-pocket="market"]');
  await page.waitForTimeout(500);
  r.sheetMal = await page.evaluate(() => /\d말/.test(document.body.innerText));
  r.sheetCoin = await page.evaluate(() => (document.body.innerText.match(/지금 팔면 [^\n·]+/) ?? [''])[0]);
  await page.screenshot({path: out + 'core-e1-' + name + '-market.png'});
  await page.keyboard.press('Escape');
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.time = 750; });   // 19:30
  await page.waitForTimeout(600);
  r.evening = await hud(page);
  await page.screenshot({path: out + 'core-e1-' + name + '-evening.png'});
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.time = 1018; g.speed = 4; });   // 자정 직전 → 정산 카드
  await page.waitForTimeout(1500);
  r.dusk = await page.evaluate(() => document.getElementById('dusk-dialog').open ? document.getElementById('dusk-dialog').innerText.replace(/\s+/g, ' ') : null);
  await page.screenshot({path: out + 'core-e1-' + name + '-dusk.png'});
  r.scroll = await scroll(page);
  r.errors = errors;
  await context.close();
}
{
  const context = await browser.newContext(views[0][1]);
  const {page, errors} = await open(context, host + '?bench&full');
  result.full = {hud: await hud(page), errors};
  await context.close();
}
await browser.close();
console.log(JSON.stringify(result, null, 1));
