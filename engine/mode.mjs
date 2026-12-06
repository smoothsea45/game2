// 게임 모드(C-1). s.mode === 'core'이면 "핵심 5분": 한지 공방·종로 시전·경쟁 지물전·본가만 남긴다.
// 없거나 'full'이면 전체 게임이다(옛 저장 v14는 mode 칸이 없어 full로 읽는다). 숨긴 규칙의 코드는 지우지 않고 이 플래그로만 막는다.
import {activeScenario} from '../world.mjs';
import {treeOf} from '../data/core-upgrades.mjs';

export const modes = ['core', 'full'];
export const modeOf = s => (s?.mode === 'core' ? 'core' : 'full');
export const isCore = s => s?.mode === 'core';

// 핵심 모드에서 허용하는 행동(optionsFor가 이 밖의 선택지를 버린다). 관직·송사·혼인·건물 매입·수레·호위 등은 빠진다.
export const coreActions = ['move', 'cancel', 'produce', 'produceMax', 'haul', 'haulBark', 'sell', 'buy', 'pickUp', 'putDown', 'stock',
  'setCounter', 'setProduct', 'labor', 'commission', 'helpBuild', 'construct', 'hire', 'assignJob', 'releaseJob', 'dismiss', 'fillOrder', 'levelUp', 'buyUpgrade', 'raiseTier'];

// 시나리오가 core 칸으로 핵심 모드의 범위를 적는다. 없으면 숨기는 것이 없다.
const scope = () => activeScenario?.core ?? null;
export const corePlaces = () => scope()?.places ?? null;
export const coreMarkets = () => scope()?.markets ?? null;
export const coreItems = () => scope()?.items ?? null;
export const coreAi = () => scope()?.ai ?? null;
// 이 장소를 이 상태에서 숨기는가(핵심 모드이고 범위 밖).
export const hiddenPlace = (s, id) => isCore(s) && Boolean(corePlaces()) && !corePlaces().includes(id);
export const hiddenPlaces = s => (isCore(s) && corePlaces() ? Object.keys(activeScenario.places).filter(id => !corePlaces().includes(id)) : []);
export const hiddenMarket = (s, id) => isCore(s) && Boolean(coreMarkets()) && !coreMarkets().includes(id);
export const coreAllows = name => coreActions.includes(name);
// 이 물품을 이 상태에서 숨기는가(핵심 모드는 한지 공방 물품만 시장에 올린다).
// 공방 단(E-5): 플레이어 공방이 이 단이 되기 전에는 그 단의 물품(장지 2단·능화지 3단)을 시장에서 숨긴다.
// E-6: 단별 물품은 플레이어 공방 유형의 나무(tierItems)가 정한다. 나무 없는 유형(좌판)은 숨기는 단이 없다.
const shopLevel = s => s?.buildings?.workshop?.level ?? 1;
const shopTree = s => treeOf(s?.buildings?.workshop?.type);
export const hiddenItem = (s, item) => isCore(s) && ((Boolean(coreItems()) && !coreItems().includes(item) && !s.npc?.seen?.includes(item))
  || (Object.hasOwn(shopTree(s)?.tierItems ?? {}, item) && shopLevel(s) < shopTree(s).tierItems[item]));
// 개선을 사기 전에는 고를 수 없는 생산품(E-5: 능화지 박기 = 능화판).
export const lockedProduct = (s, product) => { const un = shopTree(s)?.productUnlock; return isCore(s) && Boolean(un) && Object.hasOwn(un, product) && !(s.upgrades?.workshop ?? []).includes(un[product]); };
