// C-7 건물 내부 보기 점검: NODE_PATH=$(npm root -g) node bench/screens-core-c7.mjs  (정적 서버 python3 -m http.server 8000 먼저)
// 세로 390×844·가로 844×390: 들어가기 전(마을) → 공방 표찰 실제 클릭 → 단면 내부 → 띠 "한지 뜨기" 실제 클릭 → 뜨는 중 → 말리는 중
// → 시전·본가·경쟁 지물전 내부 → "나오기" 실제 클릭. render 시간 중앙값(마을 vs 안), 콘솔 오류, 가로 스크롤. ?full은 시트 그대로·띠 없음.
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
// visual.render 한 번의 시간(장면 갱신 + WebGL 제출) 중앙값.
async function renderMs(page, ms = 3000) {
  return page.evaluate(ms => new Promise(done => {
    const v = globalThis.hanseongBench.visual, render = v.render, times = [];
    v.render = arg => { const t = performance.now(); render(arg); times.push(performance.now() - t); };
    setTimeout(() => { v.render = render; times.sort((a, b) => a - b); done(+times[times.length >> 1].toFixed(2)); }, ms);
  }), ms);
}
const shot = (page, name) => page.screenshot({path: out + 'core-c7-' + name + '.png'});
const state = page => page.evaluate(() => ({
  inside: document.body.dataset.inside ?? null, band: !document.getElementById('interior-bar').hidden,
  title: document.getElementById('interior-title').textContent, more: document.getElementById('interior-more').textContent,
  bigs: [...document.querySelectorAll('#interior-body .ws-big')].filter(b => b.offsetParent).map(b => b.querySelector('.ws-verb').textContent + ' ' + b.querySelector('.ws-result').textContent),
  chips: document.querySelectorAll('#interior-body .ws-chip').length, sheetOpen: document.getElementById('book-dialog').open,
  signsVisible: [...document.querySelectorAll('#scene button')].filter(b => b.style.visibility === 'visible').length
}));
const result = {};
for (const [name, options] of views) {
  const context = await browser.newContext(options);
  const {page, errors} = await open(context, host + '?bench');
  const r = result[name] = {};
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.ledger.produce('player:workshop:shelf:bark', 8); g.ledger.produce('player:workshop:shelf:paper', 12); });
  r.renderOutside = await renderMs(page);
  await shot(page, name + '-before');
  // 공방 표찰 실제 클릭 → 들어가기
  await page.locator('#scene button', {hasText: '한지 공방'}).click({trial: true});   // 보이고 누를 수 있는지(Playwright 확인)
  // 반응 시간: 표찰 click → body.dataset.inside(띠 표시)까지, 페이지 안에서 잰다(Playwright 대기 시간 제외).
  r.enterMs = await page.evaluate(() => { const b = [...document.querySelectorAll('#scene button')].find(n => n.textContent === '한지 공방');
    const t = performance.now(); b.click(); return document.body.dataset.inside === 'workshop' && !document.getElementById('interior-bar').hidden ? +(performance.now() - t).toFixed(1) : -1; });
  await page.waitForTimeout(800);
  r.in = await state(page);
  await shot(page, name + '-in');
  // Esc로 나왔다가(1일째 10시 주문 카드가 뜨기 전에) 다시 표찰로 들어간다.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  r.escOut = (await state(page)).inside;
  await page.locator('#scene button', {hasText: '한지 공방'}).click();
  await page.waitForFunction(() => document.body.dataset.inside === 'workshop');
  await page.waitForTimeout(700);
  // 띠 "한지 뜨기" 실제 클릭(기본 선택 = 도제)
  await page.locator('#interior-body .ws-big[data-big="produce"]').click();
  await page.waitForTimeout(1000);
  r.working = await page.evaluate(() => { const b = globalThis.hanseongBench, g = b.game(), a = g.people.find(p => p.id === 'apprentice'); return {at: a.at, task: b.game && a.plans[0]?.steps?.[a.plans[0].i]?.tag}; });
  await shot(page, name + '-working');
  // 말리기 단계(진행 70% 이후 건조판)
  r.drying = await page.waitForFunction(() => { const g = globalThis.hanseongBench.game(), a = g.people.find(p => p.id === 'apprentice'), plan = a.plans[0];
    return plan && plan.duration > 0 && plan.remaining < plan.duration * .22; }, null, {timeout: 20000}).then(() => true, () => false);
  await shot(page, name + '-drying');
  r.renderInside = await renderMs(page);
  r.others = {};
  for (const id of ['market', 'home', 'rival']) {
    await page.evaluate(id => globalThis.hanseongBench.enterPlace(id), id);
    await page.waitForTimeout(900);
    r.others[id] = await state(page);
    await shot(page, name + '-' + id);
  }
  // 시전 띠의 시트 열기 버튼 → 시장 시트(띠는 숨음)
  await page.evaluate(() => globalThis.hanseongBench.enterPlace('market'));
  await page.waitForTimeout(700);
  await page.locator('#interior-more').click();
  await page.waitForTimeout(300);
  r.marketSheet = await state(page);
  await page.keyboard.press('Escape');   // 시트 닫기
  await page.waitForTimeout(200);
  r.afterSheetEsc = await state(page);
  await page.locator('#interior-exit').click();   // 나오기
  await page.waitForTimeout(900);
  r.out = await state(page);
  await shot(page, name + '-out');
  r.scrollX = await scroll(page);
  r.errors = errors;
  await context.close();
}
{
  const context = await browser.newContext(views[0][1]);
  const {page, errors} = await open(context, host + '?bench&full');
  await page.locator('#scene button', {hasText: '한지 공방'}).click();
  await page.waitForTimeout(800);
  result.full = {...await state(page), errors, scrollX: await scroll(page)};
  await page.screenshot({path: out + 'core-c7-full-workshop.png'});
  await context.close();
}
await browser.close();
console.log(JSON.stringify(result, null, 1));
