// 승계 창(가주 사망 → 후계 선택)과 단절 화면. 둘 다 닫을 수 없는 모달이다.
import {familyView} from './simulation.mjs';
import {abilityLine} from './family-panel.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

export function successionSignature(game, family = 'player') {
  const v = familyView(game, family);
  return v.succession ? JSON.stringify([v.succession, v.members.map(m => m.id)]) : null;
}
export function renderSuccession(dialog, game, choose, family = 'player') {
  const v = familyView(game, family);
  dialog.replaceChildren();
  const title = el('h2', null, '새 가주를 정하세요');
  title.id = 'succession-title';
  dialog.append(title, el('p', null, '가주가 세상을 떠났습니다. 가문을 이끌 사람을 고르면 시간이 다시 흐릅니다.'));
  const cards = el('div', 'succession-cards');
  for (const id of v.succession.candidates) {
    const m = v.members.find(x => x.id === id);
    if (!m) continue;
    const card = el('div', 'succession-card');
    card.dataset.person = id;
    const b = el('button', null, m.name + ' 세우기');
    b.type = 'button';
    b.onclick = () => choose(id);
    card.append(el('strong', null, m.name), el('span', null, m.age + '세 · ' + (m.sex === 'f' ? '여' : '남') + (m.spouse ? ' · 배우자 ' + m.spouse : '')), el('small', null, abilityLine(m.abilities)), b);
    cards.append(card);
  }
  dialog.append(cards);
}
export function renderExtinct(dialog, game, restart, family = 'player') {
  const v = familyView(game, family), fam = game.families[family];
  const heads = v.lineage.filter(d => d.head);
  dialog.replaceChildren();
  const title = el('h2', null, '가문이 끊겼습니다');
  title.id = 'extinct-title';
  dialog.append(title, el('p', null, fam.name + '의 대를 이을 어른이 없습니다.'));
  const sum = el('dl', 'extinct-summary');
  const row = (k, val) => { const g = el('div'); g.append(el('dt', null, k), el('dd', null, val)); sum.append(g); };
  row('마지막 해', game.year + '년');
  row('이어진 가주', heads.length + '명' + (heads.length ? ' (' + heads.map(d => d.name).join(' → ') + ')' : ''));
  row('남은 가산', fam.purse + '말');
  row('세상을 떠난 가족', v.lineage.length + '명');
  dialog.append(sum);
  const b = el('button', 'extinct-restart', '새 게임');
  b.type = 'button';
  b.onclick = restart;
  dialog.append(b);
}
