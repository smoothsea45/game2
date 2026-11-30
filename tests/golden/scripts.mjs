// Golden scripts for the reproduction check (docs/ENGINE.md section 10).
// Each script drives the public simulation API and returns snapshots taken
// right after every command and at regular simulation times. Shared by
// record.mjs (writes the files) and golden.test.mjs (compares against them).
import {command, fresh, held, loadGame, personView, spots, tick, workshopCommand} from '../../simulation.mjs';

const STEP = 0.5;          // seconds per tick call (exact in binary)
const EVERY = 10;          // periodic snapshot interval in simulation seconds
const round = n => {const r = Math.round(n * 1e6) / 1e6; return Object.is(r, -0) ? 0 : r;};
const clean = v => typeof v === 'number' ? round(v) : v;

export function snapshot(s, label, extra = {}) {
  // 장부 항목을 이전 모양(owner, place, holder, item)으로 바꾸고 tag는 버린다.
  // 1단계 골든은 한지 계열(bark, paper)만 비교한다. 새 물품 행은 거른다.
  const rows = s.ledger.entries().filter(e => e.item === 'bark' || e.item === 'paper').map(e => ({owner: e.owner, placeId: e.place || null, holder: e.role, item: e.item, quantity: e.quantity}));
  const sorted = rows.sort((a, b) =>
    [a.owner, a.placeId ?? '', a.holder, a.item].join('/').localeCompare([b.owner, b.placeId ?? '', b.holder, b.item].join('/')));
  return {
    label, ...extra,
    time: round(s.time),
    wallet: {player: s.families.player.purse, workshopBudget: s.mandates.workshop.budget, rival: s.families.rival.purse},
    stock: sorted.map(r => ({owner: r.owner, place: r.placeId, holder: r.holder, item: r.item, quantity: r.quantity})),
    totals: {sold: s.counters.sold, crafted: s.counters.crafted, delivered: s.counters.delivered, rivalBudget: s.mandates.rival.budget,
      contractDay: s.counters.contractDay, workshopSales: s.mandates.workshop.sales, workshopSpent: s.mandates.workshop.spent,
      plotOwner: s.properties.plot.owner, workshopEnabled: s.mandates.workshop.enabled,
      met: s.events.yangjuAppointment.met, queued: s.events.yangjuAppointment.queued},
    log: s.log.map(l => ({time: round(l.time), text: l.text})),
    // 2-3: 최 가문(choe) 인물은 기록하지 않는다(대본은 플레이어·박 가문만 본다).
    people: s.people.filter(a => a.family === 'player' || a.family === 'rival').map(a => {const v = personView(s, a); return {id: a.id, task: v.task, at: a.at, x: clean(a.x), y: clean(a.y), z: clean(a.z),
      remaining: clean(v.remaining), mode: v.mode, action: v.action};})
  };
}

class Run {
  constructor(state) {this.s = state; this.snaps = []; this.nextSnap = EVERY;}
  snap(label, extra) {this.snaps.push(snapshot(this.s, label, extra));}
  person(id) {return this.s.people.find(a => a.id === id);}
  cmd(id, action, target) {
    const r = command(this.s, id, action, target);
    this.snap(`${id}.${action}${typeof target === 'string' ? ':' + target : ''}`, {ok: r.ok, message: r.message});
    return r;
  }
  manage(action, amount) {
    const r = workshopCommand(this.s, action, amount);
    this.snap(`workshop.${action}`, {ok: r.ok, message: r.message});
    return r;
  }
  // Advance by fixed steps, taking a periodic snapshot at each multiple of EVERY.
  advance(seconds, stop = () => false) {
    const end = this.s.time + seconds;
    while (this.s.time < end - 1e-9 && !stop()) {
      tick(this.s, STEP);
      if (this.s.time >= this.nextSnap) {this.snap('t'); this.nextSnap += EVERY;}
    }
  }
  until(cond, reason, max = 400) {
    this.advance(max, cond);
    if (!cond()) throw new Error('script stalled: ' + reason);
  }
  at(id, place) {return () => this.person(id).at === place;}
}

const stallPaper = s => held(s, spots.stallPaper);
const taskOf = (r, id) => personView(r.s, id).task;
function stall(r, n) {return stallPaper(r.s) >= n;}

const scripts = {
  // 1. manual lap: purchase, production, carriage, sale, labour, cancel, day-2 contract
  manual() {
    const r = new Run(fresh()); r.snap('start');
    r.cmd('master', 'move', 'market');
    r.until(r.at('master', 'market'), 'master at market');
    r.cmd('master', 'buy', {item: 'bark'});
    r.cmd('master', 'putDown', {item: 'bark'});
    r.cmd('porter', 'haulBark');
    r.cmd('apprentice', 'produce');
    r.advance(4);
    r.cmd('apprentice', 'cancel');          // cancel mid-craft
    r.cmd('apprentice', 'produceMax');
    r.until(() => r.s.counters.crafted >= 4, 'first batch');
    r.until(() => taskOf(r, 'porter') === 'idle', 'bark delivered');
    r.cmd('porter', 'haul');
    r.until(() => stall(r, 4), 'paper at stall');
    r.cmd('master', 'pickUp', {holder: 'stall', item: 'paper'});
    r.cmd('master', 'sell', {item: 'paper'});
    r.cmd('master', 'labor');
    r.until(() => taskOf(r, 'master') === 'idle', 'labor done');
    r.until(() => r.s.counters.crafted >= 12, 'more crafting');
    r.until(() => taskOf(r, 'porter') === 'idle', 'porter back', 200);
    r.cmd('porter', 'haul');
    r.until(() => taskOf(r, 'porter') === 'idle', 'porter back again', 200);
    r.cmd('porter', 'haul');
    r.until(() => taskOf(r, 'porter') === 'idle', 'third trip', 200);
    r.advance(20);
    r.until(() => r.s.time >= 270, 'day two', 400);   // day 2 begins at 255s
    r.cmd('master', 'pickUp', {holder: 'stall', item: 'paper'});
    r.cmd('master', 'contract');
    r.cmd('master', 'pickUp', {holder: 'stall', item: 'paper'});   // 짐 1칸(6장)이라 남은 매대 한지는 따로 집는다
    r.cmd('master', 'sell', {item: 'paper'});
    r.advance(30);
    return r.snaps;
  },
  // 2. delegated workshop for two days
  mandate() {
    const r = new Run(fresh()); r.snap('start');
    r.cmd('master', 'move', 'yangju');
    r.until(r.at('master', 'yangju'), 'master left');
    r.manage('fund', 10);
    r.manage('start');
    r.advance(260);
    r.manage('fund', 5);
    r.advance(260);
    r.manage('stop');
    r.advance(30);
    return r.snaps;
  },
  // 3. opportunity, purchase branch: master takes the lot at Yangju
  'opportunity-plot'() {
    const r = new Run(fresh()); r.snap('start');
    r.cmd('master', 'startOpportunity');
    r.cmd('master', 'move', 'plot');
    r.until(r.at('master', 'plot'), 'master at plot');
    r.cmd('master', 'claimPlot');
    r.advance(100);
    r.cmd('master', 'claimPlot');
    r.advance(300);          // rent days and rival's return
    return r.snaps;
  },
  // 4. opportunity, meeting branch: rival takes the lot
  'opportunity-meeting'() {
    const r = new Run(fresh()); r.snap('start');
    r.cmd('master', 'startOpportunity');
    r.cmd('master', 'move', 'market');
    r.until(r.at('master', 'market'), 'master at market');
    r.cmd('master', 'meetClient');
    r.advance(90);
    r.cmd('master', 'meetClient');
    r.cmd('porter', 'haul');
    r.cmd('apprentice', 'produce');
    r.advance(60);
    r.cmd('porter', 'haul');
    r.advance(60);
    r.cmd('master', 'pickUp', {holder: 'stall', item: 'paper'});
    r.cmd('master', 'sell', {item: 'paper'});
    r.advance(120);
    return r.snaps;
  },
  // 5. save mid-activity, load, continue; the loaded game must keep running
  'save-load'() {
    let r = new Run(fresh()); r.snap('start');
    r.cmd('master', 'move', 'market');
    r.cmd('apprentice', 'produceMax');
    r.cmd('porter', 'haul');
    r.until(r.at('master', 'market'), 'master at market');
    r.cmd('master', 'buy', {item: 'bark'});
    r.cmd('master', 'putDown', {item: 'bark'});
    r.advance(7.25);
    const text = JSON.stringify(r.s);
    r.snap('saved');
    const loaded = loadGame(text);
    if (!loaded) throw new Error('save did not load');
    const next = new Run(loaded);
    next.nextSnap = r.nextSnap;
    next.snap('loaded');
    next.until(() => personView(next.s, 'porter').task === 'idle', 'bark delivered');
    next.cmd('porter', 'haul');
    next.until(() => stallPaper(next.s) > 0, 'paper at stall');
    next.cmd('master', 'pickUp', {holder: 'stall', item: 'paper'});
    next.cmd('master', 'sell', {item: 'paper'});
    next.advance(100);
    next.cmd('master', 'labor');
    next.advance(60);
    return [...r.snaps, ...next.snaps];
  }
};

export const scriptNames = Object.keys(scripts);
export function runScript(name) {return scripts[name]();}
export function render(name) {return JSON.stringify({script: name, snapshots: runScript(name)}, null, 1) + '\n';}
