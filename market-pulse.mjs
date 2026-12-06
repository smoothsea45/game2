// 살아 있는 시장(C-2): 화면용 순수 계산. 저장하지 않고 엔진 규칙은 건드리지 않는다.
// crowdSize = 시전 손님 수, createPulse = 하루 값 표본·아침 값·경쟁 덤핑 감지, sellLine = "지금 팔면 n말 · 아침보다 ↑" 한 줄.
import {marketView} from './simulation.mjs';
import {ruleOf, stockOf} from './engine/market.mjs';
import {dayLength} from './engine/time.mjs';

export const CROWD_CAP = 14;       // 시전 앞 손님 최대 수
export const SAMPLE = 15;          // 값 표본 간격(full 게임초). core는 하루가 4배라 60(= 1시간, 하루 24표본)
export const DAY_SECONDS = 360;    // full 하루(게임초). core는 engine/time.mjs dayLength = 1440
export const DUMP_MIN = 18;        // (E-1: 6 → 18, core 덤핑 카드 36장)         // 이만큼 시장 재고가 늘고 경쟁 가문 보유가 줄면 덤핑
export const DUMP_KEEP = 4;        // 보관하는 덤핑 사건 수
export const PILE_CAP = 48;        // 종이 더미 낱장 상한

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const dayOf = s => Math.floor(s.time / dayLength(s));
const sampleEvery = s => SAMPLE * dayLength(s) / DAY_SECONDS;

// 손님 수 0..CROWD_CAP: 물품마다 값이 최저~최고 사이 어디인지(share)의 평균. 재고가 쌓여 값이 떨어지면 줄고, 팔려 나가 값이 오르면 다시 모인다.
export function crowdSize(game, market = 'market') {
  const view = marketView(game, market);
  if (!view?.rows.length) return 0;
  let sum = 0;
  for (const row of view.rows) {
    const rule = ruleOf(game, market, row.item), span = rule.max - rule.min;
    sum += span > 0 ? clamp((row.bid - rule.min) / span, 0, 1) : 1;
  }
  return Math.round(sum / view.rows.length * CROWD_CAP);
}

// 시전 물품 한 줄. morningBid가 없으면(표본 없음) 아침과 같다고 본다.
// money: 돈 표기(core는 냥·푼, 기본은 말).
export function sellLine(row, morningBid = null, money = n => n + '말') {
  const now = row.bid, base = morningBid ?? now;
  const dir = now > base ? 'up' : now < base ? 'down' : 'even';
  const tail = dir === 'up' ? '아침보다 ↑' : dir === 'down' ? '아침보다 ↓' : '아침 그대로';
  return {now, dir, text: '지금 팔면 ' + money(now) + ' · ' + tail};
}

// 하루 값 곡선·아침 값·경쟁 덤핑을 모으는 추적기. sample을 HUD 갱신마다 불러도 된다(게임초 SAMPLE마다만 기록).
export function createPulse(market = 'market') {
  let owner = null, day = -1, lastAt = -Infinity, seq = 0;
  let curves = {}, prev = null, dumps = [];
  const rivalHeld = game => {
    const out = {};
    for (const e of game.ledger.entries({owner: 'rival'})) out[e.item] = (out[e.item] ?? 0) + e.quantity;
    return out;
  };
  function reset() { day = -1; lastAt = -Infinity; curves = {}; prev = null; }
  function sample(game) {
    if (owner !== game || game.time < lastAt) { owner = game; reset(); dumps = []; }
    const today = dayOf(game);
    if (today !== day) { curves = {}; day = today; lastAt = -Infinity; }
    if (game.time - lastAt < sampleEvery(game)) return false;
    lastAt = game.time;
    const rows = marketView(game, market)?.rows ?? [], held = rivalHeld(game), now = {};
    for (const row of rows) {
      (curves[row.item] ??= []).push(row.bid);
      now[row.item] = {stock: stockOf(game, market, row.item), bid: row.bid, rival: held[row.item] ?? 0};
    }
    if (prev) {
      for (const [item, cur] of Object.entries(now)) {
        const was = prev[item];
        if (!was) continue;
        const qty = cur.stock - was.stock;
        if (qty >= DUMP_MIN && cur.rival < was.rival) {
          dumps.push({id: ++seq, item, qty, base: was.stock, drop: Math.max(0, was.bid - cur.bid), at: game.time});
          if (dumps.length > DUMP_KEEP) dumps.shift();
        }
      }
    }
    prev = now;
    return true;
  }
  return {
    sample,
    morning: item => curves[item]?.[0] ?? null,
    curve: item => curves[item] ?? [],
    get dumps() { return dumps; },
    // 지금 남은 덤핑 더미: 물품별 낱장 수. 시장 재고가 덤핑 전 수준으로 돌아가면 0이라 더미가 사라진다.
    piles(game) {
      const out = {};
      for (const d of dumps) {
        const left = clamp(stockOf(game, market, d.item) - d.base, 0, d.qty);
        if (left > 0) out[d.item] = Math.max(out[d.item] ?? 0, Math.min(PILE_CAP, left));
      }
      return out;
    }
  };
}
