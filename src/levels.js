// 店面等級、品牌等級：全部由累計數字推算（不另外存），只記「已經通知過的等級」好跳升級提示
// 只 import data.js，sim.js、progress.js、save.js 都能用
import { STORE_LEVELS, BRAND_LEVELS, LEVEL_BONUS, SIGN_COLORS, UNIFORMS } from './data.js';

const lvFrom = (table, xp) => { let i = 0; while (i + 1 < table.length && xp >= table[i + 1].xp) i++; return i + 1; };
function info(table, xp) {
  const lv = lvFrom(table, xp); const cur = table[lv - 1], next = table[lv] || null;
  return { lv, xp: Math.floor(xp), title: cur.title, next: next ? next.xp : null, nextTitle: next?.title || null,
    ratio: next ? Math.min(1, (xp - cur.xp) / (next.xp - cur.xp)) : 1, max: !next };
}

// 店面：累計營收 / 5 萬＋經營週數＋口碑超過 50 的部分 ×0.5
export const storeXP = (st) => (st.life?.rev || 0) / 50000 + (st.life?.weeks || 0) + Math.max(0, (st.rep || 0) - 50) * 0.5;
export const storeLevelInfo = (st) => info(STORE_LEVELS, storeXP(st));
export const storeLevel = (st) => lvFrom(STORE_LEVELS, storeXP(st));

// 品牌：成就點數＋最多同時擁有店數 ×10＋累計營收 / 50 萬
export const brandXP = (s) => (s.brandPoints || 0) + Math.max(s.totals?.maxStores || 0, s.stores.length) * 10 + (s.totals?.rev || 0) / 500000;
export const brandLevelInfo = (s) => info(BRAND_LEVELS, brandXP(s));
export const brandLevel = (s) => lvFrom(BRAND_LEVELS, brandXP(s));

// 人流加成（保守，有上限）
export function levelTrafficBonus(s, st) {
  const B = LEVEL_BONUS;
  return Math.min(B.storeCap, (storeLevel(st) - 1) * B.store) + Math.min(B.brandCap, (brandLevel(s) - 1) * B.brand);
}

// 外觀：等級到了免費解鎖，或是買過（s.decor.owned 裡有 sign:xxx／uniform:xxx）
export const lookKey = (kind, id) => `${kind}-${id}`;
export function lookUnlocked(s, kind, id) {
  const T = kind === 'sign' ? SIGN_COLORS : UNIFORMS; const L = T[id]; if (!L) return false;
  if (L.lv) return brandLevel(s) >= L.lv;
  return s.decor.owned.includes(lookKey(kind, id));
}
// 招牌色：auto＝依品牌等級自動換成目前解鎖的最高級顏色（招牌顏色隨等級變）
export function signColor(s) {
  const pick = s.look?.sign;
  if (pick && pick !== 'auto' && lookUnlocked(s, 'sign', pick)) return SIGN_COLORS[pick];
  const lv = brandLevel(s);
  return Object.values(SIGN_COLORS).filter(c => c.lv && c.lv <= lv).sort((a, b) => b.lv - a.lv)[0];
}
export function uniformColor(s) {
  const pick = s.look?.uniform;
  return (pick && lookUnlocked(s, 'uniform', pick) ? UNIFORMS[pick] : UNIFORMS.green).color;
}

// 升級提示：跟上次通知過的等級比，高了就回傳訊息並記下來（等級掉了不提示，回升到同級也不會再跳一次）
export function levelUps(s) {
  const out = []; const seen = s.levelSeen;
  const b = brandLevelInfo(s);
  if (b.lv > seen.brand) { out.push({ kind: 'brand', lv: b.lv, title: b.title, text: `⭐ 品牌升到 Lv ${b.lv}「${b.title}」` }); seen.brand = b.lv; }
  s.stores.forEach((st, i) => {
    const L = storeLevelInfo(st); const was = seen.stores[st.id] || 1;
    if (L.lv > was) { out.push({ kind: 'store', id: st.id, lv: L.lv, title: L.title, text: `🏪 ${i === 0 ? '總店' : `${i + 1} 號店`}升到 Lv ${L.lv}「${L.title}」` }); seen.stores[st.id] = L.lv; }
  });
  return out;
}
