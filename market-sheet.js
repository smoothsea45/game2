// 시장 시트(마을별 시세 + 선택 인물의 사기·팔기). 3.6-3.
// 글은 숫자만, 설명은 data-tip(길게 누르기). 노드를 만들어 두고 바뀐 값만 쓴다(HUD 재그림에도 길게 누르는 버튼 유지).
import {hiddenMarket, isCore, marketView, neighborsAt, options, places, requestsAt} from './simulation.mjs';
import {items} from './data/items.mjs';
import {towns} from './data/towns.mjs';
import {josa} from './engine/steps.mjs';
import {icon, itemIcon, buildingIcon} from './icons.js';
import {el, setButton, setData, setText, sync} from './building-panel.js';
import {neighborRows, requestCard} from './social-view.mjs';
import {banTip, edictBadges} from './office-view.mjs';
import {sellLine} from './market-pulse.mjs';
import {markets} from './data/markets.mjs';
import {ruleOf} from './engine/market.mjs';
import {coin} from './engine/money.mjs';
import {tradeLine, forecastText} from './person-view.mjs';
import {marketGrid, priceSense, packLine, tradeBar} from './goods-view.mjs';
// 돈 표기: 그릴 때마다 지금 판의 모드로(core 냥·푼, full 말).
let money = n => n + '말', sheetGame = null;

const panels = new WeakMap();
// 핵심 모드(C-1)는 한성 시장 하나만 보인다. game을 안 주면 전부.
export const marketIds = game => Object.values(towns).flatMap(t => t.markets).filter(m => !(game && hiddenMarket(game, m)));
const townOf = market => towns[Object.keys(towns).find(id => towns[id].markets.includes(market))];
const arrows = {high: '↑', low: '↓', even: ''};
const arrowTip = {high: '평소보다 비쌉니다', low: '평소보다 쌉니다(수요가 늘어납니다)', even: '평소 값입니다'};

function stat(glyph) {
  const node = el('span', 'ms-stat'); node.append(icon(glyph), el('b'));
  return node;
}
function build() {
  const root = el('section', 'ms');
  const townRow = el('div', 'ms-towns'); townRow.setAttribute('role', 'group'); townRow.setAttribute('aria-label', '마을');
  const title = el('p', 'ms-title');
  const shift = el('p', 'ms-shift'); shift.hidden = true;   // E-3 core: 고른 사람의 셈(사기·팔기 값 변화)
  shift.append(el('span', 'ms-shift-buy'), el('span', 'ms-shift-sell'));
  const grid = el('div', 'ms-grid'); grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', '물품');
  const trade = el('div', 'ms-trade'); trade.setAttribute('role', 'group'); trade.hidden = true;
  // 4.6-1: 사기 · 팔기 탭. 고른 탭은 이 패널 메모리에만 둔다(저장 안 함).
  const tabs = el('div', 'ms-tabs'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', '거래');
  for (const [tab, glyph, cap] of [['buy', 'buy', '사기'], ['sell', 'sell', '팔기']]) {
    const b = el('button', 'ms-tab'); b.type = 'button'; b.dataset.act = 'tab'; b.dataset.tab = tab; b.setAttribute('role', 'tab');
    b.append(icon(glyph), el('i', null, cap)); tabs.append(b);
  }
  const sell = el('div', 'ms-sell'); sell.setAttribute('role', 'group'); sell.setAttribute('aria-label', '팔기'); sell.hidden = true;
  // 격자 머리 한 줄: 칸의 세 숫자가 무엇인지(사는 값 · 파는 값 · 재고).
  const legend = el('div', 'ms-legend'); legend.setAttribute('aria-hidden', 'true');
  for (const [glyph, text] of [['buy', '사는 값'], ['sell', '파는 값'], ['sheet', '재고']]) { const n = el('span'); n.append(icon(glyph), el('i', null, text)); legend.append(n); }
  // 4-4: 이웃 줄(초상 원 4 + 이름 + 얼굴·호감), 고른 이웃 선물 줄, 부탁 카드 한 장.
  const folks = el('div', 'ms-folks'); folks.setAttribute('role', 'group'); folks.setAttribute('aria-label', '이웃');
  const gift = el('div', 'ms-gift'); gift.hidden = true;
  const card = buildCard();
  const offices = el('button', 'of-open'); offices.type = 'button'; offices.dataset.act = 'offices'; offices.append(icon('seal'), el('i', null, '관직 보기')); offices.hidden = true;
  // C-2 핵심 모드: 물건 큰 카드(아이콘·이름·"지금 팔면 n말 · 아침보다 ↑↓"·하루 값 곡선). 전체 게임에서는 숨김.
  const cards = el('div', 'ms-cards'); cards.setAttribute('role', 'group'); cards.setAttribute('aria-label', '물건'); cards.hidden = true;
  const key = el('p', 'ms-key'); key.hidden = true;   // E-4: 격자 머리 한 줄(빨강 사는 값 · 초록 파는 값 · 막대 재고)
  key.append(el('b', 'ms-ask', '사는 값'), el('b', 'ms-bid', '파는 값'), el('span', null, '막대 재고(눈금 평소)'), el('span', 'ms-sense-hint', '셈 ' + priceSense + '이면 싼지 비싼지 보입니다'));
  const detail = buildDetail();
  const pack = el('p', 'ms-pack'); pack.hidden = true;   // core: 가주 짐 한 줄
  const bar = buildBar();
  root.append(townRow, title, shift, pack, offices, folks, gift, card.root, key, cards, tabs, detail.root, sell, trade, legend, grid, bar.root);
  return {pack, bar, root, cards, key, detail, shift, towns: townRow, title, offices, grid, legend, trade, tabs, sell, tab: 'buy', item: null, folks, gift, card, neighbor: null};
}
// ---- core 거래 막대(시트 아래에 붙음) -----------------------------------------------
function buildBar() {
  const root = el('div', 'ms-bar2'); root.hidden = true; root.setAttribute('role', 'group'); root.setAttribute('aria-label', '고른 물건 사기');
  const head = el('p', 'ms-bar2-head'); head.append(icon('buy'), el('strong'), el('span', 'ms-bar2-price'), el('span', 'ms-bar2-pack'));
  const why = el('p', 'ms-bar2-why'); why.setAttribute('role', 'alert');
  const btns = el('div', 'ms-bar2-btns');
  for (const kind of ['one', 'max']) {
    const b = el('button', 'ms-btn ms-bar2-btn'); b.type = 'button'; b.dataset.act = 'trade'; b.dataset.kind = 'buy'; b.dataset.bar = kind;
    b.append(icon('buy'), el('i', 'ms-cap'), el('b')); btns.append(b);
  }
  root.append(head, why, btns);
  return {root, head, why, one: btns.children[0], max: btns.children[1], icon: null, have: null};
}
function fillBar(bar, v, game) {
  bar.root.hidden = !v;
  if (!v) { bar.have = null; return; }
  const [glyph, name, price, pk] = bar.head.children;
  if (bar.icon !== v.item) { bar.icon = v.item; glyph.replaceWith(icon(itemIcon(v.item))); }
  setText(name, v.name); setText(price, coin(game, v.ask) + ' / ' + v.unit); setData(price, 'tip', '사는 값');
  setText(pk, '짐 ' + v.name + ' ' + v.have + '/' + v.cap);
  if (bar.have !== null && v.have > bar.have) {
    const gain = v.have - bar.have;
    pk.dataset.gain = '+' + gain; pk.classList.remove('pulse'); void pk.offsetWidth; pk.classList.add('pulse');
  }
  bar.have = v.have; bar.pkItem = v.item;
  setText(bar.why, v.why ?? ''); bar.why.hidden = !v.why; setData(bar.why, 'tip', v.why ?? ''); bar.root.dataset.why = String(Boolean(v.why));
  const lot = v.lotQty;
  setText(bar.one.children[1], '사기 ' + (lot || v.lot)); setText(bar.one.lastChild, lot ? coin(game, v.lotCost) : '');
  setData(bar.one, 'target', JSON.stringify({item: v.item, qty: v.lot})); setData(bar.one, 'order', 'buy');
  setButton(bar.one, {tip: v.name + ' ' + (lot || v.lot) + v.unit + ' 사기', label: '사기 ' + (lot || v.lot), enabled: lot > 0});
  const showMax = v.max > v.lot && !v.why;
  bar.max.hidden = !showMax;
  setText(bar.max.children[1], '가득 사기 ' + v.max); setText(bar.max.lastChild, coin(game, v.maxCost));
  setData(bar.max, 'target', JSON.stringify({item: v.item, qty: v.max})); setData(bar.max, 'order', 'buy');
  setButton(bar.max, {tip: v.name + ' ' + v.max + v.unit + ' 가득 사기', label: '가득 사기 ' + v.max, enabled: showMax});
}
// ---- 이웃 줄·부탁 카드 -------------------------------------------------------------
function makeFolk(id) {
  const b = el('button', 'ms-folk'); b.type = 'button'; b.dataset.act = 'folk'; b.dataset.folk = id;
  const face = el('span', 'ms-face'); face.append(icon('faceMid'), el('b'));
  b.append(el('span', 'ms-circle'), el('strong', 'ms-fname'), face);
  return b;
}
function fillFolk(b, row, selected, hint) {
  setText(b.children[0], row.initial); setText(b.children[1], row.name);
  const face = b.children[2];
  if (face.dataset.face !== row.face) { face.dataset.face = row.face; face.firstChild.replaceWith(icon(row.glyph)); }
  setText(face.lastChild, row.text);
  setData(b, 'here', String(row.here)); setData(b, 'hint', String(hint));
  setButton(b, {tip: row.tip, label: row.name + ' ' + row.text, pressed: selected});
}
function buildCard() {
  const root = el('div', 'ms-card'); root.hidden = true;
  const head = el('div', 'ms-card-head'), who = el('span', 'ms-circle'), what = el('span', 'ms-card-what');
  what.append(icon('paper'), el('strong'), el('i'));
  const pay = el('span', 'ms-card-pay'); pay.append(icon('grain'), el('b'));
  head.append(who, what, pay);
  const bar = el('div', 'ms-bar'); bar.append(el('i')); bar.setAttribute('role', 'img');
  const foot = el('div', 'ms-card-foot'), left = el('span', 'ms-left'), taker = el('span', 'ms-taker'), info = el('span', 'ms-card-info');
  info.append(left, taker);
  const buttons = el('div', 'ms-card-btns');
  for (const [order, glyph, cap] of [['promise', 'pinky', '약속'], ['deliver', 'jige', '납품']]) {
    const b = el('button', 'ms-btn'); b.type = 'button'; b.dataset.act = 'trade'; b.dataset.kind = order; b.append(icon(glyph), el('i', 'ms-cap', cap)); buttons.append(b);
  }
  foot.append(info, buttons);
  root.append(head, bar, foot);
  return {root, who, what, pay, bar, left, taker, buttons, icon: null};
}
function fillCard(card, c) {
  setText(card.who, c.initial);
  const [glyph, name, qty] = card.what.children;
  if (card.icon !== c.item) { card.icon = c.item; glyph.replaceWith(icon(itemIcon(c.item))); }
  setText(name, c.itemName); setText(qty, '×' + c.qty);
  setText(card.pay.lastChild, String(c.reward));
  setData(card.pay, 'tip', '보상 · 곡식 ' + c.reward + '말');
  const w = Math.round(100 * c.fraction) + '%';
  if (card.bar.firstChild.style.width !== w) card.bar.firstChild.style.width = w;
  card.bar.setAttribute('aria-label', '남은 시간 ' + c.seconds + '초');
  setData(card.bar, 'tip', '남은 시간 ' + c.seconds + '초');
  setText(card.left, c.seconds + '초'); setText(card.taker, c.taker ?? '아직 약속 없음');
  setData(card.root, 'mine', String(c.mine)); setData(card.root, 'taken', String(c.taker !== null));
  setData(card.root, 'tip', c.tip);
  c.buttons.forEach((r, i) => {
    const b = card.buttons.children[i];
    setData(b, 'target', JSON.stringify(r.target)); setData(b, 'order', r.order);
    setButton(b, {tip: r.label + ' · ' + c.neighbor + ' · ' + r.detail, label: c.neighbor + ' ' + r.label, enabled: r.enabled});
  });
}
function giftLine(panel, row) {
  const g = panel.gift;
  g.hidden = !row;
  if (!row) return;
  if (!g.firstChild) {
    const b = el('button', 'ms-btn'); b.type = 'button'; b.dataset.act = 'trade'; b.dataset.order = 'present'; b.dataset.kind = 'present';
    b.append(icon('bojagi'), el('i', 'ms-cap', '선물'));
    g.append(el('span', 'ms-gift-who'), b);
  }
  setText(g.firstChild, row.name + ' · ' + row.text);
  const b = g.lastChild;
  setData(b, 'target', JSON.stringify(row.gift.target));
  setButton(b, {tip: '선물 · ' + row.name + ' · ' + row.gift.detail, label: row.name + ' 선물', enabled: row.gift.enabled});
}

function makeItem(item) {
  const b = el('button', 'ms-item'); b.type = 'button'; b.dataset.act = 'item'; b.dataset.item = item;
  const top = el('span', 'ms-top'); top.append(icon(itemIcon(item)), el('strong', 'ms-name'), el('em', 'ms-arrow'), el('i', 'ms-mult'), el('span', 'ms-edict'));
  const nums = el('span', 'ms-nums'); nums.append(stat('buy'), stat('sell'), stat('sheet'));
  b.append(top, nums);
  return b;
}
function fillItem(b, row, selected, edict = {}, tipBan = '') {
  const [top, nums] = b.children, [ask, bid, stock] = nums.children;
  setText(top.children[1], row.name);
  setText(top.children[2], arrows[row.price]);
  setText(top.children[3], row.multiplier > 1 ? '×' + row.multiplier : '');
  const band = top.children[4];
  setText(band, edict.ban ? '금난' : ''); band.hidden = !edict.ban; setData(band, 'tip', edict.ban ? tipBan : '');
  setData(b, 'ban', String(Boolean(edict.ban)));
  setText(ask.lastChild, String(row.ask)); setText(bid.lastChild, String(row.bid)); setText(stock.lastChild, String(row.stock));
  setData(ask, 'tip', '사는 값 · 한 ' + row.unit + '에 ' + money(row.ask));
  setData(bid, 'tip', '파는 값 · 한 ' + row.unit + '에 ' + money(row.bid) + (edict.fix ? ' · 물가 고시(오늘만)' : ''));
  setData(bid, 'fix', String(Boolean(edict.fix)));
  setData(stock, 'tip', '시장 재고 · ' + row.stock + row.unit);
  const tip = (edict.ban ? '금난 · ' : '') + (edict.fix ? '고시 · ' : '') + row.name + ' · 사는 값 ' + money(row.ask) + ' · 파는 값 ' + money(row.bid) + ' · 재고 ' + row.stock + row.unit
    + ' · 하루 수요 ' + (row.daily ? row.daily + row.unit + (row.multiplier > 1 ? ' ×' + row.multiplier : '') : '없음') + ' · ' + arrowTip[row.price];
  setButton(b, {tip, label: row.name + ' 시세 ' + row.ask + '/' + row.bid, pressed: selected});
}
// ---- 핵심 모드 물건 카드 ------------------------------------------------------------
const SVG = 'http://www.w3.org/2000/svg';
const CURVE_SLOTS = 24;   // 하루 표본 수(full 360초 / 15초, core 1440초 / 60초)
function makeCard(item) {
  const b = el('button', 'ms-pcard'); b.type = 'button'; b.dataset.act = 'item'; b.dataset.item = item;
  const top = el('span', 'ms-pcard-top'), fore = el('em', 'ms-pcard-fore'); fore.hidden = true;
  const sense = el('i', 'ms-sense'); sense.hidden = true;
  top.append(icon(itemIcon(item)), el('strong', 'ms-pcard-name'), sense, fore);
  const prices = el('span', 'ms-pcard-prices'); prices.append(el('b', 'ms-ask'), el('b', 'ms-bid'), el('i', 'ms-none', '없음'));
  const meter = el('span', 'ms-pcard-meter'), bar = el('span', 'ms-pcard-bar'); bar.append(el('i'), el('u'));
  meter.append(bar, el('em', 'ms-pcard-have'));
  b.append(top, prices, meter);
  return b;
}
// 곡선 좌표: x = 하루 안의 순서, y = 이 물품 값의 최저~최고 안 위치.
export function curvePoints(bids, rule) {
  const span = Math.max(1, rule.max - rule.min);
  return bids.map((v, i) => [Math.round(i / (CURVE_SLOTS - 1) * 1000) / 10, Math.round((29 - 26 * Math.max(0, Math.min(1, (v - rule.min) / span))) * 10) / 10]);
}
// 좁은 칸엔 푼 숫자만(냥·푼 풀이는 tip).
function fillCardItem(b, g, selected) {
  const [top, prices, meter] = b.children, senseEl = top.children[2], fore = top.lastChild, ftext = forecastText(g.forecast);
  // 가주 셈이 높으면(priceSense) 싼지·비싼지 배지.
  senseEl.hidden = !g.sense; setText(senseEl, g.sense === 'cheap' ? '쌈' : g.sense === 'dear' ? '비쌈' : ''); setData(senseEl, 'sense', g.sense ?? ''); b.dataset.cheap = String(g.sense === 'cheap');
  setText(top.children[1], g.name);
  fore.hidden = !ftext; setText(fore, g.forecast === 'up' ? '↑' : g.forecast === 'down' ? '↓' : ''); setData(fore, 'dir', g.forecast ?? ''); setData(fore, 'tip', ftext);
  const [ask, bid, none] = prices.children;
  setText(ask, String(g.ask)); setText(bid, String(g.bid));
  ask.hidden = bid.hidden = g.absent; none.hidden = !g.absent;
  setData(ask, 'tip', '사는 값 · 한 ' + g.unit + '에 ' + money(g.ask)); setData(bid, 'tip', '파는 값 · 한 ' + g.unit + '에 ' + money(g.bid));
  const [bar, have] = meter.children, w = Math.round(g.fill * 100) + '%';
  if (bar.firstChild.style.width !== w) bar.firstChild.style.width = w;
  setText(have, String(g.stock));
  setData(bar, 'tip', g.tip);
  setData(b, 'absent', String(g.absent));
  const said = g.absent ? '아직 시전에 없음' : '사는 값 ' + money(g.ask) + ' · 파는 값 ' + money(g.bid);
  const text = g.name + ' · ' + said + ' · ' + g.tip + (ftext ? ' · ' + ftext : '') + (g.sense === 'cheap' ? ' · 평소보다 쌈' : g.sense === 'dear' ? ' · 평소보다 비쌈' : '');
  setButton(b, {tip: text, label: text, pressed: selected});
}
// 고른 물건의 펼침: 하루 곡선 + "지금 팔면…" 문장 + 예보. 한 번 만들어 둔다.
function buildDetail() {
  const root = el('div', 'ms-detail'); root.hidden = true;
  const head = el('p', 'ms-detail-head'); head.append(icon('coin'), el('strong'), el('span', 'ms-pcard-line'), el('em', 'ms-pcard-fore'));
  const svg = document.createElementNS(SVG, 'svg'); svg.setAttribute('class', 'ms-curve'); svg.setAttribute('viewBox', '0 0 100 32');
  svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true');
  const base = document.createElementNS(SVG, 'line'); base.setAttribute('class', 'ms-curve-base'); base.setAttribute('x1', '0'); base.setAttribute('x2', '100');
  const line = document.createElementNS(SVG, 'polyline'); line.setAttribute('class', 'ms-curve-line');
  const dot = document.createElementNS(SVG, 'circle'); dot.setAttribute('class', 'ms-curve-dot'); dot.setAttribute('r', '2.2');
  svg.append(base, line, dot);
  root.append(head, svg);
  return {root, head, svg, icon: null};
}
function fillDetail(d, row, pulse, market) {
  const rule = ruleOf(sheetGame, market, row.item), morning = pulse?.morning(row.item) ?? null, line = sellLine(row, morning, money);
  const [glyph, name, text, fore] = d.head.children, ftext = forecastText(row.forecast);
  if (d.icon !== row.item) { d.icon = row.item; glyph.replaceWith(icon(itemIcon(row.item))); }
  setText(name, row.name);
  setText(text, row.absent ? '아직 시전에 없음' : line.text); setData(text, 'dir', row.absent ? 'even' : line.dir);
  fore.hidden = !ftext; setText(fore, ftext); setData(fore, 'dir', row.forecast ?? '');
  const [base, poly, dot] = d.svg.children, pts = curvePoints(pulse?.curve(row.item) ?? [], rule);
  if (morning !== null) { const y = String(curvePoints([morning], rule)[0][1]); base.setAttribute('y1', y); base.setAttribute('y2', y); base.style.display = ''; } else base.style.display = 'none';
  const str = pts.map(p => p.join(',')).join(' ');
  if (poly.getAttribute('points') !== str) poly.setAttribute('points', str);
  const last = pts[pts.length - 1];
  dot.style.display = last ? '' : 'none';
  if (last) { dot.setAttribute('cx', String(last[0])); dot.setAttribute('cy', String(last[1])); }
  setData(d.root, 'dir', row.absent ? 'even' : line.dir);
}
function makeTown(market) {
  const b = el('button', 'ms-town'); b.type = 'button'; b.dataset.act = 'town'; b.dataset.market = market;
  b.append(icon(buildingIcon(places[market].initialType)), el('i', 'ms-cap'));
  return b;
}
const TRADE = {buy: ['buy', '사기'], sell: ['sell', '팔기'], pickUp: ['load', '집기'], putDown: ['unload', '내려놓기']};
function makeTrade(key) {
  const kind = key.split(':')[0];
  const b = el('button', 'ms-btn'); b.type = 'button'; b.dataset.act = 'trade'; b.dataset.kind = kind;
  b.append(icon(TRADE[kind][0]), el('i', 'ms-cap', TRADE[kind][1]), el('b'));
  return b;
}

// 이 물품의 거래 줄: 사기 n · 팔기 n · 집기 n(매대·인수대에 있으면) · 내려놓기 n(짐에 있으면). 순수 함수(화면 시험용).
// 선택 인물의 options 중 target.item이 이 물품인 것을 그대로 쓴다. 팔기는 선택지가 없으면 이유 버튼을 둔다.
export function tradeRows(game, market, item, personId) {
  const person = game.people.find(p => p.id === personId), choices = person ? options(game, personId) : [];
  const name = items[item].name, who = person?.head ? '가주' : person?.name;
  const reasons = why => ['buy', 'sell'].map(kind => ({key: kind + ':none', kind, qty: null, enabled: false, tip: TRADE[kind][1] + ' · ' + why}));
  if (!person) return reasons('인물을 고르세요.');
  if (person.family !== 'player') return reasons('내 가문의 인물만 거래를 지시합니다.');
  if (!choices.some(c => c.id === 'buy')) return reasons('이 인물은 거래할 수 없습니다. 가주나 성인 가족을 고르세요.');
  if (person.at !== market) return reasons(places[market].name + ' 건물 안에 서 있어야 합니다(건물을 누르고 "여기로").');
  const out = [];
  for (const kind of ['buy', 'sell', 'pickUp', 'putDown']) {
    const found = choices.filter(c => c.id === kind && c.target?.item === item);
    for (const c of found) {
      const tag = c.target.holder ? ':' + c.target.holder + (c.target.tag ? ':' + c.target.tag : '') : '';
      out.push({key: kind + ':' + item + tag, kind, qty: c.qty, enabled: c.enabled, tip: TRADE[kind][1] + ' · ' + c.detail, target: c.target});
    }
    if (kind === 'sell' && !found.length) {
      out.push({key: 'sell:none', kind, qty: null, enabled: false,
        tip: '팔기 · ' + who + ' 짐에 ' + name + josa(name, '이/가') + ' 없습니다. 매대에서 집거나 공방에서 집어 오세요.'});
    }
  }
  return out;
}

// 사기 탭 줄: 이 물품의 사기 버튼 하나(꺼졌으면 이유). 순수 함수.
export const buyRows = (game, market, item, personId) => tradeRows(game, market, item, personId).filter(r => r.kind === 'buy');

// 팔기 탭 줄(순수 함수). 선택 인물의 options만 쓴다.
// {reason, pack: [{key, item, name, qty, total, sell, putDown}], stock: [{key, item, name, qty, holder, pick}], empty}
// 버튼 = {kind, qty, enabled, tip, target}. reason이 있으면 줄은 없고 이유만 보인다(인물 없음·남의 가문·거래 못 함·시장 밖).
const HOLDER = {shelf: '선반', stall: '매대', pickup: '인수대'};
export function sellRows(game, market, personId) {
  const person = game.people.find(p => p.id === personId), none = reason => ({reason, pack: [], stock: [], empty: false});
  if (!person) return none('인물을 고르세요.');
  if (person.family !== 'player') return none('내 가문의 인물만 거래를 지시합니다.');
  const choices = options(game, personId);
  if (!choices.some(c => c.id === 'buy')) return none('이 인물은 거래할 수 없습니다. 가주나 성인 가족을 고르세요.');
  if (person.at !== market) return none(places[market].name + ' 건물 안에 서 있어야 합니다(건물을 누르고 "여기로").');
  const button = c => ({kind: c.id, qty: c.qty, enabled: c.enabled, tip: TRADE[c.id][1] + ' · ' + c.detail, target: c.target});
  const pack = choices.filter(c => c.id === 'putDown').map(down => {
    const item = down.target.item, sell = choices.find(c => c.id === 'sell' && c.target?.item === item);
    const total = sell?.total;
    return {key: 'pack:' + item, item, name: items[item].name, qty: down.qty, total: total === undefined ? null : total,
      sell: sell ? button(sell) : null, putDown: button(down), banned: sell && !sell.enabled && sell.detail.startsWith('금난전') ? sell.detail : null};
  });
  const stock = choices.filter(c => c.id === 'pickUp').map(c => {
    const {holder, item, tag} = c.target;
    return {key: 'stock:' + holder + ':' + item + (tag ? ':' + tag : ''), item, name: items[item].name, qty: c.qty, holder: HOLDER[holder], pick: button(c)};
  });
  return {reason: null, pack, stock, empty: pack.length === 0};
}
const NOPACK = '짐이 비었습니다. 매대나 공방에서 집어 오세요.';

// ctx: {issue(id, target), chooseMarket(id), refresh(), notify(text, error)}
export function renderMarketSheet(container, game, market, selectedId, ctx) {
  let panel = panels.get(container);
  if (!panel) { panel = build(); panels.set(container, panel); listen(panel); }
  if (panel.root.parentElement !== container) container.replaceChildren(panel.root);
  panel.ctx = ctx;
  const view = marketView(game, market);
  const ids = marketIds(game);
  panel.towns.hidden = ids.length < 2;   // 시장이 하나뿐이면 마을 탭을 두지 않는다
  sync(panel.towns, ids, makeTown).forEach(b => {
    const m = b.dataset.market, name = townOf(m).name + ' ' + places[m].name;
    setText(b.lastChild, townOf(m).name);
    setButton(b, {tip: name, label: name, pressed: m === market});
  });
  setText(panel.title, view.name);
  const core = isCore(game);
  money = n => coin(game, n); sheetGame = game;
  panel.root.dataset.core = String(core);
  panel.offices.hidden = market !== 'market' || !ctx.openOffices || core;
  panel.cards.hidden = !core;
  {
    const who = game.people.find(p => p.id === selectedId), line = core && who?.family === 'player' ? tradeLine(game, who) : null;
    panel.shift.hidden = !line;
    if (line) {
      const [b, sl] = panel.shift.children;
      setText(b, line.buy ? '사기 ' + line.buy : ''); setText(sl, line.sell ? '팔기 ' + line.sell : '');
      setData(panel.shift, 'tip', who.name + ' · 셈 ' + who.abilities.trade + ' · ' + line.text);
    }
  }
  const person = game.people.find(p => p.id === selectedId), choices = person?.family === 'player' ? options(game, selectedId) : [];
  if (ctx.focus) { panel.neighbor = ctx.focus; ctx.focus = null; }
  const folks = neighborRows(neighborsAt(game, market), choices, {atMarket: person?.at === market, giver: choices.some(c => c.id === 'present') || Boolean(person?.kin)});
  if (!folks.some(f => f.id === panel.neighbor)) panel.neighbor = null;
  panel.folks.hidden = folks.length === 0 || core;
  sync(panel.folks, folks.map(f => f.id), makeFolk).forEach((b, i) => fillFolk(b, folks[i], folks[i].id === panel.neighbor, Boolean(ctx.pick) && folks[i].gift.enabled));
  giftLine(panel, core ? null : folks.find(f => f.id === panel.neighbor) ?? null);
  const request = requestsAt(game, market)[0];
  panel.card.root.hidden = !request || core;
  if (request && !core) fillCard(panel.card, requestCard(request, choices, f => game.families[f].name));
  if (!view.rows.some(r => r.item === panel.item)) panel.item = null;
  const edicts = edictBadges(game, market);
  sync(panel.grid, view.rows.map(r => r.item), makeItem).forEach((b, i) => { const it = view.rows[i].item, e = edicts[it] ?? {}; fillItem(b, view.rows[i], b.dataset.item === panel.item, e, e.ban ? banTip(game, market, it, e.ban) : ''); });
  panel.key.hidden = !core; panel.title.hidden = core;
  if (core) {
    const grid4 = marketGrid(game, market);
    panel.key.lastChild.hidden = grid4.length > 0 && 'sense' in grid4[0];
    sync(panel.cards, grid4.map(g => g.item), makeCard).forEach((b, i) => fillCardItem(b, grid4[i], b.dataset.item === panel.item));
    const row = view.rows.find(r => r.item === panel.item);
    panel.detail.root.hidden = !row;
    if (row) fillDetail(panel.detail, row, ctx.pulse, market);
  } else panel.detail.root.hidden = true;
  panel.tabs.querySelectorAll('.ms-tab').forEach(b => setButton(b, {tip: b.dataset.tab === 'buy' ? '사기 · 이 시장이 파는 물품' : '팔기 · 짐의 물품을 팔고 매대에서 집기',
    label: b.dataset.tab === 'buy' ? '사기' : '팔기', pressed: b.dataset.tab === panel.tab}));
  const selling = panel.tab === 'sell';
  panel.sell.hidden = !selling;
  {
    const pl = core && person?.family === 'player' && person.at === market ? packLine(game, selectedId) : null;
    panel.pack.hidden = !pl; if (pl) setText(panel.pack, pl.text);
  }
  panel.grid.hidden = selling || core; panel.legend.hidden = selling || core;
  if (selling) { panel.bar.root.hidden = true; panel.trade.hidden = true; fillSell(panel, sellRows(game, market, selectedId)); return; }
  const barData = core && panel.item ? tradeBar(game, market, panel.item, selectedId) : null;
  fillBar(panel.bar, barData, game);
  if (core) {
    if (barData || (panel.item && person?.family === 'player' && person.at === market)) { panel.trade.hidden = true; return; }
  }
  panel.trade.hidden = !panel.item;
  if (!panel.item) return;
  const row = view.rows.find(r => r.item === panel.item), rows = buyRows(game, market, panel.item, selectedId);
  panel.trade.setAttribute('aria-label', row.name + ' 거래');
  sync(panel.trade, rows.map(r => r.key), makeTrade).forEach((b, i) => {
    const r = rows[i];
    setText(b.lastChild, r.qty === null ? '' : String(r.qty));
    setData(b, 'target', JSON.stringify(r.target ?? null)); setData(b, 'order', r.kind);
    setButton(b, {tip: r.tip, label: TRADE[r.kind][1] + ' ' + row.name, enabled: r.enabled});
  });
}
function makeSellLine(key) {
  const line = el('div', 'ms-line'); line.dataset.kind = key.split(':')[0];
  const head = el('span', 'ms-line-head'); head.append(icon('sheet'), el('strong'), el('b', 'ms-line-qty'), el('i', 'ms-line-note'));
  const btns = el('span', 'ms-line-btns');
  line.append(head, btns);
  return line;
}
function lineButton(kind) {
  const b = el('button', 'ms-btn'); b.type = 'button'; b.dataset.act = 'trade'; b.dataset.kind = kind;
  b.append(icon(TRADE[kind][0]), el('i', 'ms-cap', TRADE[kind][1]), el('b'));
  return b;
}
function fillLine(line, row, kinds, note) {
  const [glyph, name, qty, noteNode] = line.firstChild.children;
  if (line.dataset.glyph !== itemIcon(row.item)) { line.dataset.glyph = itemIcon(row.item); glyph.replaceWith(icon(itemIcon(row.item))); }
  setText(name, row.name); setText(qty, '×' + row.qty); setText(noteNode, note);
  const btns = line.lastChild;
  sync(btns, kinds.map(k => k.kind), lineButton).forEach((b, i) => {
    const {kind, button} = kinds[i];
    setText(b.lastChild, String(button.qty));
    setData(b, 'target', JSON.stringify(button.target)); setData(b, 'order', kind);
    setButton(b, {tip: button.tip, label: TRADE[kind][1] + ' ' + row.name, enabled: button.enabled});
  });
}
function fillSell(panel, view) {
  const box = panel.sell, keys = [];
  if (view.reason) {
    sync(box, ['reason'], () => el('p', 'ms-note')).forEach(n => setText(n, view.reason));
    return;
  }
  const lines = [];
  for (const r of view.pack) lines.push({row: r, buttons: [r.sell && {kind: 'sell', button: r.sell}, {kind: 'putDown', button: r.putDown}].filter(Boolean),
    note: r.banned ?? (r.total === null ? '' : '받을 값 ' + money(r.total))});
  const stock = view.stock;
  keys.push(...lines.map(l => l.row.key), ...(view.empty ? ['empty'] : []), ...(stock.length ? ['stock-head'] : []), ...stock.map(s => s.key));
  const nodes = sync(box, keys, key => key === 'empty' || key === 'stock-head' ? el('p', 'ms-note') : makeSellLine(key));
  nodes.forEach((n, i) => {
    const key = keys[i];
    if (key === 'empty') setText(n, NOPACK);
    else if (key === 'stock-head') setText(n, '내 매대·인수대');
    else if (key.startsWith('pack:')) { const l = lines.find(x => x.row.key === key); fillLine(n, l.row, l.buttons, l.note); }
    else { const s = stock.find(x => x.key === key); fillLine(n, s, [{kind: 'pickUp', button: s.pick}], s.holder); }
  });
}
function listen(panel) {
  panel.root.addEventListener('click', event => {
    const button = event.target.closest('button[data-act]');
    if (!button || !panel.root.contains(button)) return;
    const act = button.dataset.act;
    if (act === 'town') { panel.item = null; panel.ctx.chooseMarket(button.dataset.market); return; }
    if (act === 'folk') {
      const id = button.dataset.folk;
      if (panel.ctx.pick && button.dataset.hint === 'true') { panel.ctx.pick = false; panel.neighbor = id; panel.ctx.issue('present', {holder: id}); return; }
      panel.neighbor = panel.neighbor === id ? null : id; panel.ctx.refresh(); return;
    }
    if (act === 'offices') { panel.ctx.openOffices(); return; }
    if (act === 'tab') { panel.tab = button.dataset.tab; panel.ctx.refresh(); return; }
    if (act === 'item') {
      panel.item = panel.item === button.dataset.item ? null : button.dataset.item; panel.ctx.refresh();
      if (panel.item && panel.root.dataset.core === 'true' && panel.tab !== 'buy') requestAnimationFrame(() => panel.detail.root.scrollIntoView?.({block: 'nearest'}));
      return;
    }
    if (button.getAttribute('aria-disabled') === 'true') { if (button.dataset.tip) panel.ctx.notify(button.dataset.tip, true); return; }
    if (button.dataset.order === 'present') panel.ctx.pick = false;
    panel.ctx.issue(button.dataset.order, JSON.parse(button.dataset.target));
  });
}
