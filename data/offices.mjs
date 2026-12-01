// 관직 3자리(처음 값, 5-3에서 조정). 로직은 engine/offices.mjs(5-2).
// 낮 12:00 = (일−1)×360 + 75
export const offices = {
  haengsu:  {name: '시전 행수', short: '행수', town: 'hanseong', place: 'market', rank: 1, letters: 0,
             appointer: '시전 도중', power: 'ban', term: 720, immune: false},
  pyeongsi: {name: '평시서 관원', short: '평시서', town: 'hanseong', place: 'gwana', rank: 2, letters: 4,
             appointer: '한성 판윤', power: 'fixPrice', term: 720, immune: true},
  // 향청 좌수(7-2, 사용자 결정 4): 양주, 낙점은 양주 관아, 권한은 양주 장터에서.
  jwasu:    {name: '향청 좌수', short: '좌수', town: 'yangju', place: 'yangjuGwana', rank: 1, letters: 0,
             appointer: '양주 유향소', power: 'toll', term: 720, immune: false}
};
export const appoint = {
  first: {haengsu: 795, pyeongsi: 1155, jwasu: 1515},   // 3일째·4일째·5일째 12:00
  lead: 180,          // 빈자리가 난 뒤 이 초 이상 지난 첫 12:00이 다음 낙점
  sponsor: 20,        // 천거인: 그 고을 이웃 중 이 호감 이상
  speak: 10,          // 발언: 호감 ≥ 10 찬, ≤ −10 반. 점수 = trunc(발언자 호감 합 / 10)
  speakCap: 3,        // 발언 몫 상한(7-3: 박 가문 발언 몫이 20~30점이라 명성 상한만으론 행수 독차지가 안 풀렸다)
  fameCap: 4,         // 점수의 명성 몫 = min(명성, fameCap)(7-3)
  again: 3,           // 같은 자리 직전 낙점자와 같은 가문이면 −again(연임 감점, 7-3: 가주가 자주 바뀌어 '같은 사람'으로는 거의 안 걸려 가문 기준)
  base: 3,            // 지원자 기본 점수(= 바깥 후보 점수): 평판 0이면 삼망 셋이 비슷하다(5-3 균형)
  letters: 2,         // 점수 + 2(학식−3)
  shortlist: 3,
  outsider: {score: 3, names: ['한 진사', '이 생원', '정 첨지', '조 주부']},
  ai: {napsokSpare: 80, attendLead: 120}   // AI(5-3): 납속은 지갑 ≥ 값 + 80, 지원·출석은 낙점 120초 전부터
};
// toll(7-2): 하루 한 번, 양주 장터에서 한 물품의 그날 파는 값(bid) +1(모든 가문). at = 쓰는 장소 = 대상 시장.
export const powers = {ban: {name: '금난전', at: 'market'}, fixPrice: {name: '물가 고시', at: 'gwana'}, toll: {name: '장세 감면', at: 'yangju'}};
