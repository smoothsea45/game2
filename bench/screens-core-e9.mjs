// E-9c 단계 튜토리얼 점검: PORT=8000 node bench/screens-core-e9.mjs [cake|trader|tavern|artisan]  (정적 서버 먼저, NODE_PATH=$(npm root -g) 가 필요할 수 있다)
// 떡집·상인 새 판을 출신 화면으로 열고, 손가락·테두리가 가리키는 자리를 실제로 눌러 한 바퀴를 끝까지 간다. 단계마다 스크린샷(bench/out/).
// 세로 390×844·가로 844×390. 콘솔 오류 0, 말풍선이 테두리·화면 밖으로 나가지 않는지 확인한다.
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
const {chromium} = createRequire(import.meta.url)('playwright');
const out = new URL('./out/', import.meta.url).pathname;
mkdirSync(out, {recursive: true});
const host = 'http://localhost:' + (process.env.PORT ?? 8000) + '/index.html';
const only = process.argv[2];
const browser = await chromium.launch();
const views = [['portrait', {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 1}], ['landscape', {viewport: {width: 844, height: 390}, deviceScaleFactor: 1}]];
const probe = page => page.evaluate(() => {
  const root = document.querySelector('.tut'), b = document.querySelector('.tut-bubble'), ring = document.querySelector('.tut-ring');
  if (!root || root.hidden) return null;
  const rect = n => { const r = n.getBoundingClientRect(); return {l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom)}; };
  const br = rect(b), rr = ring.hidden ? null : rect(ring);
  const hit = rr && !(br.r <= rr.l || br.l >= rr.r || br.b <= rr.t || br.t >= rr.b);
  return {count: document.querySelector('.tut-count').textContent, title: document.querySelector('.tut-title').textContent, text: document.querySelector('.tut-text').textContent,
    hint: document.querySelector('.tut-hint').hidden ? '' : document.querySelector('.tut-hint').textContent,
    primary: document.querySelector('.tut-primary').hidden ? null : document.querySelector('.tut-primary').textContent, wait: !document.querySelector('.tut-wait').hidden,
    bubble: br, ring: rr, overlap: Boolean(hit), clipped: b.scrollHeight > b.clientHeight + 1, offscreen: br.l < 0 || br.t < 0 || br.r > innerWidth || br.b > innerHeight, ringOff: rr ? (rr.r <= 0 || rr.l >= innerWidth || rr.b <= 0 || rr.t >= innerHeight) : false};
});
async function run(origin, view, options) {
  const context = await browser.newContext(options), page = await context.newPage(), errors = [];
  page.on('console', m => { if (m.type() === 'error' && !/저장|storage/i.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(host + '?bench&origins');
  await page.waitForSelector('.og-card');
  await page.click('.og-card[data-origin=' + origin + ']'); await page.waitForTimeout(150);
  await page.click('.og-start');
  await page.waitForFunction(() => globalThis.hanseongBench?.visual, null, {timeout: 20000});
  await page.waitForTimeout(1500);
  if (origin !== 'trader') await page.evaluate(() => { const g = globalThis.hanseongBench.game(); for (const it of ['rice', 'bark', 'nuruk', 'honey']) { const a = 'player:workshop:shelf:' + it, n = g.ledger.get(a); if (n) g.ledger.consume(a, n); } });
  const log = [], issues = [];
  let last = '', stuck = 0;
  for (let i = 0; i < 400; i++) {
    await page.waitForTimeout(350);
    const p = await probe(page);
    if (!p) {
      const blocking = await page.evaluate(() => { const d = [...document.querySelectorAll('dialog[open]')].filter(d => d.id !== 'book-dialog'); d.forEach(x => x.close()); return d.map(x => x.id); });
      if (blocking.length) { log.push('(막는 창 닫음: ' + blocking + ')'); await page.evaluate(() => document.querySelector('[data-speed="4"]').click()); continue; }
      log.push('끝(말풍선 사라짐)'); break;
    }
    const key = p.count + '|' + p.text + '|' + (p.ring ? p.ring.l + ',' + p.ring.t : '-');
    if (key !== last) {
      last = key; stuck = 0;
      const name = origin + '-' + view + '-' + String(log.length + 1).padStart(2, '0') + '-' + p.count.replace('/', 'of');
      await page.mouse.move(2, 2); await page.screenshot({path: out + 'e9-' + name + '.png'});
      log.push(p.count + ' ' + p.title + (p.ring ? ' [링]' : ' [링없음]') + (p.primary ? ' {' + p.primary + '}' : '') + (p.wait ? ' (기다림)' : '') + (p.hint ? ' 힌트: ' + p.hint : ''));
      if (p.overlap) issues.push(p.count + ' 말풍선이 테두리를 가림');
      if (p.clipped) issues.push(p.count + ' 말풍선 글 잘림');
      if (p.offscreen) issues.push(p.count + ' 말풍선이 화면 밖');
      if (p.ringOff) issues.push(p.count + ' 테두리가 화면 밖');
    } else if (p.wait && stuck > 25 && stuck % 5 === 0) { await page.evaluate(async () => { const s = await import('/simulation.mjs'); s.tick(globalThis.hanseongBench.game(), 200); }); stuck++; }   // 손님·도착이 오래 걸리면 게임 시간을 앞으로 감는다
    else if (++stuck > 400) { issues.push('멈춤: ' + p.count + ' ' + p.title); break; }
    if (p.wait && !p.primary) { await page.evaluate(() => document.querySelector('[data-speed="4"]').click()); continue; }
    if (p.primary) { await page.click('.tut-primary'); continue; }
    if (p.ring) {
      await page.waitForTimeout(450);   // 띠 안 스크롤이 멈춘 뒤의 자리를 누른다
      const q = await probe(page); if (!q?.ring) continue;
      p.ring = q.ring;
      const x = (p.ring.l + p.ring.r) / 2, y = (p.ring.t + p.ring.b) / 2;
      // 테두리는 클릭을 막지 않는다: 같은 자리를 눌러 실제 요소가 받는다.
      await page.mouse.click(x, y); continue;
    }
    // 링도 버튼도 없고 기다림도 아니면 잠깐 기다린다(도착 등).
    await page.evaluate(() => document.querySelector('[data-speed="4"]').click());
  }
  if (!log.some(l => l.startsWith('끝'))) issues.push('튜토리얼이 끝나지 않음(마지막: ' + log.at(-1) + ')');
  await page.evaluate(() => document.querySelector('[data-speed="1"]').click());
  const result = {log, issues, errors, scroll: await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)};
  await context.close();
  return result;
}
let bad = 0;
for (const origin of only ? [only] : ['cake', 'trader']) for (const [view, options] of views) {
  const r = await run(origin, view, options);
  console.log('\n== ' + origin + ' ' + view);
  r.log.forEach(l => console.log('  ' + l));
  console.log('  문제:', r.issues.length ? r.issues : '없음', '| 콘솔 오류:', r.errors.length ? r.errors : 0, '| 가로 스크롤', r.scroll);
  bad += r.issues.length + r.errors.length;
}
await browser.close();
process.exit(bad ? 1 : 0);
