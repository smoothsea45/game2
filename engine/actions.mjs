// 행동 등록부. 플레이어 명령도, 관리인·AI의 배정도 같은 행동이다.
//   registerAction(이름, {who(p,s), option(s,p) -> {label,detail,enabled}|null, plan(s,p,args) -> plan, exec(s,p) -> 결과})
// plan이 있으면 명령은 그 계획으로 현재 계획을 교체하고 첫 대기 단계까지 즉시 실행한다.
import {places, distance} from '../world.mjs';
import {items} from '../data/items.mjs';
import {markets} from '../data/markets.mjs';
import {recipes} from '../data/recipes.mjs';
import {address} from './ledger.mjs';
import {buildingOf, buyOf, buysOf, hasCounter, keptOnShelf, operationOf, outputsOf, productsOf, typeOf, wordsOf} from './buildings.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {labor} from '../data/labor.mjs';
import * as payroll from './payroll.mjs';
import {coreAbilities} from '../data/core-abilities.mjs';
import {isTrader, room, slotsOf, sources, dropTarget, lotOf, marketHere, tradedAt} from './pack.mjs';
import {assign, bindPlanner, carryAddress, josa, kinds, carried, cargoCount, clock, currentStep, fillText, interruptible, makePlan,
  note, premiumOf, runUndo} from './steps.mjs';
import {exiled, sick} from './body.mjs';
import {affordable, buyLot, buyMult, quoteBuy, quoteBuyFor, quoteSell, rulesOf, stockOf} from './market.mjs';
import {saleBar, salePrice, sellBuilding} from './sale.mjs';
import {seatsUsed, ageOf, breakOff, courtOf, craftSeconds, fertileAge, heirBlock, isRepeat, isSuitor, marry, marryPerson, personTargets, personWeddingBlock, residentsAt, spouseOf, tradeTotal} from './kin.mjs';
import {abilityKeys, callings, openCallings, kin as kinRules, traitRules, traits as traitData} from '../data/kin.mjs';
import {counterAddress, counterCap, counterTotal, fillAmounts, setCounterOpen} from './counter.mjs';
import {counter as counterRules} from '../data/counter.mjs';
import {gainXp, pendingLevels, raiseAbility, raiseBlock} from './growth.mjs';
import {applyLevelUp, levelChoices} from './levelup.mjs';
import {coreAbilityKeys, coreAbilityName} from '../data/core-abilities.mjs';
import {openCandidates} from './hiring.mjs';
import {traits as traitRules2} from '../data/kin.mjs';
import {int} from './random.mjs';
import {napsok, napsokChoice, rankBar, schoolFame, seatsOf} from './rank.mjs';
import {applyChoices, applyFor, banBar, officeOf, powerChoices, powerRefusal, resign, resignChoices, usePower} from './offices.mjs';
import {relations as relationRules} from '../data/relations.mjs';
import {slandered} from './rumors.mjs';
import {assaultOdds, guardOf, serving, wreckable} from './crime.mjs';
import {law, words as lawWords} from '../data/law.mjs';
import {isCore, lockedProduct} from './mode.mjs';
import {crewNeedOf, inCrew} from './crew.mjs';
import * as upgrades from './upgrades.mjs';
import * as build from './build.mjs';
import {coinWords} from './money.mjs';
import {treeOf} from '../data/core-upgrades.mjs';
import {lotAt} from './upgrades.mjs';
import {giftedToday, neighborHere, neighborsOfTown, presentGain, townOfMarket} from './relations.mjs';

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
// 병든 인물은 이동 외 새 계획을 받지 않는다. 거부하면 false.
export function startAction(s, p, name, args = {}) {
  if (serving(p) || (name !== 'move' && sick(p))) return false;
  assign(s, p, buildPlan(name, s, p, args));
  return true;
}

// ---- 건물·장부 도우미 ------------------------------------------------------
export const MARKET = Object.keys(markets)[0];
export {operationOf};
export const ownerOf = (s, id) => s.properties[id]?.owner ?? null;
function familyShops(s, family) {
  return Object.keys(s.buildings).filter(id => operationOf(s, id) && ownerOf(s, id) === family);
}
// 이 인물이 일하는 공방. 직원이 아니면(가주) 가문의 첫 공방.
export const shopOf = (s, p, args = {}) => args.shop ?? p.job?.place ?? familyShops(s, p.family)[0];
// 건물 유형의 문구(words)를 변수로 채운다. 계획에 넣는 문장은 런타임 변수({name} {moved} …)를 남긴다.
const words = wordsOf;
// 운반 한 번에 지는 양: 인물의 carry가 먼저, 없으면 유형의 operation.carry.
// 짐꾼 운반량. core(E-3)는 기력이 짐 칸을 늘린 만큼 더한다: 기본 + carryPerSlot × (짐 칸 − 1).
export const capacity = (p, op, item, s = null) => (p.carry?.[item] ?? op.carry[item]) + (s?.mode === 'core' ? coreAbilities.carryPerSlot * (slotsOf(p) - 1) : 0);
const shelf = (s, shop, item) => address(ownerOf(s, shop), shop, 'shelf', item);
const reserved = (s, shop, item) => address(ownerOf(s, shop), shop, 'reserved', item);
const pickup = (s, shop, item) => address(ownerOf(s, shop), places[shop].trade, 'pickup', item, shop);
const stall = (s, shop, item = operationOf(s, shop).sell.item) => address(ownerOf(s, shop), places[shop].trade, operationOf(s, shop).sell.role, item);
// 이 건물이 파는 생산품 하나의 정의(batch를 쓴다).
const productSell = (s, shop, item) => productsOf(s.buildings[shop].type, s).find(([, d]) => d.sell.item === item)[1].sell;
const labelOf = (item, n) => items[item].name + ' ' + n + items[item].unit;
export const parked = (p, place) => p.plans.length === 0 && p.at === place;
// 가주 거래가 꺼진 이유(자리·하던 일). 없으면 null. 건물 근처 땅에 세우면 at이 비어 거래가 꺼지므로 그 사실을 알려 준다.
const notParked = (p, market) => p.at !== market
  ? places[market].name + ' 건물 안에 서 있어야 합니다(건물을 누르고 "여기로").'
  : p.plans.length ? '하던 일을 마친 뒤 거래할 수 있습니다.' : null;

const move = (from, to, o = {}) => ({kind: 'move', from, to, ...o});
// AI 가문 건물의 계획에는 집계(count)·기록(note) 단계를 넣지 않는다(판매 한 줄만 남긴다).
const quiet = (s, shop) => Boolean(s.families[ownerOf(s, shop)]?.ai);
const noted = (s, shop, ...steps) => quiet(s, shop) ? [] : steps;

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
// 핵심 모드(C-1): 공방에 나선 가주는 뜨기와 운송을 둘 다 한다(직원과 같은 일 버튼).
const headWorks = (p, s) => p.head === true && isCore(s) && Boolean(p.job?.place);
// 핵심 모드 공방 공동 작업(engine/crew.mjs): 가주와 내 고용인 누구나 공방 일에 들어갈 수 있다(장인 자리가 아니어도).
export function crewShopOf(s, p) {
  if (p.job?.place && operationOf(s, p.job.place) && ownerOf(s, p.job.place) === p.family) return p.job.place;
  if (p.head) return Object.keys(s.buildings).find(id => ownerOf(s, id) === p.family && operationOf(s, id)) ?? null;
  return null;
}
const crewable = (p, s) => isCore(s) && (p.head === true || Boolean(p.job)) && Boolean(crewShopOf(s, p));
const jobCrafter = (p, s) => p.job?.as === 'crafter' || headWorks(p, s);
const isCrafter = (p, s) => (isCore(s) ? crewable(p, s) : jobCrafter(p, s));
// 배정 계획: 공방까지 걸어가서 끝나지 않는 'crew' 단계에 머문다(다른 명령을 주면 바로 빠진다: interruptible).
function crewPlan(s, p) {
  const shop = crewShopOf(s, p), rec = recipes[operationOf(s, shop).recipe];
  return makePlan('produce', [{kind: 'walk', to: shop, tag: 'toCraft', label: words(s, shop, 'toCraft')},
    {kind: 'crew', tag: 'crew', at: shop, label: rec.action, interruptible: true}], {
    done: words(s, shop, 'doneCrafted'),
    cancel: {detail: '공방 일에서 빠집니다. 쌓인 공수와 예약한 재료는 공방에 남습니다.', message: '공방 일에서 빠졌습니다. 쌓인 공수는 공방에 남습니다.'}
  });
}
function craftPlan(s, p, batches) {
  const shop = p.job.place, rec = recipes[operationOf(s, shop).recipe];
  const inputs = Object.entries(rec.inputs), outputs = Object.entries(rec.outputs);
  const [, mainQty] = outputs[0], inQty = inputs[0][1];
  const reserve = () => inputs.map(([item, qty]) => move(shelf(s, shop, item), reserved(s, shop, item), {qty}));
  const steps = [...reserve(), {kind: 'walk', to: shop, tag: 'toCraft', label: words(s, shop, 'toCraft')}];
  for (let b = 0; b < batches; b++) {
    steps.push({kind: 'work', tag: 'craft', at: shop, seconds: craftSeconds(p, rec.seconds, s), label: rec.action});
    for (const [item, qty] of inputs) steps.push(move(reserved(s, shop, item), null, {qty}));
    for (const [item, qty] of outputs) steps.push(move(null, shelf(s, shop, item), {qty}));
    steps.push(...noted(s, shop, {kind: 'count', key: 'crafted', by: mainQty},
      {kind: 'note', text: words(s, shop, 'noteCrafted', {made: mainQty})}));
    if (b < batches - 1) steps.push(...reserve());
  }
  return makePlan('produce', steps, {
    args: {batches},
    undo: inputs.map(([item, qty]) => move(reserved(s, shop, item), shelf(s, shop, item), {max: qty})),
    done: words(s, shop, 'doneCrafted'),
    cancel: {detail: words(s, shop, 'cancelDetail', {inQty}), message: words(s, shop, 'cancelMessage', {inQty})}
  });
}
function craftOption(max) {
  return (s, p) => {
    if (isCore(s)) {
      const shop = crewShopOf(s, p), rec = recipes[operationOf(s, shop).recipe], [, outQty] = Object.entries(rec.outputs)[0];
      if (inCrew(s, p)) return {label: rec.name + ' 일 중', detail: '이미 공방 일에 들어가 있습니다. 빼려면 "명령 중단".', enabled: false};
      return {label: rec.name + '에 넣기', detail: '공방 일에 배정합니다. 함께 일하는 사람들의 공수가 ' + crewNeedOf(operationOf(s, shop).recipe, s, shop) + '에 닿을 때마다 ' + outQty + '장이 나옵니다.', enabled: interruptible(p)};
    }
    const shop = p.job.place, rec = recipes[operationOf(s, shop).recipe];
    const [inItem, inQty] = Object.entries(rec.inputs)[0], [, outQty] = Object.entries(rec.outputs)[0];
    const have = s.ledger.get(shelf(s, shop, inItem));
    const ready = interruptible(p) && have >= inQty;
    if (!max) return {label: words(s, shop, 'optionCraft'), detail: words(s, shop, 'optionCraftDetail', {inQty, outQty, seconds: rec.seconds}), enabled: ready};
    return {label: words(s, shop, 'optionCraftMax'),
      detail: words(s, shop, 'optionCraftMaxDetail', {have, total: Math.floor(have / inQty) * outQty}), enabled: ready};
  };
}
registerAction('produce', {who: isCrafter, option: craftOption(false), plan: (s, p) => (isCore(s) ? crewPlan(s, p) : craftPlan(s, p, 1))});
registerAction('produceMax', {
  who: (p, s) => !isCore(s) && isCrafter(p, s), option: craftOption(true),
  plan(s, p) {
    const shop = p.job.place, [inItem, inQty] = Object.entries(recipes[operationOf(s, shop).recipe].inputs)[0];
    return craftPlan(s, p, Math.floor(s.ledger.get(shelf(s, shop, inItem)) / inQty));
  }
});

// ---- 운송 ------------------------------------------------------------------
const isHauler = (p, s) => p.job?.as === 'hauler' || headWorks(p, s);
// 매입 물품: 짐꾼이 진 매입 물품(여럿이면 먼저 맞는 것) → 지금 사 올 물품.
const barkItem = (s, shop, p = null) => (p && buysOf(s, shop).find(b => carried(s, p)[b.item])?.item) ?? buyOf(s, shop).item;
// 짐꾼이 진 생산품(없으면 undefined).
const heldOutput = (s, p, shop) => outputsOf(s, shop).find(item => carried(s, p)[item]);
// 운반할 생산품: 짐꾼이 진 것 → 선반에 있는 것(지금 생산품 먼저) → 지금 생산품.
const haulItem = (s, p, shop) => heldOutput(s, p, shop) ?? outputsOf(s, shop).find(item => s.ledger.get(shelf(s, shop, item)) > 0) ?? outputsOf(s, shop)[0];
function deliverSteps(s, p, shop, item) {
  return [
    {kind: 'walk', to: places[shop].trade, tag: 'delivery', label: words(s, shop, 'delivery', {}, item)},
    move(address(p.family, '', p.id, item), stall(s, shop, item), {all: true}),
    ...noted(s, shop, {kind: 'count', key: 'delivered', by: 'moved'}, {kind: 'note', text: words(s, shop, 'noteDelivered', {}, item)})
  ];
}
registerAction('haul', {
  who: (p, s) => !isCore(s) && isHauler(p, s),   // core(E-9b)는 fetchSupply·sellRun이 대신한다(위임 manager는 startAction으로 그대로 씀)
  option(s, p) {
    const shop = p.job.place, op = operationOf(s, shop), item = haulItem(s, p, shop), held = carried(s, p);
    const paper = Boolean(held[item]), bark = Boolean(held[barkItem(s, shop, p)]);
    return {
      label: words(s, shop, paper ? 'optionHaulResume' : 'optionHaul', {}, item),
      detail: paper ? words(s, shop, 'optionHaulResumeDetail', {held: held[item]}, item) : words(s, shop, 'optionHaulDetail', {cap: capacity(p, op, item, s)}, item),
      enabled: !bark && interruptible(p) && currentStep(p)?.tag !== 'waitPaper'
    };
  },
  plan(s, p, args) {
    const shop = p.job.place, op = operationOf(s, shop), item = args.item ?? haulItem(s, p, shop);
    const done = words(s, shop, 'doneHaul');
    if (carried(s, p)[item]) return makePlan('haul', deliverSteps(s, p, shop, item), {args: {item}, done});
    return makePlan('haul', [
      {kind: 'walk', to: shop, tag: 'toPickup', label: words(s, shop, 'toPickup', {}, item)},
      {kind: 'waitFor', tag: 'waitPaper', stock: shelf(s, shop, item), min: 1, interruptible: true, label: words(s, shop, 'waitPaper', {}, item)},
      move(shelf(s, shop, item), address(p.family, '', p.id, item), {max: capacity(p, op, item, s)}),
      ...noted(s, shop, {kind: 'note', text: words(s, shop, 'noteHaulStart', {}, item)}),
      ...deliverSteps(s, p, shop, item)
    ], {args: {item}, done});
  }
});
registerAction('haulBark', {
  who: isHauler,
  option(s, p) {
    const shop = p.job.place, op = operationOf(s, shop), item = barkItem(s, shop, p), held = carried(s, p);
    const paper = Boolean(heldOutput(s, p, shop)), bark = Boolean(held[item]);
    const waiting = s.ledger.get(pickup(s, shop, item));
    if (isCore(s) && !bark && !buysOf(s, shop).some(b => s.ledger.get(pickup(s, shop, b.item)) > 0)) return null;   // E-9b: 인수대에 물건이 있을 때만
    return {
      label: words(s, shop, bark ? 'optionFetchResume' : 'optionFetch'),
      detail: bark ? words(s, shop, 'optionFetchResumeDetail', {held: held[item]})
        : words(s, shop, 'optionFetchDetail', {waiting, cap: capacity(p, op, item, s)}),
      enabled: !paper && interruptible(p) && (bark || waiting > 0)
    };
  },
  plan(s, p) {
    const shop = p.job.place, op = operationOf(s, shop), item = barkItem(s, shop, p), carry = address(p.family, '', p.id, item);
    const toShop = [
      {kind: 'walk', to: shop, tag: 'barkDelivery', label: words(s, shop, 'barkDelivery')},
      move(carry, shelf(s, shop, item), {all: true}),
      ...noted(s, shop, {kind: 'note', text: words(s, shop, 'noteBarkDelivered')})
    ];
    const done = words(s, shop, 'doneBark');
    if (carried(s, p)[item]) return makePlan('haulBark', toShop, {done});
    return makePlan('haulBark', [
      {kind: 'walk', to: places[shop].trade, tag: 'toBarkPickup', label: words(s, shop, 'toBarkPickup')},
      move(pickup(s, shop, item), carry, {max: capacity(p, op, item, s), ifNone: words(s, shop, 'ifNoBark')}),
      ...noted(s, shop, {kind: 'note', text: words(s, shop, 'noteBarkStart')}),
      ...toShop
    ], {done});
  }
});
// ---- core 손으로 굴리는 심부름(E-9b, docs/CORE2.md 20절) ---------------------------
// 한 번 누르면 끝나는 두 심부름. 위임(manager)은 옛 haul·stallBuy·stallSell을 그대로 쓰고, 손으로 굴리면 수수료가 없다.
const errandShop = (s, p) => (isCore(s) && p.job?.place && operationOf(s, p.job.place) ? p.job.place : null);
const emptyHanded = (s, p) => cargoCount(s, p) === 0;
registerAction('fetchSupply', {
  who: isHauler,
  option(s, p) {
    const shop = errandShop(s, p);
    if (!shop) return null;
    const op = operationOf(s, shop), buy = buyOf(s, shop), item = buy.item, market = places[shop].trade, name = nameOf(item);
    const cap = Math.min(capacity(p, op, item, s), room(s, p, item));
    const base = {label: name + ' 사 오기'};
    if (!emptyHanded(s, p)) return {...base, detail: '지고 있는 짐을 먼저 내려놓아야 합니다.', enabled: false};
    const {qty, total} = affordable(s, market, item, cap, s.families[p.family].purse, buyMult(s, p));
    const stock = stockOf(s, market, item);
    const why = !interruptible(p) ? '하던 일을 마친 뒤에 갑니다.' : stock <= 0 ? '시전에 ' + name + ' 재고가 없습니다.'
      : qty <= 0 ? '돈이 모자랍니다.' : null;
    const guess = '약 ' + coinWords(total) + ' · ' + qty + items[item].unit + ' · 짐 칸 ' + cap;
    return {...base, detail: (why ? why + ' ' : '') + '시전에서 ' + name + josa(name, '을/를') + ' 사 공방 선반에 둡니다. ' + guess, enabled: !why};
  },
  plan(s, p) {
    const shop = errandShop(s, p) ?? shopOf(s, p), op = operationOf(s, shop), item = buyOf(s, shop).item, name = nameOf(item);
    const cap = Math.min(capacity(p, op, item, s), room(s, p, item));
    return makePlan('fetchSupply', [
      {kind: 'walk', to: places[shop].trade, tag: 'errandBuy', label: '시전으로 ' + name + ' 사러 가는 중'},
      {kind: 'buy', market: places[shop].trade, item, qty: cap, to: carryAddress(p, item), wallet: 'purse:' + p.family,
        text: places[shop].name + '에서 ' + name + ' {qty}' + items[item].unit + josa(items[item].unit, '을/를') + ' 곡식 {total}말에 샀다.', ifNone: '살 수 있는 ' + name + josa(name, '이/가') + ' 없어 빈손으로 돌아섭니다.'},
      {kind: 'walk', to: shop, tag: 'errandHome', label: name + ' 지고 공방으로 돌아가는 중'},
      move(carryAddress(p, item), shelf(s, shop, item), {all: true}),
      {kind: 'note', text: p.name + '이(가) ' + name + ' {moved}' + items[item].unit + josa(items[item].unit, '을/를') + ' 공방 선반에 두었다.'}
    ], {done: name + ' 사 오기를 마쳤습니다.'});
  }
});
// 팔 생산품: 선반에 있는 것(지금 생산품 먼저), 중간재(keptOnShelf)는 팔지 않는다.
const sellable = (s, shop) => outputsOf(s, shop).find(item => s.ledger.get(shelf(s, shop, item)) > 0 && !keptOnShelf(s, shop, item));
registerAction('sellRun', {
  who: isHauler,
  option(s, p) {
    const shop = errandShop(s, p);
    if (!shop) return null;
    const op = operationOf(s, shop), item = sellable(s, shop) ?? outputsOf(s, shop)[0], name = nameOf(item), market = places[shop].trade;
    const label = name + ' 팔러 가기';
    const onShelf = s.ledger.get(shelf(s, shop, item));
    if (!sellable(s, shop)) return {label, detail: '선반에 팔 ' + name + josa(name, '이/가') + ' 없습니다. 만들어 두세요.', enabled: false};
    if (!emptyHanded(s, p)) return {label, detail: '지고 있는 짐을 먼저 내려놓아야 합니다.', enabled: false};
    const qty = Math.min(onShelf, capacity(p, op, item, s), room(s, p, item));
    const price = tradeTotal(p, quoteSell(s, market, item, qty) + qty * premiumOf(s, p.family, market, item), s);
    const why = interruptible(p) ? null : '하던 일을 마친 뒤에 갑니다.';
    return {label, detail: (why ? why + ' ' : '') + '선반의 ' + name + ' ' + qty + items[item].unit + '을 지고 시전에 가 팝니다. 약 ' + coinWords(price) + ' · 짐 칸 ' + capacity(p, op, item, s), enabled: !why};
  },
  plan(s, p, args) {
    const shop = errandShop(s, p) ?? shopOf(s, p), op = operationOf(s, shop), item = args.item ?? sellable(s, shop) ?? outputsOf(s, shop)[0];
    const name = nameOf(item), market = places[shop].trade, carry = carryAddress(p, item);
    return makePlan('sellRun', [
      {kind: 'walk', to: shop, tag: 'errandLoad', label: '선반의 ' + name + ' 챙기는 중'},
      move(shelf(s, shop, item), carry, {max: Math.min(capacity(p, op, item, s), room(s, p, item)), ifNone: '선반에 팔 ' + name + josa(name, '이/가') + ' 없습니다.'}),
      {kind: 'walk', to: market, tag: 'errandSell', label: name + ' 지고 시전으로 가는 중'},
      {kind: 'sell', market, item, from: carry, all: true, family: p.family, counter: 'sold', shop, text: soldText(s, shop, item)},
      {kind: 'walk', to: shop, tag: 'errandHome', label: '공방으로 돌아가는 중'}
    ], {args: {item}, done: name + ' 팔러 가기를 마쳤습니다.'});
  }
});

// 관리인용: 닥 인수·판매를 위해 시전으로 간다.
registerAction('marketErrand', {
  plan(s, p) {
    const shop = shopOf(s, p);
    return makePlan('marketErrand', [
      {kind: 'walk', to: places[shop].trade, tag: 'toBarkShop', label: words(s, shop, 'toBarkShop')}
    ], {done: words(s, shop, 'doneErrand')});
  }
});

// ---- 시전 거래(가주·관리인) ---------------------------------------------------
const isHead = p => p.head === true;
const SEEK_SECONDS = 30;
// 판매 기록: 플레이어 건물은 문구 데이터(noteSold), AI 건물은 한 줄(가게 이름 · 물품 이름·단위는 items에서).
function soldText(s, shop, item) {
  if (!quiet(s, shop)) return words(s, shop, 'noteSold', {}, item);
  const name = places[shop].name, {name: itemName, unit} = items[item];
  return name + josa(name, '이/가') + ' ' + itemName + ' {qty}' + unit + josa(unit, '을/를') + ' 풀었다. 시세 {oldPrice}말 → {price}말.';
}
// 관리인용 내부 행동(who·option 없음): 매대에서 팔고 인수대로 산다. 위임 공방의 옛 동작 그대로.
registerAction('stallSell', {
  plan(s, p, args) {
    const shop = shopOf(s, p, args), outs = outputsOf(s, shop);
    // 매대에 있는 생산품마다 판매 단계 하나(지금 생산품 먼저). 하나도 없으면 지금 생산품 하나.
    const stocked = outs.filter(item => s.ledger.get(stall(s, shop, item)) > 0);
    return makePlan('sell', (stocked.length ? stocked : outs.slice(0, 1)).map(item => ({kind: 'sell', market: places[shop].trade, item,
      from: stall(s, shop, item), max: productSell(s, shop, item).batch,
      family: p.family, ...(quiet(s, shop) ? {} : {counter: 'sold'}), shop, ...(args.mandate ? {mandate: args.mandate} : {}),
      text: soldText(s, shop, item)})), {args});
  }
});
// args: {shop, funding:'purse'|'budget'}. 위임 매입은 운영비로, 값은 실행 순간의 시장 ask(차례 값).
registerAction('stallBuy', {
  plan(s, p, args) {
    const shop = shopOf(s, p, args), buy = buyOf(s, shop), market = places[shop].trade;
    const budget = args.funding === 'budget';
    return makePlan('buy', [
      {kind: 'buy', market, item: buy.item, qty: buyLot(s, p.family, market, buy.item, lotAt(s, shop, buy.lot)), to: pickup(s, shop, buy.item), wallet: budget ? 'budget:' + shop : 'purse:' + p.family, shop,
        ...(quiet(s, shop) ? {} : {text: words(s, shop, budget ? 'noteBuyBudget' : 'noteBuy')})}
    ], {args});
  }
});

// ---- 인물 짐 거래(가주·성인 가족) ---------------------------------------------
// 사면 자기 짐에 들어가고, 팔 때는 자기 짐에서 판다. 건물 ↔ 짐은 집기·내려놓기.
const trader = (p, s) => isTrader(p, s);
// 거래가 열린 시장: 서 있는 시장, 아니면 기본 시장(선택지는 꺼짐).
const tradeMarket = p => marketHere(p) ?? MARKET;
const nameOf = item => items[item].name;
const unitOf = (item, n) => n + items[item].unit;
const handText = (market, item, verb) => {
  const {name, unit} = items[item];
  return places[market].name + '에서 ' + name + ' {qty}' + unit + josa(unit, '을/를') + ' ' + verb;
};
registerAction('sell', {
  who: trader,
  option: (s, p) => {
    const market = tradeMarket(p), block = notParked(p, market);
    return Object.entries(carried(s, p)).filter(([item]) => tradedAt(market, item, s)).map(([item, count]) => {
      const total = tradeTotal(p, quoteSell(s, market, item, count) + count * premiumOf(s, p.family, market, item), s);   // 실제 sell과 같은 셈 보정
      const base = '짐의 ' + labelOf(item, count) + ' 팔기 · 곡식 ' + total + '말쯤';
      const banned = banBar(s, p.family, market, item);   // 금난전(5단계)
      if (banned) return {target: {item}, qty: count, label: nameOf(item) + ' 팔기', detail: banned, enabled: false};
      return {target: {item}, qty: count, total, label: nameOf(item) + ' 팔기', detail: block ? block + ' ' + base : base, enabled: !block};
    });
  },
  plan(s, p, {item}) {
    const market = p.at;
    return makePlan('sell', [{kind: 'sell', market, item, from: carryAddress(p, item), all: true, family: p.family,
      ...(s.families[p.family].ai ? {} : {counter: 'sold'}), text: handText(market, item, '팔아 곡식 {total}말을 받았다.')}]);
  }
});
registerAction('buy', {
  who: trader,
  option: (s, p) => {
    const core = isCore(s);   // core는 짐·돈·재고가 한 단위라도 있으면 산다(plan이 줄여 산다)
    const market = tradeMarket(p), block = notParked(p, market);
    return Object.keys(items).filter(item => tradedAt(market, item, s)).map(item => {
      const lot = lotOf(s, p.family, market, item), left = stockOf(s, market, item), price = quoteBuyFor(s, p, market, item, lot);
      const base = unitOf(item, lot) + ' 사기 · 곡식 ' + price + '말 (시장 재고 ' + left + ')';
      const why = block ?? (left < (core ? 1 : lot) ? '시장 재고가 모자랍니다.' : s.families[p.family].purse < (core ? quoteBuyFor(s, p, market, item, 1) : price) ? '곡식이 모자랍니다.'
        : room(s, p, item) < (core ? 1 : lot) ? '짐 칸이 찼습니다.' : null);
      return {target: {item}, qty: lot, label: nameOf(item) + ' 사기', detail: why ? why + ' ' + base : base, enabled: !why};
    });
  },
  plan(s, p, {item, qty}) {
    const market = p.at;
    const want = isCore(s) ? Math.max(1, Math.min(qty ?? lotOf(s, p.family, market, item), room(s, p, item), stockOf(s, market, item))) : lotOf(s, p.family, market, item);
    return makePlan('buy', [{kind: 'buy', market, item, qty: want, to: carryAddress(p, item),
      wallet: 'purse:' + p.family, text: handText(market, item, '{total}말에 사서 짐에 넣었다.')}]);
  }
});
const HOLDER = {shelf: '선반', counter: '판매 칸', stall: '매대', pickup: '인수대'};
registerAction('pickUp', {
  who: trader,
  option: (s, p) => {
    const block = p.at ? notParked(p, p.at) : '건물 안에 서 있어야 합니다.';
    return sources(s, p).map(({holder, item, tag, count}) => {
      const free = room(s, p, item), n = Math.min(count, free);
      const base = HOLDER[holder] + '의 ' + labelOf(item, count) + ' 중 ' + unitOf(item, n) + ' 집기';
      const why = block ?? (free <= 0 ? '짐 칸이 찼습니다.' : null);
      return {target: {holder, item, ...(tag ? {tag} : {})}, qty: n, label: nameOf(item) + ' 집기', detail: why ? why + ' ' + base : base, enabled: !why};
    });
  },
  plan(s, p, {holder, item, tag}) {
    const src = sources(s, p).find(o => o.holder === holder && o.item === item && o.tag === tag);
    const n = Math.min(src.count, room(s, p, item));
    return makePlan('pickUp', [move(src.from, carryAddress(p, item), {qty: n}),
      {kind: 'note', text: '{role|이/가} ' + places[p.at].name + ' ' + HOLDER[holder] + '에서 ' + nameOf(item) + ' {moved}' + items[item].unit + josa(items[item].unit, '을/를') + ' 짐에 넣었다.'}]);
  }
});
registerAction('putDown', {
  who: trader,
  option: (s, p) => {
    const block = p.at ? notParked(p, p.at) : '건물 안에 서 있어야 합니다.';
    return Object.entries(carried(s, p)).map(([item, count]) => {
      const to = block ? null : dropTarget(s, p, item);
      const base = '짐의 ' + labelOf(item, count) + ' 내려놓기';
      const why = block ?? (to ? null : marketHere(p) ? '이 시장에 둘 자리가 없습니다.' : '자기 건물이나 가문 공방이 있는 시장에서 내려놓을 수 있습니다.');
      return {target: {item}, qty: count, label: nameOf(item) + ' 내려놓기', detail: why ? why + ' ' + base : base, enabled: !why};
    });
  },
  plan(s, p, {item}) {
    return makePlan('putDown', [move(carryAddress(p, item), dropTarget(s, p, item), {all: true}),
      {kind: 'note', text: '{role|이/가} ' + places[p.at].name + '에 ' + nameOf(item) + ' {moved}' + items[item].unit + josa(items[item].unit, '을/를') + ' 내려놓았다.'}]);
  }
});
registerAction('labor', {
  who: isHead,
  option(s, p) {
    const labor = rulesOf(s, MARKET).labor;
    return {label: '장터 품일', detail: '시전에서 ' + labor.seconds + '초 일하고 곡식 ' + labor.pay + '말 받기', enabled: parked(p, MARKET)};
  },
  plan(s, p) {
    const labor = rulesOf(s, MARKET).labor;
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
    const order = orderOf(), day = clock(s).day;
    if (day < order.fromDay) return null;
    return {label: '관아 주문 납품',
      detail: s.counters.contractDay === day ? '오늘 주문 납품 완료' : '짐의 ' + labelOf(order.item, order.qty) + ' 납품 · 곡식 ' + order.pay + '말 (짐 ' + (s.ledger.get(carryAddress(p, order.item))) + items[order.item].unit + ')',
      enabled: parked(p, MARKET) && s.ledger.get(carryAddress(p, order.item)) >= order.qty && s.counters.contractDay !== day};
  },
  plan(s, p) {
    const order = orderOf();
    return makePlan('contract', [
      move(carryAddress(p, order.item), address('office', MARKET, 'office', order.item), {qty: order.qty}),
      {kind: 'count', key: 'sold', by: order.qty},
      {kind: 'pay', from: null, to: 'purse:' + p.family, amount: order.pay},
      {kind: 'set', key: 'contractDay', value: 'today'},
      {kind: 'note', text: '관아에 ' + labelOf(order.item, order.qty) + '을 납품하고 곡식 ' + order.pay + '말을 받았다.'}
    ]);
  }
});

// ---- 매입·신축·증축 ---------------------------------------------------------
// 즉시 단계(pay·transfer·invest 등)를 계획 없이 바로 실행한다.
const applyNow = (s, p, steps) => { const plan = makePlan('now', steps); for (const step of steps) kinds[step.kind].run(s, p, step, plan); };
// 매물 값: 다시 내놓은 값(asking)이 먼저, 없으면 시나리오 forSale. 주인이 없는 터만.
export const askingOf = (s, id) => (id && s.properties[id]?.owner === null ? s.properties[id].asking ?? places[id]?.forSale ?? 0 : 0);
const forSaleAt = (s, id) => askingOf(s, id) > 0;
registerAction('buyBuilding', {
  who: isHead,
  option(s, p) {
    const id = p.at;
    if (!forSaleAt(s, id)) return null;
    const price = askingOf(s, id), bar = buyBar(s, p.family, id);
    return {label: places[id].name + ' 매입', detail: bar ?? places[id].name + ' 현장 · 곡식 ' + price + '말',
      enabled: !bar && parked(p, id) && s.families[p.family].purse >= price};
  },
  exec(s, p) {
    const id = p.at, price = askingOf(s, id);
    const bar = buyBar(s, p.family, id);
    if (bar) return {ok: false, message: bar};
    if (!price || !parked(p, id) || s.families[p.family].purse < price) return {ok: false, message: '가주가 매물 터에 서 있고 곡식이 모자라지 않아야 합니다.'};
    applyNow(s, p, [{kind: 'pay', from: 'purse:' + p.family, to: null, amount: price},
      {kind: 'transfer', place: id, family: p.family}, {kind: 'invest', place: id, amount: price}]);
    note(s, s.families[p.family].name + josa(s.families[p.family].name, '이/가') + ' ' + places[id].name + ' 문서를 곡식 ' + price + '말에 받았다.');
    return {ok: true, message: places[id].name + ' 문서를 받았습니다.'};
  }
});

// 매입 제한: 계열, 그다음 건물 수 상한(운영 유형 건물만, 빈터는 건물이 아니다).
const buyBar = (s, family, id) => callingBar(s, family, typeOf(s, id)) ?? (typeOf(s, id)?.operation ? rankBar(s, family) : null);
// 계열 제한: 운영 유형 건물은 가문 계열 업종만 얻는다(매입·신축·증축). 막히면 이유 문구, 아니면 null.
function callingBar(s, family, type, expand = false) {
  const own = s.families[family].calling;
  if (!type?.calling || type.calling === own) return null;
  return expand ? '계열 밖 건물은 증축할 수 없습니다.'
    : callings[type.calling].name + ' 계열 건물입니다. 가문 계열(' + callings[own].name + ')만 살 수 있습니다.';
}
// 가주가 자기 가문 터에 서 있을 때 낼 수 있는 공사 목록: [{target, to, cost, labor, label, detail}]
// 증축으로 열리는 새 생산품 안내(없으면 빈 문자열).
const newProduct = (type, level) => {
  const fresh = productsOf(type).find(([, d]) => d.level === level);
  return fresh ? ' · 새 생산품 ' + items[fresh[1].sell.item].name : '';
};
function commissions(s, p) {
  const id = p.at, b = id && buildingOf(s, id);
  if (!b || b.works || ownerOf(s, id) !== p.family) return [];
  const list = [];
  if (b.type === 'lot') {
    for (const [type, def] of Object.entries(buildingTypes)) {
      if (!def.build) continue;
      const bar = callingBar(s, p.family, def) ?? rankBar(s, p.family);
      list.push({target: {type}, to: {type, level: 1}, cost: def.build.cost, labor: def.build.labor, label: def.name + ' 신축', bar,
        detail: bar ?? places[id].name + '에 새로 짓기 · 곡식 ' + def.build.cost + '말 · 공사 ' + def.build.labor + '초'});
    }
  } else if (typeOf(s, id).levels?.[b.level] && !isCore(s)) {   // 핵심 모드는 평판 별(C-6)로만 증축한다
    const {cost, labor} = typeOf(s, id).levels[b.level];
    const bar = callingBar(s, p.family, typeOf(s, id), true);
    list.push({target: {expand: true}, to: {type: b.type, level: b.level + 1}, cost, labor, label: typeOf(s, id).name + ' 증축', bar,
      detail: bar ?? '규모 ' + b.level + ' → ' + (b.level + 1) + ' · 곡식 ' + cost + '말 · 공사 ' + labor + '초' + newProduct(b.type, b.level + 1)});
  }
  return list;
}
const sameTarget = (a, b) => JSON.stringify(a) === JSON.stringify(b);
registerAction('commission', {
  who: isHead,
  option(s, p) {
    const list = commissions(s, p);
    if (!list.length) return null;
    return list.map(c => ({target: c.target, label: c.label, detail: c.detail, enabled: !c.bar && parked(p, p.at) && s.families[p.family].purse >= c.cost}));
  },
  exec(s, p, target) {
    const c = commissions(s, p).find(x => sameTarget(x.target, target));
    if (c?.bar) return {ok: false, message: c.bar};
    if (!c || !parked(p, p.at) || s.families[p.family].purse < c.cost) return {ok: false, message: '자기 터에 서 있고 곡식이 모자라지 않아야 합니다.'};
    const id = p.at;
    applyNow(s, p, [{kind: 'pay', from: 'purse:' + p.family, to: null, amount: c.cost},
      {kind: 'startWorks', place: id, to: c.to, labor: c.labor}, {kind: 'invest', place: id, amount: c.cost}]);
    const name = buildingTypes[c.to.type].name;
    note(s, places[id].name + '에서 ' + (c.to.level === 1 ? name + josa(name, '을/를') + ' 짓는' : name + ' 증축') + ' 공사를 시작했다. 곡식 ' + c.cost + '말.');
    return {ok: true, message: c.label + ' 공사를 시작했습니다.'};
  }
});

const constructPlan = (place, walk) => makePlan('construct', [
  ...(walk ? [{kind: 'walk', to: place, tag: 'toSite', label: '공사 현장으로 가는 중'}] : []),
  {kind: 'construct', at: place, tag: 'construct', label: walk ? '공사 현장에서 일하는 중' : '직접 공사하는 중'}
], {done: '공사 일을 마침', cancel: {detail: '공사를 중단하고 이 자리에서 기다립니다. 한 만큼의 공사는 남습니다.'}});
registerAction('helpBuild', {
  who: isHead,
  option(s, p) {
    const b = p.at && buildingOf(s, p.at);
    if (!b?.works || ownerOf(s, p.at) !== p.family) return null;
    const name = buildingTypes[b.works.to.type].name;
    return {label: '직접 공사', detail: name + ' 공사 · 남은 일 ' + Math.ceil(b.works.left) + '초 / ' + b.works.total + '초', enabled: parked(p, p.at)};
  },
  plan: (s, p) => constructPlan(p.at, false)
});
// 관리인용: 목수(job.as === 'builder')가 배정된 터로 가서 공사한다.
registerAction('construct', {
  who: p => p.job?.as === 'builder',
  plan: (s, p) => constructPlan(p.job.place, true)
});

// ---- 생산품 바꾸기(가주, 위치·공사 무관) ---------------------------------------------
// 한 건물은 한 번에 생산품 하나(건물 필드 product). 하던 계획은 끊지 않는다(계획에 이미 물품이 들어 있다).
const productChoices = (s, family) => Object.keys(s.buildings).filter(id => ownerOf(s, id) === family && productsOf(s.buildings[id].type, s).length >= 2);
registerAction('setProduct', {
  who: isHead, management: true,
  option(s, p) {
    const out = [];
    for (const place of productChoices(s, p.family)) {
      const b = s.buildings[place], type = typeOf(s, place);
      for (const [product, def] of productsOf(b.type, s)) {
        if (lockedProduct(s, product, place)) continue;   // 개선 전(E-5)
        const {item} = def.sell, rec = recipes[product], [, outQty] = Object.entries(rec.outputs)[0];
        const inputs = Object.entries(rec.inputs).map(([inItem, inQty]) => labelOf(inItem, inQty)).join(' + ');   // 재료 여럿(E-1)
        const why = def.level > b.level ? '규모 ' + def.level + '에서 만들 수 있습니다.' : b.product === product ? '지금 만드는 생산품입니다.' : null;
        out.push({target: {place, product}, label: type.name + ' · ' + items[item].name,
          detail: why ?? labelOf(item, outQty) + ' · ' + inputs + ' · 작업 ' + rec.seconds + '초', enabled: !why});
      }
    }
    return out;
  },
  exec(s, p, {place, product}) {
    const b = typeof place === 'string' && Object.hasOwn(s.buildings, place) ? s.buildings[place] : null;
    const def = b && productChoices(s, p.family).includes(place) ? productsOf(b.type, s).find(([key]) => key === product)?.[1] : null;
    if (!def || def.level > b.level || b.product === product || lockedProduct(s, product, place)) return {ok: false, message: '바꿀 수 있는 생산품을 고르세요.'};
    b.product = product;
    const {name} = items[def.sell.item], text = places[place].name + '에서 이제 ' + name + josa(name, '을/를') + ' 만든다.';
    note(s, text);
    return {ok: true, message: text};
  }
});

// ---- 판매 칸(4.6-5) -----------------------------------------------------------
// setCounter: 손님을 받는지(가주, 위치·공사 무관). stock: 장인이 선반의 생산품을 판매 칸으로 옮긴다(시트 전용).
const counterShops = (s, family) => Object.keys(s.buildings).filter(id => hasCounter(s, id) && ownerOf(s, id) === family);
registerAction('setCounter', {
  who: isHead, management: true,
  option(s, p) {
    return counterShops(s, p.family).map(place => {
      const open = s.buildings[place].counter.open;
      return {target: {place, open: !open}, label: typeOf(s, place).name + ' 판매 칸 ' + (open ? '닫기' : '열기'), enabled: true,
        detail: open ? '손님을 받지 않습니다. 판매 칸 물건은 그대로 둡니다.' : '지나가는 손님이 판매 칸 물건을 시전 값으로 사 갑니다. 찾는 물건이 없으면 이웃이 불평합니다.'};
    });
  },
  exec(s, p, {place, open}) {
    if (typeof place !== 'string' || typeof open !== 'boolean' || !counterShops(s, p.family).includes(place)) return {ok: false, message: '우리 가문 건물을 고르세요.'};
    if (s.buildings[place].counter.open === open) return {ok: false, message: open ? '이미 열려 있습니다.' : '이미 닫혀 있습니다.'};
    setCounterOpen(s, place, open);
    const text = places[place].name + ' 판매 칸을 ' + (open ? '열었다.' : '닫았다.');
    note(s, text);
    return {ok: true, message: text};
  }
});
// ---- 건물 팔기(7-3, 가주, 위치 무관) -----------------------------------------------
registerAction('sellBuilding', {
  who: isHead, management: true,
  option(s, p) {
    return Object.keys(s.buildings).filter(id => ownerOf(s, id) === p.family && operationOf(s, id)).map(place => {
      const why = saleBar(s, p.family, place), price = salePrice(s, place);
      return {target: {place}, label: typeOf(s, place).name + ' 팔기', enabled: !why,
        detail: why ?? '시장 값의 절반, 곡식 ' + price + '말을 받고 터를 내놓습니다. 직원은 내보내고 물건은 본가로 옮깁니다.'};
    });
  },
  exec(s, p, {place} = {}) { return sellBuilding(s, p.family, place); }
});
const fillLabel = pairs => pairs.map(([item, n]) => labelOf(item, n)).join(', ');
registerAction('stock', {
  who: jobCrafter,
  option(s, p) {
    const shop = p.job.place, pairs = fillAmounts(s, shop);
    const why = pairs.length ? null : counterTotal(s, shop) >= counterCap(s, shop) ? '판매 칸이 찼습니다.' : '선반에 생산품이 없습니다.';
    return {label: '판매 칸 채우기', detail: why ?? '선반의 ' + fillLabel(pairs) + josa(items[pairs.at(-1)[0]].unit, '을/를') + ' 판매 칸으로 · 작업 ' + counterRules.seconds + '초',
      enabled: !why && interruptible(p), qty: pairs.reduce((sum, [, n]) => sum + n, 0)};
  },
  plan(s, p) {
    const shop = p.job.place, pairs = fillAmounts(s, shop), last = items[pairs.at(-1)?.[0] ?? outputsOf(s, shop)[0]];
    const place = (item, qty) => move(shelf(s, shop, item), counterAddress(s, shop, item), {max: qty});
    return makePlan('stock', [
      {kind: 'walk', to: shop, tag: 'toCraft', label: words(s, shop, 'toCraft')},
      {kind: 'work', tag: 'stock', at: shop, seconds: counterRules.seconds, label: '판매 칸에 물건을 늘어놓는 중'},
      ...pairs.map(([item, n]) => place(item, n)),
      ...noted(s, shop, {kind: 'note', text: '{name|이/가} 판매 칸에 ' + fillLabel(pairs) + josa(last.unit, '을/를') + ' 늘어놓았다.'})
    ], {done: '판매 칸 채움'});
  }
});

// ---- 고용·배정·해고 ---------------------------------------------------------
// 사람을 만들고 지우므로 exec로 한다. 직원 관리라 위임을 멈추지 않는다(management).
// core(E-3): 플레이어 가문은 오늘의 후보 3명(engine/hiring.mjs) 중에서 고른다. 경쟁 상인(AI)과 full은 옛 고용 그대로.
const candidateMode = (s, p) => isCore(s) && !s.families[p.family].ai;
const summaryOf = c => {
  const parts = coreAbilityKeys.filter(k => c.abilities[k] !== 3).map(k => coreAbilityName[k] + ' ' + c.abilities[k]);
  const tr = c.traits.map(k => traitRules2[k].name);
  return [...parts, ...(tr.length ? ['특성 ' + tr.join('·')] : [])].join(' · ') || '평범한 일꾼';
};
registerAction('hire', {
  who: isHead, management: true,
  option(s, p) {
    if (p.at !== labor.hireAt) return null;
    if (candidateMode(s, p)) {
      return openCandidates(s).map(c => ({target: {candidate: c.i}, label: c.name + ' 고용',
        detail: summaryOf(c) + ' · 일급 곡식 ' + c.wage + '말', enabled: parked(p, labor.hireAt) && s.families[p.family].purse >= c.wage}));
    }
    const wage = payroll.hireWage(s);
    return {label: '일꾼 고용', detail: places[labor.hireAt].name + '에서 일급 곡식 ' + wage + '말 · 첫날 일급은 선불',
      enabled: parked(p, labor.hireAt) && s.families[p.family].purse >= wage};
  },
  exec(s, p, target) {
    if (!parked(p, labor.hireAt)) return {ok: false, message: '가주가 ' + places[labor.hireAt].name + '에 서 있어야 합니다.'};
    if (candidateMode(s, p)) return payroll.hireCandidate(s, p, target?.candidate);
    return payroll.hire(s, p);
  }
});
// 직무 배정 대상이 맞는가: 건물 직무(빈자리), 호위 지킴(자기 가문 건물, 정원 1), 호위 수행(같은 가문 다른 인물).
// 호위패(7-1) 자리는 정원이 그 등급의 guard 수이고, 그 호위패 직원(job.house)은 정원 검사 없이 돌아올 수 있다. 호위패 직원도 다른 건물 지킴은 한 건물 한 명.
// 핵심 모드의 가주는 정원과 상관없이 자기 가문 생산 건물의 장인·짐꾼 자리에 설 수 있다.
const headSeats = (s, place) => (ownerOf(s, place) && operationOf(s, place) ? Object.keys(typeOf(s, place).levels?.[s.buildings[place].level - 1]?.staff ?? {}).filter(as => as === 'crafter') : []);
const staffable = (s, p, target) => {
  if (isCore(s) && p.head === true) return Object.hasOwn(s.buildings, target?.place) && ownerOf(s, target.place) === p.family && !s.buildings[target.place].works && headSeats(s, target.place).includes(target.as);
  if (target?.as === 'escort') return typeof target.person === 'string' && target.person !== p.id && s.people.some(q => q.id === target.person && q.family === p.family);
  if (target?.as === 'guard') {
    if (ownerOf(s, target.place) !== p.family || !Object.hasOwn(s.buildings, target.place)) return false;
    if (payroll.isHouse(s, target.place)) return p.job?.house === target.place || payroll.vacancies(s, target.place).some(v => v.as === 'guard');
    return !s.people.some(q => q.job?.as === 'guard' && q.job.place === target.place && q !== p);
  }
  return payroll.vacancies(s, target?.place).some(v => v.as === target.as) && ownerOf(s, target.place) === p.family;
};
// 호위꾼 고용: 시전(가주, 6단계)과 호위패(그 가문 사람이 자기 가문 호위패에 서 있을 때, 7-1).
const houseHere = (s, p) => payroll.isHouse(s, p.at) && ownerOf(s, p.at) === p.family ? p.at : null;
registerAction('hireGuard', {
  who: () => true, management: true,
  option(s, p) {
    if (s.time < law.from) return null;
    const out = [], house = houseHere(s, p);
    if (isHead(p) && p.at === labor.hireAt) {
      out.push({label: '호위꾼 고용', detail: fillText(lawWords.hire.detail, law.guard) + ' · ' + places[labor.hireAt].name,
        enabled: parked(p, labor.hireAt) && s.families[p.family].purse >= law.guard.wage});
    }
    if (house) {
      const free = payroll.vacancies(s, house).find(v => v.as === 'guard')?.free ?? 0;
      const why = free ? null : '호위패 정원이 찼습니다.';
      out.push({target: {house}, label: places[house].name + ' 호위꾼 고용',
        detail: why ?? fillText(lawWords.hire.detail, {wage: law.guard.wage, martial: law.guardHouse.martial}) + ' · 빈자리 ' + free + '곳',
        enabled: !why && parked(p, house) && s.families[p.family].purse >= law.guard.wage});
    }
    return out.length ? out : null;
  },
  exec(s, p, target) {
    if (target?.house !== undefined) {
      if (houseHere(s, p) !== target.house || !parked(p, target.house)) return {ok: false, message: '호위패에 서 있어야 합니다.'};
      return payroll.hire(s, p, true, target.house);
    }
    if (!isHead(p) || !parked(p, labor.hireAt)) return {ok: false, message: '가주가 ' + places[labor.hireAt].name + '에 서 있어야 합니다.'};
    return payroll.hire(s, p, true);
  }
});
// 호위패 빌려주기 켬/끔(7-1): 그 호위패를 가진 가문 가주만. 호위패에 서 있을 필요는 없다.
registerAction('lendGuards', {
  who: isHead, management: true,
  option(s, p) {
    const out = [];
    for (const place of Object.keys(s.buildings)) {
      if (!payroll.isHouse(s, place) || ownerOf(s, place) !== p.family) continue;
      const on = !s.buildings[place].lend;
      out.push({target: {place, on}, label: places[place].name + ' 빌려주기 ' + (on ? '켜기' : '끄기'),
        detail: on ? 'AI 가문이 호위꾼을 빌려 가며 일급 ' + law.guardHouse.fee + '배를 냅니다.' : '더 이상 호위꾼을 빌려 주지 않습니다.', enabled: true});
    }
    return out.length ? out : null;
  },
  exec(s, p, target) {
    if (!payroll.isHouse(s, target?.place) || ownerOf(s, target.place) !== p.family || typeof target.on !== 'boolean') return {ok: false, message: '자기 가문 호위패만 정할 수 있습니다.'};
    s.buildings[target.place].lend = target.on;
    const text = places[target.place].name + ' 빌려주기를 ' + (target.on ? '켰다.' : '껐다.');
    note(s, text);
    return {ok: true, message: text};
  }
});
// 핵심 모드(C-1)에서는 가주도 일꾼이다: 도제·짐꾼 자리에 스스로 배정한다(직무 이름은 가주 그대로).
registerAction('assignJob', {
  who: (p, s) => !p.head || isCore(s),
  management: true,
  option(s, p) {
    const out = [];
    if (isCore(s) && p.head === true) {   // 가주: 정원 대신 자리 종류(장인·짐꾼)를 고른다. 이미 선 자리는 뺀다.
      for (const place of Object.keys(s.buildings)) {
        if (ownerOf(s, place) !== p.family || s.buildings[place].works) continue;
        for (const as of headSeats(s, place)) {
          if (p.job?.place === place && p.job.as === as) continue;
          out.push({target: {place, as}, label: places[place].name + ' 일하기',
            detail: p.name + ' · 가주도 뜨기·운송을 직접 함 · 하던 일은 취소', enabled: interruptible(p) && cargoCount(s, p) === 0});
        }
      }
      return out;
    }
    for (const place of Object.keys(s.buildings)) {
      if (ownerOf(s, place) !== p.family) continue;
      for (const {as, free} of payroll.vacancies(s, place)) {
        if (p.job?.place === place && p.job.as === as) continue;
        if (as === 'guard' && payroll.isHouse(s, place) && p.job?.house === place) continue;   // 아래 "호위패로 돌아가기"가 맡는다
        out.push({target: {place, as}, label: places[place].name + ' ' + labor.roles[as] + ' 배정',
          detail: p.name + ' · 빈자리 ' + free + '곳 · 하던 일은 취소',
          enabled: interruptible(p) && cargoCount(s, p) === 0});
      }
    }
    if (s.time >= law.from && !isCore(s)) {   // 호위 직무(6단계, 615초 뒤): 지킴(건물) · 수행(사람)
      for (const place of Object.keys(s.buildings)) {
        if (ownerOf(s, place) !== p.family || (p.job?.as === 'guard' && p.job.place === place)) continue;
        if (payroll.isHouse(s, place)) {
          if (p.job?.house !== place) continue;       // 호위패 직원이 호위패로 돌아가는 선택지(정원 검사 없음)
          out.push({target: {place, as: 'guard'}, label: places[place].name + ' 복귀',
            detail: p.name + ' · 호위패로 돌아가 대기 · 하던 일은 취소', enabled: interruptible(p) && cargoCount(s, p) === 0});
          continue;
        }
        const taken = s.people.some(q => q.job?.as === 'guard' && q.job.place === place);
        out.push({target: {place, as: 'guard'}, label: places[place].name + ' ' + labor.roles.guard + ' 배정',
          detail: taken ? '이미 지키는 사람이 있습니다.' : p.name + ' · 건물 지킴 · 하던 일은 취소', enabled: !taken && interruptible(p) && cargoCount(s, p) === 0});
      }
      for (const q of s.people) {
        if (q.family !== p.family || q === p || (p.job?.as === 'escort' && p.job.person === q.id)) continue;
        out.push({target: {person: q.id, as: 'escort'}, label: q.name + ' ' + labor.roles.escort + ' 배정',
          detail: p.name + ' · ' + q.name + ' 뒤를 따라다님 · 하던 일은 취소', enabled: interruptible(p) && cargoCount(s, p) === 0});
      }
    }
    return out;
  },
  exec(s, p, target) {
    if (!staffable(s, p, target) || !interruptible(p) || cargoCount(s, p)) return {ok: false, message: '빈자리가 있고 짐 없이 멈출 수 있어야 합니다.'};
    return payroll.assignJob(s, p, target);
  }
});
// 핵심 모드: 일에 나선 가주가 일에서 물러난다(위임 공방의 자리를 비운다).
registerAction('releaseJob', {
  who: (p, s) => isCore(s) && p.head === true && Boolean(p.job),
  management: true,
  option(s, p) {
    return {label: '일에서 물러나기', detail: p.name + ' · ' + places[p.job.place].name + ' ' + labor.roles[p.job.as] + ' 자리를 비웁니다 · 하던 일은 취소',
      enabled: interruptible(p) && cargoCount(s, p) === 0};
  },
  exec(s, p) {
    if (!p.job || !interruptible(p) || cargoCount(s, p)) return {ok: false, message: '짐 없이 멈출 수 있어야 합니다.'};
    return payroll.releaseJob(s, p);
  }
});
registerAction('dismiss', {
  who: p => payroll.isHired(p),
  management: true,
  option(s, p) {
    const purse = s.families[p.family].purse;
    return {label: '해고', detail: !payroll.idleDuty(p) || cargoCount(s, p) ? '하던 일을 마치거나 취소한 뒤 내보낼 수 있습니다.'
        : p.owed ? '밀린 품삯 곡식 ' + p.owed + '말을 치르고 내보냅니다.' : '내보냅니다.',
      enabled: payroll.idleDuty(p) && cargoCount(s, p) === 0 && purse >= p.owed};
  },
  exec: (s, p) => payroll.dismiss(s, p)
});

// ---- 구혼·혼례(미혼 성인 가족이 후보 고을 시장에 서 있을 때) ---------------------------
const suitor = (p, s) => isSuitor(s, p);
const actionWay = {court: 'talk', letter: 'letter', gift: 'gift', feast: 'feast'};   // 행동 이름 → 혼담 방법(kin.court.ways 키)
const aboutPerson = (s, q) => q.name + ' (' + s.families[q.family].name + ')';
// 혼담 선택지 하나의 꺼진 까닭(없으면 null). x = 후보 또는 다른 가문 인물.
function courtWhy(s, p, x, how) {
  const way = kinRules.court.ways[how], court = courtOf(x);
  if (x.kin) { const heir = heirBlock(s, x); if (heir) return heir; }
  if (court && court.by !== p.id) return '다른 집안과 혼담 중';
  if ((court?.progress ?? 0) >= kinRules.court.need) return '마음을 얻었습니다. 혼례를 올릴 수 있습니다.';
  if (isRepeat(p, x, how)) return '방금 같은 방법을 썼습니다.';
  if (s.families[p.family].purse < way.cost) return '곡식이 모자랍니다.';
  return null;
}
function courtOption(how) {
  const way = kinRules.court.ways[how];
  return (s, p) => {
    const out = [];
    const add = (x, target) => {
      const why = courtWhy(s, p, x, how), shown = x.kin ? aboutPerson(s, x) : x.name;
      out.push({target, label: x.name + ' ' + way.label,
        detail: why ?? shown + ' · ' + way.name + ' ' + way.seconds + '초' + (way.cost ? ' · 곡식 ' + way.cost + '말' : ''),
        enabled: why === null && parked(p, p.at)});
    };
    for (const r of residentsAt(s, p.at)) if (r.sex !== p.kin.sex) add(r, {resident: r.id});
    for (const q of personTargets(s, p)) add(q, {person: q.id});
    return out;
  };
}
function courtPlan(how) {
  const way = kinRules.court.ways[how];
  return (s, p, target) => {
    const purse = 'purse:' + p.family, paid = way.cost > 0;
    const who = target.resident !== undefined ? {resident: target.resident} : {person: target.person};
    return makePlan(courtActionName(how), [
      ...(paid ? [{kind: 'pay', from: purse, to: null, amount: way.cost}] : []),
      {kind: 'work', tag: 'court', at: p.at, seconds: way.seconds, label: way.doing},
      {kind: 'courtGain', ...who, how}
    ], {args: who, undo: paid ? [{kind: 'pay', from: null, to: purse, amount: way.cost}] : [], done: '혼담을 마침',
      cancel: {detail: paid ? '혼담을 멈춥니다. 곡식은 되돌려 받습니다.' : '혼담을 멈춥니다.'}});
  };
}
const courtActionName = how => Object.keys(actionWay).find(k => actionWay[k] === how);
for (const [name, how] of Object.entries(actionWay)) registerAction(name, {who: suitor, option: courtOption(how), plan: courtPlan(how)});
const pairs = (s, p, test) => [
  ...s.residents.filter(r => test(r)).map(r => [r, {resident: r.id}]),
  ...s.people.filter(q => q.kin && test(q)).map(q => [q, {person: q.id}])
];
registerAction('wedding', {
  who: suitor,
  option(s, p) {
    const out = [], rich = s.families[p.family].purse >= kinRules.wedding.cost;
    for (const r of residentsAt(s, p.at)) {
      if (r.court?.by !== p.id || r.court.progress < kinRules.court.need) continue;
      out.push({target: {resident: r.id}, label: r.name + ' 혼례', detail: r.name + ' · 곡식 ' + kinRules.wedding.cost + '말', enabled: parked(p, p.at) && rich});
    }
    for (const q of s.people) {
      if (!q.kin || q.family === p.family || q.kin.court?.by !== p.id || q.kin.court.progress < kinRules.court.need || q.at !== p.at) continue;
      const why = personWeddingBlock(s, p, q);
      out.push({target: {person: q.id}, label: q.name + ' 혼례', detail: why ?? aboutPerson(s, q) + ' · 곡식 ' + kinRules.wedding.cost + '말',
        enabled: why === null && parked(p, p.at) && rich});
    }
    return out;
  },
  exec: (s, p, target) => (target.person !== undefined ? marryPerson(s, p, target.person) : marry(s, p, target.resident))
});
registerAction('breakOff', {
  who: suitor,
  option: (s, p) => pairs(s, p, x => courtOf(x)?.by === p.id).map(([x, target]) => {
    const engaged = x.kin && courtOf(x).progress >= kinRules.court.need;
    return {target, label: x.name + ' 혼담 접기', detail: engaged ? '정혼을 깹니다. ' + s.families[x.family].name + ' 호감 ' + relationRules.breakOff + '.' : '혼담을 접습니다.', enabled: true};
  }),
  exec: (s, p, target) => breakOff(s, p, target)
});

// ---- 선물(가주·성인 가족) ----------------------------------------------------------
// 대상: 같은 고을 시장에서 장터 문 가까이 있는 이웃, 또는 같은 장소에 선 다른 가문 인물. 혼처 후보는 3단계 혼담 행동만.
// 같은 holder에게 같은 가문은 하루 한 번(s.gifted). 호감은 단계 opinion이 올린다. 소문 없음.
const giver = (p, s) => Boolean(p.kin) && ageOf(s, p) >= kinRules.adult;
const presentTargets = (s, p) => {
  const town = townOfMarket(p.at), here = [];
  if (town) for (const n of neighborsOfTown(town)) if (neighborHere(s, n)) here.push({holder: n.id, name: n.name, taste: n.taste});
  for (const q of s.people) if (q !== p && q.family !== p.family && q.at === p.at && q.path.length === 0 && !exiled(q)) here.push({holder: q.id, name: q.name, taste: null});
  return here;
};
registerAction('present', {
  who: giver,
  option(s, p) {
    if (!p.at) return null;
    const rule = relationRules.present, poor = s.families[p.family].purse < rule.cost, day = clock(s).day;
    return presentTargets(s, p).map(t => {
      const done = giftedToday(s, t.holder, p.family, day);
      return {target: {holder: t.holder}, label: t.name + ' 선물하기',
        detail: done ? '오늘은 이미 선물했습니다.' : poor ? '곡식이 모자랍니다.' : t.name + ' · 선물 ' + rule.seconds + '초 · 곡식 ' + rule.cost + '말',
        enabled: !done && !poor && parked(p, p.at)};
    });
  },
  plan(s, p, {holder}) {
    const rule = relationRules.present, purse = 'purse:' + p.family;
    const taste = neighborsOfTown(townOfMarket(p.at) ?? '').find(n => n.id === holder)?.taste ?? null;
    return makePlan('present', [
      {kind: 'pay', from: purse, to: null, amount: rule.cost},
      {kind: 'work', tag: 'present', at: p.at, seconds: rule.seconds, label: '선물을 건네는 중'},
      {kind: 'opinion', holder, gain: presentGain(p, taste)},
      {kind: 'xp', amount: kinRules.xp.social}
    ], {args: {holder}, undo: [{kind: 'pay', from: null, to: purse, amount: rule.cost}], done: '선물을 건넴',
      cancel: {detail: '선물을 멈춥니다. 곡식은 되돌려 받습니다.'}});
  }
});

// ---- 헐뜯기(가주·성인 가족) -------------------------------------------------------
// 고을 시장에 선 채 다른 가문 하나를 20초 동안 헐뜯는다. 비용 없음. 같은 가문은 하루 한 번(소문 목록에서 판정). 효과는 단계 rumor → spread.
registerAction('slander', {
  who: giver,
  option(s, p) {
    if (!townOfMarket(p.at)) return null;
    const done = slandered(s, p.family, clock(s).day);
    return Object.keys(s.families).filter(f => f !== p.family && !Number.isFinite(s.families[f].extinct)).map(f => ({
      target: {family: f}, label: s.families[f].name + ' 헐뜯기',
      detail: done ? '오늘은 이미 헐뜯었습니다.' : s.families[f].name + ' · ' + relationRules.slander.seconds + '초 · 본 사람은 헐뜯은 쪽을 낮게 봅니다',
      enabled: !done && parked(p, p.at)}));
  },
  plan: (s, p, {family}) => makePlan('slander', [
    {kind: 'work', tag: 'slander', at: p.at, seconds: relationRules.slander.seconds, label: '헐뜯는 중'},
    {kind: 'rumor', what: 'slander', about: family}
  ], {args: {family}, done: '헐뜯기를 마침', cancel: {detail: '헐뜯기를 멈춥니다.'}})
});

// ---- 공작: 구타·강탈·훼방(6단계, 가주·성인 가족, 615초 뒤) ---------------------------------------
// 구타·강탈: 반경 5m 안 다른 가문 사람 하나를 고르면 4초 다툼 뒤 단계 assault(습격 판정·사건 기록). 훼방: 다른 가문 운영 건물 문 앞에서 15초.
const brawlTargets = (s, p) => s.people.filter(q => q.family !== p.family && livingFamily(s, q.family) && !serving(q) && distance(p, q) <= law.fight.radius);
const livingFamily = (s, id) => Object.hasOwn(s.families, id) && !Number.isFinite(s.families[id].extinct);
const brawlOption = crime => (s, p) => {
  if (s.time < law.from) return null;
  return brawlTargets(s, p).map(q => {
    const held = Object.keys(carried(s, q))[0];
    let why = null;
    if (!interruptible(p)) why = '하던 일을 마친 뒤 할 수 있습니다.';
    else if (crime === 'rob' && !held) why = '빼앗을 짐이 없습니다.';
    else if (crime === 'rob' && room(s, p, held) <= 0) why = '짐을 더 들 수 없습니다.';
    const name = crime === 'beat' ? '구타' : '강탈';
    return {target: {person: q.id}, label: q.name + ' ' + name, enabled: why === null,
      detail: why ?? q.name + ' · ' + law.fight.seconds + '초 다툼 · 성공 확률 ' + Math.round(assaultOdds(s, p, q).chance * 100) + '%'};
  });
};
const brawlPlan = crime => (s, p, {person}) => makePlan(crime, [
  {kind: 'work', tag: 'brawl', ...(p.at ? {at: p.at} : {}), seconds: law.fight.seconds, label: lawWords.fighting},
  {kind: 'assault', person, crime}
], {args: {person}, done: '다툼을 마침', cancel: {detail: '다툼을 멈춥니다.'}});
registerAction('beat', {who: giver, option: brawlOption('beat'), plan: brawlPlan('beat')});
registerAction('rob', {who: giver, option: brawlOption('rob'), plan: brawlPlan('rob')});
registerAction('wreck', {
  who: giver,
  option(s, p) {
    if (s.time < law.from || !wreckable(s, p, p.at) || p.path.length) return null;
    const guard = guardOf(s, p.at);
    const why = guard ? '호위꾼이 지킵니다.' : !interruptible(p) ? '하던 일을 마친 뒤 할 수 있습니다.' : null;
    return {label: places[p.at].name + ' 훼방', enabled: why === null,
      detail: why ?? '문 앞에서 ' + law.wreck.seconds + '초 · 선반의 물건 최대 ' + law.wreck.qty + '개를 망칩니다'};
  },
  plan: (s, p) => makePlan('wreck', [
    {kind: 'work', tag: 'wreck', at: p.at, seconds: law.wreck.seconds, label: lawWords.wrecking},
    {kind: 'wreck', place: p.at}
  ], {done: '훼방을 마침', cancel: {detail: '훼방을 멈춥니다.'}})
});

// ---- 자녀 갖기(부부가 집에서) ------------------------------------------------------
registerAction('seekChild', {
  who: (p, s) => Boolean(p.kin) && p.kin.spouse !== null && ageOf(s, p) >= kinRules.adult,
  option(s, p) {
    const mate = spouseOf(s, p), home = s.families[p.family].home;
    if (!mate) return null;
    const wife = p.kin.sex === 'f' ? p : mate, age = ageOf(s, wife);
    const why = !parked(p, home) || !parked(mate, home) ? '부부가 집에서 쉬고 있어야 합니다.'
      : !fertileAge(age) ? '아내가 아이를 갖기 어려운 나이입니다.' : wife.kin.expecting ? '이미 아이를 가졌습니다.'
      : wife.kin.triedDay === clock(s).day ? '오늘은 이미 시도했습니다.' : null;
    return {label: '아이 갖기', detail: why ?? mate.name + '와 함께 ' + SEEK_SECONDS + '초', enabled: why === null};
  },
  plan: () => makePlan('seekChild', [
    {kind: 'work', tag: 'seekChild', seconds: SEEK_SECONDS, label: '부부가 아이를 기다리며 시간을 보내는 중'},
    {kind: 'conceive'}
  ], {done: '집에서 쉬는 중'})
});

// ---- 교육(가주) -------------------------------------------------------------------
export const abilityName = {craft: '손재주', trade: '셈', vigor: '힘', stamina: '체질', charm: '말솜씨', insight: '눈치', letters: '학식', martial: '무예'};
function educations(s, p) {
  const list = [], purse = s.families[p.family].purse;
  for (const c of s.people) {
    if (c.family !== p.family || !c.kin || c.head) continue;
    const age = ageOf(s, c);
    if (age >= kinRules.school && age < kinRules.apprentice) {
      const cost = kinRules.educate.school.cost;
      list.push({target: {child: c.id, kind: 'school'}, label: c.name + ' 서당', child: c, cost, done: c.kin.school,
        detail: c.kin.school ? '이미 서당을 다녔습니다.' : '곡식 ' + cost + '말 · ' + abilityName[kinRules.educate.school.ability] + ' +1 · 경험치 ' + kinRules.xp.school, enabled: !c.kin.school && purse >= cost});
    } else if (age >= kinRules.apprentice && age < kinRules.adult) {
      const shops = Object.keys(s.buildings).filter(id => operationOf(s, id) && ownerOf(s, id) === p.family).length;
      for (const choice of openCallings()) {
        const ability = abilityName[callings[choice].ability], gain = c.kin.natural === choice ? '+2 (타고난 계열)' : '+1';
        list.push({target: {child: c.id, kind: 'apprentice', choice}, label: c.name + ' 도제 · ' + callings[choice].name, child: c, cost: 0, done: c.kin.calling !== null,
          detail: c.kin.calling !== null ? '이미 도제를 배웠습니다.' : !shops ? '운영하는 건물이 있어야 합니다.' : ability + ' ' + gain + ' · 경험치 ' + kinRules.xp.apprentice,
          enabled: c.kin.calling === null && shops > 0});
      }
    }
  }
  return list;
}
registerAction('educate', {
  who: isHead, management: true,
  option: (s, p) => educations(s, p).map(({target, label, detail, enabled}) => ({target, label, detail, enabled})),
  exec(s, p, target) {
    const e = educations(s, p).find(x => sameTarget(x.target, target));
    if (!e || !e.enabled) return {ok: false, message: e ? e.detail : '8~15세 아이를 고르세요.'};
    const c = e.child, key = target.kind === 'school' ? kinRules.educate.school.ability : callings[target.choice].ability;
    applyNow(s, p, [{kind: 'pay', from: 'purse:' + p.family, to: null, amount: e.cost}]);
    const gain = target.kind === 'apprentice' && c.kin.natural === target.choice ? 2 : 1;
    c.abilities[key] = Math.min(kinRules.abilityRange.max, c.abilities[key] + gain);
    gainXp(c, target.kind === 'school' ? kinRules.xp.school : kinRules.xp.apprentice, s);
    if (target.kind === 'school') { c.kin.school = true; schoolFame(s, p.family); }
    else {
      c.kin.calling = target.choice;
      const trait = callings[target.choice].trait;   // 이미 있거나 2개면 rng도 뽑지 않는다
      if (trait && !c.traits.includes(trait) && c.traits.length < traitRules.max && int(s, 0, 1) === 1) {
        c.traits.push(trait);
        note(s, c.name + josa(c.name, '이/가') + ' ' + traitNames[trait] + ' 특성을 얻었다.');
      }
    }
    note(s, c.name + josa(c.name, '이/가') + (target.kind === 'school' ? ' 서당에 들어 ' : ' ' + callings[target.choice].name + ' 도제로 들어 ') + abilityName[key] + josa(abilityName[key], '이/가') + ' 늘었다.');
    return {ok: true, message: e.label};
  }
});

const traitNames = Object.fromEntries(Object.entries(traitData).map(([k, v]) => [k, v.name]));

// ---- 경험치 쓰기(가주, 언제든) -------------------------------------------------------
// 같은 가문 가족 × 능력 8종. 능력 a → a+1 비용 = a 경험치. 즉시 실행.
registerAction('raiseAbility', {
  who: isHead, management: true,
  option: (s, p) => s.people.filter(c => c.family === p.family && c.kin && c.growth).flatMap(c => abilityKeys.map(key => {
    const why = raiseBlock(c, key);
    return {target: {person: c.id, ability: key}, label: c.name + ' ' + abilityName[key] + ' 올리기',
      detail: why ?? c.name + ' · ' + abilityName[key] + ' ' + c.abilities[key] + ' → ' + (c.abilities[key] + 1) + ' · 경험치 ' + c.abilities[key],
      enabled: why === null};
  })),
  exec(s, p, {person, ability: key}) {
    const c = s.people.find(q => q.id === person && q.family === p.family && q.kin && q.growth);
    if (!c || !abilityKeys.includes(key)) return {ok: false, message: '같은 가문의 가족과 능력을 고르세요.'};
    const why = raiseBlock(c, key);
    if (why) return {ok: false, message: why};
    raiseAbility(c, key);
    const text = c.name + '의 ' + abilityName[key] + josa(abilityName[key], '이/가') + ' ' + c.abilities[key] + ['', '이', '가', '이', '가', '가', '이', '이', '이', '가', '이'][c.abilities[key]] + ' 되었다.';
    note(s, text);
    return {ok: true, message: text};
  }
});

// ---- 레벨업(core 전용, 가주, 즉시) ----------------------------------------------------
// 경험치가 단계를 넘은 플레이어 가문 사람마다 카드 3장(levelChoices). target {person, pick: 0|1|2}. full optionsFor엔 안 나온다(coreActions에만 있음).
const cardText = c => (c.kind === 'ability' ? coreAbilityName[c.key] + ' ' + c.from + ' → ' + c.to : traitRules2[c.key].name + ' 특성 · ' + traitRules2[c.key].effect);
registerAction('levelUp', {
  who: isHead, management: true,
  option: (s, p) => (isCore(s) ? s.people.filter(c => c.family === p.family && pendingLevels(s, c) > 0).flatMap(c =>
    levelChoices(s, c).map((card, pick) => ({target: {person: c.id, pick}, label: c.name + ' · ' + cardText(card),
      detail: c.name + ' 단계 ' + ((c.growth.level ?? 0) + 1) + ' · ' + cardText(card), enabled: true}))) : []),
  exec(s, p, {person, pick}) {
    const c = s.people.find(q => q.id === person && q.family === p.family);
    if (!isCore(s) || !c || !Number.isInteger(pick)) return {ok: false, message: '같은 가문 사람과 카드를 고르세요.'};
    return applyLevelUp(s, c, pick);
  }
});

// ---- 개선·단 올리기(core 전용, 가주, 즉시, E-5) ----------------------------------------------------
// buyUpgrade {place, id}: 개선 나무(data/core-upgrades.mjs)에서 하나를 지갑으로 산다. raiseTier {place}: 별·돈이 닿으면 공방을 한 단 올린다(일꾼 하나가 들어온다).
// 둘 다 full optionsFor엔 안 나온다(coreActions에만 있음). 건물 시트의 "개선" 한 장 화면이 부른다(행동 바에서는 뺀다).
registerAction('buyUpgrade', {
  who: isHead, management: true,
  option: (s, p) => (isCore(s) ? upgrades.shopsOf(s, p.family).flatMap(place => Object.entries(treeOf(s.buildings[place].type).upgrades).filter(([id]) => !upgrades.hasUpgrade(s, place, id)).map(([id, def]) => {
    const why = upgrades.upgradeBlock(s, place, id);
    return {target: {place, id}, label: def.name, detail: why ?? def.line + ' · 곡식 ' + def.cost + '말', enabled: why === null};
  })) : []),
  exec: (s, p, target) => (isCore(s) ? upgrades.buyUpgrade(s, p, target?.place, target?.id) : {ok: false, message: '핵심 모드에서만 할 수 있습니다.'})
});
registerAction('raiseTier', {
  who: isHead, management: true,
  option: (s, p) => (isCore(s) ? upgrades.shopsOf(s, p.family).filter(place => s.buildings[place].level < upgrades.maxTierAt(s, place)).map(place => {
    const next = treeOf(s.buildings[place].type).tiers[s.buildings[place].level + 1], why = upgrades.tierBlock(s, place);
    return {target: {place}, label: next.name + '으로 증축', detail: why ?? '곡식 ' + next.cost + '말 · 일꾼 한 자리가 늘고 새 생산품이 열린다', enabled: why === null};
  }) : []),
  exec: (s, p, target) => (isCore(s) ? upgrades.raiseTier(s, p, target?.place) : {ok: false, message: '핵심 모드에서만 할 수 있습니다.'})
});

// buildShop {place, type}(E-7): core 빈터를 사서 그 업종 1단을 바로 짓는다(장인·짐꾼이 들어온다). 건축 시트가 고른다.
registerAction('buildShop', {
  who: isHead, management: true,
  option: (s, p) => (isCore(s) ? build.openLots(s, p.family).flatMap(place => build.buildTypes.map(type => {
    const why = build.buildBlock(s, place, type, p.family), cost = build.buildCost(s, place, type);
    return {target: {place, type}, label: places[place].name + '에 ' + build.typeName(type) + ' 짓기', detail: why ?? coinWords(cost.total) + ' · 장인·짐꾼이 들어온다', enabled: why === null};
  })) : []),
  exec: (s, p, target) => (isCore(s) ? build.buildShop(s, p, target?.place, target?.type) : {ok: false, message: '핵심 모드에서만 할 수 있습니다.'})
});

// ---- 후계 지명(가주, 언제든) ---------------------------------------------------------
// 같은 가문 살아 있는 가족(가주 제외) 누구든 지명할 수 있다. 미성년이면 사망 때 성인이 아니면 기본 순서로 넘어간다.
// 조작 가족이 아닌 성인(대기·뺌). 아이는 지명할 수 있다(어른이 되면 자리를 받는다).
const unseated = (s, c) => ageOf(s, c) >= kinRules.adult && c.kin.seat !== 'in';
registerAction('designateHeir', {
  who: isHead, management: true,
  option: (s, p) => s.people.filter(c => c.family === p.family && c.kin && !c.head).map(c => ({
    target: {person: c.id}, label: c.name + ' 후계 지명',
    detail: s.families[p.family].heir === c.id ? '이미 후계로 지명했습니다.' : unseated(s, c) ? '조작 가족만 후계로 지명할 수 있습니다.' : c.name + ' · ' + ageOf(s, c) + '세',
    enabled: s.families[p.family].heir !== c.id && !unseated(s, c)})),
  exec(s, p, {person}) {
    const c = s.people.find(q => q.id === person && q.family === p.family && q.kin && !q.head);
    if (!c || s.families[p.family].heir === c.id) return {ok: false, message: '같은 가문의 가족을 고르세요.'};
    if (unseated(s, c)) return {ok: false, message: '조작 가족만 후계로 지명할 수 있습니다.'};
    s.families[p.family].heir = c.id;
    return {ok: true, message: c.name + josa(c.name, '을/를') + ' 후계로 지명했습니다.'};
  }
});

// ---- 조작 가족 정원(가주, 즉시) --------------------------------------------------------
// 넣기: 대기 중인 성인 가족을 조작 가족에 넣는다. 빼기: 조작 가족을 빼면 다시 넣을 수 없다(직무는 유지, 위임으로 일한다).
const seated = (s, p, seat) => s.people.filter(c => c.family === p.family && c.kin && ageOf(s, c) >= kinRules.adult && c.kin.seat === seat);
registerAction('seatIn', {
  who: isHead, management: true,
  option(s, p) {
    const used = seatsUsed(s, p.family), seats = seatsOf(s, p.family), full = used >= seats;
    return seated(s, p, 'wait').map(c => ({target: {person: c.id}, label: c.name + ' 조작 가족에 넣기',
      detail: full ? '정원이 찼습니다 (' + used + '/' + seats + ').' : '조작 가족 ' + used + '/' + seats, enabled: !full}));
  },
  exec(s, p, {person}) {
    const c = seated(s, p, 'wait').find(q => q.id === person);
    if (!c) return {ok: false, message: '조작 가족에 넣을 수 있는 가족을 고르세요.'};
    if (seatsUsed(s, p.family) >= seatsOf(s, p.family)) return {ok: false, message: '정원이 찼습니다.'};
    c.kin.seat = 'in';
    const text = c.name + josa(c.name, '을/를') + ' 조작 가족에 넣었습니다.';
    note(s, text);
    return {ok: true, message: text};
  }
});
const seatOutBlock = (s, p, c) => {
  if (officeOf(s, c.id)) return '관직에 있는 사람은 뺄 수 없습니다.';
  if (s.families[p.family].heir === c.id) return '후계는 늘 조작합니다.';
  if (cargoCount(s, c) > 0) return '짐을 내려놓아야 합니다.';
  if (s.residents.some(r => r.court?.by === c.id) || s.people.some(q => q.kin?.court?.by === c.id)) return '혼담을 먼저 접어야 합니다.';
  if (!interruptible(c)) return '하던 일을 마쳐야 합니다.';
  return null;
};
registerAction('seatOut', {
  who: isHead, management: true,
  option: (s, p) => seated(s, p, 'in').filter(c => !c.head).map(c => {
    const why = seatOutBlock(s, p, c);
    return {target: {person: c.id}, label: c.name + ' 조작 가족에서 빼기', detail: why ?? '다시 넣을 수 없습니다.', enabled: why === null};
  }),
  exec(s, p, {person}) {
    const c = seated(s, p, 'in').find(q => q.id === person && !q.head);
    if (!c) return {ok: false, message: '조작 가족에서 뺄 가족을 고르세요.'};
    const why = seatOutBlock(s, p, c);
    if (why) return {ok: false, message: why};
    for (const plan of c.plans) runUndo(s, c, plan);
    c.plans = [];
    Object.assign(c, {path: [], target: null, status: '명령 대기'});
    c.kin.seat = 'out';
    if (!c.job) assign(s, c, makePlan('move', [{kind: 'walk', to: s.families[c.family].home, tag: 'move', interruptible: true, label: '집으로 가는 중'}], {done: '{arrival}'}));
    const text = c.name + josa(c.name, '을/를') + ' 조작 가족에서 뺐다.';
    note(s, text);
    return {ok: true, message: text};
  }
});

// ---- 납속(가주, 한성 관아에 서 있을 때, 즉시) ---------------------------------------------
registerAction('napsok', {
  who: isHead, management: true,
  option: (s, p) => (parked(p, 'gwana') ? napsokChoice(s, p.family) : null),
  exec(s, p) {
    if (!parked(p, 'gwana')) return {ok: false, message: '한성 관아에 서 있어야 합니다.'};
    return napsok(s, p.family);
  }
});

// ---- 관직(5-2): 지원·사직·금난전·물가 고시. 모두 즉시. 재직이 아니면 선택지가 없고 command는 refuse 문구로 거부한다 ----
const grownKin = (p, s) => Boolean(p.kin) && ageOf(s, p) >= kinRules.adult;
registerAction('apply', {
  who: grownKin, management: true,
  option: (s, p) => (p.at && parked(p, p.at) ? applyChoices(s, p) : null),
  exec: (s, p, {office}) => (parked(p, p.at) ? applyFor(s, p, office) : {ok: false, message: '회의 장소에 서 있어야 합니다.'})
});
registerAction('resign', {
  who: grownKin, management: true,
  option: (s, p) => resignChoices(s, p),
  refuse: () => '관직에 있지 않습니다.',
  exec: (s, p, {office}) => resign(s, p, office)
});
for (const power of ['ban', 'fixPrice', 'toll']) {
  registerAction(power, {
    who: grownKin, management: true,
    option: (s, p) => powerChoices(s, p, power),
    refuse: (s, p) => powerRefusal(s, p, power),
    exec: (s, p, target) => usePower(s, p, power, target)
  });
}
