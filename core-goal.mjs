// 핵심 모드 "지금 할 일"(첫 목표 안내): 큰 목표는 평판 별 5, 관아 주문은 별을 빨리 올리는 덤.
// 지금 상태(장부·일꾼 바쁨)를 읽어 한지 한 바퀴(닥 사기 → 받아 오기 → 뜨기 → 나르기 → 집어 팔기) 중 다음 한 걸음을 고른다. 상태는 바꾸지 않는다.
// 반환 {goal, text, act, place, who}: act는 칩을 눌렀을 때 화면이 할 일(enter 건물 들어가기 · select 인물 고르기 · market 시장 시트 · move 시전으로 보내기).
import {headOf, held, personView, spots, cardOrder} from './simulation.mjs';
import {carried} from './engine/steps.mjs';

const GOAL_STAR = 5;
const job = (s, as) => s.people.find(p => p.family === 'player' && p.job?.place === 'workshop' && p.job.as === as);
const busy = (s, p) => Boolean(p) && (personView(s, p).mode !== 'idle' || p.plans.length > 0);

export function nextStep(s) {
  const star = s.renown?.star ?? 0;
  const goal = star >= GOAL_STAR ? '첫 목표 달성 ★' + GOAL_STAR + ' · 계속 팔아 가문을 키우세요'
    : '목표: 평판 ★' + GOAL_STAR + ' — 한지를 팔면 별이 오릅니다 (관아 주문은 덤)';
  const head = headOf(s, 'player'), crafter = job(s, 'crafter'), hauler = job(s, 'hauler');
  const atMarket = head?.at === 'market', headPaper = head ? carried(s, head).paper ?? 0 : 0;
  const stall = held(s, spots.stallPaper), shelfPaper = held(s, spots.shopPaper), shelfBark = held(s, spots.shopBark), pickup = held(s, spots.pickupBark);
  const order = cardOrder(s);
  const step = (text, act, place, who = head?.id ?? null) => ({goal, text, act, place, who});
  if (!head) return step('가주가 없습니다', null, null, null);
  if (order && headPaper + stall >= order.qty)
    return atMarket ? step('관아 주문 납품: 가주를 눌러 행동 바 "관아 주문 납품"', 'select', 'market')
      : step('관아 주문 한지 ' + order.qty + '장이 모였습니다 → 가주를 시전으로', 'move', 'market');
  if (headPaper > 0)
    return atMarket ? step('가주가 한지 ' + headPaper + '장을 들었습니다 → 시장에서 "팔기"', 'market', 'market')
      : step('가주가 든 한지를 팔러 → 시전으로', 'move', 'market');
  if (stall > 0)
    return atMarket ? step('시전 매대에 한지 ' + stall + '장 → 가주를 눌러 "한지 집기" 뒤 시장에서 "팔기"', 'select', 'market')
      : step('시전 매대에 한지 ' + stall + '장 → 가주를 시전으로 보내 팔기', 'move', 'market');
  if (shelfPaper > 0 && hauler && !busy(s, hauler)) return step('공방 선반에 한지 ' + shelfPaper + '장 → 공방에서 "시전에 나르기"', 'enter', 'workshop', hauler.id);
  if (shelfBark > 0 && crafter && !busy(s, crafter)) return step('공방에 닥 ' + shelfBark + '묶음 → 공방에서 "한지 뜨기"', 'enter', 'workshop', crafter.id);
  if (pickup > 0 && hauler && !busy(s, hauler)) return step('시전에 산 닥 ' + pickup + '묶음 → 공방에서 짐꾼 "닥 받아 오기"', 'enter', 'workshop', hauler.id);
  if (shelfBark <= 0 && pickup <= 0 && !busy(s, head))
    return atMarket ? step('닥이 없습니다 → 시장에서 "닥 사기"', 'market', 'market') : step('닥이 없습니다 → 가주를 시전으로 보내 닥 사기', 'move', 'market');
  return step('일꾼들이 일하는 중 · 끝나면 다음 일이 여기 뜹니다', 'enter', 'workshop', null);
}
