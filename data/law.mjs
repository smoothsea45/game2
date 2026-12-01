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
  denounce: {name: '투서', grade: 'rod60'},                             // 익명 투서가 들킴(7-2, 사용자 결정 5)
  false: {name: '무고', up: 1}                                          // 무고한 죄의 형 + 1등급(맨 위를 넘지 않음)
};
export const evidence = {witness: 3, caught: 6, loot: 4, verdict: 4, plea: 2};   // 판결 문턱 4, 변론 차 ±2까지
export const law = {
  from: 615,                                  // 공작·고소는 이 시각 뒤에만(골든 보호)
  fight: {radius: 5, seconds: 4, base: 0.5, step: 0.05, min: 0.1, max: 0.9, hurt: 15, hurtStep: 5, robHurt: 10, backfire: 10, guardRadius: 6, seenRadius: 10, keep: 16},
  wreck: {seconds: 15, qty: 4},               // 선반에서 최대 4개 망침
  inquire: {seconds: 20, find: 2},            // 탐문 한 번에 증인 2 + trunc((눈치−3)/2)명 확보(최소 1)
  inspect: {window: 360},                     // 사건 뒤 360초 안에 피해자가 관아에 가야 검험
  sue: {window: 720, lead: 180},              // 사건 뒤 2일 안에 고소, 재판은 180초 이상 뒤 첫 09:00
  ransom: {window: 30, reserve: 40},          // 태·장 판결 뒤 30초 안에 속전, AI는 지갑 ≥ 속전 + 40이면 바로 냄
  silence: 16,                                // 증인의 피고 가문 호감이 이 값 이상이면 침묵(7-3: 20 → 16)
  guard: {wage: 4, martial: 5},               // 호위꾼 일급, 고용 호위꾼 무예
  // 호위패(7-1): martial = 호위패에서 고용하는 호위꾼 무예, fee = 빌려 쓸 때 빌린 가문이 호위패 주인에게 내는 일급 배수, lendSeconds = 빌리는 시간(하루 = 1440분 ÷ 시계 4배 = 360초)
  guardHouse: {martial: 6, fee: 2, lendSeconds: 360},
  // AI 공작·송사 규칙(6-3). opinion: 상대 가문 호감이 이 값 이하이면 공작 대상, envy: 상대 순자산이 내 순자산의 이 배수 이상이어도 대상,
  // rest: 공작 뒤 이 일수 동안 새 공작 안 함(7-3), slanderOpinion: AI는 가주 호감이 이 값 이하인 가문의 매리만 고소(7-3), purse: 공작에 필요한 지갑(7-3: 60 → 120, 공작·회유 비용으로 한 가문 순자산이 무너져), chase: 강탈 추적 제한(초), wait: 훼방 대기 제한(초), near: 강탈 거리(m),
  // sueMargin: 고소 기한 이 초 전까지만 고소, lead: 재판 이 초 전에 관아로
  ai: {opinion: -30, envy: 2, purse: 120, chase: 90, wait: 120, near: 2, sueMargin: 60, lead: 120, slanderOpinion: -10, rest: 3},
  // 포졸(7-2): 고을마다 1명, 경로를 왕복(양 끝에서 rest초 쉼, speed m/s). 위치는 시각만의 함수(engine/patrol.mjs, 저장 없음).
  // 사건 순간 seen m 안이면 본 사람(id 'patrol-<고을>'), caught m 안이면 현행범.
  patrol: {speed: 1, rest: 20, seen: 10, caught: 6, routes: {hanseong: [[-16, 0], [16, 0]], yangju: [[70, 0], [86, 0]]}},
  // 익명 투서(7-2): 밤(18:00~06:00) 관아 문 앞에서 seconds초. 재판 없음, 대상 가문 소문 denounce(쓴 가문은 드러나지 않음).
  denounce: {seconds: 10}                     // 들은 사람 효과는 data/relations.mjs kinds.denounce
};
// 문구
export const words = {
  fighting: '다투는 중', wrecking: '건물을 망치는 중', missed: '{name|이/가} 상대를 놓쳤다.',
  hire: {role: '호위꾼', detail: '일급 곡식 {wage}말 · 무예 {martial} · 첫날 일급은 선불'},
  guard: '{place} 지킴', escort: '{name} 수행',
  beatWon: '{name|이/가} {target|을/를} 때려 {harm}만큼 다치게 했다.', beatLost: '{name|이/가} {target|을/를} 때리려다 도리어 다쳤다.',
  robWon: '{name|이/가} {target}의 짐을 빼앗았다.', robLost: '{name|이/가} {target}의 짐을 빼앗으려다 도리어 다쳤다.',
  wreckDone: '{name|이/가} {place}의 물건을 망쳤다.', caught: '현장에서 붙잡혔다.',
  // 송사(6-2)
  serving: '형을 사는 중입니다.', laboring: '노역 중', exiled: '유배 중', immune: '{office|은/는} 재직 중 송사를 받지 않습니다.',
  inquire: {work: '탐문하는 중', found: '{name|이/가} 탐문해 증인 {n}명을 알아냈다.', none: '{name|이/가} 탐문했으나 새로 알아낸 것이 없다.'},
  inspected: '{name|이/가} 관아에서 검험을 받았다.',
  sued: '{plaintiff|이/가} {accused|을/를} {crime} 건으로 고소했다. 재판은 {when}.',
  trialGuilty: '{accused|이/가} {crime} 건으로 유죄 판결을 받았다({grade}).',
  trialFalse: '{accused|이/가} 무죄가 되었고 고소한 {plaintiff|이/가} 무고로 {grade} 형을 받는다.',
  trialClear: '{accused|이/가} 무죄 판결을 받았다.',
  trialDismissed: '{plaintiff}의 고소가 기각되었다.',
  ransomPaid: '{name}의 속전 곡식 {n}말을 냈다.', beaten: '{name|이/가} {grade} 형을 받았다.',
  laborStart: '{name|이/가} 관아에서 노역을 시작했다.', exileStart: '{name|이/가} 유배를 떠났다.', served: '{name|이/가} 형을 마쳤다.',
  removed: '{name|이/가} 유죄로 {office}에서 파직되었다.', restitution: '{name} 가문이 곡식 {n}말을 배상했다.',
  // 투서·포졸(7-2)
  patrol: '포졸', denounceWork: '투서하는 중', denounced: '{place} 문 앞에 {family}에 대한 익명 투서가 놓였다.',
  denounceSeen: '{name|이/가} 투서하다 들켰다.', patrolCaught: '포졸에게 붙잡혔다.'
};
