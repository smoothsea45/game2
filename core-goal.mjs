// 핵심 모드 "지금 할 일"(첫 목표 안내): 큰 목표는 평판 별 5, 관아 주문은 별을 빨리 올리는 덤.
// 지금 상태(장부·일꾼 바쁨)를 읽어 공방 한 바퀴(재료 사기 → 받아 오기 → 만들기 → 나르기 → 집어 팔기) 중 다음 한 걸음을 고른다(생산품·재료는 공방의 지금 생산법에서, E-6). 좌판(상인)은 되팔기 안내. 상태는 바꾸지 않는다.
// 반환 {goal, text, act, place, who}: act는 칩을 눌렀을 때 화면이 할 일(enter 건물 들어가기 · look 그 장소로 시점 옮기기 · select 인물 고르기 · market 시장 시트 · move 시전으로 보내기).
import {headOf, held, personView, cardOrder, places, builtLots, cheapestBuild, mainShop} from './simulation.mjs';
import {coinWords} from './engine/money.mjs';
import {carried, josa} from './engine/steps.mjs';
import {crewView, inCrew} from './engine/crew.mjs';
import {operationOf} from './engine/buildings.mjs';
import {counterTotal} from './engine/counter.mjs';
import {recipes} from './data/recipes.mjs';
import {items} from './data/items.mjs';

const GOAL_STAR = 5;
const job = (s, as, w) => s.people.find(p => p.family === 'player' && p.job?.place === w && p.job.as === as);
const busy = (s, p) => Boolean(p) && (personView(s, p).mode !== 'idle' || p.plans.length > 0);
const at = (item, role, place) => ({owner: 'player', place, role, item});
const qty = (item, n) => n + (items[item]?.unit ?? '');
const obj = (item, n) => qty(item, n) + josa(items[item]?.unit ?? '', '을/를');

// 공방이 지금 만드는 것: 사 오는 재료(buy.item)와 파는 생산품(sell.item). 좌판(상인 출신)은 생산이 없어 null.
export {mainShop};
// 두 번째 사업(상인은 첫 공방) 안내: 아직 빈터에 지은 건물이 없고 가장 싼 짓기 값이 지갑에 닿으면. 아니면 null.
export function buildHint(s) {
  if (builtLots(s).length) return null;
  const c = cheapestBuild(s);
  if (!c || (s.families.player?.purse ?? 0) < c.total) return null;
  const what = operationOf(s, 'workshop') ? '두 번째 사업' : '첫 공방';
  return {text: '돈이 ' + coinWords(c.total) + ' 넘게 모였습니다 → ' + places[c.place].name + josa(places[c.place].name, '을/를') + ' 눌러 ' + what + ' 짓기', act: 'build', place: c.place};
}
export function nextStep(s) {
  const w = mainShop(s);
  if (!w) return traderStep(s);
  const op = operationOf(s, w), shopName = places[w].name;
  const buyItem = op.buy.item, sellItem = op.sell.item, buyName = items[buyItem].name, sellName = items[sellItem].name;
  const star = s.renown?.star ?? 0;
  const goal = star >= GOAL_STAR ? '첫 목표 달성 ★' + GOAL_STAR + ' · 계속 팔아 가문을 키우세요'
    : '목표: 평판 ★' + GOAL_STAR + ' — ' + sellName + josa(sellName, '을/를') + ' 팔면 별이 오릅니다 (관아 주문은 덤)';
  const head = headOf(s, 'player'), crafter = job(s, 'crafter', w), hauler = job(s, 'hauler', w);
  const atMarket = head?.at === 'market', headMade = head ? carried(s, head)[sellItem] ?? 0 : 0;
  const stall = held(s, at(sellItem, 'stall', 'market')), shelfMade = held(s, at(sellItem, 'shelf', w)), shelfBuy = held(s, at(buyItem, 'shelf', w)), pickup = held(s, at(buyItem, 'pickup', 'market'));
  const order = cardOrder(s), orderItem = order ? order.item ?? 'paper' : null;
  const orderHeld = order ? (head ? carried(s, head)[orderItem] ?? 0 : 0) + held(s, at(orderItem, 'stall', 'market')) : 0;
  const step = (text, act, place, who = head?.id ?? null) => ({goal, text, act, place, who});
  if (!head) return step('가주가 없습니다', null, null, null);
  if (order && orderHeld >= order.qty)
    return atMarket ? step('관아 주문 납품: 가주를 눌러 행동 바 "관아 주문 납품"', 'select', 'market')
      : step('관아 주문 ' + items[orderItem].name + ' ' + qty(orderItem, order.qty) + josa(items[orderItem].unit, '이/가') + ' 모였습니다 → 가주를 시전으로', 'move', 'market');
  if (headMade > 0)
    return atMarket ? step('가주가 ' + sellName + ' ' + qty(sellItem, headMade) + josa(items[sellItem].unit, '을/를') + ' 들었습니다 → 시장에서 "팔기"', 'market', 'market')
      : step('가주가 든 ' + sellName + josa(sellName, '을/를') + ' 팔러 → 시전으로', 'move', 'market');
  // 가주가 시전에서 산 재료는 가주 짐에 든다 → 공방에 가져가 선반에 내려놓아야 쓸 수 있다.
  const headBuy = carried(s, head)[buyItem] ?? 0;
  if (headBuy > 0)
    return head.at === w ? step('가주가 ' + buyName + ' ' + qty(buyItem, headBuy) + josa(items[buyItem].unit, '을/를') + ' 들었습니다 → 가주를 눌러 "' + buyName + ' 내려놓기"', 'select', w)
      : step('가주가 산 ' + buyName + ' ' + qty(buyItem, headBuy) + ' → ' + shopName + josa(shopName, '으로/로') + ' 가져가기', 'move', w);
  if (stall > 0)
    return atMarket ? step('시전 매대에 ' + sellName + ' ' + qty(sellItem, stall) + ' → 가주를 눌러 "' + sellName + ' 집기" 뒤 시장에서 "팔기"', 'select', 'market')
      : step('시전 매대에 ' + sellName + ' ' + qty(sellItem, stall) + ' → 가주를 시전으로 보내 팔기', 'move', 'market');
  if (shelfMade > 0 && hauler && !busy(s, hauler)) return step('공방 선반에 ' + sellName + ' ' + qty(sellItem, shelfMade) + ' → 공방에서 짐꾼 \'' + sellName + ' 팔러 가기\'', 'enter', w, hauler.id);
  // 공방 공동 작업: 아무도 일에 없고 재료가 있으면 사람을 넣으라고 한다(한 번 넣으면 재료가 떨어질 때까지 이어서 한다).
  const crew = crewView(s, w), recipeName = recipes[op.recipe].name;
  if (shelfBuy + (crew.held ? 1 : 0) > 0 && crew.members.length === 0 && !(crafter && inCrew(s, crafter)))
    return step('공방에 ' + buyName + ' ' + qty(buyItem, shelfBuy) + ' → 공방에서 일꾼을 "' + recipeName + '에 넣기"', 'enter', w, crafter && !busy(s, crafter) ? crafter.id : head.id);
  if (pickup > 0 && hauler && !busy(s, hauler)) return step('시전에 산 ' + buyName + ' ' + qty(buyItem, pickup) + ' → 공방에서 짐꾼 "' + buyName + ' 받아 오기"', 'enter', w, hauler.id);
  // 재료가 없으면 짐꾼이 사 온다(E-9b). 짐꾼이 일하는 중이면 기다리고, 짐꾼이 없을 때만 가주가 직접 시전에 간다.
  if (shelfBuy <= 0 && pickup <= 0 && hauler && !busy(s, hauler))
    return step(buyName + josa(buyName, '이/가') + ' 없습니다 → 공방에서 짐꾼 \'' + buyName + ' 사 오기\'', 'enter', w, hauler.id);
  if (shelfBuy <= 0 && pickup <= 0 && !busy(s, head) && !hauler)
    return atMarket ? step(buyName + josa(buyName, '이/가') + ' 없습니다 → 시장에서 "' + buyName + ' 사기"', 'market', 'market') : step(buyName + josa(buyName, '이/가') + ' 없습니다 → 가주를 시전으로 보내 ' + buyName + ' 사기', 'move', 'market');
  const hint = buildHint(s);
  if (hint) return step(hint.text, hint.act, hint.place);
  return step('일꾼들이 일하는 중 · 끝나면 다음 일이 여기 뜹니다', 'enter', w, null);
}

// 상인 출신(좌판): 생산이 없다. 싸게 사서 좌판 판매 칸에 내려놓고 손님이 사 가게 한다.
function traderStep(s) {
  const star = s.renown?.star ?? 0;
  const goal = star >= GOAL_STAR ? '첫 목표 달성 ★' + GOAL_STAR + ' · 계속 팔아 가문을 키우세요'
    : '목표: 평판 ★' + GOAL_STAR + ' — 싸게 사서 좌판에서 되팔면 별이 오릅니다';
  const head = headOf(s, 'player'), step = (text, act, place, who = head?.id ?? null) => ({goal, text, act, place, who});
  if (!head) return step('가주가 없습니다', null, null, null);
  const load = Object.entries(carried(s, head)).filter(([item]) => items[item]);
  const onCounter = counterTotal(s, 'workshop'), atStall = head.at === 'workshop', atMarket = head.at === 'market';
  if (load.length) {
    const [item, n] = load[0];
    return atStall ? step('가주가 ' + items[item].name + ' ' + qty(item, n) + josa(items[item].unit, '을/를') + ' 들었습니다 → 가주를 눌러 "내려놓기" (판매 칸에 오릅니다)', 'select', 'workshop')
      : step('가주가 산 ' + items[item].name + ' ' + qty(item, n) + ' → 좌판으로 가져가 내려놓기', 'move', 'workshop');
  }
  if (onCounter <= 0 && !busy(s, head))
    return atMarket ? step('좌판 판매 칸이 비었습니다 → 시장에서 재고 많아 값 싼 물건 사기', 'market', 'market') : step('좌판 판매 칸이 비었습니다 → 가주를 시전으로 보내 시장에서 재고 많아 값 싼 물건 사기', 'move', 'market');
  const hint = buildHint(s);
  if (hint) return step(hint.text, hint.act, hint.place);
  return step('손님이 좌판에서 사 가는 중 · 팔린 만큼 다시 채우세요', 'look', 'workshop', null);   // 좌판은 내부가 없다: 칩은 좌판 앞으로 시점을 옮겨 손님을 보여 준다
}
