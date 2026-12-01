// 가문 패널(3.6-4): 가족 초상 카드 격자, 후계 지명·교육 아이콘 버튼, 족보(접힘). 상태는 읽기만 하고 명령은 act로 보낸다.
import {familyView, headOf, options, relationsView} from './simulation.mjs';
import {abilityKeys, callings, kin as kinRules, traits as traitData} from './data/kin.mjs';
import {reputationFace, faceGlyphs, reputationText, reputationTip, rumorLine} from './social-view.mjs';
import {buildingTypes} from './data/buildings.mjs';
import {josa} from './engine/steps.mjs';
import {icon, abilityIcons} from './icons.js';
import {createVitals, setVitals} from './vitals.js';
import {rankChips} from './office-view.mjs';
import {sentenceChip} from './court-view.mjs';

export const abilityNames = {craft: '손재주', trade: '셈', vigor: '힘', stamina: '체질', charm: '말솜씨', insight: '눈치', letters: '학식', martial: '무예'};
// 능력이 하는 일(툴팁). 뒤 단계에서 붙는 효과는 단계를 적는다.
export const abilityEffects = {craft: '제작 시간', trade: '판매 값', vigor: '짐 칸 · 걷는 속도 · 몸싸움(6단계)', stamina: '수명 · 질병(6단계)', charm: '혼담 · 헐뜯기 · 변론(6단계)',
  insight: '선물 호감 · 증거(6단계)', letters: '관직(5단계)', martial: '송사·싸움(6단계)'};
export const roleChips = {head: '가주', heir: '후계', next: '예정', spouse: '배우자', expecting: '임신', school: '서당', calling: '도제'};
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
// 값이 높은 순 4개만(같으면 키 순서).
export const abilityLine = a => abilityKeys.map(k => [k, a[k]]).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([k, v]) => abilityNames[k] + ' ' + v).join(' · ');
const sexName = sex => sex === 'f' ? '여' : '남';

// 화면을 다시 그릴지 가르는 서명(바뀐 값이 없으면 DOM을 건드리지 않는다).
export function familySignature(game, family = 'player') {
  const v = familyView(game, family), head = headOf(game, family), rel = relationsView(game, family);
  return JSON.stringify([v, rankChips(game, family), rel.reputation, rel.rumors.slice(0, RUMORS), game.year, game.families[family].purse, game.people.filter(p => p.family === family && p.kin).map(p => [Math.floor(p.health), sentenceChip(game, p)?.text]), head && options(game, head.id).filter(o => ['educate', 'designateHeir', 'raiseAbility', 'seatIn', 'seatOut'].includes(o.id)).map(o => [o.target, o.enabled])]);
}

const RUMORS = 5;
const portraitOf = p => p.portrait ?? p.look;
function chip(glyph, tip, extra, text) {
  const n = el('span', 'family-chip'); n.append(icon(glyph)); if (text) n.append(el('i', null, text)); n.dataset.tip = tip; n.setAttribute('role', 'img'); n.setAttribute('aria-label', tip);
  if (extra) n.dataset.kind = extra;
  return n;
}
function stat(glyph, tip, value, cls, name) {
  const n = el('span', cls); n.append(icon(glyph)); if (name) n.append(el('i', null, name)); n.append(el('b', null, String(value)));
  n.dataset.tip = tip; n.setAttribute('role', 'group'); n.setAttribute('aria-label', tip);
  return n;
}
function iconButton(glyph, label, tip, enabled, order, cap) {
  const b = el('button', 'family-btn'); b.type = 'button'; b.append(icon(glyph), el('i', null, cap));
  b.dataset.order = order; b.dataset.tip = tip; b.setAttribute('aria-label', label); b.setAttribute('aria-disabled', String(!enabled));
  return b;
}

// act(commandId, target) = 가주 명령, select(personId) = 인물 선택(행동 바), notify(text, error) = 비활성 버튼 이유 토스트(선택)
export function renderFamilyPanel(container, game, act, select, family = 'player', notify = () => {}) {
  const v = familyView(game, family), head = headOf(game, family);
  const orders = head ? options(game, head.id) : [];
  container.replaceChildren();
  const root = el('section', 'family-panel');
  const next = v.members.find(m => m.id === v.nextHeir);
  // 4-4: 맨 위 평판 줄(고을별 평판 + 얼굴, 길게 누르면 효과 한 줄)
  const rel = relationsView(game, family);
  const rep = el('div', 'family-rep'); rep.dataset.tip = reputationTip; rep.setAttribute('role', 'group'); rep.setAttribute('aria-label', '평판 ' + reputationText(rel.reputation) + ' · ' + reputationTip);
  rep.dataset.face = reputationFace(rel.reputation);
  rep.append(icon(faceGlyphs[reputationFace(rel.reputation)]), el('strong', null, '평판'), el('b', null, reputationText(rel.reputation)));
  root.append(rep);
  const top = el('div', 'family-summary');
  top.append(stat('scroll', game.year + '년', game.year, 'family-stat'), stat('grain', '가산 ' + game.families[family].purse + '말', game.families[family].purse, 'family-stat', '가산'));
  const heirTip = '지금 가주가 세상을 떠나면 ' + (next ? next.name + josa(next.name, '이/가') + ' 잇습니다.' : '이을 성인 가족이 없습니다.');
  const heirChip = chip('family', heirTip, 'next'); heirChip.append(el('b', null, next ? next.name : '-'));
  top.append(heirChip);
  const used = v.members.filter(m => m.adult && m.seat === 'in').length;
  const rk = rankChips(game, family);
  const rankChip = chip('seal', rk.tip, 'rank', rk.text), buildChip = chip('hanok', '건물 ' + rk.buildings.slice(3) + '채 · ' + rk.next, 'building', rk.buildings);
  buildChip.dataset.full = String(rk.full);
  top.append(rankChip, buildChip);
  top.append(chip('family', '조작 가족 ' + used + '/' + v.seats + ' · 직접 지시할 수 있는 성인 가족의 정원입니다.', 'seat', '조작 ' + used + '/' + v.seats));
  root.append(top);
  const work = el('div', 'family-calling'); work.dataset.calling = v.calling;
  const types = Object.values(buildingTypes).filter(t => t.calling === v.calling).map(t => t.name).join('·');
  work.textContent = '가업: ' + callings[v.calling].name + (types ? ' · ' + types : '');
  work.dataset.tip = '가문 계열의 건물만 사거나 지을 수 있습니다. 도제로 들인 가주가 잇는 계열이 가업이 됩니다.';
  root.append(work);
  const list = el('ul', 'family-members');
  for (const m of v.members) {
    const person = game.people.find(p => p.id === m.id);
    const li = el('li', 'family-member');
    li.dataset.person = m.id;
    const pic = el('img', 'family-portrait'); pic.alt = ''; pic.draggable = false;
    pic.src = './portraits/' + (person ? portraitOf(person) : 'default') + '.webp';
    const name = el('button', 'family-name', m.name);
    name.type = 'button'; name.dataset.tip = m.name + ' · ' + m.role + ' · 눌러서 행동 고르기'; name.setAttribute('aria-label', m.name + ' 선택');
    name.onclick = () => select(m.id);
    const meta = el('span', 'family-meta', String(m.age)); meta.dataset.tip = m.age + '세 · ' + sexName(m.sex) + (m.adult ? '' : ' · 아이'); meta.setAttribute('aria-label', meta.dataset.tip);
    const tags = el('div', 'family-tags');
    const served = person ? sentenceChip(game, person) : null;
    if (served) tags.append(chip(served.exile ? 'close' : 'seal', served.tip, 'sentence', served.text));
    if (m.head) tags.append(chip('flag', '가주', null, roleChips.head));
    if (m.heir) tags.append(chip('scroll', '후계', null, roleChips.heir));
    else if (m.id === v.nextHeir && !m.head) tags.append(chip('scroll', '예정 후계', 'next', roleChips.next));
    if (m.adult && m.seat === 'wait') tags.append(chip('family', '조작 가족 정원이 차서 기다립니다. 자리가 나면 넣을 수 있습니다.', 'seat', '대기'));
    if (m.adult && m.seat === 'out') tags.append(chip('close', '조작 가족에서 뺐습니다. 다시 넣을 수 없습니다.', 'seat', '뺌'));
    if (m.spouse) tags.append(chip('wedding', '배우자 ' + m.spouse, null, roleChips.spouse));
    if (m.courting) {
      const c = m.courting, who = c.name + (c.family ? ' · ' + c.family : ''), line = '혼담 · ' + who + ' ' + c.progress + '/' + c.need;   // 다른 가문 사람이면 가문을 함께 적는다
      const short = '혼담 · ' + c.name + ' ' + c.progress + '/' + c.need, node = chip('propose', line, 'court', short);   // 좁은 화면에서는 가문을 숨긴다
      if (c.family) { const t = node.querySelector('i'); t.textContent = '혼담 · ' + c.name; t.append(el('span', 'chip-clan', ' · ' + c.family), ' ' + c.progress + '/' + c.need); }
      tags.append(node);
    }
    if (m.from) tags.append(chip('family', '친정 ' + m.from, null, '친정 ' + m.from));
    if (m.job) tags.append(chip('hire', '직무 ' + m.role, null, m.role));
    if (m.expecting) tags.append(chip('family', '임신', null, roleChips.expecting));
    if (m.school) tags.append(chip('teach', '서당', null, roleChips.school));
    if (m.calling) tags.append(chip('make', '도제 · ' + callings[m.calling].name, null, callings[m.calling].name));
    else if (m.natural) tags.append(chip('make', '타고남 ' + callings[m.natural].name + ' · 이 계열로 도제를 들이면 능력이 하나 더 오릅니다', null, '타고남 ' + callings[m.natural].name));
    tags.prepend(chip('feather', '경험치 ' + m.xp + ' · 능력을 올릴 때 씁니다(능력 값만큼 필요)', 'xp', '경험치 ' + m.xp));
    for (const t of m.traits) tags.append(chip('flag', traitData[t].name + ' · ' + traitData[t].effect, 'trait', traitData[t].name));
    const abilities = el('div', 'family-abilities');
    for (const k of abilityKeys) {
      const cell = el('span', 'family-cell'), raise = orders.find(o => o.id === 'raiseAbility' && o.target.person === m.id && o.target.ability === k);
      cell.append(stat(abilityIcons[k], abilityNames[k] + ' ' + m.abilities[k] + ' · ' + abilityEffects[k], m.abilities[k], 'family-ability', abilityNames[k]));
      if (raise) {
        const b = el('button', 'family-plus'); b.type = 'button'; b.append(icon('plus'));
        b.dataset.tip = raise.label + ' · ' + raise.detail; b.setAttribute('aria-label', raise.label); b.setAttribute('aria-disabled', String(!raise.enabled));
        b.onclick = () => { if (b.getAttribute('aria-disabled') === 'true') notify(raise.detail, true); else act('raiseAbility', raise.target); };
        cell.append(b);
      }
      abilities.append(cell);
    }
    const vitals = createVitals();
    if (person) setVitals(vitals, Math.floor(person.health));
    const buttons = el('div', 'family-actions');
    const designate = orders.find(o => o.id === 'designateHeir' && o.target?.person === m.id);
    if (designate && !m.head) {
      const b = iconButton('scroll', designate.label, designate.label + ' · ' + designate.detail, designate.enabled && !m.heir, 'designateHeir', '후계');
      b.dataset.tip = m.heir ? '후계로 지명됨' : designate.label + ' · ' + designate.detail;
      b.setAttribute('aria-pressed', String(m.heir));
      b.onclick = () => { if (b.getAttribute('aria-disabled') === 'true') notify(b.dataset.tip, true); else act('designateHeir', designate.target); };
      buttons.append(b);
    }
    for (const o of orders.filter(o => (o.id === 'seatIn' || o.id === 'seatOut') && o.target.person === m.id)) {
      const inn = o.id === 'seatIn';
      const b = iconButton(inn ? 'plus' : 'close', o.label, o.label + ' · ' + o.detail, o.enabled, o.id, inn ? '넣기' : '빼기');
      b.onclick = () => { if (b.getAttribute('aria-disabled') === 'true') notify(o.detail, true); else act(o.id, o.target); };
      buttons.append(b);
    }
    for (const o of orders.filter(o => o.id === 'educate' && o.target.child === m.id)) {
      const b = iconButton('teach', o.label, o.label + ' · ' + o.detail, o.enabled, 'educate', '교육');
      b.onclick = () => { if (b.getAttribute('aria-disabled') === 'true') notify(o.detail, true); else act('educate', o.target); };
      buttons.append(b);
    }
    li.append(pic, name, meta, tags, abilities, vitals, buttons);
    list.append(li);
  }
  root.append(list);
  const rumors = rel.rumors.slice(0, RUMORS);
  const news = el('section', 'family-rumors'); news.setAttribute('aria-label', '최근 소문');
  news.append(el('h3', null, '최근 소문'));
  if (!rumors.length) news.append(el('p', 'family-note', '아직 이 가문을 두고 도는 소문이 없습니다.'));
  const rows = el('ul');
  for (const r of rumors) {
    const line = rumorLine(r, id => game.families[id].name, family), li = el('li', 'family-rumor');
    li.dataset.open = String(line.open); li.dataset.tip = line.text + ' · ' + line.counts;
    li.append(icon('rumor'), el('span', null, line.text), el('i', null, line.counts));
    rows.append(li);
  }
  if (rumors.length) news.append(rows);
  root.append(news);
  const tree = el('details', 'family-lineage');
  tree.append(el('summary', null, '족보 ' + v.lineage.length));
  if (!v.lineage.length) tree.append(el('p', 'family-note', '아직 세상을 떠난 가족이 없습니다.'));
  const lines = el('ol');
  for (const d of v.lineage) lines.append(el('li', null, d.name + ' · ' + d.born + '–' + d.died + (d.head ? ' · 가주였음' : '')));
  if (v.lineage.length) tree.append(lines);
  root.append(tree);
  container.append(root);
}
