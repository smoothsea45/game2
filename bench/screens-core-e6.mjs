// E-6 출신 화면·출신별 첫 화면 점검: NODE_PATH=$(npm root -g) PORT=8000 node bench/screens-core-e6.mjs  (정적 서버 python3 -m http.server 8000 먼저)
// 세로 390×844·가로 844×390: ① 저장 비운 core 첫 화면 = 출신 화면 ② 카드 고르기·보너스·이름·성별 ③ "이 집안으로 시작" → 새로고침 → 출신별 첫 화면
// ④ 주막·떡집 공방 안(모든 개선) ⑤ 좌판 시트 ⑥ 처음부터 다시 시작 → 출신 화면(닫을 수 있음).
// 콘솔 오류 0·가로 스크롤 0(문서·시트). ?full은 출신 화면 없음. (?bench 만 쓰면 출신 화면을 건너뛴다 — ?bench&origins 로 띄운다.)
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
const {chromium} = createRequire(import.meta.url)('playwright');
const out = new URL('../docs/screens/', import.meta.url).pathname;
mkdirSync(out, {recursive: true});
const host = 'http://localhost:' + (process.env.PORT ?? 8000) + '/index.html';
const t0 = Date.now();
const browser = await chromium.launch();
const views = [['portrait', {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 1}], ['landscape', {viewport: {width: 844, height: 390}, deviceScaleFactor: 1}]];
const origins = ['artisan', 'tavern', 'cake', 'trader'];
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
const dismiss = async page => { for (let i = 0; i < 3; i++) { await page.evaluate(() => document.querySelectorAll('dialog[open]:not(#book-dialog):not(#upgrade-dialog):not(#origin-dialog)').forEach(d => d.close())); await page.waitForTimeout(150); } };
const shot = async (page, name, view) => { await page.mouse.move(2, 2); await page.waitForTimeout(300); return page.screenshot({path: out + 'core-e6-' + view + '-' + name + '.png'}); };
const hideBand = 'dialog:not(#book-dialog):not(#origin-dialog):not(#upgrade-dialog){display:none!important}#interior-bar,#goal-chip,.next-chip,#star-row,#order-chip,.mission,.pocket-bar,.map-plate{visibility:hidden!important}';
const sheetState = (page, sel = '#origin-dialog') => page.evaluate(sel => {
  const d = document.querySelector(sel), r = d.getBoundingClientRect();
  return {open: d.open, scrollW: d.scrollWidth, clientW: d.clientWidth, scrollH: d.scrollHeight, clientH: d.clientHeight, top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight};
}, sel);
const result = {};
for (const [view, options] of views) {
  const r = result[view] = {origins: {}};
  // ① 저장 비운 첫 화면 = 출신 화면
  {
    const context = await browser.newContext(options);
    const {page, errors} = await open(context, host + '?bench&origins');
    r.first = await sheetState(page);
    r.first.cards = await page.locator('.og-card').count(); r.first.locked = await page.locator('.og-lock').count();
    r.first.lockedDisabled = await page.locator('.og-lock[aria-disabled=true]').count();
    r.first.setupHidden = await page.evaluate(() => document.querySelector('.og-setup').hidden);
    r.first.speed = await page.evaluate(() => globalThis.hanseongBench.game().speed);
    r.first.savedBefore = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('hanseong-garok-family')));
    await shot(page, 'origin-first', view);
    await page.click('.og-lock[data-origin=yangban]', {force: true}); await page.waitForTimeout(150);
    r.first.stillOpenAfterLockedClick = await page.evaluate(() => document.querySelector('#origin-dialog').open && document.querySelector('.og-setup').hidden);
    await page.reload(); await page.waitForFunction(() => globalThis.hanseongBench?.visual); await page.waitForTimeout(800);
    r.first.reopenedAfterReload = await page.evaluate(() => document.querySelector('#origin-dialog').open);   // 고르기 전에는 저장하지 않아 다시 뜬다
    r.errors = errors; r.scroll = await scroll(page);
    await context.close();
  }
  for (const id of origins) {
    const o = r.origins[id] = {};
    const context = await browser.newContext(options);
    let {page, errors} = await open(context, host + '?bench&origins');
    await page.click('.og-card[data-origin=' + id + ']'); await page.waitForTimeout(200);
    if (id === 'tavern') {
      for (const key of ['trade', 'charm', 'charm']) await page.click('.og-bonus-cell[data-key=' + key + '] .og-pm[data-delta="1"]');
      await page.click('.og-bonus-cell[data-key=trade] .og-pm[data-delta="1"]', {force: true});   // 남은 점수 0이라 눌러도 변함 없음
      await page.fill('#origin-name', '한양 주모'); await page.click('.og-sex-btn[data-sex=f]');
    } else if (id === 'trader') {
      await page.click('.og-bonus-cell[data-key=trade] .og-pm[data-delta="1"]'); await page.click('.og-bonus-cell[data-key=trade] .og-pm[data-delta="1"]');
      await page.click('.og-bonus-cell[data-key=trade] .og-pm[data-delta="-1"]');
    }
    o.picked = await sheetState(page);
    o.left = await page.evaluate(() => document.querySelector('.og-left').textContent);
    o.bonusVals = await page.evaluate(() => [...document.querySelectorAll('.og-bonus-cell')].map(c => c.dataset.key + ':' + c.querySelector('.og-bonus-val').textContent).join(' '));
    o.docScroll = await scroll(page);
    if (id === 'tavern' || id === 'trader') await shot(page, 'origin-' + id, view);
    // 시나리오 스크롤: 시트 안 스크롤을 맨 아래로 내려 시작 버튼이 보이는지
    o.startVisible = await page.evaluate(() => { const b = document.querySelector('.og-start'); b.scrollIntoView({block: 'nearest'}); const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
    await page.click('.og-start');
    await page.waitForFunction(() => globalThis.hanseongBench?.visual && !document.querySelector('#origin-dialog[open]'), null, {timeout: 20000});
    await page.waitForTimeout(1500);
    const info = await page.evaluate(() => { const g = globalThis.hanseongBench.game(), h = g.people.find(p => p.head && p.family === 'player'); return {scenario: g.scenario, origin: g.origin, name: h.name, sex: h.kin.sex, abilities: h.abilities, purse: g.families.player.purse, workshop: g.buildings.workshop.type, speed: g.speed, dialog: document.querySelector('#origin-dialog').open}; });
    o.after = info;
    await dismiss(page); await page.evaluate(() => { globalThis.hanseongBench.game().speed = 0; });
    await shot(page, id + '-first', view);
    o.goal = await page.evaluate(() => document.querySelector('#next-goal')?.textContent + ' | ' + document.querySelector('#next-text')?.textContent);
    o.reloadNoOrigin = true;
    if (id === 'tavern' || id === 'cake') {
      // 모든 개선을 들이고 안으로
      o.tree = await page.evaluate(async () => {
        const sim = await import('/simulation.mjs'), {treeOf} = await import('/data/core-upgrades.mjs'), g = globalThis.hanseongBench.game(), head = g.people.find(p => p.head && p.family === 'player');
        g.renown.star = 5; g.families.player.purse = 900000;
        const tree = treeOf(g.buildings.workshop.type), ids = Object.keys(tree.upgrades);
        sim.command(g, head.id, 'raiseTier', {place: 'workshop'}); sim.command(g, head.id, 'raiseTier', {place: 'workshop'});
        for (let k = 0; k < 3; k++) for (const u of ids) sim.command(g, head.id, 'buyUpgrade', {place: 'workshop', id: u});
        return {tiers: Object.values(tree.tiers).map(t => t.name), level: g.buildings.workshop.level, owned: g.upgrades.workshop.length, of: ids.length};
      });
      await page.evaluate(() => globalThis.hanseongBench.enterPlace('workshop')); await page.waitForTimeout(1800);
      const tag = await page.addStyleTag({content: hideBand}); await shot(page, id + '-inside-full', view); await tag.evaluate(n => n.remove());
      // 개선 시트(유형별 단 이름)
      await page.evaluate(() => globalThis.hanseongBench.leavePlace()); await page.waitForTimeout(300);
      await page.evaluate(() => { globalThis.hanseongBench.openBuilding('workshop'); }); await page.waitForSelector('#dialog-content .ws-upgrade'); await page.evaluate(() => document.querySelector('#dialog-content .ws-upgrade').click());
      await page.waitForSelector('#upgrade-dialog[open]'); await page.waitForTimeout(300);
      o.upgradeTitles = await page.evaluate(() => [...document.querySelectorAll('#upgrade-dialog .us-tier-name')].map(n => n.textContent));
      await shot(page, id + '-upgrades', view);
      await page.evaluate(() => document.querySelector('#upgrade-dialog').close()); await dismiss(page); await page.evaluate(() => document.querySelector('#book-dialog').close());
    } else if (id === 'tavern') { /* 위에서 처리 */ }
    if (id === 'trader') {
      o.interiorKind = await page.evaluate(async () => { const v = await import('/interior-view.mjs'); return v.interiorKind(globalThis.hanseongBench.game(), 'workshop'); });
      await page.evaluate(() => { const g = globalThis.hanseongBench.game(); g.ledger.produce('player:workshop:counter:charcoal', 3); g.ledger.produce('player:workshop:counter:rice', 5); g.ledger.produce('player:workshop:counter:paper', 2); });
      await page.evaluate(() => globalThis.hanseongBench.openBuilding('workshop')); await page.waitForTimeout(500);
      o.sheet = await page.evaluate(() => ({title: document.querySelector('#dialog-title')?.textContent, text: document.querySelector('#dialog-content')?.innerText.replace(/\n+/g, ' | '), upgradeBtn: [...document.querySelectorAll('.ws-upgrade')].filter(n => n.getBoundingClientRect().height > 0).length,
        counterBtn: Boolean(document.querySelector('#dialog-content .bs-counter button[data-act=setCounter]')), cells: document.querySelectorAll('#dialog-content .bs-stock .bs-item').length}));
      o.sheet.scroll = await sheetState(page, '#book-dialog');
      await shot(page, 'trader-stall-sheet', view);
      // 좌판 열기/닫기
      await page.click('#dialog-content .bs-counter button[data-act=setCounter]'); await page.waitForTimeout(300);
      o.counterOpenAfterToggle = await page.evaluate(() => globalThis.hanseongBench.game().buildings.workshop.counter.open);
      await dismiss(page); await page.evaluate(() => document.querySelector('#book-dialog').close());
    }
    if (id === 'artisan') {
      // 처음부터 다시 시작 → 출신 화면(닫을 수 있음)
      await page.evaluate(() => { globalThis.hanseongBench.game().speed = 1; });
      await page.evaluate(() => document.querySelector('#menu-pop [data-pocket="settings"]').click()); await page.waitForSelector('.settings-reset');
      await page.click('.settings-reset'); await page.click('.settings-reset');
      await page.waitForSelector('#origin-dialog[open]'); await page.waitForTimeout(300);
      o.restart = {open: true, closeVisible: await page.locator('#origin-dialog .pc-close').isVisible(), speed: await page.evaluate(() => globalThis.hanseongBench.game().speed)};
      await shot(page, 'restart-origin', view);
      await page.click('#origin-dialog .pc-close'); await page.waitForTimeout(300);
      o.restart.afterClose = {open: await page.evaluate(() => document.querySelector('#origin-dialog').open), speed: await page.evaluate(() => globalThis.hanseongBench.game().speed), scenarioKept: await page.evaluate(() => globalThis.hanseongBench.game().scenario)};
    }
    // 새로고침해도 출신 화면이 안 뜬다(저장이 있다)
    await page.reload(); await page.waitForFunction(() => globalThis.hanseongBench?.visual); await page.waitForTimeout(1000);
    o.reloadNoOrigin = !(await page.evaluate(() => document.querySelector('#origin-dialog').open));
    o.scroll = await scroll(page); o.errors = errors;
    await context.close();
  }
}
{
  const context = await browser.newContext(views[0][1]);
  const {page, errors} = await open(context, host + '?bench&origins&full');
  result.full = {origin: await page.evaluate(() => document.querySelector('#origin-dialog').open), mode: await page.evaluate(() => globalThis.hanseongBench.game().mode ?? 'full'), scroll: await scroll(page), errors};
  await context.close();
}
await browser.close();
result.seconds = Math.round((Date.now() - t0) / 1000);
console.log(JSON.stringify(result, null, 1));
