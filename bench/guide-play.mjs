// 7-6 브라우저 길잡이 1~3장(완료 기준 다): 사람 클릭/탭만으로 첫 거래·맡기기·수레 노선을 마친다.
// 실행: python3 -m http.server 8000 & NODE_PATH=$(npm root -g) node bench/guide-play.mjs   (PORT, VIEW=portrait|landscape|both)
// 게임 상태는 읽기만 한다(진행 확인·대기, 시간 가속 speed 설정). 명령 호출·상태 수정은 없다. 모든 진행은 DOM 클릭/탭이다.
import {createRequire} from 'node:module';
import {mkdirSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
const {chromium} = createRequire(import.meta.url)('playwright');
const out = (process.env.SHOTS ?? tmpdir()) + '/';   // 실패 스크린샷 위치(기본 임시 폴더)
mkdirSync(out, {recursive: true});
const base = 'http://localhost:' + (process.env.PORT ?? 8000) + '/index.html?bench';
const views = {portrait: [{width: 390, height: 844}, true], landscape: [{width: 1280, height: 800}, false]};
const want = (process.env.VIEW ?? 'both') === 'both' ? ['portrait', 'landscape'] : [process.env.VIEW];

async function play(browser, name) {
  const [viewport, mobile] = views[name];
  const context = await browser.newContext({viewport, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile});
  // 개발용: RESUME=저장기록.json 이면 그 판에서 시작한다(이미 끝난 장은 건너뜀). 평소에는 새 게임.
  if (process.env.RESUME) { const raw = readFileSync(process.env.RESUME, 'utf8'); await context.addInitScript(r => { if (!localStorage.getItem('hanseong-garok-family')) localStorage.setItem('hanseong-garok-family', r); }, raw); }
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
  const read = (fn, arg) => page.evaluate(fn, arg);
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
  const until = async (label, fn, maxSec = 600, arg) => {
    const t0 = await gameTime();
    for (let i = 0; i < 4000; i++) {
      if (await read(fn, arg)) return;
      if ((await gameTime()) - t0 > maxSec) throw new Error('시간 초과: ' + label);
      await page.waitForTimeout(150);
    }
    throw new Error('실시간 초과: ' + label);
  };
  const shots = new URL('../docs/screens/', import.meta.url).pathname;
  const stamp = async () => {
    for (const key of await done()) if (!(key in chapters)) {
      chapters[key] = {gameSec: Math.round(await gameTime()), clicks};
      await closeSheet(); await page.mouse.move(2, 2); await page.waitForTimeout(300);
      await page.screenshot({path: shots + 'stage7-guide-play-' + name + '-' + key + '.png'});
    }
  };
  // 목표 상자가 지금 이 장을 가리키는지 확인한다(길잡이 문구를 따라가는 중인지).
  const expectTitle = async title => { const g = await goal(); if (g.title !== title) throw new Error('목표 상자가 "' + title + '"이 아니라 "' + g.title + '"입니다'); };
  const show = async () => { if (await page.locator('#goal-chip').evaluate(n => n.classList.contains('open'))) return; await tap(page.locator('#goal-chip'), '목표 문구 펼치기'); };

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
  const headNow = () => read(() => globalThis.hanseongBench.game().people.find(p => p.head && p.family === 'player'));
  const headAt = async () => (await headNow()).at;
  const selectHead = async () => {
    await closeSheet();
    if (await read(() => document.getElementById('action-bar').hidden) || !(await selected()).includes('가주')) await selectPerson('가주');
    if (await read(() => document.getElementById('action-bar').hidden)) await selectPerson('가주');
  };
  // 가주를 장소(표찰 이름)로 걸어 보내고 도착을 기다린다(읽기만).
  const headTo = async (label, id) => {
    if ((await headAt()) === id) return;
    await goTo('가주', label);
    await until(label + ' 도착', at => globalThis.hanseongBench.game().people.find(p => p.head && p.family === 'player').at === at, 600, id);
  };
  const goalText = async () => (await goal()).text;
  const step = ms => page.waitForTimeout(ms);
  try {
    const todo = async key => !(await done()).includes(key);
    if (await todo('first')) {
    await expectTitle('첫 거래');
    await show();   // 세로 화면에서 잘린 목표 문구를 눌러 펼친다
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
    }
    // ---- 2장 맡기기: 공방 시트의 운영비 넣기 → 위임
    if (await todo('mandate')) {
    await expectTitle('맡기기');
    await openSheet('한지 공방');
    await sheetBtn('.bs-btn[data-act=fund]', '넣기');
    await sheetBtn('.bs-btn[data-act=delegate]', '위임');
    await closeSheet();
    await stamp();
    }
    // ---- 3장 수레 노선: 시전에서 일꾼 고용 → 공방 수레에 세우기 → 노선 → 운행
    if (await todo('route')) {
    await expectTitle('수레 노선');
    const headAt = () => read(() => globalThis.hanseongBench.game().people.find(p => p.head && p.family === 'player').at);
    await closeSheet();
    if (await read(() => document.getElementById('action-bar').hidden)) { await selectPerson('가주'); if (await read(() => document.getElementById('action-bar').hidden)) await selectPerson('가주'); }
    if ((await headAt()) !== 'market') { await goTo('가주', '종로 시전'); await until('시전 도착', () => globalThis.hanseongBench.game().people.find(p => p.head && p.family === 'player').at === 'market'); }
    await tap(barBtn('고용'), '고용');
    await openSheet('한지 공방');
    await page.locator('.route-card').first().scrollIntoViewIfNeeded();
    const card = page.locator('.route-card').first();
    const pick = async (field, value) => { await card.locator('[data-field=' + field + ']').selectOption(value); clicks++; await log("고르기 " + field); };
    await pick('driver', {label: (await card.locator('[data-field=driver] option').allTextContents()).find(t => t.includes('일꾼'))});
    await tap(card.locator('[data-order=driverSet]'), '세우기');
    await pick('from', 'workshop'); await pick('to', 'yangju'); await pick('item', 'paper');
    await tap(card.locator('[data-order=goods]'), '노선 정하기');
    await tap(card.locator('[data-order=start]'), '운행 켜기');
    await closeSheet();
    // 수레가 실을 한지가 쌓이길 기다린다. 공방 시트가 "운영비가 필요합니다"라고 하면 운영비를 더 넣는다(사람이 시트 문구를 읽고 하는 일).
    for (let n = 0; n < 60 && !(await done()).includes('route'); n++) {
      await openSheet('한지 공방');
      const note = await read(() => document.getElementById('dialog-content').innerText);
      if (/운영비 \d+말이 필요/.test(note)) await sheetBtn('.bs-btn[data-act=fund]', '운영비 더 넣기');
      await closeSheet();
      await step(3000);
    }
    await stamp();
    }
    // ---- 4장 키우기: 가주가 공방에 서서 증축 → 거들기로 공사
    if (await todo('grow')) {
      await expectTitle('키우기');
      await headTo('한지 공방', 'workshop');
      await openSheet('한지 공방');
      await sheetBtn('.bs-btn[data-act=expand]', '증축');
      await closeSheet();
      await selectHead();
      await tap(barBtn('거들기'), '거들기');
      await until('증축 공사', () => globalThis.hanseongBench.game().guide.done.includes('grow'), 900);
      await stamp();
    }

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
