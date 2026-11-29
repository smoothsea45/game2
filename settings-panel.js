// 설정 패널: 턴당 연수(1·2·4년). setYearsPerDay는 다음 새 날부터 적용된다.
const choices = [1, 2, 4];

export function renderSettingsPanel(container, game, setYears) {
  container.replaceChildren();
  const box = document.createElement('section');
  box.className = 'settings-panel';
  const h = document.createElement('h3');
  h.textContent = '한 날에 흐르는 해';
  const p = document.createElement('p');
  p.textContent = '하루(한 철)가 지날 때마다 나이와 연도가 이만큼 늘어납니다. 바꾸면 다음 날부터 적용됩니다.';
  const row = document.createElement('div');
  row.className = 'settings-years';
  row.setAttribute('role', 'group');
  for (const n of choices) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.years = String(n);
    b.textContent = n + '년';
    b.setAttribute('aria-pressed', String(game.settings.yearsPerDay === n));
    b.onclick = () => setYears(n);
    row.append(b);
  }
  box.append(h, p, row);
  container.append(box);
}
