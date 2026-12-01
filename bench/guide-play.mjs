// 7-6 브라우저 길잡이 1~3장(완료 기준 다): 사람 클릭/탭만으로 첫 거래·맡기기·수레 노선을 마친다.
// 실행: python3 -m http.server 8000 & NODE_PATH=$(npm root -g) node bench/guide-play.mjs   (PORT, VIEW=portrait|landscape|both)
// 게임 상태는 읽기만 한다(진행 확인·대기, 시간 가속 speed 설정). 명령 호출·상태 수정은 없다. 모든 진행은 DOM 클릭/탭이다.
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
const {chromium} = createRequire(import.meta.url)('playwright');
const out = new URL('../docs/screens/', import.meta.url).pathname;
mkdirSync(out, {recursive: true});
const base = 'http://localhost:' + (process.env.PORT ?? 8000) + '/index.html?bench';
const views = {portrait: [{width: 390, height: 844}, true], landscape: [{width: 1280, height: 800}, false]};
const want = (process.env.VIEW ?? 'both') === 'both' ? ['portrait', 'landscape'] : [process.env.VIEW];

async function play(browser, name) {
  const [viewport, mobile] = views[name];
  const context = await browser.newContext({viewport, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile});
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [], chapters = {}, trace = [];
  let clicks = 0, failure = null;
  page.on('pageerror', e => errors.push(e.message));
  page.on('crash', () => { failure = '페이지 충돌'; });
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base);
  await page.waitForFunction(() => globalThis.hanseongBench?.visual, null, {timeout: 60000});
  await page.waitForTimeout(1500);

  // ---- 읽기 전용 도우미 ----
  const read = fn => page.evaluate(fn);
  const gameTime = () => read(() => globalThis.hanseongBench.game().time);
  const goal = () => read(() => ({title: document.getElementById('goal-title').textContent, count: document.getElementById('goal-count').textContent, text: document.getElementById('goal-text').textContent}));
  const done = () => read(() => [...globalThis.hanseongBench.game().guide.done]);
  const log = async msg => { const t = Math.round(await gameTime()); trace.push(t + ' ' + msg); if (process.env.TRACE) console.error(t, msg, '|', (await goal()).text); };
  // ---- 사람 입력: 모두 DOM 클릭 ----
  const tap = async (locator, why) => { await locator.click(); clicks++; await log('탭 ' + why); await page.waitForTimeout(250); };
  const dialogOpen = () => page.locator('#book-dialog').evaluate(d => d.open);
  const closeSheet = async () => { if (await dialogOpen()) await tap(page.locator('#close'), '닫기'); };
  const sign = async name => { await closeSheet(); await tap(page.locator('#scene button[aria-label="' + name + ' 살펴보기"]'), name + ' 표찰'); await page.waitForTimeout(300); };
  const sheetBtn = (sel, why) => tap(page.locator('#dialog-content ' + sel).first(), why);
  const selectPerson = async text => { await closeSheet(); await tap(page.locator('#roster .person', {hasText: text}).first(), '인물 ' + text); };
  // 게임 시간이 조건을 만족할 때까지 기다린다(읽기만). maxSec: 게임 초.
  const until = async (label, fn, maxSec = 600) => {
    const t0 = await gameTime();
    for (let i = 0; i < 4000; i++) {
      if (await read(fn)) return;
      if ((await gameTime()) - t0 > maxSec) throw new Error('시간 초과: ' + label);
      await page.waitForTimeout(150);
    }
    throw new Error('실시간 초과: ' + label);
  };
  const stamp = async () => {
    for (const key of await done()) if (!(key in chapters)) chapters[key] = {gameSec: Math.round(await gameTime()), clicks};
  };

  const barBtn = cap => page.locator('#action-bar button:has(.ab-cap:text-is("' + cap + '"))').first();
  const selected = () => read(() => document.querySelector('#roster .person[aria-pressed=true]')?.textContent ?? '');
  // 선택한 인물을 장소로: 표찰 → 막대 "여기로"
  const goTo = async (who, place) => {
    await closeSheet();
    if (!(await selected()).includes(who)) await selectPerson(who);
    await tap(page.locator('#scene button[aria-label="' + place + ' 살펴보기"]'), place + ' 표찰');
    await tap(barBtn('여기로'), '여기로');
  };
  // 건물 시트 열기: 인물이 골라져 있으면 막대의 "건물보기"
  const openSheet = async place => {
    await closeSheet();
    await tap(page.locator('#scene button[aria-label="' + place + ' 살펴보기"]'), place + ' 표찰');
    if (await dialogOpen()) return;
    await tap(barBtn('건물보기'), '건물보기');
  };
  const goalText = async () => (await goal()).text;
  const step = ms => page.waitForTimeout(ms);
  try {
    await tap(page.locator('.speeds [data-speed="4"]'), '4배속');
    for (let n = 0; n < 40 && !(await done()).includes('first'); n++) {
      const g = await goalText();
      if (g.includes('뜨기')) { await openSheet('한지 공방'); await sheetBtn('.bs-btn[data-act=produce]', '뜨기'); await closeSheet(); }
      else if (g.includes('종로 시전을 눌러')) await goTo('가주', '종로 시전');
      else if (g.includes('운송을 지시')) { await openSheet('한지 공방'); await sheetBtn('.bs-btn[data-act=haul]', '운송'); await closeSheet(); }
      else if (g.includes('시전으로 향합니다')) await goTo('가주', '종로 시전');
      else if (g.includes('집기')) {
        await closeSheet(); await tap(barBtn('장보기'), '장보기');
        await tap(page.locator('#dialog-content .ms-tab[data-tab=sell]'), '팔기 탭');
        await tap(page.locator('#dialog-content .ms-btn[data-order=pickUp]').first(), '집기');
        await tap(page.locator('#dialog-content .ms-btn[data-order=sell]').first(), '팔기');
        await closeSheet();
      }
      else await step(500);
    }
    await stamp();
    // ---- 2장 맡기기: 공방 시트의 운영비 넣기 → 위임
    await openSheet('한지 공방');
    await sheetBtn('.bs-btn[data-act=fund]', '넣기');
    await page.screenshot({path: '/tmp/claude-0/x/e1.png'});
    console.error(await read(() => [...document.querySelectorAll('#dialog-content .bs-btn')].map(b => b.textContent.trim() + '|' + b.dataset.act + '|' + b.getAttribute('aria-disabled')+'|'+b.dataset.hint).join('\n')));
    await sheetBtn('.bs-btn[data-act=delegate]', '위임');
    await page.screenshot({path: '/tmp/claude-0/x/e2.png'});
    await closeSheet();
    await stamp();
    // ---- 3장 수레 노선
    await openSheet('한지 공방');
    const card = page.locator('.route-card').first();
    const pick = async (field, value) => { await card.locator('[data-field=' + field + ']').selectOption(value); clicks++; await log('고르기 ' + field + '=' + value); };
    await pick('driver', 'apprentice');
    await tap(card.locator('[data-order=driverSet]'), '세우기');
    await pick('from', 'workshop'); await pick('to', 'yangju'); await pick('item', 'paper');
    await tap(card.locator('[data-order=goods]'), '노선 정하기');
    await tap(card.locator('[data-order=start]'), '운행 켜기');
    await page.screenshot({path: '/tmp/claude-0/x/f.png'});
    await closeSheet();
    await until('노선', () => globalThis.hanseongBench.game().guide.done.includes('route'), 900);
    await stamp();
  } catch (e) { failure = e.message; await page.screenshot({path: out + 'guide-play-fail-' + name + '.png'}).catch(() => {}); }
  const result = {view: name, chapters, clicks, gameSec: Math.round(await gameTime()), errors: errors.length, failure, goal: await goal(), trace};
  await context.close();
  return {result, errors};
}

const browser = await chromium.launch();
const results = [];
for (const name of want) results.push((await play(browser, name)).result);
await browser.close();
console.log(JSON.stringify(results, null, 1));
const ok = results.every(r => !r.failure && ['first', 'mandate', 'route'].every(k => k in r.chapters));
process.exit(ok ? 0 : 1);
