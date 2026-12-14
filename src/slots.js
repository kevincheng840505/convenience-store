// 本地存檔槽（第 3 階段）：3 個槽＋自動備份最近 3 份。沒有雲端。
// 第 1 槽沿用 SAVE_KEY（舊版的存檔直接就是第 1 槽），其他 key 都另外加後綴，不會跟 meta、排行榜、挑戰、損毀備份撞到。
// storage 由外面傳進來（localStorage 或測試用的假物件），純函式可以直接用 node 測試
import { SAVE_KEY, parseSave } from './save.js';

export const SLOT_N = 3;
export const SLOT_KEYS = [SAVE_KEY, SAVE_KEY + '-slot2', SAVE_KEY + '-slot3'];
export const ACTIVE_KEY = SAVE_KEY + '-active';
export const BACKUP_KEYS = [SAVE_KEY + '-backup1', SAVE_KEY + '-backup2', SAVE_KEY + '-backup3']; // 1 最新
export const BACKUP_N = BACKUP_KEYS.length;

const get = (st, k) => { try { return st.getItem(k); } catch (e) { return null; } };
const set = (st, k, v) => { try { st.setItem(k, v); return true; } catch (e) { return false; } };
const del = (st, k) => { try { st.removeItem(k); } catch (e) { /* 忽略 */ } };
const okSlot = (i) => Number.isInteger(i) && i >= 0 && i < SLOT_N;

export function activeSlot(storage) { const n = Number(get(storage, ACTIVE_KEY)); return okSlot(n) ? n : 0; }
export function setActive(storage, i) { if (!okSlot(i)) return '沒有這個存檔槽'; set(storage, ACTIVE_KEY, String(i)); return null; }

// 槽的摘要：{ i, empty } 或 { i, ok: true, brand, date, cash, stores, cities } 或 { i, corrupt: true, error }
export function slotInfo(storage, i) {
  const raw = get(storage, SLOT_KEYS[i]); if (raw == null) return { i, empty: true };
  const r = parseSave(raw); if (!r.ok) return { i, corrupt: true, error: r.error };
  const s = r.state;
  return { i, ok: true, brand: s.brand, date: `第 ${s.year} 年 ${s.month} 月 第 ${s.week} 週`, cash: s.cash, stores: s.stores.length, cities: s.cities.unlocked.length, over: !!s.gameOver };
}
export const listSlots = (storage) => Array.from({ length: SLOT_N }, (_, i) => slotInfo(storage, i));
export const readSlot = (storage, i) => get(storage, SLOT_KEYS[i]);
export function writeSlot(storage, i, text) { return okSlot(i) && set(storage, SLOT_KEYS[i], text); }

// 複製：from 的內容蓋到 to（to 原本有東西的話，介面要先確認）
export function copySlot(storage, from, to) {
  if (!okSlot(from) || !okSlot(to)) return '沒有這個存檔槽';
  if (from === to) return '來源和目的是同一個槽';
  const raw = get(storage, SLOT_KEYS[from]); if (raw == null) return '這個槽是空的';
  if (!parseSave(raw).ok) return '這個槽的存檔壞了，不能複製';
  return set(storage, SLOT_KEYS[to], raw) ? null : '儲存空間不足';
}
export function deleteSlot(storage, i) { if (!okSlot(i)) return '沒有這個存檔槽'; del(storage, SLOT_KEYS[i]); return null; }

// ---------- 自動備份：最新的放 backup1，舊的往後推，超過 3 份就丟掉 ----------
// 內容一樣（剛備份過同一份）就不重複備份
export function backup(storage, slot, text, now = Date.now()) {
  const top = readBackup(storage, 0);
  if (top && top.slot === slot && top.text === text) return false;
  for (let k = BACKUP_N - 1; k > 0; k--) { const prev = get(storage, BACKUP_KEYS[k - 1]); if (prev != null) set(storage, BACKUP_KEYS[k], prev); }
  return set(storage, BACKUP_KEYS[0], JSON.stringify({ slot, at: now, text }));
}
export function readBackup(storage, k) {
  const raw = get(storage, BACKUP_KEYS[k]); if (raw == null) return null;
  try { const b = JSON.parse(raw); return b && typeof b.text === 'string' && Number.isInteger(b.slot) && Number.isFinite(b.at) ? b : null; } catch (e) { return null; }
}
// 備份清單：{ k, slot, at, info }（壞掉的備份也列出來，標 corrupt）
export function listBackups(storage) {
  const out = [];
  for (let k = 0; k < BACKUP_N; k++) {
    const b = readBackup(storage, k); if (!b) continue;
    const r = parseSave(b.text);
    out.push({ k, slot: b.slot, at: b.at, ok: r.ok, brand: r.ok ? r.state.brand : null, date: r.ok ? `第 ${r.state.year} 年 ${r.state.month} 月 第 ${r.state.week} 週` : null });
  }
  return out;
}
// 還原：把第 k 份備份寫回指定的槽
export function restoreBackup(storage, k, slot) {
  const b = readBackup(storage, k); if (!b) return '沒有這份備份';
  if (!okSlot(slot)) return '沒有這個存檔槽';
  if (!parseSave(b.text).ok) return '這份備份壞了';
  return set(storage, SLOT_KEYS[slot], b.text) ? null : '儲存空間不足';
}
