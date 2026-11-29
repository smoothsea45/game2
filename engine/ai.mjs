// AI 가문. families[id].ai 이름으로 등록한 함수가 가문 단위로 매 tick 불린다(싸게 끝나야 한다).
// 'merchant' 상시 규칙: 그 가문 운영 건물의 위임을 켜고, 운영비가 재료 2회분보다 모자라면 지갑에서 채운다(예비 10말은 남김).
// 날마다 경영 판단(고용·수레·매입)은 2-3에서 붙는다.
import {places} from '../world.mjs';
import {operationOf, ownerOf} from './actions.mjs';
import {changeMandate} from './manager.mjs';
import {quoteBuy} from './market.mjs';

const PURSE_RESERVE = 10;

export const ai = {
  merchant(s, family) {
    for (const id of Object.keys(s.mandates)) {
      if (ownerOf(s, id) !== family) continue;
      const op = operationOf(s, id), mandate = s.mandates[id];
      if (!op) continue;
      if (!mandate.enabled) changeMandate(s, 'start', undefined, id, family);
      const want = quoteBuy(s, places[id].trade, op.buy.item, 2 * op.buy.lot);
      const amount = Math.min(want - mandate.budget, s.families[family].purse - PURSE_RESERVE);
      if (amount > 0) changeMandate(s, 'fund', amount, id, family);
    }
  }
};

export const isAiPerson = (s, p) => Boolean(ai[s.families[p.family]?.ai]);

export function runAi(s) {
  for (const [id, family] of Object.entries(s.families)) ai[family.ai]?.(s, id);
}
