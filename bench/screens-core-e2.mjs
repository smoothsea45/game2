// E-2 NPC 생산자 점검: NODE_PATH=$(npm root -g) PORT=8765 node bench/screens-core-e2.mjs  (정적 서버 먼저)
// 세로 390×844·가로 844×390: 1일째 시전 시트(쌀풀 "아직 시전에 없음", 수레가 들여온 꿀·참깨·숯) → 2일째 04:40 새벽 소달구지 → 06:00 시전 앞에 선 수레
// → 2일째 12:00 시전 시트(NPC 가게가 푼 탁주·떡·약과 등) → 쌀을 많이 사 가면(장부로 80% 덜어 냄) 쌀 값이 오름. 콘솔 오류·가로 스크롤 0. ?full은 수레·새 물건 없음.
// 시간은 페이지 안에서 simulation.mjs tick으로 돌린다(정산·이벤트 카드는 닫는다).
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
// 게임 시각 to(day, hour, minute)까지 tick. 그 사이 뜬 카드는 닫는다.
const runTo = (page, day, hour, minute = 0) => page.evaluate(async ([day, hour, minute]) => {
  const sim = await import('/simulation.mjs'), time = await import('/engine/time.mjs');
  const g = globalThis.hanseongBench.game(), end = time.hourAt(g, day, hour) + minute;
  g.speed = 1;   // 멈춰 있으면 tick이 돌지 않는다
  while (g.time < end) { if (g.speed === 0) g.speed = 1; sim.tick(g, Math.min(1, end - g.time)); }
  g.speed = 1;
}, [day, hour, minute]);
const pause = page => page.evaluate(() => { globalThis.hanseongBench.game().speed = 0; });
const cards = page => page.evaluate(() => [...document.querySelectorAll('.ms-pcard')].map(b => b.getAttribute('aria-label') ?? b.innerText.replace(/\s+/g, ' ')));
const carts = page => page.evaluate(async () => (await import('/engine/npc.mjs')).farmCartPoses(globalThis.hanseongBench.game()));
// 뜬 카드(정산·이벤트·해금)는 첫 버튼을 눌러 닫는다.
async function clearDialogs(page) {
  for (let i = 0; i < 6; i++) {
    const open = page.locator('dialog[open] button:visible').first();
    if (!(await open.count())) return;
    await open.click(); await page.waitForTimeout(250);
  }
}
async function sheet(page, file) {
  await clearDialogs(page);
  await page.click('.pocket-bar [data-pocket="market"]');
  await page.waitForTimeout(500);
  const list = await cards(page);
  await page.screenshot({path: out + file});
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  return list;
}
const result = {};
for (const [name, options] of views) {
  const context = await browser.newContext(options);
  const {page, errors} = await open(context, host + '?bench');
  const r = result[name] = {};
  await pause(page);
  r.day1 = await sheet(page, 'core-e2-' + name + '-day1.png');
  await runTo(page, 2, 4, 40); await pause(page); await page.waitForTimeout(400); await clearDialogs(page); await pause(page);
  r.dawn = await carts(page);
  await page.screenshot({path: out + 'core-e2-' + name + '-dawn.png'});
  await runTo(page, 2, 6); await pause(page); await page.waitForTimeout(400); await clearDialogs(page); await pause(page);
  r.parked = await carts(page);
  await page.screenshot({path: out + 'core-e2-' + name + '-parked.png'});
  // 08:00 수레가 막 부린 쌀을 많이 사 가면(장부로 80% 덜어 냄) 쌀 값이 오른다(하루 띠 안에서).
  await runTo(page, 2, 8); await pause(page);
  const rice = page => page.evaluate(() => { const g = globalThis.hanseongBench.game(); return g.ledger.get('market:market:seller:rice'); });
  r.riceStock = [await rice(page)];
  r.riceBefore = (await sheet(page, 'core-e2-' + name + '-rice-before.png')).find(t => t.startsWith('쌀 '));
  await page.evaluate(() => { const g = globalThis.hanseongBench.game(), a = 'market:market:seller:rice'; g.ledger.consume(a, Math.floor(g.ledger.get(a) * 0.8)); });
  r.riceStock.push(await rice(page));
  r.riceAfter = (await sheet(page, 'core-e2-' + name + '-rice.png')).find(t => t.startsWith('쌀 '));
  await runTo(page, 2, 12); await pause(page);
  r.day2 = await sheet(page, 'core-e2-' + name + '-day2.png');
  r.npc = await page.evaluate(async () => (await import('/engine/npc.mjs')).npcView(globalThis.hanseongBench.game()).map(v => v.name + ' ' + v.purse + ' ' + (v.job?.name ?? '쉼')));
  r.scroll = await scroll(page);
  r.errors = errors;
  await context.close();
}
{
  const context = await browser.newContext(views[0][1]);
  const {page, errors} = await open(context, host + '?bench&full');
  result.full = {carts: await carts(page), npc: await page.evaluate(() => globalThis.hanseongBench.game().npc ?? null), errors};
  await context.close();
}
await browser.close();
console.log(JSON.stringify(result, null, 1));
