// 핵심 모드 튜토리얼 화면(E-9c): 순수 모듈(tutorial.mjs)이 정한 "지금 할 일"을 말풍선과 손가락·테두리로 보여 준다.
// 게임을 멈추지 않고, 누를 곳을 가려도 클릭을 막지 않는다(테두리는 pointer-events:none).
import {tutorialNow, tutorialAdvance, tutorialNext, loadTutorial, saveTutorial, startTutorial} from './tutorial.mjs';

const FINGER = '<svg viewBox="0 0 32 40" aria-hidden="true"><path d="M11 5a3 3 0 0 1 6 0v13h1.5a3 3 0 0 1 3 3 3 3 0 0 1 3 3 3 3 0 0 1 3 3v4c0 5-4 8-9 8h-3c-4 0-6-2-8-5l-4-6a2.600 2.600 0 0 1 4-3l3 3z" fill="#fff6dc" stroke="#6b4a1f" stroke-width="2" stroke-linejoin="round"/></svg>';

const HINTS = {
  person: '명단(왼쪽 아래)이나 공방 안에서 눌러 고릅니다.',
  workerChip: '공방 안에서 일꾼 칩을 누릅니다.',
  big: '공방 안의 큰 버튼입니다.', prod: '공방 안에서 볼 수 있습니다.', upgrade: '공방 안에서 볼 수 있습니다.',
  action: '일꾼을 고르면 나타납니다.', shopButton: '가주를 누르면 행동 바에 "장보기"가 나옵니다. 아래 시장 버튼도 같습니다.',
  marketItem: '"장보기"로 시장을 먼저 여세요.', marketCheap: '"장보기"로 시장을 먼저 여세요.', putDown: '좌판 시트에서 가주가 서 있어야 나타납니다.', chip: ''
};

export function createTutorial({core, getGame, ui, run, blocked = () => false, storage = globalThis.localStorage}) {
  if (!core) return {update() {}, restart() {}, active: () => false};
  const root = document.createElement('div'); root.className = 'tut'; root.hidden = true;
  root.innerHTML = '<div class="tut-ring" aria-hidden="true"></div><div class="tut-finger" aria-hidden="true">' + FINGER + '</div>'
    + '<div class="tut-bubble" role="status" aria-live="polite"><div class="tut-head"><b class="tut-count"></b><span class="tut-title"></span></div>'
    + '<p class="tut-text"></p><p class="tut-hint" hidden></p><p class="tut-wait" hidden><i></i><i></i><i></i><span>기다리는 중… 위쪽 2×·4×로 빨라집니다</span></p>'
    + '<div class="tut-actions"><button type="button" class="tut-primary" hidden></button><button type="button" class="tut-skip">건너뛰기</button></div></div>';
  document.body.append(root);
  const $ = sel => root.querySelector(sel), ring = $('.tut-ring'), finger = $('.tut-finger'), bubble = $('.tut-bubble');
  const primary = $('.tut-primary'), skip = $('.tut-skip'), hintEl = $('.tut-hint'), waitEl = $('.tut-wait');

  let rec = null, recGame = null, step = null, skipArmed = 0, lastCalc = 0, lastScroll = 0, current = {el: null, key: ''};
  const load = game => {
    if (recGame === game) return;
    recGame = game; rec = loadTutorial(storage, game) ?? {index: 0, mark: null, off: true, none: true};
  };
  const save = () => { if (rec && !rec.none) saveTutorial(storage, recGame, rec); };
  // 스크롤하는 조상(공방 띠 등)에 잘린 부분을 뺀 보이는 사각형. 하나도 안 보이면 null.
  function shown(n) {
    const r = n.getBoundingClientRect();
    let l = Math.max(0, r.left), t = Math.max(0, r.top), rr = Math.min(innerWidth, r.right), b = Math.min(innerHeight, r.bottom);
    if (r.width <= 2 || r.height <= 2) return null;
    for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p);
      if (o.display === 'none') return null;
      if (/(auto|scroll|hidden)/.test(o.overflowY + o.overflowX)) { const c = p.getBoundingClientRect(); l = Math.max(l, c.left); t = Math.max(t, c.top); rr = Math.min(rr, c.right); b = Math.min(b, c.bottom); }
    }
    return rr - l > 2 && b - t > 2 ? {left: l, top: t, right: rr, bottom: b, width: rr - l, height: b - t, full: b - t >= r.height - 2 && rr - l >= r.width - 2} : null;
  }
  // 요소가 있으면(화면에 그려졌으면) 찾은 것으로 친다. 띠 안에서 잘려 있으면 아래 frame()이 끌어 올린다.
  const drawn = n => { const r = n.getBoundingClientRect(); return r.width > 2 && r.height > 2 && !n.closest('[hidden]'); };
  const first = sel => [...document.querySelectorAll(sel)].find(drawn);
  const q = (name, v) => name + '="' + String(v).replace(/"/g, '') + '"';

  // 목표 설명 → 실제 요소(없으면 null: 말풍선만 뜬다).
  function resolve(t, fallback) {
    const one = t => {
      if (!t) return null;
      switch (t.kind) {
        case 'person': return first('.person[data-person=' + JSON.stringify(t.id) + ']') ?? first('.ws-chip[data-worker=' + JSON.stringify(t.id) + ']');
        case 'chip': return first('#next-chip');
        case 'action': return first('.ws-big[data-big=' + JSON.stringify(t.id) + ']:not([aria-disabled=true])') ?? first('.ab-btn[data-key^=' + JSON.stringify(t.id) + ']');
        case 'workerChip': return first('.ws-chip[data-worker=' + JSON.stringify(t.id) + ']');
        case 'big': return first('.ws-big[data-big=' + JSON.stringify(t.act) + ']');
        case 'upgrade': return first('.ws-upgrade');
        case 'prod': return first('.ws-prod');
        case 'shopButton': return first('.ab-btn[data-key="@shop"]') ?? first('[data-pocket=market]');
        case 'marketItem': {
          const card = first('.ms-pcard[data-item=' + JSON.stringify(t.item) + ']');
          if (t.buy && card?.getAttribute('aria-pressed') === 'true') return first('.ms-btn[data-kind=buy]:not([aria-disabled=true])') ?? card;
          return card ?? first('.ms-pcard[data-cheap=true]');
        }
        case 'marketCheap': return first('.ms-pcard[data-cheap=true]') ?? first('.ms-pcard');
        case 'putDown': return first('[data-act=putDown]');
        default: return null;
      }
    };
    return one(t) ?? one(fallback);
  }

  function place(target) {
    const vw = innerWidth, vh = innerHeight, bw = Math.min(320, vw - 16);
    bubble.style.width = bw + 'px';
    const bh = bubble.offsetHeight, gap = 14;
    // 아래 막대들(행동 바·건물 안 띠·명단·주머니 줄) 위쪽 끝과 위쪽 HUD 아래 끝
    let floor = vh - 8;
    for (const sel of ['#action-bar:not([hidden])', '#interior-bar:not([hidden])', '.people', '.pocket-bar']) {
      const n = document.querySelector(sel); if (!n) continue;
      const r = n.getBoundingClientRect(); if (r.height > 0 && r.top > vh * .3) floor = Math.min(floor, r.top - 8);
    }
    const ceil = Math.max(8, (document.querySelector('#next-chip:not([hidden])')?.getBoundingClientRect().bottom ?? 0) + 6);
    let left, top;
    if (!target) { left = (vw - bw) / 2; top = floor - bh; }
    else {
      const r = shown(target) ?? target.getBoundingClientRect(), cx = r.left + r.width / 2;
      left = Math.max(8, Math.min(vw - bw - 8, cx - bw / 2));
      const above = r.top - gap - bh, below = r.bottom + gap;
      if (vw > vh && cx > vw * .55 && r.left - bw - 12 >= 8) {   // 가로 화면: 오른쪽 기둥(시트)의 대상은 왼쪽 장면 위에 말풍선을 둔다
        left = r.left - bw - 12; top = Math.max(ceil, Math.min(floor - bh, r.top + r.height / 2 - bh / 2));
      } else if (above >= ceil) top = above;
      else if (below + bh <= vh - 8) top = below;
      else top = Math.max(8, Math.min(vh - bh - 8, above));
      if (!(vw > vh && cx > vw * .55 && r.left - bw - 12 >= 8) && above < ceil && below + bh > vh - 8) top = Math.max(8, r.top - gap - bh);   // 어디도 안 맞으면 위쪽 끝에 붙인다
    }
    bubble.style.left = Math.round(left) + 'px'; bubble.style.top = Math.round(Math.max(8, top)) + 'px';
  }
  function aim(target) {
    if (!target) { ring.hidden = finger.hidden = true; return; }
    const r = shown(target);
    if (!r) { ring.hidden = finger.hidden = true; return; }   // 잘려 있는 동안(끌어 올리는 중)은 숨긴다
    const pad = 4;
    ring.hidden = finger.hidden = false;
    ring.style.cssText = 'left:' + (r.left - pad) + 'px;top:' + (r.top - pad) + 'px;width:' + (r.width + pad * 2) + 'px;height:' + (r.height + pad * 2) + 'px';
    const fx = Math.min(innerWidth - 36, r.left + r.width * .6), fy = Math.min(innerHeight - 44, r.top + r.height * .55);
    finger.style.left = Math.round(fx) + 'px'; finger.style.top = Math.round(fy) + 'px';
  }
  function mount(target) {
    const d = target?.closest('dialog'), parent = d && d.matches(':modal') ? d : document.body;
    if (root.parentNode !== parent) parent.append(root);
  }
  function fillBubble(now, target) {
    const key = now.id + '|' + now.text + '|' + now.wait + '|' + (now.help?.label ?? '') + '|' + (now.next ?? '') + '|' + Boolean(target);
    if (key === current.key) return;
    current.key = key;
    $('.tut-count').textContent = (now.index + 1) + '/' + now.total;
    $('.tut-title').textContent = now.title;
    $('.tut-text').textContent = now.text;
    waitEl.hidden = !now.wait;
    // 대상이 화면에 없으면 어디서 누르는지 한 줄 더.
    let hint = '';
    if (now.target && !target) hint = HINTS[now.target.kind] ?? '';
    hintEl.hidden = !hint; hintEl.textContent = hint;
    const help = now.next ? null : (now.help && !target) ? now.help : (now.target && !target && now.place && ui().inside !== now.place && ['big', 'workerChip', 'prod', 'upgrade', 'action'].includes(now.target.kind)
      ? {label: '공방 들어가기', act: 'enter', place: now.place} : null);
    primary.hidden = !(now.next || help);
    primary.textContent = now.next ?? help?.label ?? '';
    primary.onclick = now.next ? () => { rec = tutorialNext(recGame, rec); save(); lastCalc = 0; } : help ? () => run(help) : null;
    skip.textContent = '건너뛰기'; skipArmed = 0;
  }
  skip.onclick = () => {
    if (Date.now() - skipArmed > 4000) { skipArmed = Date.now(); skip.textContent = '정말 건너뛸까요?'; setTimeout(() => { if (Date.now() - skipArmed >= 4000) { skip.textContent = '건너뛰기'; skipArmed = 0; } }, 4000); return; }
    rec = {...rec, off: true}; save(); root.hidden = true;
  };

  function frame() {
    requestAnimationFrame(frame);
    const game = getGame();
    load(game);
    if (!rec || rec.off || blocked()) { if (!root.hidden) root.hidden = true; return; }
    const now0 = performance.now();
    if (now0 - lastCalc > 120) {
      lastCalc = now0;
      const next = tutorialAdvance(game, ui(), rec);
      if (next !== rec) { rec = next; save(); }
      step = tutorialNow(game, ui(), rec);
      if (!step) { rec = {...rec, off: true}; save(); root.hidden = true; return; }
      current.el = null;
    }
    if (!step) return;
    const target = resolve(step.target, step.fallback);
    if (target && now0 - lastScroll > 500 && !shown(target)?.full) { lastScroll = now0; target.scrollIntoView?.({block: 'nearest', inline: 'nearest'}); }   // 띠 안에서 잘려 있으면 끌어 올린다
    mount(target);
    if (root.hidden) root.hidden = false;
    fillBubble(step, target);
    place(target); aim(target);
  }
  requestAnimationFrame(frame);

  return {
    // 설정 "튜토리얼 다시 보기": 지금 판의 기록을 처음으로 되돌린다.
    restart() { const game = getGame(); startTutorial(storage, game); recGame = null; current.key = ''; lastCalc = 0; load(game); },
    active: () => Boolean(rec && !rec.off)
  };
}
