// 돈 표기(E-1). 잎 모듈. full은 곡식 "n말", core는 엽전 "n냥 m푼"(1냥 = 100푼, 장부 값은 푼 정수).
// 엔진 문구는 full 꼴("곡식 12말")로 쓰고, core에서는 기록(note)·선택지·명령 답에서 coinText로 바꾼다.
export const FUN_PER_NYANG = 100;
export function coinWords(n) {
  const v = Math.round(Math.abs(n)), sign = n < 0 ? '−' : '';
  const nyang = Math.floor(v / FUN_PER_NYANG), fun = v % FUN_PER_NYANG;
  if (!nyang) return sign + fun + '푼';
  return sign + nyang.toLocaleString('en-US') + '냥' + (fun ? ' ' + fun + '푼' : '');
}
// 모드에 맞는 돈 표기
export const coin = (s, n) => (s?.mode === 'core' ? coinWords(n) : n + '말');
// full 꼴 문구를 core 꼴로: "곡식 12말" → "12푼", "곡식이 모자랍니다" → "돈이 모자랍니다".
export function coinText(text) {
  if (typeof text !== 'string') return text;
  // '곡식'과 '돈'은 둘 다 받침이 있어 뒤 조사가 같다.
  return text.replace(/(?:곡식 )?(-?\d+)말/g, (_, n) => coinWords(Number(n))).replace(/곡식/g, '돈');
}
export const coinTextFor = (s, text) => (s?.mode === 'core' ? coinText(text) : text);
