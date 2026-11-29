// node bench/sim.mjs [시나리오=stress] [게임 일수=1]
// 배속 4, 60fps 화면 한 프레임(1/60초 × 4)씩 tick을 돌려 게임 1일의 실행 시간과 tick당 시간을 잰다.
import {fresh, tick, clock} from '../simulation.mjs';
import {scenario as stress, delegateAll} from '../data/scenario-stress.mjs';
import {scenario as hanji} from '../data/scenario-hanji.mjs';

const scn = process.argv[2] === 'hanji' ? hanji : stress;
const days = Number(process.argv[3] ?? 1);
const s = delegateAll(fresh(scn));
const dt = 4 / 60;
const times = [];
const start = performance.now();
let frames = 0;
while (clock(s).day <= days) {
  const t = performance.now();
  tick(s, dt);
  times.push(performance.now() - t);
  frames++;
}
const total = performance.now() - start;
times.sort((a, b) => a - b);
const q = p => times[Math.min(times.length - 1, Math.floor(times.length * p))].toFixed(3);
console.log(JSON.stringify({scenario: scn.id, people: s.people.length, days, frames, totalMs: Math.round(total),
  tickMs: {median: q(.5), p95: q(.95), max: q(.999)}, sold: s.counters.sold, crafted: s.counters.crafted}));
