// 행동 등록부. 플레이어 명령도, 관리인·AI의 배정도 같은 행동이다.
//   registerAction(이름, {who(p,s), option(s,p) -> {label,detail,enabled}|null, plan(s,p,args) -> plan, exec(s,p) -> 결과})
// plan이 있으면 명령은 그 계획으로 현재 계획을 교체하고 첫 대기 단계까지 즉시 실행한다.
import {places} from '../world.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {items} from '../data/items.mjs';
import {markets} from '../data/markets.mjs';
import {recipes} from '../data/recipes.mjs';
import {address} from './ledger.mjs';
import {assign, bindPlanner, carried, cargoCount, clock, currentStep, fillText, interruptible, makePlan,
  marketPrice, note, premiumOf, runUndo} from './steps.mjs';

export const actions = {};
export function registerAction(name, def) {
  if (actions[name]) throw new Error('Action already registered: ' + name);
  actions[name] = def;
}
export function buildPlan(name, s, p, args = {}) {
  if (!actions[name]?.plan) throw new Error('No plan for action: ' + name);
  return actions[name].plan(s, p, args);
}
bindPlanner(buildPlan);
export function startAction(s, p, name, args = {}) {
  assign(s, p, buildPlan(name, s, p, args));
}

// ---- 건물·장부 도우미 ------------------------------------------------------
export const MARKET = Object.keys(markets)[0];
export const operationOf = id => buildingTypes[places[id]?.type]?.operation ?? null;
export const ownerOf = (s, id) => s.properties[id]?.owner ?? null;
export function familyShops(s, family) {
  return Object.keys(places).filter(id => operationOf(id) && ownerOf(s, id) === family);
}
// 이 인물이 일하는 공방. 직원이 아니면(가주) 가문의 첫 공방.
export const shopOf = (s, p, args = {}) => args.shop ?? p.job?.place ?? familyShops(s, p.family)[0];
const shelf = (s, shop, item) => address(ownerOf(s, shop), shop, 'shelf', item);
const reserved = (s, shop, item) => address(ownerOf(s, shop), shop, 'reserved', item);
const pickup = (s, shop, item) => address(ownerOf(s, shop), places[shop].trade, 'pickup', item, shop);
const stall = (s, shop) => address(ownerOf(s, shop), places[shop].trade, operationOf(shop).sell.role, operationOf(shop).sell.item);
const seller = (market, item) => address('market', market, 'seller', item);
const unitName = item => items[item].name;
const amountText = (item, n) => n + items[item].unit;
const labelOf = (item, n) => items[item].name + ' ' + amountText(item, n);
export const parked = (p, place) => p.plans.length === 0 && p.at === place;

const move = (from, to, o = {}) => ({kind: 'move', from, to, ...o});

// ---- 이동 -----------------------------------------------------------------
registerAction('move', {
  plan(s, p, {target}) {
    const named = typeof target === 'string';
    return makePlan('move', [{kind: 'walk', to: target, tag: 'move', interruptible: true,
      label: named ? places[target].name + ' 방면으로 이동 중' : '길을 따라 이동 중'}], {done: '{arrival}'});
  }
});

// ---- 취소 -----------------------------------------------------------------
function cargoDetail(s, p) {
  return fillText('이 자리에서 멈춥니다. {label|은/는} {name|이/가} 보관합니다.', {label: cargoLabel(s, p), name: p.name});
}
function cargoLabel(s, p) {
  const [[item, n]] = Object.entries(carried(s, p));
  return labelOf(item, n);
}
registerAction('cancel', {
  who: () => true,
  option(s, p) {
    if (!p.plans.length) return null;
    const plan = p.plans[0];
    const detail = plan.cancel?.detail ?? (cargoCount(s, p) ? cargoDetail(s, p) : '현재 명령을 중단하고 이 자리에서 기다립니다.');
    return {label: '명령 중단', detail, enabled: true};
  },
  exec(s, p) {
    const plan = p.plans[0];
    const hasCargo = cargoCount(s, p) > 0;
    let message = '명령을 중단하고 이 자리에서 기다립니다.';
    if (plan.cancel?.message) message = plan.cancel.message;
    else if (hasCargo) message = cargoLabel(s, p) + '을 보관한 채 멈췄습니다.';
    for (const each of p.plans) runUndo(s, p, each);
    p.plans = [];
    Object.assign(p, {path: [], target: null, status: hasCargo ? '짐을 지고 운송 지시 대기' : '명령 대기'});
    note(s, p.name + ' · ' + message);
    return {ok: true, message};
  }
});

// ---- 제작 ------------------------------------------------------------------
const isCrafter = p => p.job?.as === 'crafter';
function craftPlan(s, p, batches) {
  const shop = p.job.place, rec = recipes[operationOf(shop).recipe];
  const inputs = Object.entries(rec.inputs), outputs = Object.entries(rec.outputs);
  const [mainItem, mainQty] = outputs[0];
  const reserve = () => inputs.map(([item, qty]) => move(shelf(s, shop, item), reserved(s, shop, item), {qty}));
  const steps = [...reserve(), {kind: 'walk', to: shop, tag: 'toCraft', label: '공방으로 출근 중'}];
  for (let b = 0; b < batches; b++) {
    steps.push({kind: 'work', tag: 'craft', at: shop, seconds: rec.seconds, label: rec.action});
    for (const [item, qty] of inputs) steps.push(move(reserved(s, shop, item), null, {qty}));
    for (const [item, qty] of outputs) steps.push(move(null, shelf(s, shop, item), {qty}));
    steps.push({kind: 'count', key: 'crafted', by: mainQty});
    steps.push({kind: 'note', text: '{name|이/가} ' + labelOf(mainItem, mainQty) + '을 공방 선반에 올렸다.'});
    if (b < batches - 1) steps.push(...reserve());
  }
  const inputLabel = inputs.map(([item, qty]) => labelOf(item, qty)).join(' ');
  return makePlan('produce', steps, {
    args: {batches},
    undo: inputs.map(([item]) => move(reserved(s, shop, item), shelf(s, shop, item), {max: 1})),
    done: items[mainItem].name + ' 한 묶음 완성',
    cancel: {detail: '중단하면 작업용 ' + inputLabel + '을 공방 재고로 돌립니다.',
      message: '작업을 중단하고 ' + inputLabel + '을 재고로 돌렸습니다.'}
  });
}
const inputItem = (shop) => Object.keys(recipes[operationOf(shop).recipe].inputs)[0];
function craftOption(max) {
  return (s, p) => {
    const shop = p.job.place, rec = recipes[operationOf(shop).recipe];
    const [inItem, inQty] = Object.entries(rec.inputs)[0], [outItem, outQty] = Object.entries(rec.outputs)[0];
    const have = s.ledger.get(shelf(s, shop, inItem));
    const ready = interruptible(p) && have >= inQty;
    if (!max) return {label: '한 번 뜨기', detail: labelOf(inItem, inQty) + ' → ' + labelOf(outItem, outQty) + ' · 작업 ' + rec.seconds + '초', enabled: ready};
    return {label: '최대 생산', detail: '지금 있는 ' + unitName(inItem) + ' ' + amountText(inItem, have) + '으로 ' + labelOf(outItem, Math.floor(have / inQty) * outQty) + ' · 한 묶음씩 생산', enabled: ready};
  };
}
registerAction('produce', {who: isCrafter, option: craftOption(false), plan: (s, p) => craftPlan(s, p, 1)});
registerAction('produceMax', {
  who: isCrafter, option: craftOption(true),
  plan(s, p) {
    const shop = p.job.place, [inItem, inQty] = Object.entries(recipes[operationOf(shop).recipe].inputs)[0];
    return craftPlan(s, p, Math.floor(s.ledger.get(shelf(s, shop, inItem)) / inQty));
  }
});

// ---- 운송 ------------------------------------------------------------------
const isHauler = p => p.job?.as === 'hauler';
const paperItem = shop => operationOf(shop).sell.item;
const barkItem = shop => operationOf(shop).buy.item;
function deliverSteps(s, p, shop) {
  const item = paperItem(shop);
  return [
    {kind: 'walk', to: places[shop].trade, tag: 'delivery', label: '시전으로 한지 운반 중'},
    move(address(p.family, '', p.id, item), stall(s, shop), {all: true}),
    {kind: 'count', key: 'delivered', by: 'moved'},
    {kind: 'note', text: '{name|이/가} 시전 판매대에 ' + unitName(item) + ' {moved}' + items[item].unit + '을 내려놓았다.'}
  ];
}
registerAction('haul', {
  who: isHauler,
  option(s, p) {
    const shop = p.job.place, item = paperItem(shop), held = carried(s, p);
    const paper = Boolean(held[item]), bark = Boolean(held[barkItem(shop)]);
    return {
      label: paper ? '한지 운송 재개' : '한지 운송',
      detail: paper ? '지닌 한지 ' + held[item] + '장을 시전 판매대에 운반' : '공방에서 최대 ' + p.carry[item] + '장을 지고 시전으로 · 재고가 없으면 대기',
      enabled: !bark && interruptible(p) && currentStep(p)?.tag !== 'waitPaper'
    };
  },
  plan(s, p) {
    const shop = p.job.place, item = paperItem(shop);
    if (carried(s, p)[item]) return makePlan('haul', deliverSteps(s, p, shop), {done: '시전에 짐을 내려놓음'});
    return makePlan('haul', [
      {kind: 'walk', to: shop, tag: 'toPickup', label: '공방으로 한지를 받으러 가는 중'},
      {kind: 'waitFor', tag: 'waitPaper', stock: shelf(s, shop, item), min: 1, interruptible: true, label: '공방에서 한지를 기다리는 중'},
      move(shelf(s, shop, item), address(p.family, '', p.id, item), {max: p.carry[item]}),
      {kind: 'note', text: '{name|이/가} 공방에서 ' + unitName(item) + ' {moved}' + items[item].unit + '을 지고 출발했다.'},
      ...deliverSteps(s, p, shop)
    ], {done: '시전에 짐을 내려놓음'});
  }
});
registerAction('haulBark', {
  who: isHauler,
  option(s, p) {
    const shop = p.job.place, item = barkItem(shop), held = carried(s, p);
    const paper = Boolean(held[paperItem(shop)]), bark = Boolean(held[item]);
    const waiting = s.ledger.get(pickup(s, shop, item));
    return {
      label: bark ? '닥 운송 재개' : '닥 인수·운송',
      detail: bark ? '지닌 닥 ' + held[item] + '묶음을 공방으로 운반' : '종로 인수대에 맡긴 닥 ' + waiting + '묶음 · 한 번에 ' + p.carry[item] + '묶음씩',
      enabled: !paper && interruptible(p) && (bark || waiting > 0)
    };
  },
  plan(s, p) {
    const shop = p.job.place, item = barkItem(shop), carry = address(p.family, '', p.id, item);
    const toShop = [
      {kind: 'walk', to: shop, tag: 'barkDelivery', label: '공방으로 닥 운반 중'},
      move(carry, shelf(s, shop, item), {all: true}),
      {kind: 'note', text: '{name|이/가} 공방에 닥 {moved}묶음을 내려놓았다.'}
    ];
    if (carried(s, p)[item]) return makePlan('haulBark', toShop, {done: '공방에 닥을 내려놓음'});
    return makePlan('haulBark', [
      {kind: 'walk', to: places[shop].trade, tag: 'toBarkPickup', label: '시전에 맡긴 닥을 받으러 가는 중'},
      move(pickup(s, shop, item), carry, {max: p.carry[item], ifNone: '인수할 닥이 없음'}),
      {kind: 'note', text: '{name|이/가} 시전 인수대에서 닥 {moved}묶음을 받아 공방으로 출발했다.'},
      ...toShop
    ], {done: '공방에 닥을 내려놓음'});
  }
});
// 관리인용: 닥 인수·판매를 위해 시전으로 간다.
registerAction('marketErrand', {
  plan: (s, p) => makePlan('marketErrand', [
    {kind: 'walk', to: places[shopOf(s, p)].trade, tag: 'toBarkShop', label: '공방 일로 종로 시전으로'}
  ], {done: '종로 인수대 도착'})
});

// ---- 시전 거래(가주·관리인) ---------------------------------------------------
const isHead = p => p.head === true;
registerAction('sell', {
  who: isHead,
  option(s, p) {
    const shop = shopOf(s, p), op = operationOf(shop), stock = s.ledger.get(stall(s, shop));
    const count = Math.min(op.sell.batch, stock);
    const unit = marketPrice(s, places[shop].trade, op.sell.item) + premiumOf(s, p.family, places[shop].trade, op.sell.item);
    return {label: '한지 판매',
      detail: count ? '시전에서 ' + count + '장 × ' + unit + '말' : '시전에서 운송된 한지를 판매',
      enabled: parked(p, places[shop].trade) && count > 0};
  },
  plan(s, p, args) {
    const shop = shopOf(s, p, args), op = operationOf(shop);
    return makePlan('sell', [{kind: 'sell', market: places[shop].trade, item: op.sell.item, from: stall(s, shop), max: op.sell.batch,
      family: p.family, counter: 'sold', ...(args.mandate ? {mandate: args.mandate} : {}),
      text: '종로 시전에서 한지 {qty}장을 팔아 곡식 {total}말을 받았다.'}], {args});
  }
});
// args: {shop, funding:'purse'|'budget'}. 위임 매입은 운영비로, 가주는 지갑으로 산다.
registerAction('buy', {
  who: isHead,
  option(s, p) {
    const shop = shopOf(s, p), buy = operationOf(shop).buy, market = places[shop].trade;
    const left = s.ledger.get(seller(market, buy.item));
    return {label: '시전에서 닥 매입',
      detail: '종로 재고 ' + left + '묶음 · 곡식 ' + buy.price + '말 → ' + labelOf(buy.item, buy.lot) + ', 짐꾼이 공방으로 운반',
      enabled: parked(p, market) && s.families[p.family].purse >= buy.price && left >= buy.lot};
  },
  plan(s, p, args) {
    const shop = shopOf(s, p, args), buy = operationOf(shop).buy, market = places[shop].trade;
    const budget = args.funding === 'budget';
    return makePlan('buy', [
      move(seller(market, buy.item), pickup(s, shop, buy.item), {qty: buy.lot}),
      {kind: 'pay', from: budget ? 'budget:' + shop : 'purse:' + p.family, to: null, amount: buy.price},
      {kind: 'note', text: (budget ? '{name|이/가} 운영비로' : '{role|이/가}') + ' 종로에서 ' + labelOf(buy.item, buy.lot) + '을 ' + buy.price + '말에 사서 인수대에 맡겼다.'}
    ], {args});
  }
});
registerAction('labor', {
  who: isHead,
  option(s, p) {
    const labor = markets[MARKET].labor;
    return {label: '장터 품일', detail: '시전에서 ' + labor.seconds + '초 일하고 곡식 ' + labor.pay + '말 받기', enabled: parked(p, MARKET)};
  },
  plan(s, p) {
    const labor = markets[MARKET].labor;
    return makePlan('labor', [
      {kind: 'work', tag: 'labor', seconds: labor.seconds, label: '시전 장부 정리를 돕는 중'},
      {kind: 'pay', from: null, to: 'purse:' + p.family, amount: labor.pay},
      {kind: 'note', text: '{role|이/가} 장터 품삯으로 곡식 ' + labor.pay + '말을 받았다.'}
    ], {done: '장터 품일을 마침',
      cancel: {detail: '품일을 중단합니다. 끝내기 전에는 품삯을 받지 않습니다.'}});
  }
});
const orderOf = () => markets[MARKET].orders.office;
registerAction('contract', {
  who: isHead,
  option(s, p) {
    const order = orderOf(), day = clock(s).day, shop = shopOf(s, p);
    if (day < order.fromDay) return null;
    return {label: '관아 주문 납품',
      detail: s.counters.contractDay === day ? '오늘 주문 납품 완료' : '시전에서 ' + labelOf(order.item, order.qty) + ' 납품 · 곡식 ' + order.pay + '말',
      enabled: parked(p, MARKET) && s.ledger.get(stall(s, shop)) >= order.qty && s.counters.contractDay !== day};
  },
  plan(s, p) {
    const order = orderOf(), shop = shopOf(s, p);
    return makePlan('contract', [
      move(stall(s, shop), address('office', MARKET, 'office', order.item), {qty: order.qty}),
      {kind: 'count', key: 'sold', by: order.qty},
      {kind: 'pay', from: null, to: 'purse:' + p.family, amount: order.pay},
      {kind: 'set', key: 'contractDay', value: 'today'},
      {kind: 'note', text: '관아에 ' + labelOf(order.item, order.qty) + '을 납품하고 곡식 ' + order.pay + '말을 받았다.'}
    ]);
  }
});

// ---- 경쟁 상인 순환 ---------------------------------------------------------
// 꾸리기(seconds초) -> 짐 싣기 -> 시전에서 판매 -> 귀가 -> 선반 채우기 -> 다음 순환(chain)
registerAction('rivalCycle', {
  plan(s, p, {seconds, label}) {
    const shop = Object.keys(places).find(id => places[id].type === 'rivalShop' && ownerOf(s, id) === p.family);
    const batch = 6, paper = 'paper';
    const shelfAddress = address(p.family, shop, 'shelf', paper), packed = address(p.family, '', p.id, paper);
    return makePlan('rivalCycle', [
      {kind: 'work', tag: 'rivalWork', at: shop, seconds, label},
      move(shelfAddress, packed, {qty: batch}),
      {kind: 'walk', to: MARKET, tag: 'rivalDeliver', label: '이웃 점포의 한지를 싣고 장으로'},
      {kind: 'sell', market: MARKET, item: paper, from: packed, all: true, family: p.family, premium: false,
        text: '경쟁 상인이 한지 {qty}장을 풀었다. 시세 {oldPrice}말 → {price}말.'},
      {kind: 'count', key: 'rivalSales', by: 1},
      {kind: 'walk', to: shop, tag: 'rivalReturn', label: '가게로 돌아가는 중'},
      move(null, shelfAddress, {qty: batch}),
      {kind: 'chain', action: 'rivalCycle', args: {seconds: 21, label: '다음 장에 낼 종이를 꾸리는 중'}}
    ], {args: {seconds, label}});
  }
});
