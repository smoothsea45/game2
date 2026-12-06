// 게임 시각(E-1). 잎 모듈: 아무것도 가져오지 않는다.
// full: 1게임초 = 4분, 하루 360초(옛 값 그대로). core: 1게임초 = 1분(1× 1분 = 1시간), 하루 1440초.
// 두 모드 모두 time 0 = 1일째 07:00, 날은 자정에 바뀐다. dayStart(d) = d일째 07:00.
// core 하루 리듬(사용자 2026-12-06, docs/CORE2.md 10절): 새벽 05:00 수레 입고 · 06:00 일 시작 · 07:00 시전 열림 · 19:00 시전 닫힘·퇴근 · 자정 정산.
export const FULL_DAY = 360, CORE_DAY = 1440;
export const coreHours = {cart: 5, work: 6, open: 7, close: 19};
export const isCoreTime = s => s?.mode === 'core';
export const dayLength = s => (isCoreTime(s) ? CORE_DAY : FULL_DAY);
export const minutesPerSecond = s => (isCoreTime(s) ? 1 : 4);
const START = 7 * 60;   // time 0의 시각(분)

export function clockAt(time, core = false) {
  const minutes = START + Math.floor(time * (core ? 1 : 4));
  const day = Math.floor(minutes / 1440) + 1, hour = Math.floor(minutes / 60) % 24, minute = minutes % 60;
  return {day, hour, minute, text: String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0')};
}
// d일째 07:00의 게임초 · 그날 h시(0~23, 07시 전이면 그날 새벽)의 게임초
export const dayStart = (s, d) => dayLength(s) * (d - 1);
export const hourAt = (s, d, h) => dayStart(s, d) + (h - 7) * 60 / minutesPerSecond(s);
// 07:00부터 지난 게임초(0 ≤ x < 하루)
const offset = (s, t) => { const L = dayLength(s); return ((t % L) + L) % L; };

// ---- core 리듬 ---------------------------------------------------------------
const OPEN_SPAN = (coreHours.close - coreHours.open) * 60;   // 720초(07:00~19:00)
// 시전이 열려 있는가(core만 닫힌다).
export const marketOpen = s => !isCoreTime(s) || offset(s, s.time) < OPEN_SPAN;
// 일하는 시각인가(06:00~19:00). full은 늘 참.
export function workHours(s) {
  if (!isCoreTime(s)) return true;
  const h = clockAt(s.time, true).hour;
  return h >= coreHours.work && h < coreHours.close;
}
// 0 시각부터 t까지 시전이 열려 있던 게임초 합(수요·손님을 열린 시간에만 나눈다).
export const openSeconds = t => Math.floor(t / CORE_DAY) * OPEN_SPAN + Math.min(((t % CORE_DAY) + CORE_DAY) % CORE_DAY, OPEN_SPAN);
export const openPerDay = OPEN_SPAN;
// oldTime → newTime 사이에 새벽 수레 시각(05:00)을 지났는가(core 입고).
export function crossedHour(oldTime, newTime, hour) {
  const at = (hour - 7 + 24) % 24 * 60;   // 07:00부터 게임초(core)
  return Math.floor((newTime - at) / CORE_DAY) > Math.floor((oldTime - at) / CORE_DAY);
}

// ---- 철·오일장(core) -----------------------------------------------------------
// 하루 = 한 철: 1일째 봄 → 2일째 여름 → 3일째 가을 → 4일째 겨울 → 5일째 봄(4일 = 1년).
export const seasons = ['봄', '여름', '가을', '겨울'];
export const seasonIndex = day => (((day - 1) % 4) + 4) % 4;
export const seasonName = day => seasons[seasonIndex(day)];
// 오일장: 2일째부터 닷새마다(2, 7, 12, …).
export const FAIR_FIRST = 2, FAIR_EVERY = 5;
export const isFairDay = day => day >= FAIR_FIRST && (day - FAIR_FIRST) % FAIR_EVERY === 0;
export const daysToFair = day => (day <= FAIR_FIRST ? FAIR_FIRST - day : (FAIR_EVERY - ((day - FAIR_FIRST) % FAIR_EVERY)) % FAIR_EVERY);
