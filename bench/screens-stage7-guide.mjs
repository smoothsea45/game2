// 7-4 길잡이 화면 점검: NODE_PATH=$(npm root -g) node bench/screens-stage7-guide.mjs
// 정적 서버(python3 -m http.server 8000)를 먼저 띄운다. 세로 390×844·가로 1280×800에서 목표 상자·도움말·설정 토글·첫 열기 말풍선을 찍고
// docs/screens/stage7-guide-*.png 를 남긴다. 콘솔 오류·가로/세로 스크롤·1장 문구 변화를 JSON으로 출력한다.
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
const {chromium} = createRequire(import.meta.url)('playwright');
const out = new URL('../docs/screens/', import.meta.url).pathname;
mkdirSync(out, {recursive: true});
const base = 'http://localhost:' + (process.env.PORT ?? 8000) + '/index.html?bench';
const browser = await chromium.launch();
const report = {};
for (const [name, viewport, suffix] of [['portrait', {width: 390, height: 844}, ''], ['landscape', {width: 1280, height: 800}, '-land']]) {
  const context = await browser.newContext({viewport, deviceScaleFactor: 1, isMobile: name === 'portrait', hasTouch: name === 'portrait'});
  const page = await context.newPage();
  page.setDefaultTimeout(40000);
  const errors = [], checks = [], goals = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base);
  await page.waitForFunction(() => globalThis.hanseongBench?.visual, null, {timeout: 60000});
  await page.waitForTimeout(1500);
  const shot = async label => { await page.mouse.move(2, 2); await page.waitForTimeout(300); await page.screenshot({path: out + 'stage7-guide-' + label + suffix + '.png'}); };
  const scroll = label => page.evaluate(l => { const d = document.documentElement; return {label: l, ok: d.scrollHeight <= innerHeight && d.scrollWidth <= innerWidth, h: d.scrollHeight, w: d.scrollWidth}; }, label).then(r => checks.push(r));
  const goal = () => page.evaluate(() => ({title: document.getElementById('goal-title').textContent, count: document.getElementById('goal-count').textContent, text: document.getElementById('goal-text').textContent, hidden: document.getElementById('goal-chip').hidden, dots: document.querySelectorAll('#goal-track i').length}));
  const openMenu = async label => {
    if (await page.locator('#menu-pop').isHidden()) await page.click('#menu-open');
    await page.click('#menu-pop [aria-label="' + label + '"]'); await page.waitForTimeout(400);
  };

  // 1. 목표 상자(첫 열기 말풍선 전)
  await page.evaluate(() => { globalThis.hanseongBench.game().speed = 0; });
  goals.push(await goal());
  await shot('goal'); await scroll('goal');

  // 2. 가족 패널 첫 열기: 말풍선 → 4초 뒤 사라짐, 다시 열면 없음
  await page.click('[data-pocket="family"]'); await page.waitForTimeout(500);
  const tipShown = await page.evaluate(() => !document.getElementById('guide-tip').hidden);
  const seen = await page.evaluate(() => [...globalThis.hanseongBench.game().guide.seen]);
  await shot('tip'); await scroll('tip');
  await page.waitForTimeout(4300);
  const tipGone = await page.evaluate(() => document.getElementById('guide-tip').hidden);
  await page.click('#close'); await page.click('[data-pocket="family"]'); await page.waitForTimeout(300);
  const tipAgain = await page.evaluate(() => !document.getElementById('guide-tip').hidden);
  await page.click('#close');

  // 3. 도움말
  await openMenu('도움'); await shot('help'); await scroll('help');
  const helpRows = await page.evaluate(() => document.querySelectorAll('.guide-chapters li').length);
  await page.click('#close');

  // 4. 설정: 길잡이 끔 → 상자 숨김, 켬 → 복귀
  await openMenu('설정'); await shot('settings'); await scroll('settings');
  await page.click('.settings-guide [data-guide=off]'); await page.waitForTimeout(400);
  const offHidden = await page.evaluate(() => document.getElementById('goal-chip').hidden);
  const savedOff = await page.evaluate(() => globalThis.hanseongBench.game().guide.off);
  await page.click('.settings-guide [data-guide=on]'); await page.waitForTimeout(400);
  const onShown = await page.evaluate(() => !document.getElementById('goal-chip').hidden);
  await page.click('#close');

  // 5. 1장 첫 거래: 엔진 hint 명령을 몇 번 실행하며 목표 문구가 바뀌는지 본다(화면 강조 대상이 같은 단계).
  for (let i = 0; i < 6; i++) {
    await page.evaluate(async () => {
      const sim = await import('/simulation.mjs'), game = globalThis.hanseongBench.game();
      const h = sim.botHint(game);
      if (h?.call === 'command') sim.command(game, ...h.args);
      game.speed = 1; for (let k = 0; k < 40; k++) sim.tick(game, 0.5); game.speed = 0;
    });
    await page.waitForTimeout(500);
    goals.push(await goal());
  }
  await shot('goal-progress'); await scroll('goal-progress');
  report[name] = {errors, scrollOk: checks.every(c => c.ok), checks, tipShown, seen, tipGone, tipAgain, helpRows, offHidden, savedOff, onShown, goals};
  await context.close();
}
await browser.close();
console.log(JSON.stringify(report, null, 1));
