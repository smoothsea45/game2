// 건물 판매 칸·손님 직판(4.6-5) 수치. 이름·수치는 이 게임을 위해 새로 정한 것이다.
// cap: 판매 칸 한도 = cap × 건물 규모(물품 합계). visits: 고을 인구 100명당 건물 하나에 하루 손님 수.
// refill: 위임 장인이 판매 칸 합계 <= floor(한도 × refill)이면 채운다. seconds: 채우기 작업 초. miss: 헛걸음 한 번에 깎이는 이웃 호감.
export const counter = {cap: 6, visits: 1.5, refill: 0.5, seconds: 3, miss: 1};
// 좌판(E-6, 판매 칸만 있는 자리)의 판매 칸 한도 = stallCap × 규모. 좌판은 판매 칸이 곧 가게 전부라 일반 건물(cap 6)보다 크다.
export const stallCap = 24;
