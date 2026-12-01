// 관직 패널(5-4): 자리마다 카드. 재직자 + 임기 막대 또는 빈자리 + 낙점 시각, 지원자 줄(찬·반), 지난 삼망 3줄(낙점은 붓),
// 내 가문 사람이 재직 중이면 권한 안내·사직 버튼. 판단은 office-view.mjs(순수 함수)가 하고 여기는 그리기만 한다.
import {icon} from './icons.js';
import {places} from './world.mjs';
import {edictList, officeCards, rankChips} from './office-view.mjs';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const tipped = (node, tip) => { node.dataset.tip = tip; node.setAttribute('aria-label', tip); return node; };

// 화면을 다시 그릴지 가르는 서명. 초 단위 시각까지 넣어 낙점 카운트다운이 흐른다.
export const officeSignature = game => JSON.stringify([officeCards(game), rankChips(game), edictList(game), Math.floor(game.time)]);

function line(glyph, text, cls) {
  const n = el('div', cls ?? 'of-line');
  n.append(icon(glyph), el('span', null, text));
  return n;
}
function card(c, ctx) {
  const root = el('section', 'of-card'); root.dataset.office = c.id; root.dataset.mine = String(c.mine);
  const head = el('div', 'of-head');
  head.append(icon('seal'), el('h3', null, c.name), el('span', 'of-where', places[c.place].name));
  root.append(head, el('p', 'of-power', c.powerLine), el('p', 'of-need', '자격 · ' + c.need));
  if (c.holder) {
    const who = el('div', 'of-holder'); who.dataset.outsider = String(c.holder.outsider);
    who.append(icon('family'), el('b', null, c.holder.name), el('i', null, c.holder.family));
    const bar = el('div', 'of-bar'); bar.append(el('i')); bar.firstChild.style.width = Math.round(100 * c.holder.fraction) + '%';
    tipped(bar, '임기 남은 ' + c.holder.seconds + '초'); bar.setAttribute('role', 'img');
    root.append(who, bar);
  } else {
    const empty = line('sun', '빈자리 · ' + c.vacant, 'of-vacant');
    root.append(empty);
    if (c.applicants.length) {
      const list = el('ul', 'of-applicants'); list.setAttribute('aria-label', '지원자');
      for (const a of c.applicants) {
        const li = el('li', 'of-applicant'); li.dataset.mine = String(a.mine);
        li.append(icon('hand'), el('span', null, a.text));
        tipped(li, a.name + ' · 점수 ' + a.score + ' · 찬(호감 10 이상) ' + a.yes + ' · 반(호감 −10 이하) ' + a.no);
        list.append(li);
      }
      root.append(list);
    } else root.append(el('p', 'of-none', '지원자가 없습니다. 장소에 서서 지원합니다.'));
  }
  if (c.last.length) {
    const last = el('ul', 'of-last'); last.setAttribute('aria-label', '지난 삼망');
    for (const e of c.last) {
      const li = el('li', 'of-pick'); li.dataset.chosen = String(e.chosen);
      li.append(icon(e.chosen ? 'brush' : 'minus'), el('span', null, e.text));
      tipped(li, (e.chosen ? '낙점 · ' : '삼망 · ') + e.name + ' · ' + e.family);
      last.append(li);
    }
    root.append(el('h4', 'of-sub', '지난 삼망'), last);
  }
  if (c.mine) {
    const row = el('div', 'of-actions');
    const p = c.powerButton;
    const power = el('button', 'of-btn'); power.type = 'button'; power.dataset.act = 'power';
    power.append(icon(c.power === 'ban' ? 'ban' : 'notice'), el('i', null, p.label));
    power.setAttribute('aria-disabled', String(!p.enabled)); tipped(power, p.reason);
    power.onclick = () => { if (!p.enabled) ctx.notify(p.reason, true); else ctx.guide(c.personId); };
    row.append(power);
    if (c.resign) {
      const b = el('button', 'of-btn'); b.type = 'button'; b.dataset.act = 'resign';
      b.append(icon('resign'), el('i', null, '사직'));
      b.setAttribute('aria-disabled', String(!c.resign.enabled)); tipped(b, c.resign.detail);
      b.onclick = () => { if (!c.resign.enabled) ctx.notify(c.resign.detail, true); else ctx.issue('resign', c.resign.target, c.personId); };
      row.append(b);
    }
    root.append(row);
  }
  return root;
}
// ctx: {issue(id, target, personId), guide(personId) = 인물을 골라 행동 바로 안내, notify(text, error)}
export function renderOfficePanel(container, game, ctx) {
  container.replaceChildren();
  const root = el('div', 'of'); 
  const rk = rankChips(game);
  const mine = el('div', 'of-rank'); mine.append(icon('seal'), el('b', null, game.families.player.name + ' · ' + rk.text), el('i', null, rk.buildings));
  tipped(mine, rk.tip);
  root.append(mine);
  // 오늘 금난·고시 목록(하루가 바뀌면 비워진다)
  const edicts = edictList(game), box = el('section', 'of-edicts'); box.setAttribute('aria-label', '오늘의 금난·고시');
  box.append(el('h4', 'of-sub', '오늘의 금난·고시'));
  if (edicts.length) {
    const ul = el('ul', 'of-edict-list');
    for (const e of edicts) { const li = el('li', 'of-edict'); li.dataset.kind = e.kind; li.dataset.mine = String(e.mine); li.append(icon(e.kind === 'ban' ? 'ban' : 'notice'), el('span', null, e.text)); ul.append(li); }
    box.append(ul);
  } else box.append(el('p', 'of-none', '오늘은 걸린 금난전·고시가 없습니다.'));
  root.append(box);
  for (const c of officeCards(game)) root.append(card(c, ctx));
  container.append(root);
}
