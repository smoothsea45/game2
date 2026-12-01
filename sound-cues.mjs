// 소리 신호: 엔진 상태를 읽기만 하는 순수 함수(DOM·Audio 없음). 소리 합성은 sound.js.
import {clock} from './engine/steps.mjs';
import {places} from './world.mjs';

export const clickCue = 'moktak';
export const CUE_NAMES = ['gong', 'drum', 'flute', 'eventBell', 'paru', 'ingyeong', 'coins', 'dung', clickCue];
const priority = ['gong', 'drum', 'flute', 'eventBell', 'paru', 'ingyeong', 'coins', 'dung'];
const maxCues = 4, maxLines = 10;
const marketTypes = ['market', 'countryMarket'];

// 키워드는 data/law.mjs words·engine/kin.mjs 혼례 note의 문구에서 따왔고, 문구와의 일치는 tests/stage7-sound.test.mjs가 확인한다.
const gongWords = ['판결을 받았다', '무고로', '기각되었다'];
const drumWords = ['때려 ', '때리려다', '빼앗았다', '빼앗으려다'];
const fluteWords = ['혼례를 올렸다'];
const hit = (text, list) => list.some(w => text.includes(w));

export function murmurLevel(focus, game) {
  if (!focus) return 0;
  let d = Infinity;
  for (const p of Object.values(places)) {
    if (!marketTypes.includes(p.initialType)) continue;
    const at = p.model ?? p.footprint;
    if (at) d = Math.min(d, Math.hypot(at.x - focus.x, at.z - focus.z));
  }
  if (!Number.isFinite(d)) return 0;
  let level = d <= 8 ? 1 : d >= 60 ? 0 : (60 - d) / 52;
  const hour = clock(game).hour;
  if (hour < 6 || hour >= 20) level *= 0.2;
  return level;
}

export function soundSnapshot(game, focus) {
  const top = game.log[0];
  const active = game.incidents.active;
  return {
    time: game.time, hour: clock(game).hour,
    logTop: top ? top.time + '|' + top.text : null, logLen: game.log.length,
    purse: game.families.player.purse, crafted: game.counters.crafted,
    incidents: active.map(a => a.key + '@' + a.town + '@' + a.from),
    rain: active.some(a => a.key === 'monsoon'),
    murmur: murmurLevel(focus, game),
  };
}

// prev.logTop 뒤에 새로 붙은 줄(앞쪽, 새것 먼저)
export function newLogLines(prev, next, game) {
  if (!prev) return [];
  const out = [];
  for (const l of game.log) {
    if (out.length >= maxLines) break;
    if (l.time + '|' + l.text === prev.logTop) break;
    out.push(l);
  }
  return out;
}

const minuteOf = t => 7 * 60 + Math.floor(t * 4);
// 두 시각 사이에 경계 시(hour)를 지났는가. 큰 점프도 한 번만 센다.
const crossed = (prev, next, hour) => {
  const a = minuteOf(prev.time), b = minuteOf(next.time);
  if (b <= a) return false;
  const edge = hour * 60;
  return Math.floor((b - edge) / 1440) > Math.floor((a - edge) / 1440);
};

export function soundCues(prev, next, lines = []) {
  if (!prev || !next) return [];
  const got = new Set();
  if (crossed(prev, next, 6)) got.add('paru');
  if (crossed(prev, next, 18)) got.add('ingyeong');
  if (next.purse > prev.purse) got.add('coins');
  if (next.crafted > prev.crafted) got.add('dung');
  if (next.incidents.some(k => !prev.incidents.includes(k))) got.add('eventBell');
  for (const l of lines) {
    const t = l.text ?? '';
    if (hit(t, gongWords)) got.add('gong');
    if (hit(t, drumWords)) got.add('drum');
    if (hit(t, fluteWords)) got.add('flute');
  }
  return priority.filter(n => got.has(n)).slice(0, maxCues);
}
