// NODE_PATH=$(npm root -g) node bench/frames.mjs [scenario=stress|built|family|hanji] [초=10] [CPU 감속=4] [quality=low|high] [people=on|off] [swap]
// 정적 서버(python3 -m http.server 8000)를 띄운 뒤 실행. 휴대폰 크기 + CPU 감속에서 rAF 간격을 잰다.
// Chromium은 소프트웨어 GL이라 절대값보다 대책 전후 비교로 본다.
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');

const [scenario = 'stress', seconds = '10', rate = '4', quality = '', drawPeople = 'on', swapMode = ''] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', {rate: Number(rate)});
const url = 'http://localhost:' + (process.env.PORT ?? 8000) + '/index.html' + (scenario === 'stress' ? '?scenario=stress&speed=4' : scenario === 'built' ? '?scenario=built' : scenario === 'family' ? '?scenario=family' : '?bench') + (quality ? '&quality=' + quality : '');
page.on('pageerror', e => console.error('pageerror', e.message));
await page.goto(url);
await page.waitForFunction(() => document.querySelector('#scene canvas'), null, {timeout: 60000});
await page.waitForTimeout(3000);
// visual.render 호출 시간(장면 갱신 + WebGL 명령 제출)을 따로 잰다.
// people=off는 인물을 빼고 그려 장면(건물·지형)만의 비용을 본다.
await page.evaluate(off => {
  const v = globalThis.hanseongBench?.visual; if (!v) return;
  const render = v.render; globalThis.renderTimes = [];
  v.render = arg => { const t = performance.now(); render(off ? {...arg, actors: []} : arg); globalThis.renderTimes.push(performance.now() - t); };
}, drawPeople === 'off');
const result = await page.evaluate(ms => new Promise(done => {
  const gaps = []; let last = 0; const end = performance.now() + ms;
  function step(now) {
    if (last) gaps.push(now - last);
    last = now;
    if (now < end) requestAnimationFrame(step); else done(gaps);
  }
  requestAnimationFrame(step);
}), Number(seconds) * 1000);
// swap: 빈터에 신축 공사를 걸고(비계 등장) 완공시킨(건물 교체) 직후 render 한 번의 시간.
let swap = null;
if (swapMode === 'swap') swap = await page.evaluate(async () => {
  const {startWorks, finishWorks} = await import('./engine/buildings.mjs');
  const game = globalThis.hanseongBench.game(), nextFrame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const times = globalThis.renderTimes;
  let n = times.length;
  startWorks(game, 'plot', {type: 'brewery', level: 1}, 120);
  await nextFrame();
  const startMs = times[n];
  n = times.length;
  finishWorks(game, 'plot');
  await nextFrame();
  return {startMs: +startMs.toFixed(1), swapMs: +times[n].toFixed(1)};
});
const renders = (await page.evaluate(() => globalThis.renderTimes ?? [])).sort((a, b) => a - b);
const info = await page.evaluate(() => globalThis.hanseongBench?.visual.info?.() ?? null);
const people = await page.evaluate(() => globalThis.hanseongBench?.game().people.length ?? null);
result.sort((a, b) => a - b);
const at = (list, p) => list.length ? +list[Math.min(list.length - 1, Math.floor(list.length * p))].toFixed(1) : null;
const q = p => at(result, p);
console.log(JSON.stringify({scenario, drawPeople, cpuSlowdown: Number(rate), people, frames: result.length,
  frameMs: {median: q(.5), p95: q(.95)}, renderMs: {median: at(renders, .5), p95: at(renders, .95)}, drawCalls: info?.calls, triangles: info?.triangles, pixelRatio: info?.pixelRatio, quality: info?.quality, ...swap}));
await browser.close();
