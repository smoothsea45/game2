// 6단계 법과 공작 수치(처음 값, 6-3에서 조정). 법 틀은 대명률(오형·무고 반좌·장물 추징·속전)을 빌렸고, 이름·수치·문구는 이 게임을 위해 새로 정했다.
// 형 등급(오형). 순서가 곧 무게. hp: 맞을 때 체력 감소, ransom: 속전(곡식 말), days: 노역·유배 일수
export const grades = [
  {key: 'cane10', name: '태 10', hp: 5, ransom: 2},
  {key: 'cane30', name: '태 30', hp: 15, ransom: 5},
  {key: 'rod60', name: '장 60', hp: 30, ransom: 10},
  {key: 'rod100', name: '장 100', hp: 50, ransom: 18},
  {key: 'labor', name: '도 2일', hp: 50, days: 2},          // 장 100 + 노역(관아에 머묾)
  {key: 'exile', name: '유배', hp: 50, days: 4}              // 장 100 + 화면 밖 4일, 관직 파직
];
export const crimes = {
  beat: {name: '구타', grade: 'cane30', hurtGrade: 'rod60', hurt: 20},   // 상처(체력 20 이상 잃음)가 있으면 hurtGrade
  rob: {name: '강탈', grade: 'labor'},                                  // 빼앗은 물건 반환(장물 추징)
  wreck: {name: '훼방', grade: 'rod60', repay: true},                   // 망친 물건 base값만큼 곡식 배상
  slander: {name: '매리', grade: 'cane10'},                             // 헐뜯기(사용자 결정)
  false: {name: '무고', up: 1}                                          // 무고한 죄의 형 + 1등급(맨 위를 넘지 않음)
};
export const evidence = {witness: 2, caught: 6, loot: 4, verdict: 4, plea: 2};   // 판결 문턱 4, 변론 차 ±2까지
export const law = {
  from: 615,                                  // 공작·고소는 이 시각 뒤에만(골든 보호)
  fight: {radius: 5, seconds: 4, base: 0.5, step: 0.1, min: 0.1, max: 0.9, hurt: 15, hurtStep: 5, robHurt: 10, backfire: 10, guardRadius: 6, seenRadius: 10, keep: 16},
  wreck: {seconds: 15, qty: 4},               // 선반에서 최대 4개 망침
  inquire: {seconds: 20, find: 2},            // 탐문 한 번에 증인 2 + trunc((눈치−3)/2)명 확보(최소 1)
  inspect: {window: 360},                     // 사건 뒤 360초 안에 피해자가 관아에 가야 검험
  sue: {window: 720, lead: 180},              // 사건 뒤 2일 안에 고소, 재판은 180초 이상 뒤 첫 09:00
  silence: 20,                                // 증인의 피고 가문 호감이 이 값 이상이면 침묵
  guard: {wage: 4, martial: 5}                // 호위꾼 일급, 고용 호위꾼 무예
};
// 문구
export const words = {
  fighting: '다투는 중', wrecking: '건물을 망치는 중', missed: '{name|이/가} 상대를 놓쳤다.',
  hire: {role: '호위꾼', detail: '일급 곡식 {wage}말 · 무예 {martial} · 첫날 일급은 선불'},
  guard: '{place} 지킴', escort: '{name} 수행',
  beatWon: '{name|이/가} {target|을/를} 때려 {harm}만큼 다치게 했다.', beatLost: '{name|이/가} {target|을/를} 때리려다 도리어 다쳤다.',
  robWon: '{name|이/가} {target}의 짐을 빼앗았다.', robLost: '{name|이/가} {target}의 짐을 빼앗으려다 도리어 다쳤다.',
  wreckDone: '{name|이/가} {place}의 물건을 망쳤다.', caught: '현장에서 붙잡혔다.'
};
