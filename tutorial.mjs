// 핵심 모드 출신별 단계 튜토리얼(E-9c, docs/CORE2.md 20절): 처음 하는 사람에게 "무엇을 누를지" 한 걸음씩 가리킨다.
// DOM 없음. 상태는 읽기만 한다. 화면(tutorial.js)이 target 설명을 실제 요소로 바꿔 손가락·말풍선을 얹는다.
// 진행 기록 t = {index, mark}. mark는 단계가 시작될 때 찍은 지갑·판매 수·선반 수(그 뒤로 달라졌는지 비교용).
// ui = {selected, inside, sheet}: 고른 인물 id · 안에 든 건물 id(없으면 null) · 열린 주머니/시트 이름(예: 'market').
import {headOf, held, personView, places, mainShop} from './simulation.mjs';
import {operationOf} from './engine/buildings.mjs';
import {crewView} from './engine/crew.mjs';
import {counterTotal} from './engine/counter.mjs';
import {carried, josa} from './engine/steps.mjs';
import {coinWords} from './engine/money.mjs';
import {marketGrid} from './goods-view.mjs';
import {ruleOf} from './engine/market.mjs';
import {lotOf, room} from './engine/pack.mjs';
import {recipes} from './data/recipes.mjs';
import {items} from './data/items.mjs';

const busy = (s, p) => Boolean(p) && (personView(s, p).mode !== 'idle' || p.plans.length > 0);
const shelfOf = (s, w, item) => held(s, {owner: 'player', place: w, role: 'shelf', item});
const jobOf = (s, as, w) => s.people.find(p => p.family === 'player' && p.job?.place === w && p.job.as === as);
const eul = name => name + josa(name, '을/를'), iga = name => name + josa(name, '이/가');
const total = c => Object.values(c).reduce((n, v) => n + v, 0);

// 단계가 시작될 때 찍는 값.
export const markOf = s => ({buy: (() => { const w = mainShop(s); return w ? shelfOf(s, w, operationOf(s, w).buy.item) : 0; })(), purse: s.families.player.purse, sold: s.counters.sold, prod: (() => { const w = mainShop(s); return w ? shelfOf(s, w, operationOf(s, w).sell.item) : 0; })(), counter: counterTotal(s, 'workshop')});

function workshopContext(s, w) {
  const op = operationOf(s, w), recipe = recipes[op.recipe], buy = op.buy.item, sell = op.sell.item;
  const hauler = jobOf(s, 'hauler', w), crafter = jobOf(s, 'crafter', w), head = headOf(s, 'player');
  const need = recipe.inputs[buy] ?? 1;
  const crew = crewView(s, w);
  return {w, op, recipe, buy, sell, hauler, crafter, head, need, crew, shop: places[w].name,
    buyName: items[buy].name, sellName: items[sell].name,
    prod: shelfOf(s, w, sell)};
}

// ---- 공방 출신(장인·술집·떡집) ------------------------------------------------
// 공방 안(내부 띠)에서 일꾼 칩을 골라 큰 버튼을 누른다: ui.worker = 칩으로 고른 일꾼. 고른 이가 그 일의 사람이 아니면 칩을 먼저 가리킨다.
const chipOrBig = (ui, who, act) => (who && ui.worker !== who.id && ui.selected !== who.id ? {kind: 'workerChip', id: who.id} : {kind: 'big', act});
const workshopSteps = [
  {id: 'hello', title: '시작', next: '시작', build: c => ({text: c.shop + '의 주인이 되셨습니다. 재료를 사 와서 → 만들고 → 팔면 돈과 평판(별)이 쌓입니다. 한 바퀴 같이 해 봐요.', target: null}),
    done: () => false},
  // 짐꾼·일꾼은 공방 안 띠에서 고른다(명단에는 가족만 있다). 그래서 들어가기가 먼저다.
  {id: 'enter', title: '공방 들어가기', build: c => ({text: '먼저 ' + c.shop + '에 들어가 보세요. 일꾼과 짐꾼에게 일을 시키는 곳입니다.', target: null, help: {label: c.shop + ' 들어가기', act: 'enter', place: c.w}}),
    done: (s, ui, m, c) => ui.inside === c.w || c.prod > 0},
  {id: 'joinCrew', title: '만들기', build: (c, s, m, ui) => ({text: `일꾼 ${eul(c.crafter?.name ?? '')} 고르고 '${c.recipe.name}에 넣기'를 누르세요.`, target: chipOrBig(ui, c.crafter, 'produce')}),
    done: (s, ui, m, c) => c.crew.members.length > 0 || c.prod > 0},
  {id: 'waitMake', title: '만드는 중', wait: true, build: c => ({text: '만드는 중… 공수가 다 차면 선반에 ' + iga(c.sellName) + ' 나옵니다. 사람을 더 넣으면 빨라집니다.', target: {kind: 'prod'}}),
    done: (s, ui, m, c) => c.prod >= 1},
  {id: 'sellRun', title: '팔러 가기', fresh: true, build: (c, s, m, ui) => ({text: `짐꾼 ${eul(c.hauler?.name ?? '')} 고르고 '${c.sellName} 팔러 가기'를 누르세요.`, target: chipOrBig(ui, c.hauler, 'sellRun')}),
    done: (s, ui, m, c) => !c.hauler || c.hauler.plans.some(pl => pl.action === 'sellRun') || s.counters.sold > m.sold || s.families.player.purse > m.purse},
  {id: 'waitSell', title: '파는 중', wait: true, build: c => ({text: iga(c.hauler?.name ?? '짐꾼') + ' 시전에서 파는 중…', target: {kind: 'workerChip', id: c.hauler?.id}}),
    done: (s, ui, m) => s.families.player.purse > m.purse || s.counters.sold > m.sold},
  {id: 'paid', title: '팔렸습니다', next: '다음', build: (c, s, m) => ({text: '팔렸습니다! 돈 ' + coinWords(Math.max(0, s.families.player.purse - m.purse)) + josa(coinWords(Math.max(0, s.families.player.purse - m.purse)), '이/가') + ' 들어왔고 평판이 쌓였습니다. 이걸 되풀이하면 별이 오릅니다.', target: null}),
    done: () => false},
  {id: 'fetch', title: '사 오기', fresh: true, build: (c, s, m, ui) => ({text: `재료 ${iga(c.buyName)} 줄었습니다. 짐꾼 ${eul(c.hauler?.name ?? '')} 고르고 '${c.buyName} 사 오기'를 누르세요 — 재료가 떨어지기 전에 사 두어야 일이 멈추지 않습니다.`, target: chipOrBig(ui, c.hauler, 'fetchSupply')}),
    done: (s, ui, m, c) => !c.hauler || c.hauler.plans.some(pl => pl.action === 'fetchSupply') || shelfOf(s, c.w, c.buy) > m.buy},
  {id: 'waitFetch', title: '기다리기', wait: true, build: c => ({text: iga(c.hauler?.name ?? '짐꾼') + ' 시전에서 ' + eul(c.buyName) + ' 사 오는 중… (아래 시계가 흐릅니다)', target: {kind: 'workerChip', id: c.hauler?.id}}),
    done: (s, ui, m, c) => !c.hauler || shelfOf(s, c.w, c.buy) > m.buy || (!c.hauler.plans.some(pl => pl.action === 'fetchSupply') && !busy(s, c.hauler))},
  {id: 'upgrade', title: '키우기', next: '다음', build: () => ({text: `돈이 모이면 공방 시트의 '개선'으로 공방을 키웁니다(더 빨리·더 많이). 손이 바쁘면 '위임'도 있지만 매출의 20%를 수수료로 뗍니다.`, target: {kind: 'upgrade'}}),
    done: () => false},
  {id: 'done', title: '끝', next: '끝', build: () => ({text: `이제 위쪽 '할 일' 칩이 다음 일을 알려 줍니다. 막히면 칩을 누르세요.`, target: {kind: 'chip'}}),
    done: () => false}
];

// ---- 상인 출신 ------------------------------------------------------------------
function traderContext(s) {
  const head = headOf(s, 'player'), load = head ? total(carried(s, head)) : 0;
  const moving = Boolean(head) && (head.plans.length > 0 || personView(s, head).mode === 'walk');
  const grid = marketGrid(s, 'market').filter(g => !g.absent);
  const sees = grid.some(g => g.sense !== undefined);
  // 싼 쪽: '쌈' 카드가 있으면 그것, 없으면 사는 값이 평소 값(base)에 가장 낮은 물건.
  const ratio = g => g.ask / Math.max(1, ruleOf(s, 'market', g.item).base);
  const best = grid.find(g => g.sense === 'cheap') ?? [...grid].sort((a, b) => ratio(a) - ratio(b))[0] ?? null;
  const lot = best ? lotOf(s, 'player', 'market', best.item) : 0, cap = best && head ? (carried(s, head)[best.item] ?? 0) + room(s, head, best.item) : 0;
  return {head, load, moving, onCounter: counterTotal(s, 'workshop'), best, sees, lot, cap, unit: best?.unit ?? '', name: head?.name ?? '가주'};
}
const traderSteps = [
  {id: 'hello', title: '시작', next: '시작', build: () => ({text: '상인은 물건을 만들지 않습니다. 시전에서 싸게 사서 → 내 좌판에 내려놓으면 → 손님이 웃돈을 주고 사 갑니다.', target: null}),
    done: () => false},
  {id: 'pickHead', title: '가주 고르기', build: c => ({text: '가주 ' + c.name + josa(c.name, '을/를') + ' 누르세요.', target: {kind: 'person', id: c.head?.id}}),
    done: (s, ui, m, c) => !c.head || ui.selected === c.head.id || c.head.at === 'market' || c.load > 0},
  {id: 'goMarket', title: '시전으로', build: c => c.moving
    ? {text: c.name + josa(c.name, '이/가') + ' 시전으로 가는 중…', target: null, wait: true}
    : {text: '가주를 시전으로 보내세요.', target: null, help: {label: '시전으로 보내기', act: 'move', place: 'market', who: c.head?.id}},
    done: (s, ui, m, c) => !c.head || c.head.at === 'market' || ui.sheet === 'market' || c.load > 0},
  {id: 'openMarket', title: '장보기', build: () => ({text: `'장보기'를 눌러 시장을 여세요.`, target: {kind: 'shopButton'}}),
    done: (s, ui, m, c) => ui.sheet === 'market' || c.load > 0},
  {id: 'buyCheap', title: '싸게 사기', build: c => ({text: `사는 값(빨강)이 낮은 물건이 쌉니다. 한 번 누르면 ${c.lot}${c.unit}, 가주 짐은 ${c.cap}${c.unit}까지 — '가득 사기'로 한 번에 채울 수 있습니다.` + (c.sees ? ` '쌈'이 붙은 물건이 쉽습니다.` : ``),
    target: c.best ? {kind: 'marketItem', item: c.best.item, buy: true} : {kind: 'marketCheap'}}),
    done: (s, ui, m, c) => c.load > 0 || c.onCounter > 0},
  {id: 'goStall', title: '좌판으로', build: c => c.moving
    ? {text: c.name + josa(c.name, '이/가') + ' 좌판으로 가는 중…', target: null, wait: true}
    : {text: '산 물건을 좌판으로 가져가세요.', target: null, help: {label: '좌판으로 가져가기', act: 'move', place: 'workshop', who: c.head?.id}},
    done: (s, ui, m, c) => !c.head || c.head.at === 'workshop' || c.onCounter > 0},
  {id: 'putDown', title: '내려놓기', build: c => ({text: `가주를 눌러 '내려놓기' — 물건이 좌판 판매 칸에 오릅니다. 다 했으면 '닫기'.`, target: {kind: 'putDown'}, help: {label: '좌판 열기', act: 'building', place: 'workshop'}, hintWho: c.name}),
    done: (s, ui, m, c) => c.onCounter > 0},
  {id: 'waitCustomer', title: '손님 기다리기', wait: true, fresh: true, build: () => ({text: '손님을 기다리는 중… 좌판 물건이 팔리면 돈이 들어옵니다.', target: null}),
    done: (s, ui, m) => s.families.player.purse > m.purse},
  {id: 'paid', title: '팔렸습니다', next: '다음', build: (c, s, m) => ({text: '팔렸습니다! 돈 ' + coinWords(Math.max(0, s.families.player.purse - m.purse)) + '. 산 값보다 비싸게 팔린 만큼이 남는 돈입니다.', target: null}),
    done: () => false},
  {id: 'grow', title: '키우기', next: '다음', build: () => ({text: '돈이 쌓이면 빈터에 공방을 지어 직접 만들 수도 있습니다.', target: null}),
    done: () => false},
  {id: 'done', title: '끝', next: '끝', build: () => ({text: `이제 위쪽 '할 일' 칩이 다음 일을 알려 줍니다. 막히면 칩을 누르세요.`, target: {kind: 'chip'}}),
    done: () => false}
];

const kindOf = s => (mainShop(s) ? 'workshop' : 'trader');
const defsOf = s => (kindOf(s) === 'workshop' ? workshopSteps : traderSteps);
const ctxOf = s => (kindOf(s) === 'workshop' ? workshopContext(s, mainShop(s)) : traderContext(s));

export const tutorialSteps = s => defsOf(s).map(d => ({id: d.id, title: d.title, wait: Boolean(d.wait), next: d.next ?? null}));

export const tutorialStart = s => ({index: 0, mark: markOf(s)});

export function tutorialNow(s, ui, t) {
  const defs = defsOf(s);
  if (!t || t.index >= defs.length || t.index < 0) return null;
  const d = defs[t.index], c = ctxOf(s), mark = t.mark ?? markOf(s);
  const b = d.build(c, s, mark, ui ?? {});
  return {id: d.id, index: t.index, total: defs.length, title: d.title, text: b.text, target: b.target ?? null, fallback: b.fallback ?? null,
    place: c.w ?? null, wait: Boolean(d.wait || b.wait), next: d.next ?? null, help: b.help ?? null, hintWho: b.hintWho ?? null};
}

// 지금 단계가 끝났으면 다음으로(여러 단계를 한꺼번에 넘길 수 있다). 바뀐 게 없으면 같은 객체를 돌려준다.
export function tutorialAdvance(s, ui, t) {
  const defs = defsOf(s);
  if (!t || t.index >= defs.length) return t;
  let {index, mark} = t;
  mark = mark ?? markOf(s);
  const c = ctxOf(s);
  while (index < defs.length && defs[index].done(s, ui, mark, c)) {
    index++;
    if (index < defs.length && defs[index].fresh) mark = markOf(s);
  }
  return index === t.index && mark === t.mark ? t : {...t, index, mark};
}

// 읽기만 하는 단계('다음'·'시작'·'끝')는 버튼으로만 넘어간다.
export function tutorialNext(s, t) {
  const defs = defsOf(s);
  if (!t || t.index >= defs.length || !defs[t.index].next) return t;
  const index = t.index + 1;
  return {...t, index, mark: index < defs.length && defs[index].fresh ? markOf(s) : t.mark ?? markOf(s)};
}

// ---- 진행 기록(localStorage 'hanseong-tutorial') ---------------------------------
// 저장 칸에는 게임 id를 넣을 자리가 없어(저장 검증이 엄격) 출신+가주 이름을 게임 표지로 쓴다.
// 출신 화면으로 새 판을 열 때만 기록을 새로 쓴다. 표지가 다르거나 기록이 없는 옛 저장은 튜토리얼이 꺼진 채다.
export const TUTORIAL_KEY = 'hanseong-tutorial';
export const tutorialGameId = s => (s?.origin ?? 'core') + ':' + (headOf(s, 'player')?.name ?? '');
export function loadTutorial(storage, s) {
  try {
    const r = JSON.parse(storage?.getItem(TUTORIAL_KEY) ?? 'null');
    if (!r || r.v !== 1 || r.game !== tutorialGameId(s) || !Number.isInteger(r.index)) return null;
    return {index: r.index, mark: r.mark ?? null, off: Boolean(r.off)};
  } catch { return null; }
}
export function saveTutorial(storage, s, rec) {
  try { storage?.setItem(TUTORIAL_KEY, JSON.stringify({v: 1, game: tutorialGameId(s), index: rec.index, mark: rec.mark ?? null, off: Boolean(rec.off)})); return true; } catch { return false; }
}
export const startTutorial = (storage, s) => saveTutorial(storage, s, {index: 0, mark: null, off: false});
