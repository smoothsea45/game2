// E-7 빈터·건축 시트 점검: NODE_PATH=$(npm root -g) PORT=8000 node bench/screens-core-e7.mjs  (정적 서버 먼저)
// 세로 390×844·가로 844×390: 마을(빈터 표지) → 건축 시트(탭 3개) → 지은 뒤 안(C-7). 콘솔 오류 0·가로 스크롤 0. ?full은 건축 시트 없음.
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
const shot = async (page, name, view) => { await page.mouse.move(2, 2); await page.waitForTimeout(300); return page.screenshot({path: out + 'core-e7-' + view + '-' + name + '.png'}); };
const sheet = page => page.evaluate(() => { const d = document.querySelector('#build-dialog'), r = d.getBoundingClientRect(); return {open: d.open, scrollW: d.scrollWidth, clientW: d.clientWidth, scrollH: d.scrollHeight, clientH: d.clientHeight, top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight}; });
const result = {};
for (const [view, options] of views) {
  const r = result[view] = {};
  const context = await browser.newContext(options);
  const {page, errors} = await open(context, host + '?bench');
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.speed = 0; g.families.player.purse = 900000; });
  await page.waitForTimeout(300);
  r.lots = await page.evaluate(async () => { const s = await import('/simulation.mjs'); return {open: s.openLots(globalThis.hanseongBench.game()), cheapest: s.cheapestBuild(globalThis.hanseongBench.game())?.total}; });
  r.labels = await page.evaluate(() => [...document.querySelectorAll('button')].map(b => b.textContent).filter(t => /빈터/.test(t)));
  for (const id of ['weaver']) { await page.evaluate(id => globalThis.hanseongBench.visual.focusPlace?.(id), id); await page.waitForTimeout(1200); }
  await shot(page, 'town-lots', view);
  // 표찰을 눌러 건축 시트 열기
  await page.locator('button', {hasText: '종로 빈터'}).first().dispatchEvent('click'); await page.waitForSelector('#build-dialog[open]'); await page.waitForTimeout(300);
  r.sheetFirst = await sheet(page);
  r.title = await page.evaluate(() => document.querySelector('#build-title').textContent);
  for (const t of ['paperShop', 'brewery', 'riceCake']) {
    await page.click('#build-dialog .bs2-tab[data-type=' + t + ']'); await page.waitForTimeout(200);
    r['sheet_' + t] = {...(await sheet(page)), cards: await page.evaluate(() => [...document.querySelectorAll('#build-dialog .bs2-card')].map(c => c.dataset.state + ':' + c.querySelector('.bs2-name').textContent)), cur: await page.evaluate(() => document.querySelector('#build-dialog .bs2-tab[data-current=true]').dataset.type)};
    await shot(page, 'sheet-' + t, view);
  }
  // 회색 단을 누르면 알리기만 한다(닫히지 않음)
  await page.click('#build-dialog .bs2-card[data-tier="2"]', {force: true}); await page.waitForTimeout(150);
  r.greyKeepsOpen = (await sheet(page)).open;
  // 돈이 모자라면 흐림
  await page.evaluate(() => { globalThis.hanseongBench.game().families.player.purse = 10; });
  await page.click('#build-dialog .bs2-tab[data-type=brewery]'); await page.waitForTimeout(200);
  r.shortState = await page.evaluate(() => document.querySelector('#build-dialog .bs2-card[data-tier="1"]').dataset.state);
  await shot(page, 'sheet-short', view);
  await page.evaluate(() => { globalThis.hanseongBench.game().families.player.purse = 900000; });
  await page.click('#build-dialog .bs2-tab[data-type=brewery]'); await page.waitForTimeout(200);
  await page.click('#build-dialog .bs2-card[data-tier="1"]'); await page.waitForTimeout(2000);
  r.afterBuild = await page.evaluate(() => { const g = globalThis.hanseongBench.game(); return {type: g.buildings.weaver.type, owner: g.properties.weaver?.owner, name: document.querySelector('#build-dialog').open, inside: globalThis.hanseongBench.insideId(), label: [...document.querySelectorAll('button')].map(b => b.textContent).filter(t => /종로/.test(t))}; });
  await shot(page, 'built-inside', view);
  await page.evaluate(() => globalThis.hanseongBench.leavePlace()); await page.waitForTimeout(800);
  await shot(page, 'built-town', view);
  r.afterLabel = await page.evaluate(() => [...document.querySelectorAll('button')].map(b => b.textContent).filter(t => /종로|운종가/.test(t)));
  r.scroll = await scroll(page); r.errors = errors;
  await context.close();
}
{
  const context = await browser.newContext(views[0][1]);
  const {page, errors} = await open(context, host + '?bench&full');
  result.full = {buildDialogOpen: await page.evaluate(() => document.querySelector('#build-dialog')?.open ?? false), lotLabels: await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => /빈터/.test(b.textContent)).length), scroll: await scroll(page), errors};
  await context.close();
}
await browser.close();
console.log(JSON.stringify(result, null, 1));
