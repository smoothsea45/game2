// 설정 패널: 턴당 연수(1·2·4년). setYearsPerDay는 다음 새 날부터 적용된다.
const choices = [1, 2, 4];

export function renderSettingsPanel(container, game, setYears, setGuideOn, sound, setSound, core = false) {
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
  const gh = document.createElement('h3');
  gh.textContent = '길잡이';
  const gp = document.createElement('p');
  gp.textContent = '목표 상자와 강조, 패널 첫 열기 안내를 켜거나 끕니다. 기록은 꺼도 계속됩니다.';
  const grow = document.createElement('div');
  grow.className = 'settings-guide';
  grow.setAttribute('role', 'group');
  for (const [on, label] of [[true, '켬'], [false, '끔']]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.guide = on ? 'on' : 'off';
    b.textContent = label;
    b.setAttribute('aria-pressed', String(game.guide.off !== on));
    b.onclick = () => setGuideOn?.(on);
    grow.append(b);
  }
  const sh = document.createElement('h3');
  sh.textContent = '소리';
  const srow = document.createElement('div');
  srow.className = 'settings-sound';
  srow.setAttribute('role', 'group');
  for (const [on, label] of [[true, '켬'], [false, '끔']]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.sound = on ? 'on' : 'off';
    b.textContent = label;
    b.setAttribute('aria-pressed', String((sound?.on !== false) === on));
    b.onclick = () => setSound?.({on});
    srow.append(b);
  }
  const vrow = document.createElement('div');
  vrow.className = 'settings-volume';
  vrow.setAttribute('role', 'group');
  for (const [v, label] of [['low', '작게'], ['mid', '보통'], ['high', '크게']]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.volume = v;
    b.textContent = label;
    b.setAttribute('aria-pressed', String((sound?.volume ?? 'mid') === v));
    b.onclick = () => setSound?.({volume: v});
    vrow.append(b);
  }
  // 핵심 모드(C-2): 해 흐름·길잡이 설정은 의미가 없어 소리만 둔다.
  box.append(...(core ? [] : [h, p, row, gh, gp, grow]), sh, srow, vrow);
  container.append(box);
}
