// 체력 작은 막대(3.7-2). 행동 바 이름 띠와 가문 카드가 같이 쓴다. 값은 정수(내림)로 받는다.
export const LOW = 30;
export const vitalsText = health => '체력 ' + health;
export function createVitals() {
  const root = document.createElement('span'); root.className = 'vitals'; root.setAttribute('role', 'img');
  const bar = document.createElement('span'); bar.className = 'vital'; bar.dataset.kind = 'health';
  bar.append(document.createElement('i')); root.append(bar);
  return root;
}
// 바뀐 값만 쓴다(HUD가 자주 다시 그려도 DOM을 흔들지 않는다).
export function setVitals(root, health) {
  const text = vitalsText(health);
  if (root.dataset.tip !== text) { root.dataset.tip = text; root.setAttribute('aria-label', text); }
  const bar = root.firstChild, fill = bar.firstChild, width = health + '%', low = String(health < LOW);
  if (fill.style.width !== width) fill.style.width = width;
  if (bar.dataset.low !== low) bar.dataset.low = low;
}
