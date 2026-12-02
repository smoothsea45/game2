// C-6 평판 별 점검: NODE_PATH=$(npm root -g) node bench/screens-core-c6.mjs  (정적 서버 python3 -m http.server 8000 먼저)
// 세로 390×844·가로 844×390. ① 시작 별 줄 ② 별 2 해금 카드 ③ 별 5 해금+목표 카드 ④ 정산 카드 평판 줄. ?full은 아무것도 안 보임.
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
const {chromium} = createRequire(import.meta.url)('playwright');
const out = new URL('../docs/screens/', import.meta.url).pathname;
mkdirSync(out, {recursive: true});
const base = 'http://localhost:' + (process.env.PORT ?? 8000) + '/index.html?bench';
const browser = await chromium.launch();
const views = [['portrait', {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 2}], ['landscape', {viewport: {width: 844, height: 390}, deviceScaleFactor: 2}]];
const scrollX = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const result = [];
async function open(context, url) {
  const page = await context.newPage(), errors = [];
  page.on('console', m => { if (m.type() === 'error' && !/저장|storage/i.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => globalThis.hanseongBench?.visual);
  await page.waitForTimeout(1000);
  return {page, errors};
}
const fits = (page, sel) => page.evaluate(s => { const d = document.querySelector(s).getBoundingClientRect(); return d.left >= 0 && d.right <= innerWidth && d.top >= 0 && d.bottom <= innerHeight; }, sel);
const fame = (page, n) => page.evaluate(n => { const g = globalThis.hanseongBench.game(); g.families.player.fame = n; }, n);
for (const [name, options] of views) {
  const context = await browser.newContext(options);
  const {page, errors} = await open(context, base);
  const r = {view: name};
  r.row = await page.innerText('#star-row');
  r.rowAria = await page.getAttribute('#star-row', 'aria-label');
  await page.screenshot({path: out + 'core-c6-start-' + name + '.png'});
  // 별 2
  await fame(page, 2);
  await page.waitForSelector('#unlock-dialog[open]', {timeout: 8000});
  await page.waitForTimeout(300);
  r.card2 = await page.innerText('#unlock-dialog');
  r.card2Fits = await fits(page, '#unlock-dialog'); r.card2Paused = await page.evaluate(() => globalThis.hanseongBench.game().speed === 0);
  await page.screenshot({path: out + 'core-c6-unlock-' + name + '.png'});
  await page.keyboard.press('Escape');
  r.escKeepsOpen = await page.evaluate(() => document.querySelector('#unlock-dialog').open);
  await page.click('.unlock-next');
  r.afterClose = {open: await page.evaluate(() => document.querySelector('#unlock-dialog').open), speed: await page.evaluate(() => globalThis.hanseongBench.game().speed)};
  // 별 5: 별 3·4·5 해금이 차례로, 마지막은 목표 카드
  await fame(page, 15);
  await page.waitForSelector('#unlock-dialog[open]', {timeout: 8000});
  const seen = [];
  for (let i = 0; i < 6; i++) {
    seen.push(await page.innerText('#unlock-dialog .unlock-title'));
    if (seen.at(-1).includes('첫 목표')) { await page.waitForTimeout(300); await page.screenshot({path: out + 'core-c6-goal-' + name + '.png'}); r.goalFits = await fits(page, '#unlock-dialog'); }
    await page.click('.unlock-next');
    await page.waitForTimeout(1500);   // 다음 별 카드는 별이 차례로 올라 따로 뜬다
    if (!(await page.evaluate(() => document.querySelector('#unlock-dialog').open))) break;
  }
  r.seen = seen; r.rowAfter = await page.innerText('#star-row');
  // 정산 카드: 하루 경계까지(남은 해금·이벤트 카드는 닫는다 — 정산 카드는 해금 카드가 닫힌 뒤에 뜬다)
  r.unlockLeft = await page.evaluate(() => document.querySelector('#unlock-dialog').open);
  for (let i = 0; i < 6 && await page.evaluate(() => document.querySelector('#unlock-dialog').open); i++) { await page.click('.unlock-next'); await page.waitForTimeout(400); }
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.time = 360 + 14; g.speed = 1; });
  await page.waitForSelector('#dusk-dialog[open]', {timeout: 8000}).catch(async e => { console.log('DEBUG', errors, await page.evaluate(() => ({t: globalThis.hanseongBench.game().time, sp: globalThis.hanseongBench.game().speed, d: [...document.querySelectorAll('dialog[open]')].map(x => x.id)}))); throw e; });
  await page.waitForTimeout(300);
  r.fameRow = await page.innerText('.dusk-row[data-key="fame"]');
  await page.screenshot({path: out + 'core-c6-dusk-' + name + '.png'});
  r.scrollX = await scrollX(page);
  r.errors = errors;
  result.push(r);
  await context.close();
}
{
  const context = await browser.newContext(views[0][1]);
  const {page, errors} = await open(context, base + '&full');
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.families.player.fame = 15; g.speed = 1; });
  await page.waitForTimeout(2500);
  result.push({view: 'full', errors, rowHidden: await page.evaluate(() => document.querySelector('#star-row').hidden || getComputedStyle(document.querySelector('#star-row')).display === 'none'),
    unlockOpen: await page.evaluate(() => document.querySelector('#unlock-dialog').open), scrollX: await scrollX(page)});
  await context.close();
}
await browser.close();
console.log(JSON.stringify(result, null, 1));
