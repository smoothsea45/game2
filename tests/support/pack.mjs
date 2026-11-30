// 4.5단계: 가주가 매대·인수대·선반 물품을 짐으로 집고 내려놓는 시험 도우미.
import {command} from '../../simulation.mjs';
export const pickUp = (s, id, item = 'paper', holder = 'stall', tag) =>
  command(s, id, 'pickUp', {holder, item, ...(tag ? {tag} : {})});
export const putDown = (s, id, item = 'paper') => command(s, id, 'putDown', {item});
// 매대(또는 인수대) 물품을 집고 그 자리에서 판다.
export function handSell(s, id = 'master', item = 'paper') {
  const got = pickUp(s, id, item);
  return got.ok ? command(s, id, 'sell', {item}) : got;
}
// 사서 곧바로 내려놓는다(인수대·매대·선반). 둘 다 성공해야 한다.
export function buyAndStow(s, id = 'master', item = 'bark') {
  const bought = command(s, id, 'buy', {item});
  if (!bought.ok) throw new Error('buy failed: ' + bought.message);
  const put = putDown(s, id, item);
  if (!put.ok) throw new Error('putDown failed: ' + put.message);
  return put;
}
// 매대 물품을 집어 전부 판다. 성공해야 한다.
export function sellStall(s, id = 'master', item = 'paper') {
  const r = handSell(s, id, item);
  if (!r.ok) throw new Error('sell failed: ' + r.message);
  return r;
}
