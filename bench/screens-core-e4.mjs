// E-4 그림 중심 화면 점검: NODE_PATH=$(npm root -g) PORT=8000 node bench/screens-core-e4.mjs  (정적 서버 python3 -m http.server 8000 먼저)
// 세로 390×844·가로 844×390: ① 생산 카드(공방 일 진행 62%) ② 재료 모자람(장지 = 한지 2 + 쌀풀 1, 쌀풀 없음) ③ 창고 격자(선반·판매 칸·짐꾼 짐 n/cap)
// ④ 시장 격자(2일째 정오, 15품목) + 한 칸을 눌러 펼침. 콘솔 오류·가로 스크롤 0, 세로 시장 시트 스크롤 없음. ?full은 새 UI 없음.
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
const runTo = (page, day, hour, minute = 0) => page.evaluate(async ([day, hour, minute]) => {
  const sim = await import('/simulation.mjs'), time = await import('/engine/time.mjs');
  const g = globalThis.hanseongBench.game(), end = time.hourAt(g, day, hour) + minute;
  g.speed = 1;
  while (g.time < end) { if (g.speed === 0) g.speed = 1; sim.tick(g, Math.min(1, end - g.time)); }
}, [day, hour, minute]);
async function clearDialogs(page) {
  for (let i = 0; i < 6; i++) {
    const open = page.locator('dialog[open] button:visible').first();
    if (!(await open.count())) return;
    await open.click(); await page.waitForTimeout(250);
  }
}
// 시트(#book-dialog) 안 스크롤: 스크롤 컨테이너 = 시트 자신
const sheetBox = page => page.evaluate(() => {
  const d = document.querySelector('#book-dialog'), r = d.getBoundingClientRect();
  return {scrollH: d.scrollHeight, clientH: d.clientHeight, top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, overflow: getComputedStyle(d).overflowY};
});
const shot = async (page, name, view) => { await page.mouse.move(2, 2); await page.waitForTimeout(250); return page.screenshot({path: out + 'core-e4-' + view + '-' + name + '.png'}); };
const result = {};
for (const [name, options] of views) {
  const context = await browser.newContext(options);
  const {page, errors} = await open(context, host + '?bench');
  const r = result[name] = {};
  await clearDialogs(page);
  await page.evaluate(() => { globalThis.hanseongBench.game().speed = 0; });
  // ① 생산 카드: 한지 뜨기에 도제를 넣고 공수를 62%로
  await page.evaluate(() => { const b = globalThis.hanseongBench; b.game().ledger.produce('player:workshop:shelf:bark', 8); b.openBuilding('workshop'); });
  await page.waitForSelector('#dialog-content .ws-big');
  await page.waitForTimeout(300);
  await page.click('#dialog-content .ws-big[data-big="produce"]');
  await page.evaluate(() => { globalThis.hanseongBench.game().speed = 1; });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.speed = 0; g.crews.workshop.effort = Math.round(g.crews.workshop.need * 0.62); });
  await page.waitForTimeout(450);
  r.prod = await page.evaluate(() => { const p = document.querySelector('#dialog-content .ws-prod'); return {text: p.innerText.replace(/\n+/g, ' | '), state: p.dataset.state, tip: p.dataset.tip, short: p.querySelectorAll('[data-short="true"]').length}; });
  await shot(page, 'prod', name);
  // ② 재료 모자람: 장지로 바꾸면 한지 0/2·쌀풀 0/1(쌀풀은 시전에 아직 없음)
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.buildings.workshop.product = 'pasteJangji'; g.ledger.produce('player:workshop:shelf:paper', 1); });
  await page.waitForTimeout(450);
  r.short = await page.evaluate(() => { const p = document.querySelector('#dialog-content .ws-prod'); return {text: p.innerText.replace(/\n+/g, ' | '), shorts: [...p.querySelectorAll('[data-short="true"]')].map(n => n.dataset.tip)}; });
  await shot(page, 'prodshort', name);
  // ③ 창고 격자: 선반·판매 칸·짐꾼 짐
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.ledger.produce('player:workshop:shelf:paper', 9); g.ledger.produce('player:market:stall:paper', 12); });
  const hauler = await page.evaluate(() => globalThis.hanseongBench.game().people.find(p => p.family === 'player' && p.job?.as === 'hauler')?.id ?? null);
  r.hauler = hauler;
  if (hauler) await page.evaluate(id => { globalThis.hanseongBench.game().ledger.produce('player::' + id + ':paper', 5); }, hauler);
  const chips = await page.locator('#dialog-content .ws-chip').count();
  for (let i = 0; i < chips; i++) {   // 짐꾼 칩을 찾아 누른다(짐 칸 제목에 이름이 붙는다)
    const label = await page.locator('#dialog-content .ws-chip').nth(i).getAttribute('aria-label');
    if (/짐꾼/.test(label)) { await page.locator('#dialog-content .ws-chip').nth(i).click(); break; }
  }
  await page.waitForTimeout(450);
  await page.evaluate(() => document.querySelector('#dialog-content .ws-pic').scrollIntoView({block: 'end'}));
  await page.waitForTimeout(200);
  r.store = await page.evaluate(() => [...document.querySelectorAll('#dialog-content .ws-store')].map(g => ({title: g.querySelector('.ws-store-title').textContent,
    cells: [...g.querySelectorAll('.ws-cell')].map(c => c.dataset.empty === 'true' ? '-' : c.getAttribute('aria-label'))})));
  await shot(page, 'store', name);
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  // ④ 시장 격자: 2일째 정오, 가주를 시전에
  await runTo(page, 2, 12); await page.evaluate(() => { globalThis.hanseongBench.game().speed = 0; }); await clearDialogs(page);
  await page.evaluate(async () => { const {doorstep} = await import('/world.mjs'), g = globalThis.hanseongBench.game(), h = g.people.find(p => p.head); Object.assign(h, doorstep(h.id, 'market'), {at: 'market'}); g.speed = 0; });
  await page.evaluate(() => { const h = globalThis.hanseongBench.game().people.find(p => p.head); h.abilities.insight = 6; });
  await page.waitForTimeout(300);
  await page.click('.pocket-bar [data-pocket="market"]'); await page.waitForTimeout(700);
  r.cards = await page.locator('#dialog-content .ms-pcard').count();
  r.cardsVisible = await page.evaluate(() => { const d = document.querySelector('#book-dialog').getBoundingClientRect();
    return [...document.querySelectorAll('#dialog-content .ms-pcard')].filter(c => { const b = c.getBoundingClientRect(); return b.top >= d.top - 1 && b.bottom <= d.bottom + 1 && b.left >= 0 && b.right <= innerWidth; }).length; });
  r.cols = await page.evaluate(() => getComputedStyle(document.querySelector('#dialog-content .ms-cards')).gridTemplateColumns.split(' ').length);
  r.sheet = await sheetBox(page);
  r.absent = await page.evaluate(() => document.querySelectorAll('#dialog-content .ms-pcard[data-absent="true"]').length);
  r.fore = await page.evaluate(() => [...document.querySelectorAll('#dialog-content .ms-pcard-fore:not([hidden])')].length);
  r.sample = await page.evaluate(() => document.querySelector('#dialog-content .ms-pcard[data-item="paper"]').getAttribute('aria-label'));
  await shot(page, 'market', name);
  // 한 칸을 눌러 펼침(곡선 + 문장 + 사기 버튼)
  await page.click('#dialog-content .ms-pcard[data-item="paper"]'); await page.waitForTimeout(600);
  r.detail = await page.evaluate(() => ({text: document.querySelector('#dialog-content .ms-detail').innerText.replace(/\n+/g, ' | '), trade: [...document.querySelectorAll('#dialog-content .ms-trade .ms-btn')].map(b => b.getAttribute('aria-label'))}));
  r.sheetOpen = await sheetBox(page);
  await shot(page, 'detail', name);
  r.scroll = await scroll(page);
  r.errors = errors;
  await context.close();
}
{
  const context = await browser.newContext(views[0][1]);
  const {page, errors} = await open(context, host + '?bench&full');
  await page.evaluate(() => globalThis.hanseongBench.openBuilding('workshop'));
  await page.waitForTimeout(500);
  const f = result.full = {};
  f.prod = await page.evaluate(() => document.querySelectorAll('#dialog-content .ws-prod, #dialog-content .ws-store, #dialog-content .ws-cell').length);
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  await page.click('.pocket-bar [data-pocket="market"]'); await page.waitForTimeout(500);
  f.cards = await page.evaluate(() => [...document.querySelectorAll('#dialog-content .ms-cards, #dialog-content .ms-key, #dialog-content .ms-detail')].filter(n => n.getBoundingClientRect().height > 0).length);
  f.gridItems = await page.evaluate(() => document.querySelectorAll('#dialog-content .ms-item').length);
  await page.screenshot({path: out + 'core-e4-full-market.png'});
  f.scroll = await scroll(page); f.errors = errors;
  await context.close();
}
await browser.close();
console.log(JSON.stringify(result, null, 1));
