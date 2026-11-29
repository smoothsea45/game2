// 시세판: 고을 시장마다 물품 bid/ask·재고·하루 수요, 아래에 직판·운송 비교.
import {items} from './data/items.mjs';
import {places} from './simulation.mjs';
import {haulComparison, marketBoard} from './screen.mjs';
import {placeLabel} from './place-panel.js';

const panels = new WeakMap();
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function renderMarketPanel(container, game) {
  const board = marketBoard(game), compare = haulComparison(game);
  const key = JSON.stringify([board, compare]);
  let panel = panels.get(container);
  if (panel?.key === key && panel.root.parentElement === container) return;
  const root = el('section', 'market-panel');
  root.setAttribute('aria-label', '시세판');
  root.append(el('p', 'market-note', '값이 평소 값(기준값)의 절반 이하로 내리면 두 배, 3분의 1 이하면 세 배를 사 갑니다(수요 배수).'));
  for (const town of board) {
    const table = el('table', 'market-table');
    table.append(el('caption', '', town.town + ' · ' + places[town.market].name));
    const head = el('tr');
    for (const h of ['물품', '팔 값', '살 값', '재고', '하루 수요']) head.append(el('th', '', h));
    table.append(head);
    for (const r of town.rows) {
      const tr = el('tr');
      tr.append(el('td', '', r.name), el('td', '', r.bid + '말'), el('td', '', r.ask + '말'), el('td', '', r.stock + r.unit),
        el('td', '', r.daily ? r.daily + r.unit + (r.multiplier > 1 ? ' ×' + r.multiplier : '') : '-'));
      table.append(tr);
    }
    root.append(table);
  }
  root.append(el('h3', 'market-sub', '직판·운송 비교'));
  if (!compare.length) root.append(el('p', 'market-note', '운영 중인 건물이 없습니다.'));
  for (const c of compare) {
    const name = items[c.item].name, unit = items[c.item].unit, card = el('div', 'market-compare');
    card.append(el('b', '', placeLabel(game, c.id) + ' · ' + name + ' ' + c.qty + unit));
    card.append(el('p', '', '직판(' + places[c.local].name + '): ' + c.direct + '말'));
    if (c.best) {
      card.append(el('p', '', '운송(' + places[c.best.market].name + '): ' + c.best.total + '말 − 수레꾼 하루 일급 ' + c.best.wage + '말 = ' + c.best.net + '말'));
      card.append(el('p', 'market-verdict', c.diff > 0 ? '수레가 ' + c.diff + '말 낫습니다.' : c.diff < 0 ? '직판이 ' + (-c.diff) + '말 낫습니다.' : '비슷합니다.'));
    }
    root.append(card);
  }
  container.replaceChildren(root);
  panels.set(container, {key, root});
}
