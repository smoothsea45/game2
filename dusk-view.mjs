// 납품 연출·해 질 녘 정산(C-4): 화면용 순수 계산. 저장하지 않고 엔진 규칙은 건드리지 않는다.
// createDayBook().observe(game)를 HUD 갱신마다 부르면
//   sale  = 플레이어가 방금 판 것(counters.sold 증가 → 엽전), regular = 같은 손님 무리에 연속 판매(단골 하트)
//   dusk  = 하루(clock day)가 넘어갔을 때 그날 정산 카드
import {coinWords} from './engine/money.mjs';
import {clock, marketView, cardsAhead, renownView} from './simulation.mjs';
import {items} from './data/items.mjs';
import {cardRules} from './data/cards.mjs';

export const REGULAR_WINDOW = 45;   // 게임초: 앞 판매에서 이 안에 또 팔면 같은 손님 무리(단골)
export const RUMOR_ITEM = 'paper';

const bidOf = (game, item) => marketView(game, 'market')?.rows.find(r => r.item === item)?.bid ?? null;

export function dayStats(game) {
  return {day: clock(game).day, time: game.time, purse: game.families.player.purse,
    sold: game.counters.sold, crafted: game.counters.crafted, bid: bidOf(game, RUMOR_ITEM),
    fame: game.renown ? game.families.player.fame : null, star: renownView(game)?.star ?? null};
}

// 내일 소문 한 줄: 하루 동안 한지 값이 어디로 움직였나(C-5 "내일 장날" 전 대용).
const AHEAD = {
  fair: {dir: 'fair', text: '소문: 내일 장날이다. 손님이 몰린다.'},
  rain: {dir: 'rain', text: '소문: 내일 비가 온단다. 손님이 줄 듯.'},
  blight: {dir: 'blight', text: '소문: 닥 흉작이 든단다. 닥을 미리 사 둘 만하다.'}
};
export function rumorLine(startBid, endBid, item = RUMOR_ITEM, ahead = []) {
  for (const key of cardRules.ahead) if (ahead.includes(key) && AHEAD[key]) return {...AHEAD[key]};   // 내일 예정 카드 우선
  const name = items[item].name;
  if (startBid === null || endBid === null || startBid === endBid) return {dir: 'even', text: '소문: ' + name + ' 값이 잠잠하다. 내일도 비슷할 듯.'};
  return endBid > startBid
    ? {dir: 'up', text: '소문: ' + name + ' 값이 오르는 중이다. 내일 더 받을지도.'}
    : {dir: 'down', text: '소문: ' + name + '가 넘쳐 값이 내려가는 중이다. 쌓아 두고 기다려 볼 만하다.'};
}

// 정산 카드. start/end = dayStats, income = 그날 판매로 번 돈.
export function duskCard(start, end, income, ahead = cardsAhead(end.day)) {
  const sold = Math.max(0, end.sold - start.sold), crafted = Math.max(0, end.crafted - start.crafted);
  const rumor = rumorLine(start.bid, end.bid, RUMOR_ITEM, ahead);
  const rows = [
    {key: 'income', icon: 'coin', label: '오늘 번 돈', value: coinWords(income)},
    {key: 'sold', icon: 'sell', label: '판 장수', value: sold + '장'},
    {key: 'crafted', icon: 'sheet', label: '만든 장수', value: crafted + '장'},
  ];
  if (end.star != null && end.fame != null) {
    const d = end.fame - (start.fame ?? end.fame);
    rows.push({key: 'fame', icon: 'star', label: '평판', value: '★' + end.star + ' · 오늘 ' + (d < 0 ? '−' : '+') + Math.abs(d)});
  }
  return {
    day: start.day, title: start.day + '일째 해 질 녘',
    rows,
    purse: end.purse, net: end.purse - start.purse, rumor, button: '다음 날',
  };
}

export function createDayBook() {
  let owner = null, start = null, last = null, income = 0, lastSaleAt = -Infinity, streak = 0;
  function reset(game) {
    owner = game; start = last = dayStats(game); income = 0; lastSaleAt = -Infinity; streak = 0;
  }
  function observe(game) {
    if (owner !== game || game.time < last.time) { reset(game); return {sale: null, dusk: null}; }
    const now = dayStats(game);
    let sale = null, dusk = null;
    if (now.sold > last.sold) {
      const gain = Math.max(0, now.purse - last.purse), regular = now.time - lastSaleAt <= REGULAR_WINDOW;
      streak = regular ? streak + 1 : 1;
      lastSaleAt = now.time; income += gain;
      sale = {qty: now.sold - last.sold, gain, regular, streak};
    }
    if (now.day > start.day) {
      dusk = duskCard(start, now, income);
      start = now; income = 0;
    }
    last = now;
    return {sale, dusk};
  }
  return {observe, get income() { return income; }, get start() { return start; }};
}
