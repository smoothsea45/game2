// 신분 4칸(처음 값, 5-3에서 조정). fam.rank는 이 배열의 번호.
// buildings: 소유 건물 수 상한 · seats: 조작 가족 정원 · buy: 그 칸으로 오르는 납속 조건(곡식 말, 명성).
export const ranks = [
  {key: 'commoner', name: '양인', buildings: 2, seats: 4},
  {key: 'patent',   name: '첩지', buildings: 3, seats: 4, buy: {cost: 60}},
  {key: 'gentry',   name: '향품', buildings: 4, seats: 5, buy: {cost: 150}},
  {key: 'noble',    name: '사족', buildings: 6, seats: 6, buy: {cost: 300, fame: 8}}
];
// 명성 얻는 값: 서당(educate school) +1, 관직 임기를 채우면 +3.
export const fameGain = {school: 1, term: 3};
