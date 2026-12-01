// 7-6 마감 화면 점검: NODE_PATH=$(npm root -g) node bench/screens-stage7.mjs
// 정적 서버(python3 -m http.server 8000)를 먼저 띄운다. 장면마다 새 컨텍스트(저장 비움)를 열어 세로 390×844(isMobile)·가로 1280×800에서 찍고
// docs/screens/stage7-<장면>[-land].png 를 남긴다. 상태는 page.evaluate 로 직접 맞추고(사건·화재 일지·수레꾼·호위패 직무·관직 고시),
// 카메라는 임시 장소 '__cam' 으로 focusPlace 를 불러 옮긴다. 장면마다 두 방향 스크롤과 콘솔 오류 수를 모아 JSON 으로 출력한다.
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
const {chromium} = createRequire(import.meta.url)('playwright');
const out = new URL('../docs/screens/', import.meta.url).pathname;
mkdirSync(out, {recursive: true});
const base = 'http://localhost:' + (process.env.PORT ?? 8000) + '/index.html?bench';
const only = process.env.ONLY?.split(',');

// 장면 준비 도우미(page.evaluate 안에서 쓴다).
const prep = () => {
  const bench = globalThis.hanseongBench, game = bench.game();
  const person = id => game.people.find(p => p.id === id);
  const stand = (id, x, z, heading = 0) => Object.assign(person(id), {x, z, heading, at: null, target: null, path: [], plans: [], status: '명령 대기'});
  const cam = async (x, z, zoom = 1) => {
    const world = await import('/world.mjs');
    world.places.__cam = {x, z};
    bench.visual.reset(); bench.visual.focusPlace('__cam'); bench.visual.zoom(zoom);
    delete world.places.__cam;
  };
  return {bench, game, person, stand, cam};
};

const scenes = [
  ['hud', async page => {   // (a) 기본 HUD: 사건 칩 둘 + 목표 칩 점
    await page.evaluate(() => {
      const {game} = __prep(), t = game.time;
      game.incidents.active.push({key: 'famine', town: 'hanseong', from: t, until: t + 360 * 3}, {key: 'envoy', town: null, from: t, until: t + 360});
      game.incidents.last = 1e6;
    });
  }],
  ['rain', async page => {   // (b) 장마 비
    await page.evaluate(async () => {
      const {game, cam} = __prep(), t = game.time;
      game.incidents.active.push({key: 'monsoon', town: 'hanseong', from: t, until: t + 360});
      game.incidents.last = 1e6;
      await cam(0, 0, 1.6);
    });
  }],
  ['smoke', async page => {   // (c) 화재 연기: 한지 공방(-16,-4)
    await page.evaluate(async () => {
      const {game, cam} = __prep();
      game.incidents.fire = {place: 'workshop', time: game.time - 8};
      await cam(-16, -4, 2);
    });
  }],
  ['carts', async page => {   // (d) 수레 4종: 손수레·짐수레·소달구지·말수레가 한 줄로
    await page.evaluate(async () => {
      const {game, stand, cam} = __prep();
      const row = [['porter', 'route-0', 'handcart'], ['rivalHauler', 'route-2', 'barrow'], ['choeHauler', 'route-3', 'oxcart'], ['hanHauler', 'route-4', 'horsecart']];
      row.forEach(([id, route, kind], i) => {
        game.routes[route].kind = kind;
        const p = game.people.find(q => q.id === id); p.job = {as: 'carter', route};
        stand(id, -5.5 + i * 4.6, 8.5, Math.PI / 2);
      });
      await cam(0.5, 8.5, innerWidth < 600 ? 2.7 : 2.4);
    });
  }],
  ['patrol', async page => {   // (e) 포졸 근접
    await page.evaluate(async () => {
      const {game, cam} = __prep(), at = (await import('/engine/patrol.mjs')).patrolAt(game, 'hanseong');
      await cam(at.x, at.z, 3.4);
    });
  }],
  ['guards', async page => {   // (f) 호위패 표식: 지킴(붉은)·대여(푸른)·수행(누른)
    await page.evaluate(async () => {
      const {game, person, stand, cam} = __prep();
      person('porter').job = {place: 'workshop', as: 'guard', house: 'weaver'};
      person('apprentice').job = {place: 'workshop', as: 'guard', house: 'weaver', lent: {family: 'rival', until: game.time + 200}};
      person('rivalHauler').job = {place: 'rival', as: 'escort'};
      stand('porter', -2, 2.5, Math.PI / 2); stand('apprentice', 0, 2.5, Math.PI / 2); stand('rivalHauler', 2, 2.5, Math.PI / 2);
      await cam(0, 2.5, 4);
    });
  }],
  ['gwana', async page => {   // (g) 양주 관아 형틀
    await page.evaluate(async () => { await __prep().cam(84, 2, 2.4); });
  }],
  ['office', async page => {   // (h) 관직 패널: 금난·고시
    await page.evaluate(() => {
      const {game} = __prep();
      game.edicts.push({kind: 'ban', office: 'haengsu', family: 'rival', market: 'market', item: 'paper', day: 2},
        {kind: 'fixPrice', office: 'pyeongsi', family: 'player', market: 'market', item: 'bark', day: 2});
    });
    await page.click('[data-pocket="office"]'); await page.waitForTimeout(500);
  }],
  ['family', async page => {   // (i) 가문 패널: 머리 칩 한 줄, 혼담 대상 가문 표기
    await page.evaluate(() => {
      const {game, person} = __prep();
      person('han').kin.court = {by: 'master', progress: 3, last: 'talk'};
    });
    await page.click('[data-pocket="family"]'); await page.waitForTimeout(500);
  }],
  ['guardhouse', async page => {   // (j) 호위패 장소 시트
    await page.evaluate(async () => {
      const {game, bench} = __prep(), b = await import('/engine/buildings.mjs'), pay = await import('/engine/payroll.mjs');
      game.families.player.purse = 300;
      game.properties.weaver = {owner: 'player', acquiredAt: 0, rentDays: 0, asking: null};
      Object.assign(game.buildings.weaver, {type: 'lot', product: null, counter: null}); delete game.mandates.weaver;
      b.startWorks(game, 'weaver', {type: 'guardHouse', level: 1}, 1); b.finishWorks(game, 'weaver');
      pay.hire(game, game.people.find(p => p.id === 'master'), true, 'weaver');
      bench.openBuilding('weaver');
    });
    await page.waitForTimeout(700);
  }],
  ['fire-confirm', async page => {   // (k) 해고 확인: 첫 누름 강조(armed). 캡처가 5초보다 느려 되돌림 시간을 늘린다
    await page.evaluate(() => { const st = setTimeout; window.setTimeout = (fn, ms, ...a) => st(fn, ms === 5000 ? 60000 : ms, ...a); });
    await page.evaluate(async () => {
      const {game, person, bench} = __prep(), pay = await import('/engine/payroll.mjs');
      pay.hire(game, person('master'), false);
      const h = game.people.find(p => p.id.startsWith('hire-')); h.job = {place: 'workshop', as: 'hauler'}; h.at = 'workshop';
      bench.openBuilding('workshop');
    });
    await page.waitForTimeout(600);
    await page.locator('.bs-fire').first().click(); await page.waitForTimeout(400);
    if (await page.locator('.bs-fire[data-armed=true]').count() !== 1) throw new Error('해고 첫 누름 강조가 없다');
  }],
  ['save-fail', async page => {   // (m) 저장 실패 알림: 저장소 쓰기를 모두 막고 자동 저장이 알림을 띄울 때까지 기다린다
    await page.evaluate(() => {
      for (const s of document.querySelectorAll('style')) if (s.textContent === '#save-notice{display:none!important}') s.remove();
      Storage.prototype.setItem = () => { throw new DOMException('quota', 'QuotaExceededError'); };
    });
    await page.click('[data-speed="2"]');
    await page.waitForSelector('#save-notice:not([hidden])', {timeout: 30000});
    await page.waitForTimeout(300);
  }],
  ['first-tip', async page => {   // (l) 첫 열기 말풍선 + 멈춤 칩(소프트웨어 렌더링 캡처가 4초보다 느려 말풍선 사라짐 시간을 늘린다)
    await page.evaluate(() => { const st = setTimeout; window.setTimeout = (fn, ms, ...a) => st(fn, ms === 4000 ? 60000 : ms, ...a); });
    await page.click('[data-pocket="family"]'); await page.waitForTimeout(500);
  }]
];

const browser = await chromium.launch();
const report = {};
for (const [name, viewport, suffix] of [['portrait', {width: 390, height: 844}, ''], ['landscape', {width: 1280, height: 800}, '-land']]) {
  report[name] = {};
  for (const [id, setup] of scenes) {
    if (only && !only.includes(id)) continue;
    const context = await browser.newContext({viewport, deviceScaleFactor: 1, isMobile: name === 'portrait', hasTouch: name === 'portrait'});
    const page = await context.newPage();
    page.setDefaultTimeout(40000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(base);
    await page.waitForFunction(() => globalThis.hanseongBench?.visual, null, {timeout: 60000});
    await page.evaluate(prepSource => { globalThis.__prep = new Function('return (' + prepSource + ')')(); }, prep.toString());
    await page.addStyleTag({content: '#save-notice{display:none!important}'});   // 상태를 직접 고쳐 생기는 저장 거부 알림은 가린다
    await page.waitForTimeout(1200);
    await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.speed = 0; g.time = 700; });
    await setup(page);
    await page.waitForTimeout(900);
    await page.mouse.move(2, 2); await page.waitForTimeout(300);
    await page.screenshot({path: out + 'stage7-' + id + suffix + '.png'});
    const scroll = await page.evaluate(() => {
      const d = document.documentElement;
      return {h: d.scrollHeight, ih: innerHeight, w: d.scrollWidth, iw: innerWidth, ok: d.scrollHeight <= innerHeight && d.scrollWidth <= innerWidth};
    });
    report[name][id] = {scrollOk: scroll.ok, ...(scroll.ok ? {} : scroll), errors: errors.length, ...(errors.length ? {messages: errors.slice(0, 3)} : {})};
    await context.close();
  }
}
await browser.close();
console.log(JSON.stringify(report, null, 1));
const all = Object.values(report).flatMap(o => Object.values(o));
console.log('scenes', all.length, 'scrollBad', all.filter(r => !r.scrollOk).length, 'errors', all.reduce((a, r) => a + r.errors, 0));
