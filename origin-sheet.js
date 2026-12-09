// 출신 화면(E-6): core 새 판·"처음부터 다시 시작"에서 뜨는 한 장 시트. 카드 4장(+ 잠긴 2장) → 보너스 3점·이름·성별 → "이 집안으로 시작".
// 문구·값은 origin-view.mjs(순수). 시작 누르면 start(옵션)을 부르고(앱이 fresh → 저장 → 새로고침) 시트는 그대로 둔다.
import {mk} from './person-card.js';
import {setFace, artImg} from './icons.js';
import {originHeadPortrait} from './art.mjs';
import {originCards, lockedCards, bonusRows, adjust, remaining, startOptions, defaultName, cleanName, BONUS_POINTS, NAME_MAX} from './origin-view.mjs';

export function createOriginSheet({dialog, icon, start}) {
  dialog.tabIndex = -1;
  const cards = originCards(), locked = lockedCards();
  const state = {id: null, bonus: {}, name: '', sex: 'm', touched: false, starting: false};
  let cancelable = false, onClose = null;
  dialog.addEventListener('cancel', e => { if (!cancelable || state.starting) e.preventDefault(); });
  dialog.addEventListener('close', () => { const f = onClose; onClose = null; f?.(); });
  const nodes = {};

  function abilityRow(a) {
    const row = mk('div', 'pc-ab og-ab'); row.dataset.key = a.key;
    const bar = mk('span', 'pc-bar'); bar.setAttribute('aria-hidden', 'true');
    for (let i = 1; i <= 10; i++) bar.append(mk('i'));
    const val = mk('b', 'pc-ab-val');
    row.append(mk('span', 'pc-ab-name', a.name), bar, val);
    return {row, bar, val, a};
  }
  const paint = (r, value, up) => {
    [...r.bar.children].forEach((c, i) => { c.className = i < value ? (i < r.a.value ? 'on' : 'on plus') : ''; });
    r.val.textContent = String(value); r.row.dataset.origin = String(Boolean(up));
    r.row.setAttribute('aria-label', r.a.name + ' ' + value);
  };

  function cardNode(c) {
    const b = mk('button', 'og-card'); b.type = 'button'; b.dataset.origin = c.id; b.setAttribute('aria-pressed', 'false');
    const face = setFace(mk('img', 'og-face'), c.portrait);
    const names = mk('span', 'og-names'); names.append(mk('b', 'og-name', c.name), mk('i', 'og-line', c.line));
    const top = mk('span', 'og-top'); top.append(face, names);
    const shop = mk('span', 'og-shop'); shop.append(c.shop.art ? artImg(c.shop.art, 'shop-art og-pic') : icon(c.shop.icon), mk('b', '', c.shop.name), mk('i', '', '시작 돈 ' + c.purseText));
    const abs = mk('span', 'og-abs'); const rows = c.abilities.map(abilityRow); rows.forEach(r => abs.append(r.row));
    const goal = mk('span', 'og-goal'); goal.append(mk('i', '', '첫 목표'), mk('b', '', c.goal));
    b.append(top, shop, abs, goal);
    b.onclick = () => pick(c.id);
    nodes[c.id] = {b, rows, face, key: c.portrait};
    return b;
  }
  function lockNode(c) {
    const b = mk('div', 'og-lock'); b.dataset.origin = c.id; b.setAttribute('aria-disabled', 'true');
    b.setAttribute('aria-label', c.name + ' 잠김 · ' + c.unlock);
    b.append(icon('lock'), mk('b', '', c.name), mk('i', '', c.unlock));
    return b;
  }

  function build() {
    dialog.replaceChildren();
    const head = mk('div', 'og-head'); const title = mk('h2', 'og-title', '어느 집안으로 시작할까요'); title.id = 'origin-title';
    nodes.close = mk('button', 'pc-close'); nodes.close.type = 'button'; nodes.close.setAttribute('aria-label', '닫기'); nodes.close.append(icon('close')); nodes.close.onclick = () => dialog.close();
    head.append(title, nodes.close);
    const grid = mk('div', 'og-cards'); grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', '출신');
    for (const c of cards) grid.append(cardNode(c));
    const lockRow = mk('div', 'og-locked'); for (const c of locked) lockRow.append(lockNode(c));
    // 보너스·이름·성별
    const setup = mk('section', 'og-setup'); setup.hidden = true; nodes.setup = setup;
    nodes.left = mk('p', 'og-left'); nodes.rows = mk('div', 'og-bonus');
    const who = mk('div', 'og-who');
    const label = mk('label', 'og-name-field'); label.append(mk('span', '', '가주 이름'));
    nodes.input = mk('input'); nodes.input.type = 'text'; nodes.input.maxLength = NAME_MAX; nodes.input.autocomplete = 'off'; nodes.input.id = 'origin-name';
    nodes.input.oninput = () => { state.touched = true; state.name = nodes.input.value; refresh(); };
    label.append(nodes.input);
    const sex = mk('div', 'og-sex'); sex.setAttribute('role', 'group'); sex.setAttribute('aria-label', '성별'); nodes.sex = {};
    for (const [key, text] of [['m', '남'], ['f', '여']]) {
      const b = mk('button', 'og-sex-btn', text); b.type = 'button'; b.dataset.sex = key;
      b.onclick = () => { state.sex = key; refresh(); }; nodes.sex[key] = b; sex.append(b);
    }
    who.append(label, sex);
    nodes.go = mk('button', 'og-start', '이 집안으로 시작'); nodes.go.type = 'button';
    nodes.go.onclick = go;
    setup.append(nodes.left, nodes.rows, who, nodes.go);
    nodes.hint = mk('p', 'og-hint', '집안 카드를 눌러 고르세요.');
    dialog.append(head, grid, lockRow, nodes.hint, setup);
  }

  function pick(id) {
    if (state.starting) return;
    if (state.id !== id) { state.id = id; state.bonus = {}; if (!state.touched) state.name = defaultName(id); nodes.input.value = state.name || defaultName(id); }
    refresh();
    nodes.setup.hidden = false; nodes.hint.hidden = true;
    nodes.setup.scrollIntoView?.({block: 'nearest'});
  }
  function bonusCell(r) {
    const cell = mk('div', 'og-bonus-cell'); cell.dataset.key = r.key;
    const minus = mk('button', 'og-pm', '−'); minus.type = 'button'; minus.dataset.delta = '-1';
    const plus = mk('button', 'og-pm', '+'); plus.type = 'button'; plus.dataset.delta = '1';
    const text = mk('span', 'og-bonus-text'); text.append(mk('span', 'og-bonus-name', r.name), mk('b', 'og-bonus-val'));
    for (const b of [minus, plus]) b.onclick = () => { state.bonus = adjust(state.id, state.bonus, r.key, Number(b.dataset.delta)); refresh(); };
    cell.append(minus, text, plus);
    return cell;
  }
  function refresh() {
    for (const c of cards) {
      const {b, rows} = nodes[c.id], on = state.id === c.id;
      b.setAttribute('aria-pressed', String(on)); b.dataset.picked = String(on);
      const br = on ? bonusRows(c.id, state.bonus) : null;
      rows.forEach((r, i) => paint(r, br ? br[i].value : r.a.value, r.a.origin));
    }
    for (const c of cards) { const n = nodes[c.id], key = originHeadPortrait(c.id, state.sex); if (n.key !== key) { n.key = key; setFace(n.face, key); } }
    if (!state.id) return;
    const rows = bonusRows(state.id, state.bonus);
    if (nodes.rows.dataset.origin !== state.id) { nodes.rows.dataset.origin = state.id; nodes.rows.replaceChildren(...rows.map(bonusCell)); }
    const left = remaining(state.bonus);
    nodes.left.textContent = '보너스 점수 ' + left + ' / ' + BONUS_POINTS + ' 남음 · 한 능력은 10까지';
    nodes.left.dataset.left = String(left);
    rows.forEach((r, i) => {
      const cell = nodes.rows.children[i], [minus, plus] = cell.querySelectorAll('.og-pm');
      cell.querySelector('.og-bonus-val').textContent = String(r.value) + (r.pts ? ' (+' + r.pts + ')' : '');
      cell.dataset.plus = String(r.pts > 0);
      minus.disabled = !r.canDown; plus.disabled = !r.canUp;
      minus.setAttribute('aria-label', r.name + ' 한 점 빼기'); plus.setAttribute('aria-label', r.name + ' 한 점 더하기');
    });
    for (const [key, b] of Object.entries(nodes.sex)) b.setAttribute('aria-pressed', String(state.sex === key));
    nodes.input.placeholder = defaultName(state.id);
    nodes.go.disabled = state.starting;
    nodes.go.textContent = state.starting ? '집안을 여는 중…' : '이 집안으로 시작';
  }
  function go() {
    if (!state.id || state.starting) return;
    state.starting = true; refresh();
    const r = start(startOptions(state.id, {name: cleanName(nodes.input.value), sex: state.sex, bonus: state.bonus}));
    Promise.resolve(r).then(ok => { if (ok === false) { state.starting = false; refresh(); } });
  }
  function show({cancel = false, closed} = {}) {
    if (dialog.open) return false;
    cancelable = cancel; onClose = closed ?? null;
    Object.assign(state, {id: null, bonus: {}, name: '', sex: 'm', touched: false, starting: false});
    build(); refresh();
    nodes.close.hidden = !cancel;
    dialog.showModal(); (cards.length ? nodes[cards[0].id].b : dialog).focus();
    return true;
  }
  return {show, get open() { return dialog.open; }};
}
