// 裝飾、招牌色、制服色的購買與兌換（純函式，只 import data.js 與 levels.js）
// 錢包有三種：
//   ・裝飾點：有兩個池——主存檔 s.decor.points（週／月任務給的）與 meta 存檔 meta.decor（每日簽到給的，跨存檔保留）。
//     介面顯示兩邊合計；扣款時「先扣這局的任務點數，不夠再扣簽到點數」，簽到點數比較珍貴（開新遊戲也還在）所以留到最後。
//   ・季節代幣：s.seasonCoins.snow（雪花幣）、s.seasonCoins.lucky（福袋券），只能換外觀，不能換現金或能力。
import { DECOR, DECOR_RULES, SIGN_COLORS, UNIFORMS, COINS, COIN_EXCHANGE } from './data.js';
import { lookUnlocked, lookKey } from './levels.js';

export const pointsTotal = (s, meta) => s.decor.points + (meta ? meta.decor : 0);

// 扣裝飾點：回傳 { game, meta }（各扣了多少）或 { error }
export function payPoints(s, meta, n) {
  if (!(n > 0)) return { game: 0, meta: 0 };
  if (pointsTotal(s, meta) < n) return { error: `裝飾點不足（需要 ${n}，目前合計 ${pointsTotal(s, meta)}）` };
  const g = Math.min(s.decor.points, n); const m = n - g;
  s.decor.points -= g; if (m) meta.decor -= m;
  return { game: g, meta: m };
}
// 扣季節代幣：cost＝{ snow: n } 之類
export function payCoins(s, cost) {
  const [k, n] = Object.entries(cost)[0];
  if ((s.seasonCoins[k] || 0) < n) return { error: `${COINS[k].name}不足（需要 ${n}，目前 ${s.seasonCoins[k] || 0}）` };
  s.seasonCoins[k] -= n; return { [k]: n };
}
export const costText = (o) => [o.pts ? `${o.pts} 裝飾點` : '', o.coin ? Object.entries(o.coin).map(([k, n]) => `${COINS[k].icon}${n} ${COINS[k].name}`).join('') : ''].filter(Boolean).join(' 或 ');
function pay(s, meta, item, how) {
  if (how === 'coin') { if (!item.coin) return { error: '這個不能用代幣兌換' }; return payCoins(s, item.coin); }
  if (!item.pts) return { error: '這個只能用季節代幣兌換' };
  return payPoints(s, meta, item.pts);
}

// ---------- 店面裝飾（st.decor：不是貨架、不佔陳列格） ----------
export function buyDecor(s, st, id, how = 'pts', meta = null) {
  const D = DECOR[id]; if (!D) return '沒有這個裝飾';
  if (!st) return '先選一家店';
  if (st.decor.includes(id)) return '這家店已經擺了';
  if (st.decor.length >= DECOR_RULES.max) return `一家店最多擺 ${DECOR_RULES.max} 件裝飾`;
  const r = pay(s, meta, D, how); if (r.error) return r.error;
  st.decor.push(id); return null;
}
// 收起來（不退點數）
export function removeDecor(st, id) { const i = st.decor.indexOf(id); if (i < 0) return '沒有擺這個'; st.decor.splice(i, 1); return null; }
// 裝飾加成（有上限）：每週口碑、人流
export function decorBonus(st) {
  let rep = 0, traffic = 0;
  (st.decor || []).forEach(id => { const D = DECOR[id]; if (D) { rep += D.rep; traffic += D.traffic; } });
  return { rep: Math.min(DECOR_RULES.repCap, rep), traffic: Math.min(DECOR_RULES.trafficCap, traffic) };
}

// ---------- 招牌色、制服色 ----------
export function buyLook(s, kind, id, how = 'pts', meta = null) {
  const L = (kind === 'sign' ? SIGN_COLORS : UNIFORMS)[id]; if (!L) return '沒有這個顏色';
  if (L.lv) return `品牌等級 Lv ${L.lv} 就會免費解鎖`;
  if (lookUnlocked(s, kind, id)) return '已經有了';
  const r = pay(s, meta, L, how); if (r.error) return r.error;
  s.decor.owned.push(lookKey(kind, id)); s.look[kind] = id; return null;
}
export function setLook(s, kind, id) {
  if (kind === 'sign' && id === 'auto') { s.look.sign = 'auto'; return null; }
  if (!lookUnlocked(s, kind, id)) return '還沒解鎖';
  s.look[kind] = id; return null;
}

// ---------- 季節代幣換裝飾點（第 3 階段裝飾商店）：只能拿來買外觀；沒有任何付費管道 ----------
export function exchangeCoins(s, coin, n = 1) {
  const rate = COIN_EXCHANGE[coin]; if (!rate) return '這種代幣不能兌換';
  n = Math.floor(n); if (!(n > 0)) return '數量不對';
  if ((s.seasonCoins[coin] || 0) < n) return `${COINS[coin].name}不足`;
  s.seasonCoins[coin] -= n; s.decor.points += n * rate; return null;
}
// 商店清單：每一項 { kind, id, name, icon, item, owned, lockLv }（介面照這份畫）
export function shopCatalog(s) {
  const out = [];
  Object.entries(DECOR).forEach(([id, D]) => out.push({ kind: 'decor', id, name: D.name, icon: D.icon, item: D }));
  Object.entries(SIGN_COLORS).forEach(([id, L]) => out.push({ kind: 'sign', id, name: '招牌・' + L.name, icon: '🪧', item: L, owned: lookUnlocked(s, 'sign', id), lockLv: L.lv || 0 }));
  Object.entries(UNIFORMS).forEach(([id, L]) => out.push({ kind: 'uniform', id, name: '制服・' + L.name, icon: '👕', item: L, owned: lookUnlocked(s, 'uniform', id), lockLv: L.lv || 0 }));
  return out;
}
