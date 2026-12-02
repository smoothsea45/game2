// C-4 납품 연출·해 질 녘 정산 점검: NODE_PATH=$(npm root -g) node bench/screens-core-c4.mjs  (정적 서버 python3 -m http.server 8000 먼저)
// 세로 390×844·가로 844×390. 가주를 시장에 세우고 짐에 한지를 넣는 것만 장부로 준비하고(나머지는 실제 클릭),
// 시장 시트 "팔기" 버튼 실제 클릭 → 엽전 날기 → 연속 판매 하트 → 하루 경계로 시간 건너뛰기 → 해 질 녘 카드 → "다음 날" 클릭.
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
const sellButton = page => page.locator('.ms-line[data-kind="pack"] button[data-kind="sell"]:not([aria-disabled="true"])').first();
for (const [name, options] of views) {
  const context = await browser.newContext(options);
  const {page, errors} = await open(context, base);
  const r = {view: name};
  await page.evaluate(() => {
    const g = globalThis.hanseongBench.game(), head = g.people.find(p => p.family === 'player' && p.head);
    head.at = 'market'; head.target = null; head.path = []; head.plans = [];
    g.ledger.produce('player::' + head.id + ':paper', 12);
    g.speed = 1;
  });
  await page.waitForTimeout(500);
  await page.click('.person[data-person="' + await page.evaluate(() => globalThis.hanseongBench.game().people.find(p => p.family === 'player' && p.head).id) + '"]');   // 실제 클릭: 가주 선택
  await page.keyboard.press('Escape');
  await page.click('button[data-pocket="market"]');
  await page.click('.ms-tab[data-tab="sell"]');
  await page.waitForSelector('.ms-line[data-kind="pack"] button[data-kind="sell"]', {timeout: 5000});
  const state = () => page.evaluate(() => { const b = globalThis.hanseongBench, g = b.game(); return {purse: g.families.player.purse, sold: g.counters.sold, paper: document.querySelectorAll('.coin-fly').length, hearts: document.querySelectorAll('.heart-float').length}; });
  const crowd = () => page.evaluate(async () => { const {crowdSize} = await import('/market-pulse.mjs'), {marketView} = await import('/simulation.mjs'), g = globalThis.hanseongBench.game(); return {crowd: crowdSize(g, 'market'), bid: marketView(g, 'market').rows.find(x => x.item === 'paper').bid}; });
  r.before = await state(); r.crowdBefore = await crowd();
  await sellButton(page).click();
  // 엽전이 날아가는 중 포착
  let shot = false;
  for (let i = 0; i < 60 && !shot; i++) {
    await page.waitForTimeout(100);
    const s = await state();
    if (s.paper > 0) { await page.waitForTimeout(150); await page.screenshot({path: out + 'core-c4-sell-' + name + '.png'}); shot = true; r.coinsSeen = s.paper; }
  }
  r.coinFlight = shot;
  r.crowdAfter = await crowd();
  // 단골 하트: 곧바로 한 번 더(같은 손님 무리 45게임초 안)
  await page.waitForTimeout(400);
  let heart = false;
  for (let k = 0; k < 4 && !heart; k++) {
    await page.evaluate(() => { const g = globalThis.hanseongBench.game(), h = g.people.find(p => p.family === 'player' && p.head); g.ledger.produce('player::' + h.id + ':paper', 2); });   // 장부로 짐만 채움
    await page.waitForTimeout(300);
    const btn = sellButton(page);
    if (await btn.count()) await btn.click({timeout: 3000}).catch(() => {});
    for (let i = 0; i < 25 && !heart; i++) {
      await page.waitForTimeout(80);
      if ((await state()).hearts > 0) { await page.waitForTimeout(250); await page.screenshot({path: out + 'core-c4-heart-' + name + '.png'}); heart = true; }
    }
  }
  r.heart = heart; r.after = await state();
  await page.keyboard.press('Escape');
  // 하루 경계(7시 + 255초 = 자정)까지 건너뛴 뒤 정상 속도로 흘려 해 질 녘 카드
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.time = 250; g.speed = 4; });
  await page.waitForSelector('#dusk-dialog[open]', {timeout: 15000});
  await page.waitForTimeout(300);
  r.duskPaused = await page.evaluate(() => globalThis.hanseongBench.game().speed);
  r.duskText = await page.evaluate(() => document.querySelector('#dusk-dialog').innerText);
  r.duskFits = await page.evaluate(() => { const d = document.querySelector('#dusk-dialog').getBoundingClientRect(); return d.left >= 0 && d.right <= innerWidth && d.top >= 0 && d.bottom <= innerHeight; });
  await page.keyboard.press('Escape');
  r.escKeepsOpen = await page.evaluate(() => document.querySelector('#dusk-dialog').open);
  await page.screenshot({path: out + 'core-c4-dusk-' + name + '.png'});
  r.scrollX = await scrollX(page);
  const t0 = await page.evaluate(() => globalThis.hanseongBench.game().time);
  await page.click('.dusk-next');
  await page.waitForTimeout(1200);
  r.afterClose = await page.evaluate(t0 => ({open: document.querySelector('#dusk-dialog').open, speed: globalThis.hanseongBench.game().speed, ran: globalThis.hanseongBench.game().time > t0}), t0);
  r.errors = errors;
  result.push(r);
  await context.close();
}
{
  const context = await browser.newContext(views[0][1]);
  const {page, errors} = await open(context, base + '&full');
  await page.waitForTimeout(1500);
  result.push({view: 'full', errors, scrollX: await scrollX(page)});
  await context.close();
}
await browser.close();
console.log(JSON.stringify(result, null, 1));
