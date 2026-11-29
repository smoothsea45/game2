// 가문 패널: 살아 있는 가족, 후계 지명, 아이 교육, 족보. 상태는 읽기만 하고 명령은 act로 보낸다.
import {familyView, headOf, options} from './simulation.mjs';
import {josa} from './engine/steps.mjs';

export const abilityNames = {craft: '손재주', trade: '셈', vigor: '기력', charm: '말솜씨'};
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
export const abilityLine = a => Object.entries(abilityNames).map(([k, name]) => name + ' ' + a[k]).join(' · ');
const sexName = sex => sex === 'f' ? '여' : '남';

// 화면을 다시 그릴지 가르는 서명(바뀐 값이 없으면 DOM을 건드리지 않는다).
export function familySignature(game, family = 'player') {
  const v = familyView(game, family), head = headOf(game, family);
  return JSON.stringify([v, game.year, game.families[family].purse, head && options(game, head.id).filter(o => o.id === 'educate' || o.id === 'designateHeir').map(o => [o.target, o.enabled])]);
}

// act(commandId, target) = 가주 명령, select(personId) = 인물 선택
export function renderFamilyPanel(container, game, act, select, family = 'player') {
  const v = familyView(game, family), head = headOf(game, family);
  const orders = head ? options(game, head.id) : [];
  container.replaceChildren();
  const root = el('section', 'family-panel');
  const next = v.members.find(m => m.id === v.nextHeir);
  root.append(el('p', 'family-note', game.year + '년 · 가산 ' + game.families[family].purse + '말 · 지금 가주가 세상을 떠나면 ' + (next ? next.name + josa(next.name, '이/가') + ' 잇습니다.' : '이을 성인 가족이 없습니다.')));
  const list = el('ul', 'family-members');
  for (const m of v.members) {
    const li = el('li', 'family-member');
    li.dataset.person = m.id;
    const top = el('div', 'family-top');
    const name = el('button', 'family-name', m.name);
    name.type = 'button';
    name.onclick = () => select(m.id);
    top.append(name, el('span', 'family-meta', m.age + '세 · ' + sexName(m.sex) + (m.adult ? '' : ' · 아이')));
    const tags = el('div', 'family-tags');
    const tag = text => tags.append(el('span', 'family-tag', text));
    if (m.head) tag('가주');
    if (m.heir) tag('후계');
    else if (m.id === v.nextHeir && !m.head) tag('예정 후계');
    if (m.spouse) tag('배우자 ' + m.spouse);
    if (m.job) tag('직무 ' + m.role);
    if (m.expecting) tag('임신');
    if (m.school) tag('서당');
    if (m.trade) tag('도제 ' + abilityNames[m.trade]);
    li.append(top, el('p', 'family-abilities', abilityLine(m.abilities)), tags);
    const buttons = el('div', 'family-actions');
    const designate = orders.find(o => o.id === 'designateHeir' && o.target?.person === m.id);
    if (designate && !m.head) {
      const b = el('button', null, m.heir ? '후계로 지명됨' : '후계 지명');
      b.type = 'button'; b.dataset.order = 'designateHeir'; b.disabled = !designate.enabled;
      b.onclick = () => act('designateHeir', designate.target);
      buttons.append(b);
    }
    for (const o of orders.filter(o => o.id === 'educate' && o.target.child === m.id)) {
      const b = el('button', null, o.label.slice(m.name.length).trim() || o.label);
      b.type = 'button'; b.dataset.order = 'educate'; b.disabled = !o.enabled; b.title = o.detail;
      b.onclick = () => act('educate', o.target);
      buttons.append(b);
    }
    if (buttons.children.length) li.append(buttons);
    list.append(li);
  }
  root.append(list);
  const tree = el('section', 'family-lineage');
  tree.append(el('h3', null, '족보'));
  if (!v.lineage.length) tree.append(el('p', 'family-note', '아직 세상을 떠난 가족이 없습니다.'));
  const lines = el('ol');
  for (const d of v.lineage) lines.append(el('li', null, d.name + ' · ' + d.born + '–' + d.died + (d.head ? ' · 가주였음' : '')));
  if (v.lineage.length) tree.append(lines);
  root.append(tree);
  container.append(root);
}
