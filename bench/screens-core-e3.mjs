// E-3 능력치 화면 점검: NODE_PATH=$(npm root -g) PORT=8000 node bench/screens-core-e3.mjs  (정적 서버 python3 -m http.server 8000 먼저)
// 세로 390×844·가로 844×390: ① 인물 카드(명단 칩을 두 번 누름) ② 레벨업 카드(경험치를 장부처럼 직접 올려 둠, 카드 클릭으로 고름)
// ③ 일꾼 후보 3명(가주를 시전에 세워 행동 바 "고용"을 눌러 시트를 열고, 한 명 고용) ④ 시장 시트 셈 줄·내일 예보. 콘솔 오류·가로 스크롤 0. ?full은 새 UI 없음.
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
const fits = (page, sel) => page.evaluate(s => { const d = document.querySelector(s).getBoundingClientRect(); return d.left >= 0 && d.right <= innerWidth && d.top >= 0 && d.bottom <= innerHeight; }, sel);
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
const result = {};
for (const [name, options] of views) {
  const context = await browser.newContext(options);
  const {page, errors} = await open(context, host + '?bench');
  const r = result[name] = {};
  await clearDialogs(page);
  // ① 인물 카드: 가주 능력을 손봐 두고, 명단 칩을 두 번 누른다(첫 번째 = 고르기, 두 번째 = 카드)
  await page.evaluate(() => { const h = globalThis.hanseongBench.game().people.find(p => p.head); Object.assign(h.abilities, {craft: 5, trade: 6, vigor: 4, charm: 5, insight: 5}); h.traits.push('shrewd'); h.growth.xp = 20; h.growth.level = 1; });
  const chip = page.locator('#roster .person').first();
  await chip.click(); await page.waitForTimeout(300);
  await chip.click(); await page.waitForSelector('#person-dialog[open]');
  await page.waitForTimeout(300);
  r.person = await page.innerText('#person-dialog');
  r.personFits = await fits(page, '#person-dialog'); r.personPaused = await page.evaluate(() => globalThis.hanseongBench.game().speed === 0);
  await page.screenshot({path: out + 'core-e3-' + name + '-person.png'});
  await page.click('#person-dialog .pc-close'); await page.waitForTimeout(300);
  r.personResumed = await page.evaluate(() => globalThis.hanseongBench.game().speed !== 0);
  // ② 레벨업 카드: 도제 경험치를 36(단계 2)까지 올려 두면 카드가 뜬다
  await page.evaluate(() => { const a = globalThis.hanseongBench.game().people.find(p => p.family === 'player' && !p.head && p.growth); a.growth.xp = 12; r = a.name; });
  await page.waitForSelector('#levelup-dialog[open]', {timeout: 8000});
  await page.waitForTimeout(300);
  r.level = await page.innerText('#levelup-dialog');
  r.levelFits = await fits(page, '#levelup-dialog'); r.levelPaused = await page.evaluate(() => globalThis.hanseongBench.game().speed === 0);
  await page.screenshot({path: out + 'core-e3-' + name + '-levelup.png'});
  await page.click('#levelup-dialog .lv-card[data-pick="0"]'); await page.waitForTimeout(400);
  r.levelClosed = !(await page.evaluate(() => document.querySelector('#levelup-dialog').open));
  r.levelAfter = await page.evaluate(() => { const g = globalThis.hanseongBench.game(), a = g.people.find(p => p.family === 'player' && !p.head && p.growth); return {level: a.growth.level, craft: a.abilities.craft, traits: a.traits}; });
  r.log = await page.evaluate(() => globalThis.hanseongBench.game().log?.slice(-1)?.[0]);
  // ③ 일꾼 후보: 가주를 시전에 세우고 09시로
  await page.evaluate(async () => {
    const {doorstep} = await import('/world.mjs'), g = globalThis.hanseongBench.game(), h = g.people.find(p => p.head);
    Object.assign(h, doorstep(h.id, 'market'), {at: 'market'});
  });
  await runTo(page, 1, 9); await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.speed = 0; g.families.player.purse += 5000; });
  await clearDialogs(page);
  await page.evaluate(() => { globalThis.hanseongBench.game().speed = 0; });
  await page.waitForTimeout(400);   // 가주는 이미 골라져 있어 행동 바가 열려 있다(칩을 또 누르면 인물 카드가 뜬다)
  await page.locator('#action-bar .ab-btn[data-key="@openHire"]').click();
  await page.waitForSelector('#hire-dialog[open]');
  await page.waitForTimeout(300);
  r.hire = await page.innerText('#hire-dialog');
  r.hireCards = await page.locator('#hire-dialog .hs-card').count();
  r.hireFits = await fits(page, '#hire-dialog');
  await page.screenshot({path: out + 'core-e3-' + name + '-hire.png'});
  await page.locator('#hire-dialog .hs-card[data-candidate="0"] .hs-hire').click(); await page.waitForTimeout(400);
  r.hiredTaken = await page.evaluate(() => document.querySelector('#hire-dialog .hs-card[data-candidate="0"]').dataset.taken);
  r.hiredCount = await page.evaluate(() => globalThis.hanseongBench.game().people.filter(p => p.family === 'player' && !p.kin && p.wage !== undefined).length);
  await page.screenshot({path: out + 'core-e3-' + name + '-hired.png'});
  await page.click('#hire-dialog .pc-close'); await page.waitForTimeout(300);
  // ④ 시장 시트: 셈 7(사기 −·팔기 +), 눈치 5 → 내일 예보가 뜨는 날까지 돌린다
  await page.evaluate(() => { const h = globalThis.hanseongBench.game().people.find(p => p.head); h.abilities.trade = 7; h.abilities.insight = 6; });
  let day = 1, fore = null;
  for (; day < 16 && !fore; day++) {
    await runTo(page, day + 1, 9); await page.evaluate(() => { globalThis.hanseongBench.game().speed = 0; }); await clearDialogs(page);
    fore = await page.evaluate(async () => { const sim = await import('/simulation.mjs'); return sim.marketView(globalThis.hanseongBench.game(), 'market').rows.find(x => x.forecast)?.forecast ?? null; });
  }
  r.forecastDay = day; r.forecast = fore;
  await page.evaluate(async () => { const {doorstep} = await import('/world.mjs'), g = globalThis.hanseongBench.game(), h = g.people.find(p => p.head); Object.assign(h, doorstep(h.id, 'market'), {at: 'market'}); g.speed = 0; });
  await clearDialogs(page); await page.evaluate(() => { globalThis.hanseongBench.game().speed = 0; });
  await page.waitForTimeout(300);
  await page.click('.pocket-bar [data-pocket="market"]'); await page.waitForTimeout(600);
  r.shift = await page.locator('.ms-shift').innerText().catch(() => null);
  r.fore = await page.evaluate(() => [...document.querySelectorAll('.ms-pcard-fore:not([hidden])')].map(n => n.closest('.ms-pcard').querySelector('.ms-pcard-name').textContent + ' ' + n.textContent));
  await page.screenshot({path: out + 'core-e3-' + name + '-market.png'});
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  // ⑤ 공방 시트 일꾼 칩 손재주 줄 + 가족 패널에 옛 "올리기" 버튼 없음
  r.raiseButtons = await page.evaluate(async () => (await import('/simulation.mjs')).options(globalThis.hanseongBench.game(), 'master').filter(o => o.id === 'raiseAbility').length);
  r.scroll = await scroll(page);
  r.errors = errors;
  await context.close();
}
{
  const context = await browser.newContext(views[0][1]);
  const {page, errors} = await open(context, host + '?bench&full');
  result.full = await page.evaluate(() => ({levelup: document.querySelector('#levelup-dialog')?.open ?? false, person: document.querySelector('#person-dialog')?.open ?? false,
    hire: document.querySelector('#hire-dialog')?.open ?? false, dots: document.querySelectorAll('.person[data-lv=true]').length, shift: document.querySelectorAll('.ms-shift:not([hidden])').length}));
  await page.locator('#roster .person').first().click(); await page.locator('#roster .person').first().click(); await page.waitForTimeout(400);
  result.full.personAfterTwoClicks = await page.evaluate(() => document.querySelector('#person-dialog').open);
  result.full.scroll = await scroll(page);
  result.full.errors = errors;
  await context.close();
}
await browser.close();
console.log(JSON.stringify(result, null, 1));
