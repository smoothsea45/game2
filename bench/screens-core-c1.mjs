// C-1 핵심 모드 화면 점검: NODE_PATH=$(npm root -g) node bench/screens-core-c1.mjs
// 정적 서버(python3 -m http.server 8000)를 먼저 띄운다. 세로 390×844(isMobile)·가로 1280×800에서
// docs/screens/core-c1-<장면>[-land].png 를 남기고 장면마다 두 방향 스크롤·콘솔 오류 수·하단 메뉴 버튼 수를 JSON 으로 출력한다.
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
const {chromium} = createRequire(import.meta.url)('playwright');
const out = new URL('../docs/screens/', import.meta.url).pathname;
mkdirSync(out, {recursive: true});
const base = 'http://localhost:' + (process.env.PORT ?? 8000) + '/index.html?bench';
const browser = await chromium.launch();
const views = [['', {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 2}], ['-land', {viewport: {width: 1280, height: 800}}]];
const result = [];

const scenes = [
  ['start', async () => {}],
  ['workshop', async page => {
    await page.evaluate(() => globalThis.hanseongBench.openBuilding('workshop'));
    await page.waitForSelector('#dialog-content .bs-headwork:not([hidden])');
  }],
  ['market', async page => {
    await page.click('.pocket-bar [data-pocket="market"]');
    await page.waitForSelector('#dialog-content .ms-item');
  }],
  ['headbar', async page => {
    await page.evaluate(() => globalThis.hanseongBench.openBuilding('workshop'));
    await page.waitForSelector('#dialog-content .bs-headwork:not([hidden])');
    await page.click('#dialog-content .bs-headwork [data-act="headJob"]');
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    await page.click('#roster [data-person="master"]');
    await page.waitForSelector('#action-bar:not([hidden]) .ab-btn');
    await page.waitForTimeout(500);
  }]
];

for (const [name, setup] of scenes) {
  for (const [suffix, options] of views) {
    const context = await browser.newContext(options), page = await context.newPage();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(base);
    await page.waitForFunction(() => globalThis.hanseongBench?.visual);
    await page.waitForTimeout(1200);
    await setup(page);
    await page.waitForTimeout(400);
    const info = await page.evaluate(() => ({
      scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      scrollY: document.documentElement.scrollHeight - document.documentElement.clientHeight,
      mode: document.body.dataset.mode,
      pocket: [...document.querySelectorAll('.pocket-bar button')].filter(b => !b.hidden && getComputedStyle(b).display !== 'none').map(b => b.getAttribute('aria-label')),
      goalChip: !document.getElementById('goal-chip').hidden,
      marketTabs: document.querySelectorAll('#dialog-content .ms-town').length,
      marketTownsHidden: document.querySelector('#dialog-content .ms-towns')?.hidden ?? null,
      marketItems: document.querySelectorAll('#dialog-content .ms-item').length,
      visibleSigns: [...document.querySelectorAll('#scene button')].filter(b => getComputedStyle(b).display !== 'none' && b.style.visibility !== 'hidden').map(b => b.textContent),
      bar: [...document.querySelectorAll('#action-bar:not([hidden]) .ab-btn .ab-cap')].map(n => n.textContent)
    }));
    await page.screenshot({path: out + 'core-c1-' + name + suffix + '.png'});
    result.push({scene: name + suffix, errors: errors.length, ...info});
    if (errors.length) console.error(name + suffix, errors);
    await context.close();
  }
}
await browser.close();
console.log(JSON.stringify(result, null, 1));
