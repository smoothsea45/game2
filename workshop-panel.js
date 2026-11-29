import {clientBonus} from './opportunity.mjs';
import {clock, personView, places, workshopStatus} from './simulation.mjs';
import {items} from './data/items.mjs';
import {placeLabel} from './place-panel.js';
import {typeOf} from './engine/buildings.mjs';
import {bid} from './engine/market.mjs';
import {buildingBooks} from './screen.mjs';

const panels = new WeakMap();

function buildPanel(container) {
  const root = document.createElement('section');
  root.className = 'workshop-panel';
  root.setAttribute('aria-label', '공방 위임 장부');
  root.innerHTML = `
    <div class="workshop-control">
      <strong class="workshop-state" data-readout="mode"></strong>
      <button type="button" class="workshop-toggle" data-order="start"></button>
    </div>
    <p class="workshop-status" data-readout="reason" role="status"></p>
    <dl class="workshop-balances">
      <div><dt>가문 곡식</dt><dd data-readout="grain"></dd></div>
      <div><dt data-readout="budgetName">운영 예산</dt><dd data-readout="budget"></dd></div>
    </dl>
    <div class="workshop-transfers" role="group" aria-label="운영 예산 조정">
      <button type="button" data-order="fund"></button>
      <button type="button" data-order="withdraw"></button>
    </div>
    <p class="workshop-note" data-readout="note"></p>
    <dl class="workshop-rows workshop-staff" data-readout="staff"></dl>
    <dl class="workshop-rows">
      <div><dt data-readout="priceName">시세</dt><dd data-readout="price"></dd></div>
      <div><dt>위임 판매</dt><dd data-readout="sales"></dd></div>
      <div><dt>최근 거래</dt><dd data-readout="last"></dd></div>
    </dl>
    <dl class="workshop-rows workshop-profit">
      <div><dt>판매 수입</dt><dd data-readout="income"></dd></div>
      <div><dt>재료비</dt><dd data-readout="spent"></dd></div>
      <div><dt>임금</dt><dd data-readout="wages"></dd></div>
      <div><dt><b>운영 이익</b></dt><dd data-readout="profit"></dd></div>
    </dl>
    <p class="workshop-cart" data-readout="cart" hidden></p>
    <p class="workshop-note">직원에게 직접 지시하면 위임이 멈춥니다.</p>
  `;
  const values = Object.fromEntries([...root.querySelectorAll('[data-readout]')].map(node => [node.dataset.readout, node]));
  const buttons = Object.fromEntries([...root.querySelectorAll('[data-order]')].map(node => [node.dataset.order, node]));
  const panel = {root, values, buttons, act: null, id: null, staffKey: null};
  root.addEventListener('click', event => {
    const button = event.target.closest('button[data-order]');
    if (!button || button.getAttribute('aria-disabled') === 'true') return;
    const amount = button.dataset.amount;
    if (amount === undefined) panel.act(button.dataset.order, undefined, panel.id);
    else panel.act(button.dataset.order, Number(amount), panel.id);
  });
  panels.set(container, panel);
  return panel;
}

function updateText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function transferButton(button, balance, label) {
  const amount = Math.min(5, balance);
  button.dataset.amount = String(amount);
  button.setAttribute('aria-disabled', String(amount === 0));
  updateText(button, amount ? amount + '말 ' + label : label);
}

function saleSummary(sale, unit = '장') {
  if (!sale) return '아직 거래가 없습니다.';
  const {day, text} = clock({time: sale.time});
  return `${day}일 ${text} · ${sale.quantity}${unit} × ${sale.unitPrice}말 = ${sale.total}말`;
}

export function renderWorkshopPanel(container, game, id, act) {
  const workshop = game.mandates[id];
  const type = typeOf(game, id), op = type.operation, market = places[id].trade;
  const panel = panels.get(container) || buildPanel(container);
  const {root, values, buttons} = panel;
  panel.act = act; panel.id = id;
  root.setAttribute('aria-label', placeLabel(game, id) + ' 위임 장부');
  if (root.parentElement !== container) container.replaceChildren(root);
  root.dataset.running = String(workshop.enabled);
  buttons.start.dataset.order = workshop.enabled ? 'stop' : 'start';
  updateText(buttons.start, workshop.enabled ? '위임 중지' : '위임 시작');
  updateText(values.mode, placeLabel(game, id) + ' · ' + (workshop.enabled ? '위임 운영 중' : '직접 운영 중'));
  updateText(values.reason, workshopStatus(game, id));
  updateText(values.grain, game.families.player.purse + '말');
  updateText(values.budget, workshop.budget + '말');
  updateText(values.note, items[op.buy.item].name + ' 매입에는 운영 예산을 쓰고, 판매 대금은 가문 곡식에 더합니다.');
  transferButton(buttons.fund, game.families.player.purse, '맡기기');
  transferButton(buttons.withdraw, workshop.budget, '회수하기');
  const staff = game.people.filter(w => w.job?.place === id && ['crafter', 'hauler'].includes(w.job.as))
    .sort((a, b) => (a.job.as === b.job.as ? 0 : a.job.as === 'crafter' ? -1 : 1));
  const rows = staff.map(w => [w.id, w.role + ' ' + w.name, personView(game, w).action]);
  const key = JSON.stringify(rows);
  if (panel.staffKey !== key) {
    panel.staffKey = key; values.staff.replaceChildren();
    for (const [, name, action] of rows) {
      const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = name; dd.textContent = action; row.append(dt, dd); values.staff.append(row);
    }
  }
  const item = op.sell.item, unit = items[item].unit;
  const bonus = item === 'paper' ? clientBonus(game) : 0, unitPrice = bid(game, market, item);
  updateText(values.priceName, items[item].name + ' 시세');
  updateText(values.price, '한 ' + unit + '에 ' + unitPrice + '말' + (bonus ? ' · 단골 판매가 ' + (unitPrice + bonus) + '말' : ''));
  updateText(values.sales, workshop.sales + '건');
  updateText(values.last, saleSummary(workshop.lastSale, unit));
  updateText(values.income, workshop.income + '말');
  updateText(values.spent, workshop.spent + '말');
  updateText(values.wages, workshop.wages + '말');
  updateText(values.profit, (workshop.income - workshop.spent - workshop.wages) + '말');
  // 수레가 이 건물 생산물을 싣고 가면 판매 수입은 수레 장부에 잡혀 위임 판매 수입이 0일 수 있다.
  const books = buildingBooks(game, id);
  values.cart.hidden = !books.routes.length;
  if (books.routes.length) updateText(values.cart, (books.active ? '판매는 수레 장부에 잡힘. ' : '수레 노선이 이 건물에서 출발합니다. ')
    + '위임 장부 이익 ' + books.mandateProfit + '말 + 수레 노선 수입 ' + books.routeIncome + '말 = 합계 ' + books.total + '말');
}
