// 핵심 모드 공방 시트의 순수 뷰(C-3): 일꾼 칩·큰 버튼 3개·진행 원·재고 그림. DOM 없음, 게임 상태는 읽기만 한다.
import {headOf, held, options, personView, places, staffOf} from './simulation.mjs';
import {items} from './data/items.mjs';
import {recipes} from './data/recipes.mjs';
import {operationOf} from './engine/buildings.mjs';
import {crewView, inCrew, crewRate} from './engine/crew.mjs';
import {isCore} from './engine/mode.mjs';
import {craftSecondsOf} from './person-view.mjs';

export const ACTS = ['produce', 'haulBark', 'haul'];
export const CORE_ACTS = ['produce', 'fetchSupply', 'sellRun'];   // core(E-9c): 한 번 누르는 심부름 둘. 닥 받아 오기는 인수대에 쌓인 게 있을 때만 덧붙는다.
import {portraitKeyOf as portraitOf} from './art.mjs';

// 선반·인수대 재고(플레이어 소유).
export function workshopStock(game, placeId) {
  const op = operationOf(game, placeId);
  if (!op) return {shelf: [], pickupBark: 0};
  const trade = places[placeId].trade, bark = op.buy.item;
  const outputs = Object.keys(recipes[op.recipe].outputs), inputs = Object.keys(recipes[op.recipe].inputs);   // 재료 여럿(E-1)
  const shelf = [...new Set([bark, ...inputs, ...outputs])].map(item => ({item, name: items[item].name, qty: held(game, {owner: 'player', place: placeId, role: 'shelf', item})}));
  return {shelf, pickupBark: held(game, {owner: 'player', place: trade, role: 'pickup', item: bark})};
}

export function workshopCard(game, placeId, workerId) {
  const op = operationOf(game, placeId);
  if (!op) return null;
  const recipe = recipes[op.recipe], bark = op.buy.item, paper = Object.keys(recipe.outputs)[0], outQty = recipe.outputs[paper];
  const inQty = recipe.inputs[bark] ?? 1, mandate = game.mandates?.[placeId];
  const inputs = Object.entries(recipe.inputs), inText = inputs.map(([i, q]) => items[i].name + ' ' + q + items[i].unit).join(' + ');
  const boss = headOf(game, 'player');
  const staff = staffOf(game, placeId);
  const people = boss && !staff.some(p => p.id === boss.id) ? [...staff, boss] : staff;
  const view = p => personView(game, p);
  const workers = people.map(p => {
    const v = view(p), head = p.id === boss?.id;
    return {id: p.id, name: p.name, role: p.role, portrait: portraitOf(p), head, onJob: head ? p.job?.place === placeId : true,
      skill: isCore(game) && p.abilities ? '손재주 ' + p.abilities.craft + (craftSecondsOf(game, p) === null ? '' : ' → 뜨기 ' + craftSecondsOf(game, p) + '초') : null,
      mode: v.mode, remaining: v.remaining, duration: v.duration, busy: v.mode !== 'idle' || p.plans.length > 0, selected: false};
  });
  const idle = w => w.mode === 'idle' && !w.busy;
  const crafters = people.filter(p => !p.head && p.job?.as === 'crafter');
  const chosen = workers.find(w => w.id === workerId)
    ?? workers.find(w => idle(w) && crafters.some(p => p.id === w.id))
    ?? workers.find(w => crafters.some(p => p.id === w.id))
    ?? workers.find(w => w.head) ?? workers[0];
  if (chosen) chosen.selected = true;
  const who = chosen && people.find(p => p.id === chosen.id);
  const needsAssign = Boolean(chosen?.head && !chosen.onJob);
  const opts = who ? options(game, who.id) : [];
  const assign = needsAssign ? opts.find(o => o.id === 'assignJob' && o.target?.place === placeId && o.target.as === 'crafter') : null;
  const stock = workshopStock(game, placeId);
  const shelfOf = item => stock.shelf.find(r => r.item === item)?.qty ?? 0;
  const note = mandate?.enabled ? ' · 직접 지시하면 위임이 멈춥니다' : '';
  const asBoss = needsAssign ? ' · 가주가 공방 일에 나섭니다' : '';
  const fetchOpt = opts.find(x => x.id === 'fetchSupply'), buyQty = Number(/ · (\d+)[^·]* · 짐 칸/.exec(fetchOpt?.detail ?? '')?.[1]) || null;
  const capOf = item => who?.carry?.[item] ?? op.carry[item];
  const defs = {
    produce: {verb: recipe.name, result: items[paper].name + ' ' + outQty + items[paper].unit,
      small: inText + ' 들어감', icon: 'make'},
    haulBark: {verb: items[bark].name + ' 받아 오기', result: items[bark].name + ' ' + Math.min(stock.pickupBark, capOf(bark)) + items[bark].unit,
      small: '시전 인수대에 ' + stock.pickupBark + items[bark].unit + ' 기다림', icon: 'load'},
    fetchSupply: {verb: items[bark].name + ' 사 오기', result: items[bark].name + ' ' + (buyQty ?? capOf(bark)) + items[bark].unit, small: '시전에서 가산으로 사 선반에 둠', icon: 'load'},
    sellRun: {verb: items[paper].name + ' 팔러 가기', result: items[paper].name + ' ' + shelfOf(paper) + items[paper].unit, small: '선반 ' + items[paper].name + ' ' + shelfOf(paper) + items[paper].unit + ' → 시전', icon: 'unload'},
    haul: {verb: '시전에 나르기', result: items[paper].name + ' ' + Math.min(shelfOf(paper), capOf(paper)) + items[paper].unit,
      small: '선반 ' + items[paper].name + ' ' + shelfOf(paper) + items[paper].unit, icon: 'unload'}
  };
  // 공방 공동 작업(핵심 모드): "한지 뜨기"는 고른 사람을 공방 일에 넣거나 뺀다. 공수는 함께 쌓이고 공수가 차면 한 번 분량이 나온다.
  const crewing = isCore(game), crew = crewing ? crewView(game, placeId) : null;
  const joined = Boolean(crewing && who && inCrew(game, who));
  if (crewing) {
    const r = who ? Math.round(crewRate(game, who, placeId) * 10) / 10 : 0;
    const short = crew.held ? [] : inputs.filter(([i, q]) => shelfOf(i) < q).map(([i]) => items[i].name);
    defs.produce = joined
      ? {verb: '일에서 빼기', result: '공수 초당 ' + r + ' 빠짐', small: who.name + '이(가) 공방 일에서 빠집니다 · 쌓인 공수는 남음', icon: 'close'}
      : {verb: recipe.name + '에 넣기', result: '공수 초당 ' + r + ' · ' + (crew.members.length + 1) + '명 함께',
        small: (short.length ? short.join('·') + '이(가) 없어 들어가면 기다립니다 · ' : '') + '공수 ' + crew.need + '마다 ' + items[paper].name + ' ' + outQty + items[paper].unit + ' (' + inText + ')', icon: 'make'};
  }
  const noRole = '이 일은 짐꾼(또는 가주)이 합니다';
  const acts = crewing ? [...CORE_ACTS, ...(stock.pickupBark > 0 ? ['haulBark'] : [])] : ACTS;
  const actions = acts.map(act => {
    const d = defs[act], o = opts.find(x => x.id === act);
    let enabled, tip;
    if (crewing && (act === 'fetchSupply' || act === 'sellRun')) {
      enabled = Boolean(o?.enabled);
      tip = !who ? '일꾼이 없습니다.' : !o ? '짐꾼을 고르세요' : o.detail;
      return {act, verb: o?.label ?? d.verb, result: d.result, small: d.small, icon: d.icon, enabled, needsAssign: false, tip: tip + (enabled ? note : ''), target: o?.target};
    }
    if (!who) { enabled = false; tip = '일꾼이 없습니다.'; }
    else if (crewing && act === 'produce') {
      const stop = opts.find(x => x.id === 'cancel');
      enabled = joined ? Boolean(stop?.enabled) : Boolean(o?.enabled);
      tip = joined ? d.small : o ? (o.enabled ? d.small : who.name + '은(는) 지금 다른 일을 끊을 수 없습니다.') : '이 사람은 공방 일에 들 수 없습니다.';
      return {act, verb: d.verb, result: d.result, small: d.small, icon: d.icon, enabled, needsAssign: false, tip: tip + (enabled ? note : ''),
        target: o?.target, issue: joined ? 'cancel' : 'produce'};
    }
    else if (needsAssign) {
      enabled = Boolean(assign?.enabled);
      tip = assign ? d.small + asBoss : '가주가 지금은 일에 나설 수 없습니다.';
    } else if (!o) {
      enabled = false;
      tip = act === 'produce' ? '이 일은 장인(또는 가주)이 합니다' : act === 'haulBark' && stock.pickupBark <= 0 && who ? '시전에서 닥을 사 두면 받아 올 수 있습니다' : noRole;
    } else {
      enabled = Boolean(o.enabled); tip = d.small;
      if (!enabled) {
        if (act === 'produce' && shelfOf(bark) < inQty) tip = items[bark].name + '이(가) 선반에 없습니다. 먼저 받아 오세요.';
        else if (act === 'haulBark' && stock.pickupBark <= 0) tip = '시전에서 닥을 사 두면 받아 올 수 있습니다';
        else tip = who.name + '은(는) 지금 이 일을 받을 수 없습니다.';
      }
    }
    if (act === 'haulBark' && needsAssign && stock.pickupBark <= 0) { enabled = false; tip = '시전에서 닥을 사 두면 받아 올 수 있습니다'; }
    if (act === 'produce' && needsAssign && shelfOf(bark) < inQty) { enabled = false; tip = items[bark].name + '이(가) 선반에 없습니다. 먼저 받아 오세요.'; }
    return {act, verb: d.verb, result: d.result, small: d.small, icon: d.icon, enabled, needsAssign: needsAssign && enabled,
      tip: tip + (enabled ? note : ''), target: o?.target};
  });
  const progress = workers.filter(w => w.mode === 'work' && w.duration > 0).map(w => ({id: w.id, remaining: w.remaining, duration: w.duration}));
  return {placeId, workers, selected: chosen?.id ?? null, actions, progress, stock, needsAssign, assignTarget: {place: placeId, as: 'crafter'}, bossId: boss?.id ?? null,
    items: {bark, paper}, crew: crew && {...crew, rate: Math.round(crew.rate * 10) / 10, waiting: crew.members.length > 0 && !crew.held,
      text: crew.members.length ? (crew.held ? recipe.name + ' 공수 ' + Math.floor(crew.effort) + '/' + crew.need + ' · ' + crew.members.length + '명 · 초당 ' + Math.round(crew.rate * 10) / 10
        : items[bark].name + '이(가) 없어 ' + crew.members.length + '명이 기다리는 중') : '공방 일에 아무도 없습니다 · 일꾼을 골라 "' + recipe.name + '에 넣기"'}};
}
