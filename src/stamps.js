// 集章冊（第 3 階段）：7 種客群＋7 種地段，每格 3 章（累計）。集滿給稱號與品牌點數
// 純函式，只 import data.js；s.stamps = { count, redeemed, byType: {客群: 累計人數}, bySite: {地段: 店×週} }
//   count：目前總章數（快取，顯示用）；redeemed：已經發過的集滿獎勵數（0、1、2，依 STAMP_RULES.rewards 順序）
import { CUSTOMER_TYPES, DISTRICTS, STAMP_RULES } from './data.js';
import { HOME_CITY } from './cities.js';

const WEEK = 7;
export const TYPE_KEYS = Object.keys(CUSTOMER_TYPES);
export const SITE_KEYS = Object.keys(DISTRICTS);
const lvOf = (v, th) => th.filter(t => v >= t).length;

export function fillStamps(s) {
  const T = (s.stamps ??= { count: 0, redeemed: 0 });
  T.byType ??= {}; T.bySite ??= {};
  TYPE_KEYS.forEach(k => { if (!Number.isFinite(T.byType[k])) T.byType[k] = 0; });
  SITE_KEYS.forEach(k => { if (!Number.isFinite(T.bySite[k])) T.bySite[k] = 0; });
  T.count = stampCount(s);
  return s;
}
// 每一格：{ kind, key, name, v, lv, next }
export function stampCells(s) {
  const T = s.stamps; const R = STAMP_RULES;
  const cell = (kind, key, name, v, th) => { const lv = lvOf(v, th); return { kind, key, name, v, lv, next: th[lv] ?? null, max: th.length }; };
  return [
    ...TYPE_KEYS.map(k => cell('type', k, CUSTOMER_TYPES[k].name, T.byType?.[k] || 0, R.type)),
    ...SITE_KEYS.map(k => cell('site', k, DISTRICTS[k].name, T.bySite?.[k] || 0, R.site)),
  ];
}
export const stampCount = (s) => stampCells(s).reduce((a, c) => a + c.lv, 0);
export const stampTitles = (s) => STAMP_RULES.rewards.slice(0, s.stamps?.redeemed || 0).map(r => r.title);

// 一週結束：累計客群人數（換算成整週）、各地段的店×週，回傳新蓋的章與集滿獎勵訊息
export function recordStamps(s, Rs) {
  const T = s.stamps; const before = stampCells(s); const ev = [];
  Rs.forEach(R => { for (const k in R.byType) if (k in T.byType) T.byType[k] += R.byType[k] * WEEK; });
  s.stores.forEach((st, i) => {
    if (!Rs[i]) return; const l = s.lots.find(x => x.id === st.lotId);
    if (l && (l.city || HOME_CITY) && l.district in T.bySite) T.bySite[l.district]++;
  });
  const after = stampCells(s);
  const fresh = after.filter((c, i) => c.lv > before[i].lv);
  if (fresh.length) ev.push(`🔖 集章冊蓋了新章：${fresh.map(c => `${c.name} 第 ${c.lv} 章`).join('、')}`);
  T.count = after.reduce((a, c) => a + c.lv, 0);
  const minLv = Math.min(...after.map(c => c.lv));
  STAMP_RULES.rewards.forEach((r, i) => {
    if (i < T.redeemed || minLv < r.min) return;
    T.redeemed = i + 1; s.brandPoints += r.bp;
    ev.push(`📕 集章冊${r.min === 1 ? '每一格都有章了' : '全部蓋滿'}！獲得稱號「${r.title}」、品牌點數 +${r.bp}`);
  });
  return ev;
}
