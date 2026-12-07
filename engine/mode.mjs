// 게임 모드(C-1). s.mode === 'core'이면 "핵심 5분": 한지 공방·종로 시전·경쟁 지물전·본가만 남긴다.
// 없거나 'full'이면 전체 게임이다(옛 저장 v14는 mode 칸이 없어 full로 읽는다). 숨긴 규칙의 코드는 지우지 않고 이 플래그로만 막는다.
import {activeScenario} from '../world.mjs';
import {treeOf} from '../data/core-upgrades.mjs';
import {productsOf} from './buildings.mjs';
import {recipes} from '../data/recipes.mjs';

export const modes = ['core', 'full'];
export const modeOf = s => (s?.mode === 'core' ? 'core' : 'full');
export const isCore = s => s?.mode === 'core';

// 핵심 모드에서 허용하는 행동(optionsFor가 이 밖의 선택지를 버린다). 관직·송사·혼인·건물 매입·수레·호위 등은 빠진다.
export const coreActions = ['move', 'cancel', 'produce', 'produceMax', 'haul', 'haulBark', 'fetchSupply', 'sellRun', 'sell', 'buy', 'pickUp', 'putDown', 'stock',
  'setCounter', 'setProduct', 'labor', 'commission', 'helpBuild', 'construct', 'hire', 'assignJob', 'releaseJob', 'dismiss', 'fillOrder', 'levelUp', 'buyUpgrade', 'raiseTier', 'buildShop'];

// 시나리오가 core 칸으로 핵심 모드의 범위를 적는다. 없으면 숨기는 것이 없다.
const scope = () => activeScenario?.core ?? null;
// 빈터(E-7, 시나리오 core.lots)도 core에서 보이는 장소다.
export const coreLots = () => scope()?.lots ?? {};
export const isCoreLot = id => Object.hasOwn(coreLots(), id);
export const corePlaces = () => (scope()?.places ? [...scope().places, ...Object.keys(coreLots())] : null);
export const coreMarkets = () => scope()?.markets ?? null;
export const coreItems = () => scope()?.items ?? null;
export const coreAi = () => scope()?.ai ?? null;
// 이 장소를 이 상태에서 숨기는가(핵심 모드이고 범위 밖).
export const hiddenPlace = (s, id) => isCore(s) && Boolean(corePlaces()) && !corePlaces().includes(id);
export const hiddenPlaces = s => (isCore(s) && corePlaces() ? Object.keys(activeScenario.places).filter(id => !corePlaces().includes(id)) : []);
export const hiddenMarket = (s, id) => isCore(s) && Boolean(coreMarkets()) && !coreMarkets().includes(id);
export const coreAllows = name => coreActions.includes(name);
// 이 물품을 이 상태에서 숨기는가(핵심 모드는 시나리오 core.items·NPC가 처음 낸 물건·플레이어 생산 건물의 물건만 시장에 올린다).
// 단(E-5·E-7): 플레이어 생산 건물 유형의 나무(tierItems)가 단을 매긴 물품은 그 유형 건물 중 가장 높은 단이 닿기 전에는 숨긴다.
// 생산 건물 = 플레이어 소유이고 개선 나무가 있는 건물(좌판·빈터 제외). 나무 없는 유형만 가졌으면 숨기는 단이 없다.
const playerShopTypes = s => {
  const out = new Map();
  for (const [id, b] of Object.entries(s?.buildings ?? {})) {
    if (s.properties?.[id]?.owner !== 'player' || !treeOf(b.type)) continue;
    out.set(b.type, Math.max(out.get(b.type) ?? 0, b.level));
  }
  return out;
};
const shopItems = (s, types) => {
  const out = new Set();
  for (const type of types.keys()) for (const [key, d] of productsOf(type, s)) { out.add(d.sell.item); for (const item of Object.keys(recipes[key]?.inputs ?? {})) out.add(item); }
  return out;
};
export function hiddenItem(s, item) {
  if (!isCore(s)) return false;
  const types = playerShopTypes(s);
  if (Boolean(coreItems()) && !coreItems().includes(item) && !s.npc?.seen?.includes(item) && !shopItems(s, types).has(item)) return true;
  let gated = false;
  for (const [type, level] of types) {
    const tier = treeOf(type).tierItems?.[item];
    if (tier === undefined) continue;
    if (level >= tier) return false;
    gated = true;
  }
  return gated;
}
// 개선을 사기 전에는 고를 수 없는 생산품(E-5: 능화지 박기 = 능화판).
export const lockedProduct = (s, product, place = 'workshop') => { const un = treeOf(s?.buildings?.[place]?.type)?.productUnlock; return isCore(s) && Boolean(un) && Object.hasOwn(un, product) && !(s.upgrades?.[place] ?? []).includes(un[product]); };
