// 이벤트 카드(C-5)의 화면용 순수 문구. DOM 없음. 모든 버튼은 "동사 → 결과" 한 쌍이다.
import {cards, rawUnit} from './data/cards.mjs';
import {items} from './data/items.mjs';
import {cardOrder} from './simulation.mjs';
import {fillText, josa} from './engine/steps.mjs';
import {coinText, coinWords as won} from './engine/money.mjs';

const name = key => (key && items[key] ? items[key].name : '물건');
const spec = {
  order: v => ({
    title: '관아 주문', icon: 'scrollSeal',
    body: '관아에서 ' + name(v.item) + ' ' + v.qty + (items[v.item]?.unit ?? '') + josa(items[v.item]?.unit ?? '', '을/를') + ' 해 질 녘까지 찾는다.',
    a: {verb: '받기', result: '확정 ' + won(v.pay) + ' · 못 대면 평판 −' + cards.order.fame.broken},
    b: {verb: '거절', result: '아무 일 없음'}
  }),
  fair: v => ({
    title: '장날', icon: 'stall',
    body: '오늘은 장날이다. 시전에 손님이 두 배로 몰린다.',
    a: {verb: '좋은 자리 잡기', result: '자리세 ' + won(cards.fair.cost.a) + ' · ' + name(v.item) + ' 값 +' + won(cards.fair.fx.a.base)},
    b: {verb: '평소대로', result: '자리세 없음 · 손님만 두 배'}
  }),
  rain: v => ({
    title: '비', icon: 'rain',
    body: '비가 쏟아진다. 그냥 두면 시전 손님이 절반으로 준다.',
    a: {verb: '차양 치기', result: '차양값 ' + won(cards.rain.cost.a) + ' · 손님 그대로'},
    b: {verb: '그냥 두기', result: '손님 절반'}
  }),
  dump: v => ({
    title: '경쟁자 덤핑', icon: 'haul',
    body: '경쟁 지물전이 ' + name('paper') + ' ' + v.qty + '장을 한꺼번에 시전에 풀려 한다.',
    a: {verb: '말리기', result: won(cards.dump.cost.a) + ' · 오늘은 풀지 않는다'},
    b: {verb: '그냥 두기', result: name('paper') + ' 값 ' + (v.choices.b.bidNow === undefined ? '?' : won(v.choices.b.bidNow)) + ' → ' + (v.choices.b.bidAfter === undefined ? '?' : won(v.choices.b.bidAfter))}
  }),
  blight: v => ({
    title: name(v.raw) + ' 흉작', icon: v.raw === 'rice' ? 'riceSack' : 'bark',
    body: name(v.raw) + ' 농사가 흉작이다. 오늘과 내일 ' + name(v.raw) + ' 값이 오르고 들어오는 ' + name(v.raw) + josa(name(v.raw), '이/가') + ' 반으로 준다.',
    a: {verb: '미리 사 두기', result: name(v.raw) + ' ' + v.choices.a.qty + rawUnit(v.raw) + ' ' + won(v.choices.a.total) + ', 공방으로'},
    b: {verb: '버티기', result: name(v.raw) + ' 값 +' + won(cards.blight.fx.b.base) + ' · 입고 절반'}
  }),
  push: v => ({
    title: '일꾼 지침', icon: 'strength',
    body: fillText('{name|이/가} 지쳐 보인다. 어떻게 할까?', {name: v.name || '일꾼'}),
    a: {verb: '쉬게 하기', result: Math.round(cards.push.rest / 60) + '시간 멈춤 · 체력 +' + cards.push.heal},
    b: {verb: '밀어붙이기', result: '해 질 녘까지 1.5배 빠름 · 체력 −' + cards.push.strain}
  })
};

export function cardText(view) {
  if (!view || !spec[view.key]) return null;
  const t = spec[view.key](view);
  for (const c of ['a', 'b']) {
    const bar = view.choices[c].bar;
    t[c].enabled = bar === null;
    t[c].why = bar === null ? '' : coinText(bar);
  }
  const auto = cards[view.key].auto;
  t.key = view.key;
  t.item = {order: view.item, fair: view.item, dump: 'paper', blight: view.raw}[view.key] ?? null;   // 도트 그림용 물품
  t.timer = {left: Math.ceil(view.left), text: Math.ceil(view.left) + '초 안에 고르지 않으면 "' + t[auto].verb + '"'};
  return t;
}

// 받은 주문이 있으면 HUD 칩 문구, 없으면 null
export function orderChip(game) {
  const o = cardOrder(game);
  if (!o) return null;
  const item = o.item ?? 'paper';
  return {text: '관아 주문 ' + name(item) + ' ' + o.qty + (items[item]?.unit ?? '') + ' · 자정까지', left: Math.max(0, o.until - game.time)};
}
