// 宣傳活動：一次辦一檔、只管下一個營業週，連鎖店越多能辦的越多。純函式，只 import data.js
// s.promo = { id, k }（這週排定的活動；k＝效果，三週內重複辦同一檔只剩一半）、s.promoLast = { 活動: 上次辦的週（s.day） }
import { PROMOS, PROMO_RULES } from './data.js';
import { eventEffect } from './events.js';

export const promoCost = (s, id) => PROMOS[id].cost * (PROMOS[id].flat ? 1 : Math.max(1, s.stores.length));
export const promoFresh = (s, id) => s.promoLast[id] == null || s.day - s.promoLast[id] > PROMO_RULES.tired;
// 不能辦的原因；可以辦回傳 null
export function promoBlock(s, id) {
  const A = PROMOS[id]; if (!A) return '沒有這種活動';
  if (!s.stores.length) return '先開一家店';
  if (s.stores.length < A.stores) return `要有 ${A.stores} 家店`;
  const back = s.promo ? s.promo.cost : 0; // 換活動會先退前一檔的錢
  return s.cash + back < promoCost(s, id) ? '資金不足' : null;
}
export function startPromo(s, id) {
  const e = promoBlock(s, id); if (e) return e;
  cancelPromo(s); const c = promoCost(s, id); s.cash -= c; s.ledger.other += c;
  s.promo = { id, k: promoFresh(s, id) ? 1 : PROMO_RULES.tiredK, cost: c }; return null;
}
// 還沒營業前可以反悔，全額退
export function cancelPromo(s) {
  if (!s.promo) return; s.cash += s.promo.cost; s.ledger.other -= s.promo.cost; s.promo = null;
}
// 這週的效果（宣傳活動 × 突發事件）：traffic＝人流倍率、mix(客群)＝該客群倍率、boost＝商品想買的程度、price＝結帳折扣、rep＝口碑
export function promoEffect(s) {
  const A = (s.promo && PROMOS[s.promo.id]) || {}, k = s.promo?.k || 0, E = eventEffect(s); const boost = { ...E.boost };
  for (const p in A.boost || {}) boost[p] = (boost[p] || 1) * (1 + (A.boost[p] - 1) * k);
  return { traffic: (1 + (A.traffic || 0) * k) * E.traffic, mix: (type) => (1 + (A.byType?.[type] || 0) * k) * (E.type[type] || 1), price: A.price || 1, rep: (A.rep || 0) * k, boost };
}
// 營業完收攤
export function endPromo(s) { if (!s.promo) return null; const id = s.promo.id; s.promoLast[id] = s.day; s.promo = null; return id; }
