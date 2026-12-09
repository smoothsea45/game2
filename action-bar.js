// 인물 행동 바(3.6-4). 인물을 고르면 화면 아래에 이름 띠 + 원형 아이콘 버튼 한 줄이 뜬다.
// 버튼 = options()를 아이콘으로. 설명은 길게 누르기(data-tip), 이름은 aria-label.
// 노드를 만들어 두고 바뀐 값만 쓴다(HUD가 0.2초마다 다시 그려도 길게 누르는 버튼이 사라지지 않는다).
import {icon, itemIcon, itemGlyph, buildingIcon} from './icons.js';
import {places} from './simulation.mjs';
import {items as itemData} from './data/items.mjs';
import {createVitals, setVitals} from './vitals.js';
import {el, setText, setData, setAttr, setButton, sync} from './building-panel.js';

export const actionIcon = {
  produce: 'make', produceMax: 'make', haul: 'load', haulBark: 'load', fetchSupply: 'buy', sellRun: 'sell', tradeRun: 'load', buyCart: 'load',
  sell: 'sell', buy: 'buy', stallSell: 'sell', stallBuy: 'buy', pickUp: 'load', putDown: 'unload', marketErrand: 'buy', labor: 'hand', contract: 'book', cancel: 'close', move: 'move',
  startOpportunity: 'book', claimPlot: 'flag', meetClient: 'hand', buyBuilding: 'lot',
  hire: 'hire', assignJob: 'hire', releaseJob: 'close', dismiss: 'fire', court: 'propose', letter: 'scroll', gift: 'gift', feast: 'stall', breakOff: 'close', present: 'bojagi', slander: 'thorn', promise: 'pinky', deliver: 'jige', fillOrder: 'scrollSeal', wedding: 'wedding',
  raiseAbility: 'plus', educate: 'teach', commission: 'expand', setProduct: 'make', setCounter: 'sell', stock: 'load', helpBuild: 'expand', construct: 'expand', designateHeir: 'family', seekChild: 'family', seatIn: 'plus', seatOut: 'close', napsok: 'napsok',
  apply: 'seal', resign: 'resign', ban: 'ban', fixPrice: 'notice', toll: 'notice', denounce: 'scroll',   // 5단계·7-2
  beat: 'fist', rob: 'snatch', wreck: 'jar', hireGuard: 'shield', inquire: 'ear', inspect: 'lens', sue: 'drum', ransom: 'ransom',   // 6단계
  lendGuards: 'shield',   // 7-1
  sellBuilding: 'lot',   // 7-3
  buyUpgrade: 'expand', raiseTier: 'expand', buildShop: 'hanok',   // E-5(개선 시트가 고른다, 행동 바에서는 뺀다)
  levelUp: 'plus'   // E-3(core 레벨업 카드가 고른다, 행동 바에서는 뺀다)
};
// 버튼 아래 짧은 이름(3.7-1, 4자 이하). 새 행동은 tests/action-bar.test.mjs가 빠짐을 잡는다.
export const actionShort = {
  move: '이동', cancel: '중단', produce: '뜨기', produceMax: '최대', haul: '운송', haulBark: '닥운송', fetchSupply: '사오기', sellRun: '팔러가기', marketErrand: '심부름', sell: '팔기', buy: '사기', stallSell: '매대', stallBuy: '인수', pickUp: '집기', putDown: '내려놓기',
  labor: '품일', contract: '관납', buyBuilding: '매입', commission: '건축', helpBuild: '거들기', construct: '공사', hire: '고용', assignJob: '배치', releaseJob: '물러남',
  dismiss: '해고', court: '덕담', letter: '시문', gift: '예물', feast: '대접', breakOff: '파혼', present: '선물', slander: '헐뜯기', promise: '약속', deliver: '납품', fillOrder: '주문', wedding: '혼례', seekChild: '아이', raiseAbility: '올리기', levelUp: '단계', buyUpgrade: '개선', raiseTier: '증축', buildShop: '짓기', setProduct: '생산품', setCounter: '판매칸', stock: '채우기', educate: '교육', designateHeir: '후계', buyCart: '수레', tradeRun: '장사', seatIn: '넣기', seatOut: '빼기', napsok: '납속', apply: '지원', resign: '사직', ban: '금난전', fixPrice: '고시', toll: '장세', denounce: '투서', beat: '구타', rob: '강탈', wreck: '훼방', hireGuard: '호위', inquire: '탐문', inspect: '검험', sue: '고소', ransom: '속전', lendGuards: '대여', sellBuilding: '매각',
  startOpportunity: '일정', claimPlot: '빈터', meetClient: '면담'
};
const badgeOf = {produceMax: '∞'};
export const actionKey = c => c.id + (c.target === undefined ? '' : JSON.stringify(c.target));
export const MORE = '@more';
// 4.6-1: 사기·팔기·집기·내려놓기는 시장 시트·건물 시트에서만 한다. 행동 바에는 시장 시트를 여는 `장보기` 한 칸만 둔다.
export const SHOP = '@shop';
export const sheetOnly = new Set(['buy', 'sell', 'pickUp', 'putDown', 'raiseAbility', 'levelUp', 'buyUpgrade', 'raiseTier', 'buildShop', 'setProduct', 'setCounter', 'stock', 'buyCart', 'sellBuilding', 'seatIn', 'seatOut']);   // raiseAbility·seatIn·seatOut: 가족 패널 버튼, setProduct·setCounter·stock·buyCart·sellBuilding: 건물 시트 줄
export const withoutTrade = choices => choices.filter(c => !sheetOnly.has(c.id));
export const shopItem = {key: SHOP, glyph: 'sell', short: '장보기', label: '장보기', detail: '시장 시트를 열어 사고 팝니다.', enabled: true, badge: '', tip: '장보기 · 시장 시트를 열어 사고 팝니다.', run: 'shop'};
export const slotsFor = portrait => (portrait ? 5 : 6);
// 활성 먼저(엔진 순서 유지), 비활성 뒤.
export const orderOptions = choices => [...choices.filter(c => c.enabled), ...choices.filter(c => !c.enabled)];
// 칸이 모자라면 마지막 칸을 "더 보기"로 두고 나머지를 팝오버로 보낸다.
export function splitSlots(items, slots) {
  if (items.length <= slots) return {shown: items, more: []};
  return {shown: items.slice(0, slots - 1), more: items.slice(slots - 1)};
}
// 4단계 사교(선물·헐뜯기): 대상마다 버튼이 늘지 않게 한 칸으로 접는다.
// 선물 = 시장 시트 이웃 줄에서 대상을 고르고, 헐뜯기 = 다음 단계에서 가문 아이콘을 고른다. 약속·납품은 부탁 하나라 그대로 둔다.
export function collapseSocial(choices) {
  const out = [], seen = new Set();
  for (const c of choices) {
    if (!['present', 'slander', 'denounce'].includes(c.id)) { out.push(c); continue; }
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    const group = choices.filter(x => x.id === c.id), live = group.find(x => x.enabled);
    const gift = c.id === 'present', letter = c.id === 'denounce';
    out.push({social: gift ? 'pickGift' : letter ? 'pickDenounce' : 'pickSlander', id: c.id, enabled: Boolean(live), count: group.length,
      label: gift ? '선물하기' : letter ? '투서' : '헐뜯기',
      detail: live ? (gift ? '시장 시트에서 선물할 이웃을 고릅니다.' : letter ? '다음에 투서할 가문을 고릅니다.' : '다음에 헐뜯을 가문을 고릅니다.') : group[0].detail});
  }
  return out;
}
// 헐뜯기 둘째 단계: 가문 아이콘 한 줄 + 뒤로.
export const slanderItems = (choices, id = 'slander') => choices.filter(c => c.id === id).map(c => {
  const name = c.label.replace(/ (헐뜯기|투서)$/, '');
  return {key: actionKey(c), glyph: 'family', short: [...name].slice(0, 4).join(''), label: c.label, detail: c.detail, enabled: c.enabled, badge: '', tip: c.label + ' · ' + c.detail, run: {id: c.id, target: c.target}};
});
// 5-4 관직 권한 묶기: 금난전(물품마다)·고시(시장×물품마다) 선택지가 바를 채우지 않게, 각각 한 칸으로 접는다.
// 금난전 = 둘째 단계 물품 아이콘 줄 + 뒤로, 고시 = 둘째 단계 시장 둘 → 셋째 단계 물품 + 뒤로.
const POWERS = {ban: {social: 'pickBan', glyph: 'ban', short: '금난전', label: '금난전', detail: '다음에 금할 물품을 고릅니다.'},
  toll: {social: 'pickToll', glyph: 'notice', short: '장세', label: '장세 감면', detail: '다음에 감면할 물품을 고릅니다.'},
  fixPrice: {social: 'pickFix', glyph: 'notice', short: '고시', label: '물가 고시', detail: '다음에 고시할 시장과 물품을 고릅니다.'}};
export function collapsePowers(choices) {
  const out = [], seen = new Set();
  for (const c of choices) {
    const def = POWERS[c.id];
    if (!def) { out.push(c); continue; }
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    const group = choices.filter(x => x.id === c.id), live = group.find(x => x.enabled);
    out.push({...def, id: c.id, enabled: Boolean(live), count: group.length, detail: live ? def.detail : group[0].detail});
  }
  return out;
}
// E-3 core 일꾼 고용: 후보마다 선택지가 생기므로 한 칸 "고용"으로 접고 누르면 후보 시트를 연다(ctx.openHire).
export function collapseHire(choices) {
  const group = choices.filter(c => c.id === 'hire' && c.target?.candidate !== undefined);
  if (!group.length) return choices;
  const live = group.find(c => c.enabled), out = [];
  let placed = false;
  for (const c of choices) {
    if (!group.includes(c)) { out.push(c); continue; }
    if (placed) continue;
    placed = true;
    out.push({social: 'openHire', id: 'hire', glyph: 'hire', short: '고용', label: '일꾼 고용', count: group.length, enabled: Boolean(live),
      detail: live ? '오늘 나온 후보 ' + group.length + '명을 보고 고릅니다.' : group[0].detail});
  }
  return out;
}
const powerItem = (c, glyph, short) => ({key: actionKey(c), glyph, short, label: c.label, detail: c.detail, enabled: c.enabled, badge: '', tip: c.label + ' · ' + c.detail, run: {id: c.id, target: c.target}});
export const banItems = (choices, id = 'ban') => choices.filter(c => c.id === id).map(c => powerItem(c, itemIcon(c.target.item), itemData[c.target.item].name));
// 고시 둘째 단계: 시장 칸(처음 나온 순서). 하나라도 켜져 있으면 켜짐.
export function fixMarkets(choices) {
  const map = new Map();
  for (const c of choices.filter(x => x.id === 'fixPrice')) {
    const m = c.target.market, row = map.get(m) ?? map.set(m, {market: m, enabled: false, detail: c.detail}).get(m);
    row.enabled ||= c.enabled;
  }
  return [...map.values()];
}
export const fixMarketItems = choices => fixMarkets(choices).map(g => ({key: '@f:' + g.market, glyph: buildingIcon(places[g.market].initialType), short: [...places[g.market].name.replace(/ /g, '')].slice(0, 4).join(''),
  label: places[g.market].name, detail: g.enabled ? places[g.market].name + ' 물가를 고시할 물품을 고릅니다.' : g.detail, enabled: g.enabled, badge: '',
  tip: places[g.market].name + ' · ' + (g.enabled ? '물품을 고릅니다.' : g.detail), run: 'fix:' + g.market}));
export const fixItems = (choices, market) => choices.filter(c => c.id === 'fixPrice' && c.target.market === market).map(c => powerItem(c, itemIcon(c.target.item), itemData[c.target.item].name));
// 6-4 공작·송사 묶기: 구타·강탈은 대상마다, 탐문·검험·속전은 사건마다 선택지가 생기므로 한 칸으로 접고 둘째 단계에서 고른다.
// 고소는 사건×피고 선택지가 많아 한 칸 "고소"로 접고 누르면 송사 패널을 연다(ctx.openCourt). 구타·강탈·고소는 하나여도 접고, 나머지는 둘 이상일 때 접는다.
export const CRIME = {
  beat: {social: 'pickBeat', step: 'beat', glyph: 'fist', short: '구타', label: '구타', detail: '다음에 칠 사람을 고릅니다.', min: 1},
  rob: {social: 'pickRob', step: 'rob', glyph: 'snatch', short: '강탈', label: '강탈', detail: '다음에 빼앗을 사람을 고릅니다.', min: 1},
  inquire: {social: 'pickInquire', step: 'inquire', glyph: 'ear', short: '탐문', label: '탐문', detail: '다음에 탐문할 사건을 고릅니다.', min: 2},
  inspect: {social: 'pickInspect', step: 'inspect', glyph: 'lens', short: '검험', label: '검험', detail: '다음에 검험할 사건을 고릅니다.', min: 2},
  ransom: {social: 'pickRansom', step: 'ransom', glyph: 'ransom', short: '속전', label: '속전', detail: '다음에 속전을 낼 사건을 고릅니다.', min: 2},
  sue: {social: 'openCourt', step: null, glyph: 'drum', short: '고소', label: '고소', detail: '송사 패널을 열어 사건과 피고를 고릅니다.', min: 1}
};
export const crimeSteps = new Set(Object.values(CRIME).map(d => d.step).filter(Boolean));
export function collapseCrimes(choices) {
  const out = [], seen = new Set();
  for (const c of choices) {
    const def = CRIME[c.id];
    if (!def) { out.push(c); continue; }
    const group = choices.filter(x => x.id === c.id);
    if (group.length < def.min) { out.push(c); continue; }
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    const live = group.find(x => x.enabled);
    out.push({social: def.social, id: c.id, glyph: def.glyph, short: def.short, label: def.label, enabled: Boolean(live), count: group.length, detail: live ? def.detail : group[0].detail});
  }
  return out;
}
const first4 = text => [...text.replace(/ /g, '')].slice(0, 4).join('');
// 둘째 단계 칸: 구타·강탈 = 근처 사람(이름), 탐문·검험 = 죄목+날짜, 속전 = 등급.
export function crimeItems(choices, id) {
  return choices.filter(c => c.id === id).map(c => {
    let short, glyph = CRIME[id].glyph;
    if (id === 'beat' || id === 'rob') { short = first4(c.label.replace(/ (구타|강탈)$/, '')); glyph = 'family'; }
    else if (id === 'ransom') short = first4(c.label.replace(/^속전 · /, ''));
    else { const m = c.label.match(/· (\S+) (\d+)일째$/); short = m ? first4(m[1] + m[2] + '일') : first4(c.label); }
    return powerItem(c, glyph, short);
  });
}
// 4.6-8 혼담 묶기: 혼담 선택지 대상이 둘 이상이면 한 칸 "혼담"으로 접고, 둘째 단계에서 대상을, 셋째 단계에서 방법을 고른다.
const COURT_IDS = new Set(['court', 'letter', 'gift', 'feast', 'wedding', 'breakOff']);
export const courtKey = c => (c.target?.resident !== undefined ? 'r:' + c.target.resident : 'p:' + c.target?.person);
// 대상별 묶음(처음 나온 순서). enabled = 그 대상 선택지 중 하나라도 켜짐.
export function courtTargets(choices) {
  const map = new Map();
  for (const c of choices) {
    if (!COURT_IDS.has(c.id) || !c.target) continue;
    const key = courtKey(c);
    if (!map.has(key)) map.set(key, {key, name: c.label.split(' ')[0], choices: []});
    map.get(key).choices.push(c);
  }
  return [...map.values()].map(g => ({...g, enabled: g.choices.some(c => c.enabled)}));
}
export const courtWaysFor = (choices, key) => choices.filter(c => COURT_IDS.has(c.id) && c.target && courtKey(c) === key);
export function collapseCourt(choices) {
  const targets = courtTargets(choices);
  if (targets.length < 2) return choices;
  const live = targets.find(g => g.enabled), out = [];
  let placed = false;
  for (const c of choices) {
    if (!COURT_IDS.has(c.id) || !c.target) { out.push(c); continue; }
    if (placed) continue;
    placed = true;
    out.push({social: 'pickCourt', id: 'court', glyph: 'propose', short: '혼담', enabled: Boolean(live), count: targets.length, label: '혼담',
      detail: live ? '혼담을 나눌 상대를 고릅니다.' : targets[0].choices[0].detail});
  }
  return out;
}
export const courtTargetItems = choices => courtTargets(choices).map(g => ({key: '@c:' + g.key, glyph: 'family', short: [...g.name].slice(0, 4).join(''), label: g.name,
  detail: g.enabled ? g.name + '과 나눌 혼담을 고릅니다.' : g.choices[0].detail, enabled: g.enabled, badge: '', tip: g.name + ' · ' + (g.enabled ? '혼담 방법을 고릅니다.' : g.choices[0].detail), run: 'court:' + g.key}));
export const optionItem = c => c.social ? ({
  key: '@' + c.social, glyph: c.glyph ?? actionIcon[c.id], short: c.short ?? actionShort[c.id], label: c.label, detail: c.detail, enabled: c.enabled, badge: '', tip: c.label + ' · ' + c.detail, run: c.social
}) : ({
  key: actionKey(c), glyph: actionIcon[c.id] || 'flag', short: actionShort[c.id] ?? c.label.slice(0, 4), label: c.label, detail: c.detail, enabled: c.enabled, badge: badgeOf[c.id] ?? '',
  tip: c.label + ' · ' + c.detail, run: {id: c.id, target: c.target}
});

function iconBtn(glyph, cls) {
  const b = el('button', cls); b.type = 'button'; b.append(icon(glyph)); return b;
}

// ctx: {issue(id,target), notify(text,error), moveHere(), look(), unpend(), follow(), close(), pickGift()}
export function createActionBar(root, ctx) {
  root.replaceChildren();
  const strip = el('div', 'ab-strip'), portrait = el('img', 'ab-portrait'), name = el('b', 'ab-name'), status = el('span', 'ab-status');
  portrait.alt = ''; portrait.draggable = false;
  portrait.addEventListener('click', () => ctx.info?.());   // core: 인물 카드
  const follow = iconBtn('target', 'ab-small'), close = iconBtn('close', 'ab-small');
  follow.dataset.act = 'follow'; close.dataset.act = 'close';
  setAttr(follow, 'aria-label', '따라가기');
  setAttr(close, 'aria-label', '인물 행동 닫기'); setData(close, 'tip', '닫기 (Esc)');
  const meter = el('div', 'ab-meter'); meter.append(el('i')); meter.hidden = true;
  const vitals = createVitals();
  const pack = el('span', 'ab-pack');   // 이 인물이 지닌 짐(인물별 인벤토리)
  strip.append(portrait, name, status, pack, vitals, follow, close, meter);
  const row = el('div', 'ab-row'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', '행동');
  const more = el('div', 'ab-more'); more.setAttribute('role', 'group'); more.setAttribute('aria-label', '더 보기'); more.hidden = true;
  root.append(strip, row, more);
  const bar = {root, items: new Map(), moreOpen: false, portraitSrc: '', hints: new Set(), step: null, last: null, lastName: null};

  const make = key => {
    const item = bar.items.get(key);
    const b = el('button', 'ab-btn'); b.type = 'button'; b.dataset.key = key;
    b.append(icon(key === MORE ? 'menu' : item.glyph));
    b.append(el('span', 'ab-cap'));
    if (item.badge) b.append(el('span', 'ab-badge', item.badge));
    return b;
  };
  const fill = (node, item) => {
    setData(node, 'primary', String(Boolean(item.primary)));
    setData(node, 'hint', String(Boolean(item.enabled && bar.hints.has(item.key === '@here' || item.key === SHOP ? item.key : item.run?.id))));
    setText(node.querySelector('.ab-cap'), item.short);
    setButton(node, {tip: item.tip, label: item.label, enabled: item.enabled, ...(item.key === MORE ? {pressed: bar.moreOpen} : {})});
  };

  root.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target || !root.contains(target)) return;
    if (target.dataset.act === 'close') { ctx.close(); return; }
    if (target.dataset.act === 'follow') { ctx.follow(); return; }
    const item = bar.items.get(target.dataset.key);
    if (!item) return;
    if (item.key === MORE) { bar.moreOpen = !bar.moreOpen; more.hidden = !bar.moreOpen; setAttr(target, 'aria-pressed', String(bar.moreOpen)); return; }
    if (target.getAttribute('aria-disabled') === 'true') { ctx.notify(item.detail, true); return; }
    bar.moreOpen = false; more.hidden = true;
    const step = {pickSlander: 'slander', pickDenounce: 'denounce', pickToll: 'toll', pickCourt: 'court', pickBan: 'ban', pickFix: 'fix', pickBeat: 'beat', pickRob: 'rob', pickInquire: 'inquire', pickInspect: 'inspect', pickRansom: 'ransom', back: null, backCourt: 'court', backFix: 'fix'}[item.run];
    const sub = typeof item.run === 'string' ? (item.run.startsWith('court:') ? 'court' : item.run.startsWith('fix:') ? 'fix' : null) : null;
    if (step !== undefined || sub) {
      bar.step = step !== undefined ? step : {[sub]: item.run.slice(sub.length + 1)};
      bar.render(bar.last);
      return;
    }
    bar.step = null;
    if (item.run === 'here') ctx.moveHere();
    else if (item.run === 'look') ctx.look();
    else if (item.run === 'shop') ctx.shop();
    else if (item.run === 'unpend') ctx.unpend();
    else if (item.run === 'openCourt') { ctx.openCourt?.(); }
    else if (item.run === 'openHire') { ctx.openHire?.(); }
    else if (item.run === 'pickGift') { bar.moreOpen = false; more.hidden = true; ctx.pickGift(); }
    else ctx.issue(item.run.id, item.run.target);
  });

  // state: {body?: {health}, name, role, portrait, status, statusTip, progress|null, following, options, pending|null, note, slots}
  bar.render = state => {
    bar.last = state;
    bar.hints = new Set(state.hints ?? []);
    if (bar.lastName !== state.name) { bar.step = null; bar.lastName = state.name; }
    if (bar.portraitSrc !== state.portrait) { portrait.src = state.portrait; portrait.classList.add('face-art'); portrait.classList.toggle('px', state.portrait.includes('/art/portraits/')); bar.portraitSrc = state.portrait; }
    setText(name, state.name); setData(name, 'tip', state.name + ' · ' + state.role);
    setText(status, state.note ?? state.status); setData(status, 'tip', state.note ?? state.statusTip ?? state.status);
    const packKey = JSON.stringify(state.pack ?? []);
    if (bar.packKey !== packKey) {
      bar.packKey = packKey;
      const list = state.pack ?? [];
      pack.replaceChildren(...(list.length ? list.flatMap(i => [i.item ? itemGlyph(i.item) : icon(i.glyph), el('i', null, String(i.qty))]) : [el('i', 'ab-pack-empty', '빈손')]));
      setData(pack, 'tip', '짐 · ' + (list.length ? list.map(i => i.name + ' ' + i.qty + i.unit).join(', ') : '지닌 물건 없음'));
      setAttr(pack, 'aria-label', pack.dataset.tip);
    }
    vitals.hidden = !state.body;
    if (state.body) setVitals(vitals, state.body.health);
    setButton(follow, {tip: state.following ? '따라가기 끄기' : '따라가기 · 화면이 이 인물을 따라갑니다', label: '따라가기', pressed: state.following});
    meter.hidden = state.progress == null;
    if (state.progress != null) { const w = Math.round(100 * state.progress) + '%'; if (meter.firstChild.style.width !== w) meter.firstChild.style.width = w; }
    const items = [];
    if (state.pending) {
      const p = state.pending;
      items.push({key: '@here', glyph: 'move', short: '여기로', label: '여기로 이동: ' + p.name, detail: p.canMove ? p.name + ' 안으로 보냅니다.' : '맡은 일을 마치면 이동할 수 있습니다.',
        enabled: p.canMove, primary: true, badge: '', run: 'here'});
      items.push({key: '@look', glyph: 'sheet', short: '건물보기', label: '건물 보기: ' + p.name, detail: p.name + ' 시트를 엽니다.', enabled: true, badge: '', run: 'look'});
      items.push({key: '@back', glyph: 'close', short: '취소', label: '취소', detail: '행동 줄로 돌아갑니다.', enabled: true, badge: '', run: 'unpend'});
      for (const i of items) i.tip = i.label + ' · ' + i.detail;
    }
    const sorted = state.note ? [] : state.options;
    const backItem = (run, label) => ({key: '@back', glyph: 'close', short: '뒤로', label, detail: '다른 행동으로 돌아갑니다.', enabled: true, badge: '', tip: '뒤로 · 다른 행동으로 돌아갑니다.', run});
    const courtKeys = courtTargets(sorted).map(g => g.key);
    if (bar.step === 'slander' && !sorted.some(c => c.id === 'slander')) bar.step = null;
    if ((bar.step === 'court' || bar.step?.court !== undefined) && courtKeys.length < 2) bar.step = null;   // 접히지 않으면 단계도 없다
    if (bar.step?.court !== undefined && !courtKeys.includes(bar.step.court)) bar.step = 'court';
    if (bar.step === 'ban' && !sorted.some(c => c.id === 'ban')) bar.step = null;
    if (['denounce', 'toll'].includes(bar.step) && !sorted.some(c => c.id === bar.step)) bar.step = null;
    if (crimeSteps.has(bar.step) && sorted.filter(c => c.id === bar.step).length < CRIME[bar.step].min) bar.step = null;
    if ((bar.step === 'fix' || bar.step?.fix !== undefined) && !sorted.some(c => c.id === 'fixPrice')) bar.step = null;
    if (bar.step?.fix !== undefined && !fixMarkets(sorted).some(g => g.market === bar.step.fix)) bar.step = 'fix';
    if (state.pending) bar.step = null;   // 건물을 눌렀을 때는 "여기로 이동 / 건물 보기 / 취소"만 보인다
    else if (bar.step === 'slander') {
      items.length = 0;
      items.push(...slanderItems(sorted), backItem('back', '헐뜯기 그만두기'));
    } else if (bar.step === 'denounce') {
      items.length = 0;
      items.push(...slanderItems(sorted, 'denounce'), backItem('back', '투서 그만두기'));
    } else if (bar.step === 'toll') {
      items.length = 0;
      items.push(...banItems(sorted, 'toll'), backItem('back', '장세 감면 그만두기'));
    } else if (bar.step === 'court') {
      items.length = 0;
      items.push(...courtTargetItems(sorted), backItem('back', '혼담 그만두기'));
    } else if (crimeSteps.has(bar.step)) {
      items.length = 0;
      items.push(...crimeItems(sorted, bar.step), backItem('back', CRIME[bar.step].label + ' 그만두기'));
    } else if (bar.step === 'ban') {
      items.length = 0;
      items.push(...banItems(sorted), backItem('back', '금난전 그만두기'));
    } else if (bar.step === 'fix') {
      items.length = 0;
      items.push(...fixMarketItems(sorted), backItem('back', '고시 그만두기'));
    } else if (bar.step?.fix !== undefined) {
      items.length = 0;
      items.push(...fixItems(sorted, bar.step.fix), backItem('backFix', '고시 시장 고르기로 돌아가기'));
    } else if (bar.step?.court !== undefined) {
      items.length = 0;
      items.push(...courtWaysFor(sorted, bar.step.court).map(optionItem), backItem('backCourt', '혼담 상대 고르기로 돌아가기'));
    } else {
      items.push(...orderOptions(collapsePowers(collapseCourt(collapseSocial(collapseCrimes(collapseHire(withoutTrade(sorted))))))).map(optionItem));
      if (state.shop) items.unshift(shopItem);
    }
    const {shown, more: rest} = splitSlots(items, state.slots);
    if (rest.length) shown.push({key: MORE, glyph: 'menu', short: '더', label: '더 보기', detail: '행동 ' + rest.length + '개', enabled: true, badge: '', tip: '더 보기 · 행동 ' + rest.length + '개'});
    bar.items = new Map([...shown, ...rest].map(i => [i.key, i]));
    if (!rest.length) { bar.moreOpen = false; more.hidden = true; }
    for (const [list, group] of [[row, shown], [more, rest]]) {
      sync(list, group.map(i => i.key), make).forEach((node, i) => fill(node, group[i]));
    }
    row.hidden = shown.length === 0;
  };
  return bar;
}
