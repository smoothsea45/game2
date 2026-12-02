// 7-6 브라우저 길잡이 1~3장(완료 기준 다): 사람 클릭/탭만으로 첫 거래·맡기기·수레 노선을 마친다.
// 실행: python3 -m http.server 8000 & NODE_PATH=$(npm root -g) node bench/guide-play.mjs   (PORT, VIEW=portrait|landscape|both)
// 게임 상태는 읽기만 한다(진행 확인·대기, 시간 가속 speed 설정). 명령 호출·상태 수정은 없다. 모든 진행은 DOM 클릭/탭이다.
import {createRequire} from 'node:module';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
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
  const nextInfo = {applications: 0, note: null};   // 11장(평시서 낙점은 추첨이라 오래 걸림) 시도 기록
  page.on('pageerror', e => errors.push(e.message));
  page.on('crash', () => { failure = '페이지 충돌'; });
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base);
  await page.waitForFunction(() => globalThis.hanseongBench?.visual, null, {timeout: 60000});
  await page.waitForTimeout(1500);

  // ---- 읽기 전용 도우미 ----
  const read = (fn, arg) => Promise.race([page.evaluate(fn, arg), new Promise((_, rej) => setTimeout(() => rej(new Error('페이지가 90초 넘게 응답하지 않음')), 90000))]);
  const gameTime = () => read(() => globalThis.hanseongBench.game().time);
  const goal = () => read(() => ({title: document.getElementById('goal-title').textContent, count: document.getElementById('goal-count').textContent, text: document.getElementById('goal-text').textContent}));
  const done = () => read(() => [...globalThis.hanseongBench.game().guide.done]);
  const log = async msg => { const t = Math.round(await gameTime()); trace.push(t + ' ' + msg); if (process.env.TRACE) console.error(t, msg, '|', (await goal()).text); };
  // ---- 사람 입력: 모두 DOM 클릭 ----
  let heirBusy = false;
  // 승계 창: 가장 젊은 후보를 세운다(사람도 오래 살 사람을 고른다).
  const pickHeir = async () => {
    // 평시서(11장)는 학식 4 이상이어야 지원할 수 있다: 승계 카드의 능력 줄(학식 n)을 읽고, 학식 4 이상 중 가장 젊은 사람을 세운다.
    const cards = await page.locator('.succession-card').evaluateAll(l => l.map(c => ({age: Number((c.querySelector('span')?.textContent.match(/(\d+)세/) ?? [0, 999])[1]), letters: Number((c.querySelector('small')?.textContent.match(/학식 (\d+)/) ?? [0, 3])[1])})));
    const order = cards.map((c, i) => ({...c, i})).sort((x, y) => (y.letters >= 4) - (x.letters >= 4) || x.age - y.age);
    await page.locator('.succession-card').nth(order[0]?.i ?? 0).locator('button').click({timeout: 20000}); clicks++; await log('탭 후계 세우기(승계 창)'); await page.waitForTimeout(500);
  };
  const heirGuard = async () => {   // 가주가 죽어 승계 창이 뜨면(시간도 멈춘다) 후계를 세운다. 창이 모달이라 다른 클릭은 막힌다.
    if (heirBusy || !(await read(() => Boolean(globalThis.hanseongBench.game().families.player.succession)))) return;
    heirBusy = true;
    try {
      for (let k = 0; k < 3 && await read(() => Boolean(globalThis.hanseongBench.game().families.player.succession)); k++) { try { await pickHeir(); } catch { /* 창이 막 닫히는 중 */ } }
    } finally { heirBusy = false; }
  };
  const tap = async (locator, why, timeout) => {
    await heirGuard();
    try { await locator.click(timeout ? {timeout} : undefined); }
    catch (e) {   // 누르는 사이 가주가 죽어 승계 창이 가로막았으면 후계를 세우고 한 번 더 누른다
      if (!(await read(() => Boolean(globalThis.hanseongBench.game().families.player.succession)))) throw e;
      await heirGuard(); await locator.click(timeout ? {timeout} : undefined);
    }
    clicks++; await log('탭 ' + why); await page.waitForTimeout(250); };
  const dialogOpen = () => page.locator('#book-dialog').evaluate(d => d.open);
  const closeSheet = async () => { if (await dialogOpen()) await tap(page.locator('#close'), '닫기'); };
  // 표찰이 화면 밖이면 지도를 끌어 옮긴다(사람이 손가락으로 지도를 미는 것과 같다). 목표 장소(world.mjs footprint)와 지금 화면 중심의 차이로 끄는 방향을 정하고,
  // 보일 때까지 되풀이한다. 고른 인물을 화면이 따라가는 중이면 먼저 따라가기를 끈다.
  const placeXZ = {'한지 공방': [-20.8, -5], '본가': [4.9, -5.15], '종로 시전': [21.3, 4.5], '한성 관아': [-8, -4.6], '양주 장터': [85, 5.7], '양주 관아': [84, -4.6]};
  const ensureSign = async name => {
    const loc = page.locator('#scene button[aria-label="' + name + ' 살펴보기"]');
    let lastFocus = null;
    for (let i = 0; i < 16; i++) {
      if ((await loc.count()) && await loc.first().isVisible()) {
        // 목표 상자·행동 바 같은 화면 위 물건이 표찰을 가리면 눌러도 안 된다: 그때는 지도를 아래·오른쪽으로 조금 끌어 표찰을 빈 곳으로 옮긴다.
        const covered = await loc.first().evaluate(b => { const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !(e && (e === b || b.contains(e))); });
        if (!covered) return;
        const box = await page.locator('#scene canvas').boundingBox(), x0 = box.x + box.width * 0.4, y0 = box.y + box.height * 0.4;
        await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x0 + 160, y0 + 160, {steps: 8}); await page.mouse.up();
        clicks++; await log('지도 끌기(가려진 표찰) ' + name); await page.waitForTimeout(500); continue;
      }
      const follow = page.locator('#action-bar [data-act=follow]');
      if ((await follow.count()) && await follow.isVisible() && (await follow.getAttribute('aria-pressed')) === 'true') await tap(follow, '따라가기 끄기');
      const f = await read(() => globalThis.hanseongBench.visual.getFocus()), [wx, wz] = placeXZ[name];
      const dxw = wx - f.x, dzw = wz - f.z;
      const stuck = lastFocus && Math.hypot(f.x - lastFocus.x, f.z - lastFocus.z) < 0.3;   // 지도 끝이라 더 안 간다: 확대돼 있으면 한 단계 줄여 끝 표찰도 화면에 들어오게 한다
      lastFocus = f;
      if (stuck && Math.hypot(dxw, dzw) >= 4) {
        if ((await page.locator('#camera-toggle').getAttribute('aria-expanded')) !== 'true') await tap(page.locator('#camera-toggle'), '지도 보기 도구');
        await tap(page.locator('[data-camera=zoomOut]'), '지도 축소'); await page.waitForTimeout(500); continue;
      }
      if (Math.hypot(dxw, dzw) < 4) {   // 중심에 왔는데도 안 보이면 사람이 가려진 표찰이 펼쳐지도록 확대한다
        if ((await page.locator('#camera-toggle').getAttribute('aria-expanded')) !== 'true') await tap(page.locator('#camera-toggle'), '지도 보기 도구');
        await tap(page.locator('[data-camera=zoomIn]'), '지도 확대'); await page.waitForTimeout(500); continue;
      }
      const c = Math.cos(0.3), sn = Math.sin(0.3), scale = 0.12;
      let dx = -(c * dxw - sn * dzw) / scale, dy = -(sn * dxw + c * dzw) / scale * 0.6;   // 끄는 화면 거리(px)
      const box = await page.locator('#scene canvas').boundingBox(), k = Math.min(1, 0.35 * box.width / Math.max(1, Math.abs(dx)), 0.3 * box.height / Math.max(1, Math.abs(dy)));
      dx *= k; dy *= k;
      const x0 = box.x + box.width / 2 - dx / 2, y0 = box.y + box.height * 0.4 - dy / 2;
      await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x0 + dx, y0 + dy, {steps: 8}); await page.mouse.up();
      clicks++; await log('지도 끌기 ' + name); await page.waitForTimeout(500);
    }
  };
  const sign = async name => { await ensureSign(name); await closeSheet(); await tap(page.locator('#scene button[aria-label="' + name + ' 살펴보기"]'), name + ' 표찰'); await page.waitForTimeout(300); }; 
  const sheetBtn = (sel, why) => tap(page.locator('#dialog-content ' + sel).first(), why);
  const selectPerson = async text => { await closeSheet(); await tap(page.locator('#roster .person', {hasText: text}).first(), '인물 ' + text); };
  // 게임 시간이 조건을 만족할 때까지 기다린다(읽기만). maxSec: 게임 초.
  let laterHeirs = true, calm = false;   // 승계 창은 10장 전에도 뜰 수 있다(가주가 일찍 죽을 때)
  // 4장부터: 여러 번 눌러야 하는 조작(고르기 → 더 → 혼담 → 후보 → 방법)은 일시정지를 누르고 하고, 기다릴 때 다시 4배속으로 돌린다(사람이 하는 것과 같다. 이 기계에서는 한 번 누르는 사이 게임이 15초씩 흘러 가주 수명을 갉아먹는다).
  const speedNow = () => read(() => globalThis.hanseongBench.game().speed);
  const pause = async () => { if (calm && (await speedNow()) > 1) await tap(page.locator('.speeds [data-speed="1"]'), '1배속'); };   // 일시정지는 이 환경에서 Playwright 클릭이 멈춰 1배속으로 늦춘다
  const resume = async () => { const v = await speedNow(); if (v !== 4 && !(v === 0 && await read(() => Boolean(globalThis.hanseongBench.game().families.player.succession)))) await tap(page.locator('.speeds [data-speed="4"]'), '4배속'); };
  const until = async (label, fn, maxSec = 600, arg) => {
    const t0 = await gameTime();
    if (process.env.TRACE) console.error('  (기다림 시작: ' + label + ')');
    for (let i = 0; i < 4000; i++) {
      if (await read(fn, arg)) return;
      if (calm) await resume();
      // 10장 뒤에는 가주가 또 세상을 떠날 수 있다(승계 창이 시간을 멈춘다): 첫 후계를 세운다.
      if (laterHeirs) await heirGuard();
      if (await read(() => Number.isFinite(globalThis.hanseongBench.game().families.player.extinct))) throw new Error('가문이 끊겼습니다(대를 이을 어른이 없음): ' + label);
      if ((await gameTime()) - t0 > maxSec) {
        const snap = await read(() => { const g = globalThis.hanseongBench.game(), h = g.people.find(p => p.head && p.family === 'player'); return JSON.stringify({purse: g.families.player.purse, head: h && {id: h.id, at: h.at, plans: h.plans.length, job: h.job}, bar: [...document.querySelectorAll('#action-bar button')].map(b => (b.querySelector('.ab-cap')?.textContent ?? b.getAttribute('aria-label')) + (b.getAttribute('aria-disabled') === 'true' ? '(x)' : ''))}); }).catch(() => '?');
        throw new Error('시간 초과: ' + label + ' ' + snap);
      }
      await page.waitForTimeout(150);
    }
    throw new Error('실시간 초과: ' + label);
  };
  const shots = new URL('../docs/screens/', import.meta.url).pathname;
  const stamp = async () => {
    for (const key of await done()) if (!(key in chapters)) {
      chapters[key] = {gameSec: Math.round(await gameTime()), clicks, purse: await read(() => globalThis.hanseongBench.game().families.player.purse)};
      await closeSheet(); await page.mouse.move(2, 2); await page.waitForTimeout(300);
      await page.screenshot({path: shots + 'stage7-guide-play-' + name + '-' + key + '.png'});
      // 개발용: DUMP=폴더이면 장이 끝날 때마다 판을 저장 기록 모양으로 적어 둔다(RESUME으로 이어 달릴 때 쓴다). 읽기만 한다.
      if (process.env.DUMP) { mkdirSync(process.env.DUMP, {recursive: true}); writeFileSync(process.env.DUMP + '/after-' + key + '-' + name + '.json', JSON.stringify({format: 1, game: await read(() => JSON.stringify(globalThis.hanseongBench.game())), view: null, checkpoint: null})); }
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
    await selectWho(who);
    await ensureSign(place);
    await selectWho(who);   // 지도를 끌면 행동 줄이 닫힌다: 다시 고른다
    await tap(page.locator('#scene button[aria-label="' + place + ' 살펴보기"]'), place + ' 표찰');
    await tap(barBtn('여기로'), '여기로');
  };
  // 건물 시트 열기: 인물이 골라져 있으면 막대의 "건물보기"
  const openSheet = async place => {
    await ensureSign(place);
    await closeSheet();
    await tap(page.locator('#scene button[aria-label="' + place + ' 살펴보기"]'), place + ' 표찰');
    if (await dialogOpen()) return;
    await tap(barBtn('건물보기'), '건물보기');
  };
  const headNow = () => read(() => globalThis.hanseongBench.game().people.find(p => p.head && p.family === 'player'));
  const headAt = async () => (await headNow())?.at;
  const barHidden = () => read(() => document.getElementById('action-bar').hidden);
  const selectWho = async who => {
    await closeSheet();
    if (await barHidden() || !(await selected()).includes(who)) await selectPerson(who);
    if (await barHidden()) await selectPerson(who);
  };
  const selectHead = () => selectWho('가주');
  // 가주를 장소(표찰 이름)로 걸어 보내고 도착을 기다린다(읽기만).
  const headTo = async (label, id) => {
    // 가는 도중 가주가 세상을 떠나 새 가주가 집에서 일어나면 길이 끊긴다: 새 가주가 놀고 있으면(계획 없음) 다시 보낸다.
    for (let k = 0; k < 4; k++) {
      if ((await headAt()) === id) return;
      await waitIdle('이동 전 대기'); await pause();
      await goTo('가주', label);
      await until(label + ' 도착', at => { const h = globalThis.hanseongBench.game().people.find(p => p.head && p.family === 'player'); return h?.at === at || h?.plans.length === 0; }, 600, id);
    }
    if ((await headAt()) !== id) throw new Error('가주가 ' + label + '에 닿지 못함');
  };
  const headIdle = () => read(() => globalThis.hanseongBench.game().people.find(p => p.head && p.family === 'player').plans.length === 0);
  const waitIdle = label => until(label, () => globalThis.hanseongBench.game().people.find(p => p.head && p.family === 'player')?.plans.length === 0, 600);
  // 행동 바에서 cap 글자 버튼을 누른다. 안 보이면 "더"를 먼저 펼친다(사람이 줄을 훑는 것과 같다).
  const barHas = async cap => (await barBtn(cap).count()) > 0 && await barBtn(cap).isVisible();
  const pickBar = async (cap, why) => {
    if (!(await barHas(cap)) && await barHas('더')) await tap(barBtn('더'), '더 보기');
    await tap(barBtn(cap), why ?? cap);
  };
  const enabledBar = async cap => (await barBtn(cap).count()) > 0 && (await barBtn(cap).getAttribute('aria-disabled')) !== 'true';   // "더" 안에 숨은 버튼도 센다(누를 때 pickBar가 "더"를 펼친다)
  // 시장 시트의 이웃 줄에서 선호하는 이웃(좋아하는 선물 취향) 한 명에게만 선물한다(곡식 3말, 호감 +16). 하루 한 번이면 천거 호감이 쌓이고 곡식도 덜 든다.
  const giftOne = async pref => {
    await tap(barBtn('장보기'), '장보기');
    const t0 = await gameTime();
    let gifted = false;
    // 이웃은 장터를 오가고 머무는 시간이 짧다(몇 초). 시트를 연 채 와 있는 이웃(data-here)이 보이면 그 자리에서 이웃 줄 → 선물을 연달아 누른다(DOM click 두 번, 그 사이 한 프레임).
    // 좋아하는 이웃(pref)을 먼저, 없으면 다른 이웃.
    await resume();
    while (!gifted && (await gameTime()) - t0 < 360) {
      const r = await page.evaluate(async pref => {
        const folks = [...document.querySelectorAll('#dialog-content .ms-folk')];
        const order = [...pref, ...folks.map((_, i) => i).filter(i => !pref.includes(i))].filter(i => folks[i]?.dataset.here === 'true');
        for (const i of order) {
          folks[i].click(); await new Promise(r => setTimeout(r, 60));
          const g = document.querySelector('#dialog-content .ms-btn[data-order=present]');
          if (g && g.getAttribute('aria-disabled') !== 'true') { g.click(); return {i, ok: true}; }
        }
        return {ok: false, tried: order};
      }, pref);
      if (r.ok) { gifted = true; clicks += 2; await log('탭 이웃 ' + r.i + ' → 선물'); await step(400); }
      else await step(600);
    }
    await closeSheet();
    return gifted;
  };
  // 곡식이 모자라면 종로 시전에서 장터 품일(6초 일하고 3말)로 번다. 가산 목표를 채울 때까지 되풀이한다.
  const purseNow = () => read(() => globalThis.hanseongBench.game().families.player.purse);
  const earnTo = async target => {
    for (let n = 0; n < 300 && (await purseNow()) < target; n++) {
      await headTo('종로 시전', 'market'); await waitIdle('품일 대기'); await pause(); await selectHead();
      if (await enabledBar('품일')) { try { await pickBar('품일', '장터 품일'); } catch (e) { if (!(await read(() => Boolean(globalThis.hanseongBench.game().families.player.succession))) && (await enabledBar('품일'))) throw e; await step(1000); } } else await step(1000);   // 누르는 사이 앓아눕거나(앓아누웠습니다) 가주가 바뀌면 다시 본다
      await step(300);
    }
  };
  const goalText = async () => (await goal()).text;
  const step = ms => page.waitForTimeout(ms);
  try {
    const todo = async key => !(await done()).includes(key);
    if ((await read(() => globalThis.hanseongBench.game().speed)) !== 4 && !(await todo('first'))) await tap(page.locator('.speeds [data-speed="4"]'), '4배속');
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
    calm = true;
    // ---- 4장 키우기: 가주가 공방에 서서 증축 → 거들기로 공사
    if (await todo('grow')) {
      await expectTitle('키우기');
      await headTo('한지 공방', 'workshop'); await pause();
      await openSheet('한지 공방');
      await sheetBtn('.bs-btn[data-act=expand]', '증축');
      await closeSheet();
      await selectHead();
      await tap(barBtn('거들기'), '거들기');
      await until('증축 공사', () => globalThis.hanseongBench.game().guide.done.includes('grow'), 900);
      await stamp();
    }

    // ---- 5장 혼인: 시전에서 혼담 → 후보 → 덕담/시문/예물/대접을 번갈아 → 혼례
    if (await todo('marry')) {
      await expectTitle('혼인');
      await headTo('종로 시전', 'market');
      let bride = null;
      const ways = ['혼례', '대접', '시문', '예물', '덕담'];
      const soft = async (cap, why) => { try { if (!(await barHas(cap)) && await barHas('더')) { await barBtn('더').click({timeout: 15000}); clicks++; await log('탭 더 보기'); await page.waitForTimeout(250); } await barBtn(cap).click({timeout: 15000}); clicks++; await log('탭 ' + why); await page.waitForTimeout(250); return true; } catch (e) { if (process.env.TRACE) console.error('탭 실패', cap, e.message.split('\n').slice(0, 6).join(' | ')); await page.keyboard.press('Escape'); return false; } };
      for (let n = 0; n < 80 && await todo('marry'); n++) {
        await waitIdle('혼담 대기'); await pause(); await selectHead();
        const visibleWays = [];
        for (const w of ways) if (await enabledBar(w)) visibleWays.push(w);
        if (visibleWays.includes('혼례')) { await soft('혼례', '혼례'); await step(800); continue; }
        const pick = visibleWays[0];   // 방금 쓴 방법은 게임이 꺼 둔다("방금 같은 방법을 썼습니다")
        if (pick) { await soft(pick, pick); await step(500); continue; }
        if (await barHas('덕담')) { if (process.env.TRACE) console.error('혼담 방법 없음', await page.locator('#action-bar .ab-row .ab-btn').evaluateAll(l => l.map(b => b.getAttribute('aria-label') + ':' + b.getAttribute('aria-disabled')))); await step(1000); continue; }   // 방법 줄인데 쓸 수 있는 것이 없다(지갑 등): 기다린다
        // 아직 혼담 줄이 아니다: 혼담 → 후보
        if (await barHas('혼담')) { await soft('혼담', '혼담'); continue; }
        if (bride && await barHas(bride)) { await soft(bride, '후보 ' + bride); continue; }
        if (await barHas('더') && (await barBtn('더').getAttribute('aria-pressed')) !== 'true') { await soft('더', '더 보기'); continue; }
        if (await barHas('뒤로')) {
          const names = (await page.locator('#action-bar .ab-row .ab-btn .ab-cap').allTextContents()).filter(t => !['뒤로', '더'].includes(t));
          if (names.length) { bride = names[0]; await soft(bride, '후보 ' + bride); continue; }
        }
        await step(500);
      }
      await stamp();
    }
    // ---- 6장 자녀: 본가에서 아이 → 아이가 자라면 가족 패널에서 교육
    if (await todo('child')) {
      await expectTitle('자녀');
      const kin = () => read(() => { const g = globalThis.hanseongBench.game(), w = g.people.find(p => p.family === 'player' && p.kin?.sex === 'f' && p.kin.spouse), kids = g.people.filter(p => p.family === 'player' && p.kin && p.kin.parents.length === 2 && !p.head);
        return {home: g.families.player.home, wifeAt: w?.at, expecting: Boolean(w?.kin.expecting), kids: kids.length, wifeIdle: w?.plans.length === 0}; });
      const educable = () => page.locator('#dialog-content .family-btn[data-order=educate][aria-disabled=false]');
      for (let n = 0; n < 400 && await todo('child'); n++) {
        const k = await kin();
        if (k.kids > 0) {
          await closeSheet();
          await tap(page.locator('button[data-pocket=family]').first(), '가문 패널');
          // 패널을 열어 둔 채 아이가 자라(서당 8세·도제 12세) 교육 버튼이 켜지길 기다린다(패널은 저절로 갱신된다).
          await until('교육 버튼', () => Boolean(document.querySelector('#dialog-content .family-btn[data-order=educate][aria-disabled=false]')), 1800);
          // 가문 패널은 0.2초마다 다시 그려져 Playwright의 "멈춘 버튼" 검사가 못 통과한다: 그 자리에서 바로 누른다(DOM click).
          await educable().first().dispatchEvent('click'); clicks++; await log('탭 교육(가문 패널)'); await step(500); await closeSheet(); await step(500);
        } else if (k.expecting) await step(2000);
        else {
          if ((await headAt()) !== k.home) await headTo('본가', k.home);
          await waitIdle('아이 대기'); await pause(); await selectHead();
          if (await enabledBar('아이')) await tap(barBtn('아이'), '아이');
          else await step(1500);
        }
      }
      await stamp();
    }
    // ---- 7장 신분: 한성 관아에서 납속(곡식이 모자라면 벌어서 기다린다)
    if (await todo('rank')) {
      await expectTitle('신분');
      await headTo('한성 관아', 'gwana');
      await selectHead();
      await until('납속 가능', () => [...document.querySelectorAll('#action-bar button')].some(b => b.querySelector('.ab-cap')?.textContent === '납속' && b.getAttribute('aria-disabled') !== 'true'), 3000);
      await pickBar('납속', '납속');
      await stamp();
    }
    // ---- 8장 관직: 한성 두 자리는 바깥 후보(낙점)가 앉아 있고 비는 때가 짧아, 향청 좌수(양주 관아)를 노린다.
    // 천거인(호감 20 이상 이웃)이 있어야 지원할 수 있으니 양주 장터 이웃에게 하루 한 번씩 선물하고(호감은 하루 1씩 옅어진다), 자리가 비면 양주 관아에 서서 지원한다.
    if (await todo('office')) {
      await expectTitle('관직');
      const nbs = ['nb-4', 'nb-5', 'nb-6', 'nb-7'];
      const sponsorReady = () => read(n => n.some(id => (globalThis.hanseongBench.game().opinions[id]?.player ?? 0) >= 20), nbs);
      const vacant = () => read(() => { const o = globalThis.hanseongBench.game().offices.jwasu; return !o.holder && !o.outsider; });
      for (let n = 0; n < 80 && await todo('office'); n++) {
        if (!(await sponsorReady())) {
          await headTo('양주 장터', 'yangju'); await waitIdle('선물 대기'); await pause(); await selectHead();
          await giftOne([1, 2]);   // 양주 이웃 중 선물을 좋아하는 순덕·돌쇠
          if (!(await sponsorReady())) await until('다음 날', d => Math.floor(globalThis.hanseongBench.game().time / 360) > d, 700, Math.floor((await gameTime()) / 360));
          continue;
        }
        if (!(await vacant())) { await until('좌수 빈자리', () => { const o = globalThis.hanseongBench.game().offices.jwasu; return !o.holder && !o.outsider; }, 1500); continue; }
        await headTo('양주 관아', 'yangjuGwana'); await waitIdle('지원 대기'); await pause(); await selectHead();
        if (await enabledBar('지원')) { await pickBar('지원', '지원'); await step(500); }
      }
      await stamp();
    }
    // ---- 9장 지키기: 시전에서 호위꾼 고용 → 그 사람을 골라 "한지 공방 호위꾼 배정"
    if (await todo('guard')) {
      await expectTitle('지키기');
      const hiredName = () => read(() => { const p = globalThis.hanseongBench.game().people.find(p => p.family === 'player' && p.wage !== undefined && !p.job); return p ? {id: p.id, name: p.name} : null; });
      for (let n = 0; n < 20 && await todo('guard'); n++) {
        const idle_ = await hiredName();
        if (!idle_) {
          await headTo('종로 시전', 'market'); await waitIdle('고용 대기'); await pause(); await selectHead();
          await until('호위 고용 가능', () => globalThis.hanseongBench.game().people.find(p => p.head && p.family === 'player')?.at !== 'market' || [...document.querySelectorAll('#action-bar button')].some(b => b.querySelector('.ab-cap')?.textContent === '호위' && b.getAttribute('aria-disabled') !== 'true'), 1500);
          if ((await headAt()) !== 'market') continue;   // 기다리는 사이 가주가 바뀌었다(새 가주는 집에서 일어난다): 다시 시전으로 보낸다
          await pickBar('호위', '호위꾼 고용'); await step(600);
          continue;
        }
        // 일이 없는 일꾼은 명단 끝에 나타난다(7-8). 그를 골라 행동 줄에서 배정한다.
        await pause(); await closeSheet(); await tap(page.locator('#roster .person[data-person="' + idle_.id + '"]'), '명단의 ' + idle_.name);
        const assign = page.locator('#action-bar button[aria-label="한지 공방 호위꾼 배정"]');
        if (!(await assign.isVisible().catch(() => false)) && await barHas('더')) await tap(barBtn('더'), '더 보기');
        await tap(assign, '한지 공방 호위꾼 배정'); await step(600);
      }
      await stamp();
      // 호위꾼 일급(하루 4말)이 가산에서 계속 나가므로, 장을 마친 사람은 건물 시트에서 내보낸다(두 번 누름).
      try {
        const gid = await read(() => globalThis.hanseongBench.game().people.find(p => p.family === 'player' && p.job?.as === 'guard')?.id);
        if (gid) {
          await openSheet('한지 공방');
          const fire = page.locator('#dialog-content [data-act=fire][data-person="' + gid + '"]');
          await tap(fire, '호위꾼 해고(1/2)'); await tap(fire, '호위꾼 해고(2/2)');
          await closeSheet();
        }
      } catch (e) { if (process.env.TRACE) console.error('호위꾼 해고 실패', e.message.split('\n')[0]); await closeSheet().catch(() => {}); }
    }
    // ---- 10장 대 잇기: 가주가 죽을 때까지 기다린다(나이는 하루 4년). 승계 창에서 후계를 고른다.
    if (await todo('heir')) {
      await expectTitle('대 잇기');
      await closeSheet();
      await until('가주 사망(승계 창)', () => Boolean(globalThis.hanseongBench.game().families.player.succession), 4000);
      await page.waitForTimeout(500);
      await pickHeir();
      await step(800);
      laterHeirs = true;
      await stamp();
    }
    // ---- 11장 다음 대: 새 가주(새벽, 학식 4)로 평시서 관원을 노린다. 납속으로 향품(2등)이 되고, 한성 이웃의 천거를 얻어, 평시서가 빈 틈에 한성 관아에서 지원한다(낙점은 점수에 비례하는 추첨이라 안 되면 다음 임기에 다시).
    if (await todo('next')) try {
      await expectTitle('다음 대');
      const nextT0 = await gameTime(), tries = Number(process.env.NEXT_TRIES ?? 8), budget = Number(process.env.NEXT_BUDGET ?? 16000);
      const read_ = {
        rank: () => read(() => globalThis.hanseongBench.game().families.player.rank),
        sponsor: () => read(() => ['nb-0', 'nb-1', 'nb-2', 'nb-3'].some(id => (globalThis.hanseongBench.game().opinions[id]?.player ?? 0) >= 20)),
        vacant: () => read(() => { const o = globalThis.hanseongBench.game().offices.pyeongsi; return !o.holder && !o.outsider; }),
        applied: () => read(() => globalThis.hanseongBench.game().offices.pyeongsi.applicants.some(a => globalThis.hanseongBench.game().people.find(p => p.id === a.person)?.family === 'player'))
      };
      const giftRound = async () => {
        await earnTo(25);   // 일급이 가산에서 계속 나가 선물 값(3말)마저 바닥난다: 장터 품일로 채운다
        await headTo('종로 시전', 'market'); await waitIdle('선물 대기'); await pause(); await selectHead();
        await giftOne([0, 3]);   // 한성 이웃 중 선물을 좋아하는 억쇠·갑순
      };
      // 평시서 낙점은 추첨이고 1080초마다 한 번뿐이라 새 가주의 수명(하루 4년 → 약 8일) 안에는 두세 번밖에 못 건다: 설정에서 하루에 흐르는 해를 1년으로 늦춘다.
      await closeSheet();
      await tap(page.locator('#menu-open'), '메뉴');
      await tap(page.locator('button[data-pocket=settings]'), '설정');
      await tap(page.locator('#dialog-content [data-years="1"]'), '하루 1년');
      await closeSheet();
      for (let n = 0; n < 120 && await todo('next') && nextInfo.applications < tries && (await gameTime()) - nextT0 < budget; n++) {
        await heirGuard();
        if ((await read_.rank()) < 2) {
          await earnTo(150 + 15);   // 납속 150말 + 선물 몇 번 값
          await headTo('한성 관아', 'gwana'); await waitIdle('납속 대기'); await pause(); await selectHead();
          await until('납속 가능', () => globalThis.hanseongBench.game().people.find(p => p.head && p.family === 'player')?.at !== 'gwana' || [...document.querySelectorAll('#action-bar button')].some(b => b.querySelector('.ab-cap')?.textContent === '납속' && b.getAttribute('aria-disabled') !== 'true'), 6000);
          if ((await headAt()) !== 'gwana') continue;
          await pickBar('납속', '납속'); await step(500); continue;
        }
        if (!(await read_.sponsor())) { await giftRound(); const d = Math.floor((await gameTime()) / 360); if (!(await read_.sponsor())) await until('다음 날', x => Math.floor(globalThis.hanseongBench.game().time / 360) > x, 700, d); continue; }
        if (!(await read_.vacant())) {
          // 빈자리가 날 때까지 하루에 한 번 선물로 천거를 지키며 기다린다.
          const d = Math.floor((await gameTime()) / 360);
          await giftRound();
          await until('평시서 빈자리 또는 다음 날', x => { const g = globalThis.hanseongBench.game(), o = g.offices.pyeongsi; return (!o.holder && !o.outsider) || Math.floor(g.time / 360) > x; }, 700, d);
          continue;
        }
        if (!(await read_.applied())) {
          await headTo('한성 관아', 'gwana'); await waitIdle('지원 대기'); await pause(); await selectHead();
          if (await enabledBar('지원')) { await pickBar('지원', '지원'); nextInfo.applications++; await step(500); }
        }
        // 낙점 자리에 서서 기다린다(자리를 뜨면 후보에서 빠진다).
        await until('낙점', () => { const o = globalThis.hanseongBench.game().offices.pyeongsi; return Boolean(o.holder || o.outsider); }, 900);
      }
      if (await todo('next')) nextInfo.note = '지원 ' + nextInfo.applications + '회 · 낙점에서 떨어져 중단(게임 ' + Math.round((await gameTime()) - nextT0) + '초)';
      await stamp();
    } catch (e) {
      // 11장이 안 풀려도 1~10장 기록은 남긴다: 이유(가주 사망으로 대 끊김 등)를 적는다.
      nextInfo.note = e.message; await page.screenshot({path: out + 'guide-play-next-' + name + '.png'}).catch(() => {});
    }
    //CHAPTERS
  } catch (e) { failure = e.message; await page.screenshot({path: out + 'guide-play-fail-' + name + '.png'}).catch(() => {}); }
  const result = {view: name, chapters, next: nextInfo, clicks, gameSec: Math.round(await gameTime()), errors: errors.length, failure, goal: await goal(), trace};
  await context.close();
  return {result, errors};
}

const browser = await chromium.launch();
const results = [];
for (const name of want) results.push((await play(browser, name)).result);
await browser.close();
console.log(JSON.stringify(results, null, 1));
// 1~10장은 모두 끝나야 하고(11장 "다음 대"가 열린다), 11장은 평시서 낙점 추첨이라 시도 기록(next)을 남긴다. STRICT=1이면 11장 완료까지 요구한다.
const keys10 = ['first', 'mandate', 'route', 'grow', 'marry', 'child', 'rank', 'office', 'guard', 'heir'];
const ok = results.every(r => !r.failure && keys10.every(k => k in r.chapters) && (!process.env.STRICT || 'next' in r.chapters));
process.exit(ok ? 0 : 1);
