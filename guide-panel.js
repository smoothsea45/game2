// 도움말 = 길잡이 장 목록 + 지금 장 설명 + 기본 조작 4줄(7-4).
import {guideView} from './simulation.mjs';
import {basicControls} from './data/guide.mjs';
import {chapterRows} from './guide-view.mjs';

export function renderGuidePanel(content, game) {
  content.replaceChildren();
  const view = guideView(game), box = document.createElement('section');
  box.className = 'guide-panel';
  const h = document.createElement('h3');
  h.textContent = '길잡이';
  const now = document.createElement('p');
  now.className = 'guide-now';
  now.textContent = view.current ? view.current.title + ' · ' + view.current.goal : '모든 장을 마쳤습니다.';
  const list = document.createElement('ol');
  list.className = 'guide-chapters';
  for (const r of chapterRows(view)) {
    const li = document.createElement('li');
    li.dataset.state = r.done ? 'done' : r.locked ? 'locked' : r.current ? 'current' : 'open';
    if (r.current) li.setAttribute('aria-current', 'step');
    li.textContent = (r.done ? '✓ ' : r.locked ? '잠김 · ' : '') + r.num + '장 ' + r.title;
    list.append(li);
  }
  const h2 = document.createElement('h3');
  h2.textContent = '기본 조작';
  const ul = document.createElement('ul');
  ul.className = 'guide-controls';
  for (const t of basicControls) { const li = document.createElement('li'); li.textContent = t; ul.append(li); }
  if (view.off) { const n = document.createElement('p'); n.className = 'guide-off'; n.textContent = '길잡이가 꺼져 있습니다. 설정에서 켤 수 있습니다.'; box.append(h, n, list, h2, ul); }
  else box.append(h, now, list, h2, ul);
  content.append(box);
}
// 서명: 장 완료·현재 장·문구·꺼짐이 바뀔 때만 다시 그린다.
export function guideSignature(game) {
  const v = guideView(game);
  return [v.off, v.chapter, v.chapters.map(c => +c.done).join(''), v.current?.goal].join('|');
}
