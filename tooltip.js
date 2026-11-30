// 공용 툴팁: 마우스 올림·키보드 초점·터치 길게 누르기(0.45초). data-tip, 없으면 title·aria-label(버튼)을 읽는다.
// 문서 전체 위임이라 나중에 만든 버튼에도 자동 적용된다. 길게 누른 뒤 손을 떼도 click은 실행되지 않는다.
const HOLD_MS = 450, HOVER_MS = 250, MOVE_PX = 10;
const tipOf = node => {
  if (node.dataset.tip) return node.dataset.tip;
  if (node.hasAttribute('title') && node.title) {   // 브라우저 기본 말풍선과 겹치지 않게 data-tip으로 옮긴다
    node.dataset.tip = node.title; node.removeAttribute('title'); return node.dataset.tip;
  }
  if (node.matches('button,[role=button]')) return node.getAttribute('aria-label') || '';
  return '';
};
const tipTarget = start => {
  for (let n = start instanceof Element ? start : null; n && n !== document.body; n = n.parentElement) {
    if (n.matches('[data-tip],[title],button,[role=button]') && tipOf(n)) return n;
  }
  return null;
};
export function placeTip(tip, rect, vw = innerWidth, vh = innerHeight, margin = 6) {
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let top = rect.top - h - 8;
  if (top < margin) top = rect.bottom + 8;
  if (top + h > vh - margin) top = Math.max(margin, vh - h - margin);
  const left = Math.min(Math.max(margin, rect.left + rect.width / 2 - w / 2), Math.max(margin, vw - w - margin));
  tip.style.transform = 'translate(' + Math.round(left) + 'px,' + Math.round(top) + 'px)';
}
export function installTooltips() {
  const tip = document.createElement('div');
  tip.id = 'tip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true; document.body.append(tip);
  let current = null, holdTimer = 0, hoverTimer = 0, pressed = null, start = null, swallow = 0;
  const hide = () => { clearTimeout(hoverTimer); tip.hidden = true; current = null; };
  const show = node => {
    const text = tipOf(node); if (!text) return;
    tip.textContent = text; tip.hidden = false; current = node;
    placeTip(tip, node.getBoundingClientRect());
  };
  document.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return;
    const node = tipTarget(e.target); if (!node || node === current) return;
    clearTimeout(hoverTimer); hoverTimer = setTimeout(() => show(node), HOVER_MS);
  });
  document.addEventListener('pointerout', e => {
    if (e.pointerType !== 'mouse') return;
    const node = tipTarget(e.target);
    if (node && !node.contains(e.relatedTarget)) hide();
  });
  document.addEventListener('focusin', e => {
    const node = tipTarget(e.target);
    if (node && e.target.matches(':focus-visible')) show(node);
  });
  document.addEventListener('focusout', hide);
  document.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') { hide(); return; }
    const node = tipTarget(e.target); if (!node) return;
    pressed = node; start = {x: e.clientX, y: e.clientY}; clearTimeout(holdTimer);
    holdTimer = setTimeout(() => { show(node); swallow = performance.now() + 100000; }, HOLD_MS);
  });
  document.addEventListener('pointermove', e => {
    if (pressed && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > MOVE_PX && tip.hidden) { clearTimeout(holdTimer); pressed = null; }
  });
  const release = () => {
    clearTimeout(holdTimer);
    if (!tip.hidden && swallow) swallow = performance.now() + 700;   // 길게 누른 직후의 click만 삼킨다
    else swallow = 0;
    hide(); pressed = null;
  };
  document.addEventListener('pointerup', release);
  document.addEventListener('pointercancel', () => { clearTimeout(holdTimer); hide(); pressed = null; swallow = 0; });
  document.addEventListener('click', e => {
    if (swallow && performance.now() < swallow) { e.preventDefault(); e.stopImmediatePropagation(); }
    swallow = 0;
  }, true);
  document.addEventListener('contextmenu', e => { if (pressed || swallow) e.preventDefault(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  addEventListener('scroll', hide, true);
  addEventListener('blur', hide);
}
