// 이웃: 고을마다 4명. data/walkers.mjs의 길과 순서가 짝이다(walkers[town][walker]). 나이·죽음 없음(4단계).
// taste: 'talk' | 'gift'. 선물 취향이 gift인 이웃은 선물 호감이 두 배. 이름은 이 게임을 위해 새로 지었다.
export const neighbors = [
  {id: 'nb-0', name: '억쇠', town: 'hanseong', walker: 0, taste: 'gift'},
  {id: 'nb-1', name: '간난이', town: 'hanseong', walker: 1, taste: 'talk'},
  {id: 'nb-2', name: '막돌', town: 'hanseong', walker: 2, taste: 'talk'},
  {id: 'nb-3', name: '갑순', town: 'hanseong', walker: 3, taste: 'gift'},
  {id: 'nb-4', name: '칠복', town: 'yangju', walker: 0, taste: 'talk'},
  {id: 'nb-5', name: '순덕', town: 'yangju', walker: 1, taste: 'gift'},
  {id: 'nb-6', name: '돌쇠', town: 'yangju', walker: 2, taste: 'gift'},
  {id: 'nb-7', name: '달래', town: 'yangju', walker: 3, taste: 'talk'}
];
