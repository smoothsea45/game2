// 건축 시트(E-7)용 순수 계산: 빈터 하나에 업종 탭(지물·양조·떡) → 3단 카드(1단만 지을 수 있고 2·3단은 회색: 값·평판 별).
// 엔진 규칙은 건드리지 않는다(engine/build.mjs의 buildBlock·buildCost를 읽는다).
import {places, buildBlock, buildCost, buildTypes, typeName, openLots} from './simulation.mjs';
import {treeOf} from './data/core-upgrades.mjs';
import {productsOf} from './engine/buildings.mjs';
import {shopsOf} from './engine/upgrades.mjs';
import {items} from './data/items.mjs';
import {coinWords} from './engine/money.mjs';
import {buildingIcon} from './icons.js';
import {shopArt} from './art.mjs';

const TRADE = {paperShop: '지물', brewery: '양조', riceCake: '떡'};
// 그 단에서 새로 만들 수 있는 물건 이름들(개선으로 여는 생산품은 뺀다).
const madeAt = (game, type, tier) => {
  const un = treeOf(type)?.productUnlock ?? {};
  return productsOf(type, game).filter(([key, d]) => d.level === tier && !Object.hasOwn(un, key)).map(([, d]) => items[d.sell.item].name);
};

// place가 지을 수 있는 빈터가 아니면 null. type: 고른 탭(없으면 첫 업종).
export function buildSheet(game, place, type = buildTypes[0]) {
  if (!openLots(game).includes(place)) return null;
  if (!buildTypes.includes(type)) type = buildTypes[0];
  const purse = game.families.player?.purse ?? 0, cost = buildCost(game, place, type), why = buildBlock(game, place, type);
  const {tiers} = treeOf(type);
  const cards = Object.keys(tiers).map(Number).map(tier => {
    const t = tiers[tier], made = madeAt(game, type, tier);
    if (tier === 1) {
      return {tier, name: t.name, icon: buildingIcon(type), art: shopArt(type, tier), made, cost: cost.total, costText: coinWords(cost.total),
        line: '땅 ' + coinWords(cost.lot) + ' · 공사 ' + coinWords(cost.build) + ' · 장인·짐꾼 일급 ' + coinWords(cost.wages),
        state: why === null ? 'can' : purse < cost.total ? 'short' : 'locked', why};
    }
    return {tier, name: t.name, icon: buildingIcon(type), art: shopArt(type, tier), made, cost: t.cost, costText: coinWords(t.cost),
      line: '지은 뒤 평판 별 ' + t.star + '에 증축', state: 'grey', why: tiers[tier - 1].name + '을 지은 뒤 증축으로 엽니다.'};
  });
  // 같은 업종 건물이 이미 있으면(E-8 균형): 같은 물건이 시전에 더 풀려 값이 내려간다는 안내. 다른 업종을 권한다.
  const same = shopsOf(game, 'player').some(id => game.buildings[id].type === type) ? '이미 같은 업종이 있습니다. 같은 물건을 더 풀면 시전 값이 내려가니 다른 업종이 더 벌 수 있습니다.' : null;
  return {place, lotArt: shopArt('lot'), name: places[place].name, type, purseText: coinWords(purse), lotText: coinWords(cost.lot), same,
    tabs: buildTypes.map(k => ({type: k, name: TRADE[k] ?? typeName(k), shop: typeName(k), icon: buildingIcon(k), current: k === type})),
    cards, can: why === null, why};
}
