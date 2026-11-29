// 씨앗 난수(mulberry32). 상태는 uint32 하나(s.rng). 뽑을 때마다 상태를 s.rng에 다시 쓴다.
// 3-1에서는 어디서도 뽑지 않는다(생애 사건이 생기는 3-2부터 쓴다).
export const seedOf = scn => (scn.seed ?? 0x5eed1600) >>> 0;
export function next(s) {
  s.rng = (s.rng + 0x6D2B79F5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
// lo..hi 양끝 포함 정수
export const int = (s, lo, hi) => lo + Math.floor(next(s) * (hi - lo + 1));
export const pick = (s, list) => list[Math.floor(next(s) * list.length)];
