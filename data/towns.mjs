// 고을: 인구와 소속 시장. 시장의 하루 수요 = population × need / 100 (data/markets.mjs의 need).
export const towns = {
// court: 그 고을 사건의 고소·검험·재판·노역 장소와 판결 관원(7-2).
  hanseong: {name: '한성', population: 600, markets: ['market'], court: {place: 'gwana', judge: '한성부 판관'}},
  yangju: {name: '양주', population: 300, markets: ['yangju'], court: {place: 'yangjuGwana', judge: '양주 목사'}}
};
