// 개선 나무 화면용 순수 계산(E-5). 단별 열 3개: 단 이름·단 올리기 카드·개선 카드, 그리고 다음에 살 것 한 줄.
// 엔진 규칙은 건드리지 않는다(engine/upgrades.mjs의 같은 조건을 읽는다).
import {treeOf} from './data/core-upgrades.mjs';
import {coinWords} from './engine/money.mjs';
import {hasUpgrade, upgradeBlock} from './engine/upgrades.mjs';
import {hireWage} from './engine/payroll.mjs';
import {shopArt} from './art.mjs';

const purseOf = (game, place) => game.families[game.properties[place]?.owner]?.purse ?? 0;

function raiseCard(game, place, tier, tiers) {
  const b = game.buildings[place], def = tiers[tier], purse = purseOf(game, place), need = def.cost + hireWage(game);
  const base = {kind: 'tier', tier, name: def.name, cost: need, costText: coinWords(need), star: def.star, line: '평판 별 ' + def.star + ' · 일꾼 한 자리 · 새 생산품'};
  if (b.level >= tier) return {...base, state: 'done', why: null};
  if (b.level + 1 < tier) return {...base, state: 'locked', why: tiers[tier - 1].name + '이 되어야 합니다.'};
  if ((game.renown?.star ?? 0) < def.star) return {...base, state: 'locked', why: '평판 별 ' + def.star + '이 필요합니다.'};
  if (b.works) return {...base, state: 'locked', why: '공사 중입니다.'};
  if (purse < need) return {...base, state: 'short', why: coinWords(need - purse) + ' 모자랍니다.'};
  return {...base, state: 'can', why: null};
}
function upgradeCard(game, place, id, upgrades) {
  const def = upgrades[id], purse = purseOf(game, place), b = game.buildings[place];
  const base = {kind: 'upgrade', id, name: def.name, line: def.line, icon: def.icon, prop: def.prop, tier: def.tier, cost: def.cost, costText: coinWords(def.cost)};
  if (hasUpgrade(game, place, id)) return {...base, state: 'owned', why: null};
  const why = upgradeBlock(game, place, id);
  if (why === null) return {...base, state: 'can', why: null};
  const open = b.level >= def.tier && (!def.after || hasUpgrade(game, place, def.after));
  return {...base, state: open && purse < def.cost ? 'short' : 'locked', why};
}

// 개선 나무. 코어 모드의 플레이어 공방이 아니면 null.
export function upgradeTree(game, place = 'workshop') {
  const b = game.buildings?.[place];
  const tree = b ? treeOf(b.type) : null;
  if (!tree || game.upgrades === undefined) return null;
  const {tiers, upgrades} = tree;
  const columns = Object.keys(tiers).map(Number).map(tier => ({
    tier, name: tiers[tier].name, art: shopArt(b.type, tier), current: b.level === tier, reached: b.level >= tier,
    raise: tier > 1 ? raiseCard(game, place, tier, tiers) : null,
    cards: Object.keys(upgrades).filter(id => upgrades[id].tier === tier).map(id => upgradeCard(game, place, id, upgrades))
  }));
  // 다음에 살 것: 열려 있는(단·앞 개선이 맞는) 것 중 값이 가장 싼 것 하나.
  const purse = purseOf(game, place), open = [];
  for (const c of columns) {
    for (const card of c.cards) if (card.state === 'can' || card.state === 'short') open.push(card);
    if (c.raise && (c.raise.state === 'can' || c.raise.state === 'short')) open.push(c.raise);
  }
  const pick = open.sort((a, z) => a.cost - z.cost)[0] ?? null;
  const next = pick && {kind: pick.kind, id: pick.id ?? null, tier: pick.tier ?? null, name: pick.name, state: pick.state,
    text: pick.state === 'can' ? pick.name + (pick.kind === 'tier' ? ' 증축할 수 있다' : ' 살 수 있다') : pick.name + (pick.kind === 'tier' ? ' 증축' : '') + '까지 ' + coinWords(pick.cost - purse)};
  return {place, level: b.level, max: Object.keys(tiers).length, star: game.renown?.star ?? 0, purse, purseText: coinWords(purse), columns, next};
}
// 공방 시트 큰 버튼 "개선"의 한 줄
export function upgradeButton(game, place = 'workshop') {
  const tree = upgradeTree(game, place);
  if (!tree) return null;
  const owned = tree.columns.reduce((n, c) => n + c.cards.filter(x => x.state === 'owned').length, 0), all = tree.columns.reduce((n, c) => n + c.cards.length, 0);
  return {result: tree.next ? tree.next.text : '모두 들였다', small: owned + '/' + all + ' · ' + treeOf(game.buildings[place].type).tiers[tree.level].name, enabled: true, can: tree.next?.state === 'can'};
}
