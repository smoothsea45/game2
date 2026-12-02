// C-5 이벤트 카드 점검: NODE_PATH=$(npm root -g) node bench/screens-core-c5.mjs  (정적 서버 python3 -m http.server 8000 먼저)
// 세로 390×844·가로 844×390. 시간을 10:00 직전으로 → 주문 카드(멈춤·Esc 안 닫힘) → A 실제 클릭 → 주문 칩 →
// 가주를 시전에 세우고 한지 8장(장부) → 행동 바 "주문" 실제 클릭 → 지갑 +100 → 2일째 장날 카드 → A 클릭 → 지갑 −10.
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
const G = page => page.evaluate(() => { const g = globalThis.hanseongBench.game(); return {time: g.time, speed: g.speed, purse: g.families.player.purse, fame: g.families.player.fame, card: g.cards?.open?.key ?? null}; });
for (const [name, options] of views) {
  const context = await browser.newContext(options);
  const {page, errors} = await open(context, base);
  const r = {view: name};
  r.start = await G(page);
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.time = 44; g.speed = 1; });
  await page.waitForSelector('#event-dialog[open]', {timeout: 15000});
  await page.waitForTimeout(300);
  r.orderCard = {text: await page.innerText('#event-dialog'), state: await G(page)};
  await page.keyboard.press('Escape');
  r.escKeepsOpen = await page.evaluate(() => document.querySelector('#event-dialog').open);
  r.cardFits = await page.evaluate(() => { const d = document.querySelector('#event-dialog').getBoundingClientRect(); return d.left >= 0 && d.right <= innerWidth && d.top >= 0 && d.bottom <= innerHeight; });
  r.scrollX = await scrollX(page);
  await page.screenshot({path: out + 'core-c5-card-' + name + '.png'});
  await page.click('.event-choice[data-choice="a"]');
  await page.waitForTimeout(500);
  r.afterA = {open: await page.evaluate(() => document.querySelector('#event-dialog').open), state: await G(page)};
  await page.waitForSelector('#order-chip:not([hidden])', {timeout: 3000});
  r.chip = await page.innerText('#order-chip');
  // 가주를 시전에 세우고 한지 8장
  await page.evaluate(() => {
    const g = globalThis.hanseongBench.game(), head = g.people.find(p => p.family === 'player' && p.head);
    head.at = 'market'; head.target = null; head.path = []; head.plans = [];
    g.ledger.produce('player::' + head.id + ':paper', 8);
    g.speed = 0;
  });
  const headId = await page.evaluate(() => globalThis.hanseongBench.game().people.find(p => p.family === 'player' && p.head).id);
  await page.click('.person[data-person="' + headId + '"]');
  const btn = page.locator('.ab-btn:has(.ab-cap:text-is("주문"))').first();
  if (!(await btn.isVisible())) await page.click('.ab-btn[data-key="@more"]');
  await btn.waitFor({state: 'visible', timeout: 5000});
  r.fillEnabled = await btn.getAttribute('aria-disabled');
  const purse0 = (await G(page)).purse;
  await btn.click();
  await page.waitForTimeout(600);
  const after = await G(page);
  r.fill = {purseDelta: after.purse - purse0, fameDelta: after.fame - r.start.fame, chipHidden: await page.evaluate(() => document.querySelector('#order-chip').hidden)};
  await page.screenshot({path: out + 'core-c5-after-' + name + '.png'});
  // 2일째 07:59 → 장날 카드
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.time = 360 + 14; g.speed = 1; });
  await page.waitForSelector('#dusk-dialog[open]', {timeout: 8000});   // 하루 경계의 정산 카드가 먼저, 카드는 그 뒤
  r.duskFirst = await page.evaluate(() => document.querySelector('#event-dialog').open === false);
  r.duskRumor = await page.innerText('.dusk-rumor');
  await page.click('.dusk-next');
  await page.waitForSelector('#event-dialog[open]', {timeout: 20000});
  r.fairCard = await page.innerText('#event-dialog');
  const p1 = (await G(page)).purse;
  await page.click('.event-choice[data-choice="a"]');
  await page.waitForTimeout(400);
  r.fair = {purseDelta: (await G(page)).purse - p1, open: await page.evaluate(() => document.querySelector('#event-dialog').open)};
  r.finalScrollX = await scrollX(page);
  r.errors = errors;
  result.push(r);
  await context.close();
}
{
  const context = await browser.newContext(views[0][1]);
  const {page, errors} = await open(context, base + '&full');
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.time = 44; g.speed = 1; });
  await page.waitForTimeout(3000);
  result.push({view: 'full', errors, dialog: await page.evaluate(() => document.querySelector('#event-dialog').open), scrollX: await scrollX(page)});
  await context.close();
}
await browser.close();
console.log(JSON.stringify(result, null, 1));
