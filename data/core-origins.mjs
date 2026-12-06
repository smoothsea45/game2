// 핵심 모드 출신(E-6, docs/CORE2.md 12·12-1절): 새 판 시작 상태 묶음 4개.
// 출신 = 파생 시나리오(hanji를 복제해 `workshop` 자리 건물 유형만 바꾼다) + 가주 출신 능력 + 시작 돈(푼).
// 화면 카드 순서 = origins 키 순서. 시나리오 id가 저장에 남아 불러올 때 출신을 가리킨다(simulation.mjs가 import 시점에 모두 registerScenario).
import {scenario as hanji} from './scenario-hanji.mjs';
import {coreMarkets} from './core-economy.mjs';

export const BONUS_POINTS = 3;     // 가주 보너스 점수(출신 화면에서 직접 나눔)
export const ABILITY_BASE = 3;     // 출신 능력 밖의 능력 기본값
export const ABILITY_MAX = 10;

// name 카드 이름 · line 한 줄 설명 · abilities 가주 출신 능력(나머지 3) · purse 시작 돈(푼, 1냥 = 100푼) · shop 시작 건물 {type, name} · goal 첫 목표 문구
export const origins = {
  artisan: {name: '장인 집안', line: '한지 공방을 물려받았다. 도제와 함께 닥을 떠 한지를 판다.',
    abilities: {craft: 6, stamina: 5}, purse: 2000, shop: {type: 'paperShop', name: '한지 공방'}, goal: '지소(2단)로 키우기'},
  tavern: {name: '술집 집안', line: '주막을 물려받았다. 누룩을 띄워 탁주를 빚어 판다.',
    abilities: {trade: 5, charm: 5}, purse: 2000, shop: {type: 'brewery', name: '주막'}, goal: '술도가(2단)로 키우기'},
  cake: {name: '떡집 집안', line: '떡집을 물려받았다. 쌀로 시루떡을 쪄 판다.',
    abilities: {craft: 5, charm: 5}, purse: 2000, shop: {type: 'riceCake', name: '떡집'}, goal: '큰 떡집(2단)으로 키우기'},
  trader: {name: '상인 집안', line: '건물은 없고 시전 맞은편 좌판과 돈 꾸러미가 있다. 싸게 사서 비싸게 판다.',
    abilities: {trade: 6, insight: 6}, purse: 8000, shop: {type: 'stall', name: '종로 좌판'}, goal: '되팔기로 돈을 모아 첫 공방 짓기'}
};
// 잠긴 출신(보이기만, 데이터만).
export const lockedOrigins = {
  yangban: {name: '양반 집안', unlock: '아무 출신으로 3단 건물 2채 또는 사족 신분'},
  nobi: {name: '노비 집안', unlock: '아무 출신으로 한 대를 넘겨 가문 잇기'}
};
export const originIds = Object.keys(origins);
export const defaultOrigin = 'artisan';

const quarterTurn = Math.PI / 2;
const patch = (scn, id, edit) => { const d = structuredClone(scn); d.id = id; edit(d); return d; };
const person = (d, id) => d.people.find(p => p.id === id);
const dropStock = (d, addr) => { d.stock = d.stock.filter(([a]) => a !== addr); };
const allCoreItems = Object.keys(coreMarkets.market).filter(item => coreMarkets.market[item]?.base !== undefined);

const builders = {
  tavern: d => {
    Object.assign(d.places.workshop, {name: '주막', type: 'brewery'});
    Object.assign(person(d, 'apprentice'), {name: '삼돌', role: '일꾼'});
    person(d, 'porter').carry = {liquor: 6, rice: 3};
    dropStock(d, 'player:workshop:shelf:bark');
    d.stock.push(['player:workshop:shelf:rice', 4], ['player:workshop:shelf:nuruk', 2]);
    d.core.items = ['rice', 'charcoal', 'nuruk', 'liquor', 'clearWine', 'soju'];
  },
  cake: d => {
    Object.assign(d.places.workshop, {name: '떡집', type: 'riceCake'});
    Object.assign(person(d, 'apprentice'), {name: '순덕', role: '일꾼'});
    person(d, 'porter').carry = {riceCake: 6, rice: 3};
    dropStock(d, 'player:workshop:shelf:bark');
    d.stock.push(['player:workshop:shelf:rice', 6]);
    d.core.items = ['rice', 'honey', 'sesame', 'riceCake', 'jeolpyeon', 'sesameOil', 'yakgwa'];
  },
  trader: d => {
    // 좌판은 옛 공방 자리가 아니라 시전 맞은편(숨은 약방 자리)에 서고, 약방이 옛 공방 자리로 간다.
    const herb = d.places.herbShop, old = d.places.workshop;
    herb.door = [...old.door]; herb.model = [...old.model];
    d.places.workshop = {name: '종로 좌판', type: 'stall', town: 'hanseong', owner: 'player', trade: 'market', door: [16, -4], model: [21.3, -4.5, 5, 3.6, -quarterTurn]};
    d.people = d.people.filter(p => p.id !== 'apprentice');
    const porter = person(d, 'porter');
    delete porter.job; delete porter.carry;   // 일에 묶이지 않는 가문 사람(kin이 있어 사기·팔기·집기·내려놓기가 된다)
    porter.kin = {born: 1578, sex: 'm', lifespan: 60, calling: 'artisan'};
    dropStock(d, 'player:workshop:shelf:bark');
    d.core.items = [...allCoreItems];
  }
};

const cache = new Map();
// 출신 id → 시나리오. 장인은 hanji 그 자체, 나머지는 한 번 복제해 만든 파생 시나리오(id hanji-<출신>).
export function originScenario(id) {
  if (!Object.hasOwn(origins, id)) throw new Error('Unknown origin: ' + id);
  if (id === defaultOrigin) return hanji;
  let scn = cache.get(id);
  if (!scn) cache.set(id, scn = patch(hanji, 'hanji-' + id, builders[id]));
  return scn;
}
