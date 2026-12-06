// E-5 개선 나무·3단·내부 소품 점검: NODE_PATH=$(npm root -g) PORT=8000 node bench/screens-core-e5.mjs  (정적 서버 python3 -m http.server 8000 먼저)
// 세로 390×844·가로 844×390: ① 개선 시트(처음) ② 개선 몇 개를 눌러 사고 단 올린 뒤 시트 ③ 공방 안(소품) ④ 모든 개선을 들인 큰 지소 안.
// 콘솔 오류 0·가로 스크롤 0·시트 안 스크롤 없음(scrollHeight ≤ clientHeight). ?full은 개선 UI 없음.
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
async function clearDialogs(page) {
  for (let i = 0; i < 6; i++) {
    const open = page.locator('dialog[open] button:visible').first();
    if (!(await open.count())) return;
    await open.click(); await page.waitForTimeout(250);
  }
}
const dismiss = async page => { for (let i = 0; i < 4; i++) { await page.evaluate(() => document.querySelectorAll('dialog[open]:not(#book-dialog):not(#upgrade-dialog)').forEach(d => d.close())); await page.waitForTimeout(200); } };
// 공방 안 소품 보기: 띠·목표 칩을 잠깐 숨기고 찍는다(소품이 가려지지 않게).
const insideShot = async (page, name, view) => {
  const tag = await page.addStyleTag({content: '#interior-bar,#goal-chip,.next-chip,#star-row,#order-chip,.mission,.pocket-bar,.map-plate{visibility:hidden!important}'});
  await shot(page, name, view);
  await tag.evaluate(n => n.remove());
};
const shot = async (page, name, view) => { await dismiss(page); await page.evaluate(() => { globalThis.hanseongBench.game().speed = 0; }); await page.mouse.move(2, 2); await page.waitForTimeout(300); return page.screenshot({path: out + 'core-e5-' + view + '-' + name + '.png'}); };
const sheetState = page => page.evaluate(() => {
  const d = document.querySelector('#upgrade-dialog'), r = d.getBoundingClientRect();
  return {open: d.open, scrollH: d.scrollHeight, clientH: d.clientHeight, top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, w: Math.round(r.width),
    cards: d.querySelectorAll('.us-card').length, states: [...d.querySelectorAll('.us-card')].map(c => (c.dataset.id ?? 'tier' + c.dataset.tier) + ':' + c.dataset.state).join(' '),
    next: d.querySelector('.us-next')?.textContent};
});
const closeSheet = async page => { await page.evaluate(() => document.querySelector('#upgrade-dialog').close()); await page.waitForTimeout(250); };
const openSheet = async page => {
  await page.waitForTimeout(500);
  await dismiss(page);
  await page.evaluate(() => { globalThis.hanseongBench.game().speed = 0; globalThis.hanseongBench.openBuilding('workshop'); });
  await page.waitForSelector('#dialog-content .ws-upgrade'); await page.waitForTimeout(300);
  await page.click('#dialog-content .ws-upgrade');
  await page.waitForSelector('#upgrade-dialog[open]'); await page.waitForTimeout(300);
};
const result = {};
for (const [name, options] of views) {
  const context = await browser.newContext(options);
  const {page, errors} = await open(context, host + '?bench');
  const r = result[name] = {};
  await clearDialogs(page);
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.speed = 0; g.families.player.purse = 3100; });
  await openSheet(page);
  r.first = await sheetState(page);
  await shot(page, 'sheet-first', name);
  // 눌러서 산다: 창고 확장·발틀 개량
  for (const id of ['storeroom', 'balTeul']) { await page.click('#upgrade-dialog .us-card[data-id="' + id + '"]'); await page.waitForTimeout(250); }
  r.afterBuy = await sheetState(page);
  r.purseAfter = await page.evaluate(() => globalThis.hanseongBench.game().families.player.purse);
  // 단 올리기: 별 3 + 돈
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.renown.star = 3; g.families.player.purse = 20000; });
  await page.evaluate(() => document.querySelector('#upgrade-dialog .us-card[data-kind="tier"]'));
  await closeSheet(page);
  await openSheet(page);
  await page.click('#upgrade-dialog .us-card[data-kind="tier"][data-tier="2"]'); await page.waitForTimeout(300);
  for (const id of ['counterStall', 'workbench']) { await page.click('#upgrade-dialog .us-card[data-id="' + id + '"]'); await page.waitForTimeout(250); }
  r.tier2 = await sheetState(page);
  r.level = await page.evaluate(() => globalThis.hanseongBench.game().buildings.workshop.level);
  await shot(page, 'sheet-tier2', name);
  // 잠긴 것을 누르면 까닭을 알린다
  await page.click('#upgrade-dialog .us-card[data-id="patternBoard"]', {force: true}); await page.waitForTimeout(200);
  r.toast = await page.evaluate(() => document.querySelector('#toast')?.textContent ?? null);
  await closeSheet(page);
  // 공방 안(단 2 + 산 개선 소품)
  await page.evaluate(() => { globalThis.hanseongBench.enterPlace('workshop'); });
  await page.waitForTimeout(1800);
  await insideShot(page, 'inside-tier2', name);
  r.btn = await page.evaluate(() => { const b = document.querySelector('#interior-bar .ws-upgrade'); return b ? {text: b.innerText.replace(/\n+/g, ' | '), h: Math.round(b.getBoundingClientRect().height)} : null; });
  // 띠의 개선 버튼으로 시트 열기
  if (r.btn) { await page.click('#interior-bar .ws-upgrade'); await page.waitForSelector('#upgrade-dialog[open]'); r.fromBand = true; await closeSheet(page); }
  // 큰 지소: 별 5 + 모든 개선
  await page.evaluate(async () => {
    const sim = await import('/simulation.mjs'), g = globalThis.hanseongBench.game();
    g.renown.star = 5; g.families.player.purse = 500000;
    const head = g.people.find(p => p.head);
    sim.command(g, head.id, 'raiseTier', {place: 'workshop'});
    for (const id of ['balTeul2', 'storeroom2', 'patternBoard', 'bigCounter', 'workbench2']) sim.command(g, head.id, 'buyUpgrade', {place: 'workshop', id});
  });
  await page.waitForTimeout(1800);
  await insideShot(page, 'inside-tier3', name);
  r.final = await page.evaluate(() => ({level: globalThis.hanseongBench.game().buildings.workshop.level, ups: globalThis.hanseongBench.game().upgrades.workshop}));
  await page.evaluate(() => globalThis.hanseongBench.leavePlace()); await page.waitForTimeout(400);
  await openSheet(page);
  r.finalSheet = await sheetState(page);
  await shot(page, 'sheet-final', name);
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
  f.button = await page.evaluate(() => [...document.querySelectorAll('#dialog-content .ws-upgrade')].filter(n => n.getBoundingClientRect().height > 0).length);
  f.dialog = await page.evaluate(() => document.querySelector('#upgrade-dialog')?.open ?? false);
  f.upgrades = await page.evaluate(() => globalThis.hanseongBench.game().upgrades ?? null);
  f.scroll = await scroll(page); f.errors = errors;
  await context.close();
}
await browser.close();
console.log(JSON.stringify(result, null, 1));
