// 건물 매각(7-3). 운영 건물을 팔면 시장 값의 절반을 받고, 터는 주인 없이 시장 값으로 다시 매물이 된다.
//   시장 값 = max(건물 투자액, 시나리오 매물 값, 유형 신축비)
//   정리: 직무 인물(밀린 품삯은 해고와 같게 치르고 내보냄, 가족은 직무만 풀림, 빌려 온 호위는 돌려보냄), 위임 운영비는 지갑으로,
//   그 건물 소속 노선은 운영비를 돌려받고 지워지며(건물 끝 노선은 물품만 비움), 선반·작업용·판매 칸·인수대 물품은 본가 선반으로(총량 보존).
import {places} from '../world.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {address} from './ledger.mjs';
import {newCounter, newMandate, operationOf} from './buildings.mjs';
import {carried, carryAddress, josa, note, runUndo} from './steps.mjs';
import {isHired, recallGuard} from './payroll.mjs';
import {forgetHolder} from './relations.mjs';

const ownerOf = (s, id) => s.properties[id]?.owner ?? null;
export const saleValue = (s, id) => Math.max(s.buildings[id].invested, places[id].forSale ?? 0, buildingTypes[s.buildings[id].type].build?.cost ?? 0);
export const salePrice = (s, id) => Math.floor(saleValue(s, id) / 2);

// 팔 수 없는 이유(없으면 null). 값싼 검사만(행동 선택지가 매번 부른다).
export function saleBar(s, family, id) {
  if (typeof id !== 'string' || !Object.hasOwn(s.buildings, id) || ownerOf(s, id) !== family) return '우리 가문 건물이 아닙니다.';
  if (s.buildings[id].works) return '공사 중인 건물은 팔 수 없습니다.';
  if (!operationOf(s, id)) return '운영하는 건물만 팔 수 있습니다.';
  return null;
}
// 이 건물에서 일하는 사람: 건물 직무 + 이 건물 소속 노선의 수레꾼. 빌려 온 호위는 따로 돌려보낸다.
const staffOf = (s, family, id) => s.people.filter(p => p.family === family && ((p.job?.place === id && !p.job.lent) || (p.job?.route && s.routes[p.job.route]?.base === id)));
const owedOf = (s, family, id) => staffOf(s, family, id).reduce((sum, p) => sum + (isHired(p) && !p.job.house ? p.owed : 0), 0);

// 하던 계획을 취소하고 든 짐을 이 건물 선반에 내린다(아래에서 한꺼번에 본가로 옮긴다).
function freeUp(s, p, family, id) {
  for (const plan of p.plans) runUndo(s, p, plan);
  p.plans = [];
  for (const [item, qty] of Object.entries(carried(s, p))) s.ledger.move(carryAddress(p, item), address(family, id, 'shelf', item), qty);
  Object.assign(p, {path: [], target: null, status: '명령 대기'});
}
// 직무를 푼다. 고용 인물은 밀린 품삯을 치르고 내보내며(호위패 직원은 호위패로 돌아감), 가족은 직무만 푼다.
function release(s, p, family, id) {
  freeUp(s, p, family, id);
  if (p.job?.house !== undefined && p.job.place !== p.job.house) { p.job = {place: p.job.house, as: 'guard', house: p.job.house}; return; }
  if (isHired(p)) {
    s.families[family].purse -= p.owed;
    s.people.splice(s.people.indexOf(p), 1);
    forgetHolder(s, p.id);
    return;
  }
  delete p.job;
  p.role = '가족';
}

// 건물 id를 가문 family가 판다. 부르기 전에 saleBar가 null이어야 한다. {ok, message}.
export function sellBuilding(s, family, id) {
  const bar = saleBar(s, family, id);
  if (bar) return {ok: false, message: bar};
  const fam = s.families[family], price = salePrice(s, id), value = saleValue(s, id), m = s.mandates[id];
  const routes = Object.entries(s.routes).filter(([, r]) => r.family === family);
  const refund = m.budget + routes.reduce((sum, [, r]) => sum + (r.base === id ? r.budget : 0), 0);
  const owed = owedOf(s, family, id);
  if (fam.purse + refund + price < owed) return {ok: false, message: '밀린 품삯을 치를 곡식이 모자랍니다.'};
  fam.purse += m.budget + price;
  // 빌려 온 호위는 호위패로
  for (const p of s.people) if (p.job?.place === id && p.job.lent) recallGuard(s, p);
  // 노선: 이 건물 소속은 지우고, 이 건물을 끝으로 쓰는 노선은 물품만 비운다.
  for (const [rid, r] of routes) {
    const driver = r.driver ? s.people.find(p => p.id === r.driver) : null;
    if (r.base === id) {
      if (driver) release(s, driver, family, id);
      fam.purse += r.budget;
      delete s.routes[rid];
    } else if (r.from === id || r.to === id) {
      if (driver) freeUp(s, driver, family, id);
      Object.assign(r, {from: null, to: null, item: null, qty: 0, back: null, enabled: false});
    }
  }
  for (const p of staffOf(s, family, id)) release(s, p, family, id);
  // 계획에서 이 건물을 걷고 있던 가족도 멈춘다.
  for (const p of s.people) if (p.family === family && (p.at === id || p.target === id) && p.plans.length) freeUp(s, p, family, id);
  // 물품: 이 건물 칸(선반·작업용·판매 칸)과 이 건물 몫 인수대 → 본가 선반
  for (const e of s.ledger.entries({owner: family})) {
    if (e.place !== id && !(e.role === 'pickup' && e.tag === id)) continue;
    s.ledger.move(e.key, address(family, fam.home, 'shelf', e.item), e.quantity);
  }
  s.mandates[id] = newMandate();
  Object.assign(s.buildings[id], {invested: 0, counter: newCounter()});
  s.properties[id] = {owner: null, acquiredAt: null, rentDays: 0, asking: value, seller: family};
  const name = places[id].name;
  note(s, fam.name + josa(fam.name, '이/가') + ' ' + name + josa(name, '을/를') + ' 곡식 ' + price + '말에 팔았다.');
  return {ok: true, message: name + josa(name, '을/를') + ' 곡식 ' + price + '말에 팔았습니다.'};
}
