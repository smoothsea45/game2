// 송사 패널(6-4): 사건 카드(죄목·시각·장소·범인·역할·증거 칸 4개·기한 막대·판결 한 줄), 탐문·검험·고소·속전 버튼,
// 고소 단계(피고 고르기 = 다른 가문 성인 초상 줄), 재판 일정, 형 집행 중 목록. 판단은 court-view.mjs(순수 함수)가 하고 여기는 그리기만 한다.
import {icon} from './icons.js';
import {courtPanel} from './court-view.mjs';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const tipped = (node, tip) => { node.dataset.tip = tip; node.setAttribute('aria-label', tip); return node; };
const state = {suing: null, opened: false};   // opened: 방금 피고 고르기를 열었다(보이는 곳으로 스크롤)

// 화면을 다시 그릴지 가르는 서명. 기한 막대가 흐르도록 초 단위 시각을 넣는다.
export const courtSignature = game => JSON.stringify([courtPanel(game), state.suing, Math.floor(game.time)]);

function button(b, ctx, refresh) {
  const n = el('button', 'cp-btn'); n.type = 'button'; n.dataset.act = b.id;
  n.append(icon(b.glyph), el('i', null, b.label));
  n.setAttribute('aria-disabled', String(!b.enabled)); tipped(n, b.label + ' · ' + b.detail);
  n.onclick = () => {
    if (!b.enabled) { ctx.notify(b.detail, true); return; }
    if (b.id === 'sue') { state.suing = state.suing === b.caseId ? null : b.caseId; state.opened = state.suing !== null; refresh(); return; }
    ctx.issue(b.id, b.target, b.person);
  };
  return n;
}
function accusedRow(card, ctx, refresh) {
  const box = el('div', 'cp-accuse'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', '피고 고르기');
  box.append(el('p', 'cp-hint', '고소할 사람을 고릅니다. 틀린 고소는 고소한 쪽이 벌을 받습니다.'));
  const row = el('div', 'cp-faces');
  for (const q of card.accusable) {
    const b = el('button', 'cp-face'); b.type = 'button'; b.dataset.accused = q.id; b.dataset.family = q.family;
    const pic = el('img'); pic.alt = ''; pic.draggable = false; pic.src = './portraits/' + q.portrait + '.webp';
    b.append(pic, el('b', null, q.name), el('i', null, q.familyName));
    b.setAttribute('aria-disabled', String(!q.enabled)); tipped(b, q.name + ' 고소 · ' + q.detail);
    b.onclick = () => {
      if (!q.enabled) { ctx.notify(q.detail, true); return; }
      state.suing = null;
      ctx.issue('sue', {case: card.id, accused: q.id}, q.person);
    };
    row.append(b);
  }
  const cancel = el('button', 'cp-btn'); cancel.type = 'button'; cancel.dataset.act = 'back'; cancel.append(icon('close'), el('i', null, '뒤로'));
  tipped(cancel, '고소를 그만둡니다.');
  cancel.onclick = () => { state.suing = null; refresh(); };
  box.append(row, cancel);
  return box;
}
function caseCard(c, ctx, refresh) {
  const root = el('section', 'cp-card'); root.dataset.case = c.id; root.dataset.crime = c.crime; if (c.verdictKind) root.dataset.verdict = c.verdictKind;
  const head = el('div', 'cp-head');
  head.append(icon(c.icon), el('h3', null, c.name), el('span', 'cp-role', c.roleText));
  root.append(head);
  const meta = el('p', 'cp-meta'); meta.textContent = c.when + ' · ' + c.place + ' · 범인 ' + c.culprit;
  meta.dataset.known = String(c.culpritKnown);
  root.append(meta);
  const ev = el('ul', 'cp-evidence'); ev.setAttribute('aria-label', '증거');
  for (const e of c.chips) { const li = el('li', 'cp-chip', e.label); li.dataset.on = String(e.on); li.dataset.key = e.key; tipped(li, e.tip); ev.append(li); }
  root.append(ev);
  for (const bar of c.bars) {
    const row = el('div', 'cp-bar'); row.dataset.kind = bar.key; row.dataset.expired = String(bar.expired);
    const track = el('span', 'cp-track'); track.append(el('i')); track.firstChild.style.width = Math.round(100 * bar.fraction) + '%';
    row.append(el('b', null, bar.label), track, el('em', null, bar.expired ? '지남' : bar.seconds + '초'));
    tipped(row, bar.label + ' · ' + (bar.expired ? '기한이 지났습니다.' : '남은 ' + bar.seconds + '초')); row.setAttribute('role', 'img');
    root.append(row);
  }
  if (c.trial) root.append(el('p', 'cp-trial', c.trial));
  if (c.verdictLine) { const v = el('p', 'cp-verdict', c.verdictLine); v.dataset.kind = c.verdictKind; root.append(v); }
  if (c.buttons.length) {
    const row = el('div', 'cp-actions');
    for (const b of c.buttons) row.append(button({...b, caseId: c.id}, ctx, refresh));
    root.append(row);
  }
  if (state.suing === c.id && c.accusable.length) root.append(accusedRow(c, ctx, refresh));
  return root;
}
// ctx: {issue(id, target, personId), notify(text, error), refresh()}
export function renderCourtPanel(container, game, ctx) {
  const top = container.scrollTop;
  container.replaceChildren();
  const view = courtPanel(game);
  if (state.suing && !view.cards.some(c => c.id === state.suing && c.accusable.length)) state.suing = null;
  const refresh = () => ctx.refresh();
  const root = el('div', 'cp');
  if (view.empty) root.append(el('p', 'cp-empty', '아직 알려진 사건이 없습니다. 사건이 나면 여기서 탐문하고 고소합니다.'));
  if (view.trials.length) {
    const box = el('section', 'cp-box'); box.setAttribute('aria-label', '재판 일정');
    box.append(el('h3', null, '재판 일정'));
    const list = el('ul');
    for (const t of view.trials) { const li = el('li', null, t.text); li.dataset.case = t.case; list.append(li); }
    box.append(list); root.append(box);
  }
  if (view.serving.length) {
    const box = el('section', 'cp-box'); box.setAttribute('aria-label', '형 집행 중');
    box.append(el('h3', null, '형 집행 중'));
    const list = el('ul');
    for (const t of view.serving) { const li = el('li', null, t.text); li.dataset.person = t.id; list.append(li); }
    box.append(list); root.append(box);
  }
  for (const c of view.cards) root.append(caseCard(c, ctx, refresh));
  container.append(root);
  container.scrollTop = top;   // 매초 다시 그려도 보던 자리를 지킨다
  if (state.opened) { state.opened = false; root.querySelector('.cp-accuse')?.scrollIntoView({block: 'nearest'}); }
}
