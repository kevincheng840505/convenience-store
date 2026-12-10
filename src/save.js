// 存檔：序列化、驗證、版本升級、損毀備份（不碰 DOM，storage 由外面傳進來，可以直接用 node 測試）
import { PROD, PRODUCTS, FIXTURES, DISTRICTS, TRAITS, WEATHER, DIFFICULTY, CUSTOMER_TYPES } from './data.js';

const STAT_KEYS = ['cust', 'closed', 'served', 'rev', 'outN', 'outLost', 'queueN', 'queueLost', 'spoil'];
const blankStats = () => Object.fromEntries(STAT_KEYS.map(k => [k, 0]));

export const SAVE_KEY = 'xiangkou-3d-save-v2';
export const SAVE_VERSION = 4;

// ---------- 版本升級：MIGRATIONS[n] 把第 n 版改成第 n+1 版 ----------
const MIGRATIONS = {
  // v2 → v3：編號改由存檔裡的 seq 發（舊版用時間＋記憶體計數，重新整理後可能撞號）
  2(s) {
    const seen = new Set(); let n = 1;
    for (const st of s.stores) for (const f of st.fixtures) {
      if (seen.has(f.id)) f.id = `f-${n++}`; // 舊版真的撞號的設備，換一個新的
      seen.add(f.id);
    }
    s.seq = Math.max(Number.isInteger(s.seq) ? s.seq : 1, n);
  },
  // v3 → v4：破產緩衝、離職預警、對手展店冷卻、月報成因
  3(s) {
    s.overdraft = false; s.rival.cool = 0; s.stats = blankStats(); s.lastStats = null;
    s.staff.forEach(p => { p.warned = false; });
  },
};
export function migrate(s) {
  while (s.v < SAVE_VERSION) {
    const step = MIGRATIONS[s.v];
    if (!step) throw new Error(`不支援的存檔版本 v${s.v}`);
    const from = s.v; step(s); s.v = from + 1;
  }
  return s;
}

// ---------- 驗證 ----------
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const int = (v, a = 0, b = Infinity) => Number.isInteger(v) && v >= a && v <= b;
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const ID = /^[\w-]{1,40}$/; // 編號會寫進 HTML 屬性，只准英數
const COLOR = /^#[0-9a-f]{3,8}$/i;

class SaveError extends Error {}
const need = (ok, what) => { if (!ok) throw new SaveError(`存檔內容不正確：${what}`); };
const uniq = (list, what) => need(new Set(list).size === list.length, what + '重複');

function checkStaff(p, where) {
  need(isObj(p) && ID.test(p.id) && typeof p.name === 'string', `${where}資料`);
  ['sta', 'spd', 'fri', 'care'].forEach(k => need(int(p[k], 1, 5), `${where}${p.name}的能力`));
  ['mood', 'days', 'trained', 'expect', 'wage'].forEach(k => need(num(p[k]), `${where}${p.name}的 ${k}`));
  need(p.expect > 0, `${where}${p.name}的期望薪資`);
  need(p.trait === null || has(TRAITS, p.trait), `${where}${p.name}的個性`);
  need(isObj(p.look) && COLOR.test(p.look.hair) && COLOR.test(p.look.skin), `${where}${p.name}的外觀`);
}
function checkStore(st, lotIds, staffIds) {
  need(isObj(st) && ID.test(st.id) && lotIds.has(st.lotId), '店面位置');
  need(int(st.w, 4, 30) && int(st.d, 4, 30) && int(st.door, 0, st.w - 2), '店面尺寸');
  need(num(st.rep), '店面口碑');
  need(isObj(st.prices) && PRODUCTS.every(p => num(st.prices[p.id]) && st.prices[p.id] > 0), '商品售價');
  need(Array.isArray(st.schedule) && st.schedule.length === 3 && st.schedule.every(sh => Array.isArray(sh) && sh.every(id => staffIds.has(id))), '排班');
  need(Array.isArray(st.fixtures), '陳列設備');
  st.fixtures.forEach(f => {
    need(isObj(f) && ID.test(f.id) && typeof f.type === 'string' && has(FIXTURES, f.type), '陳列設備種類');
    const F = FIXTURES[f.type];
    need(int(f.x, 0, st.w - 1) && int(f.z, 0, st.d - 1) && int(f.rot, 0, 3), `${F.name}的位置`);
    need(Array.isArray(f.slots) && f.slots.length === F.slots && f.slots.every(p => p === null || (has(PROD, p) && F.cats.includes(PROD[p].cat))), `${F.name}的商品`);
    need(Array.isArray(f.stock) && f.stock.length === F.slots && f.stock.every(n => int(n, 0)), `${F.name}的庫存`);
  });
  uniq(st.fixtures.map(f => f.id), '設備編號');
}
// 上次營業報表只拿來顯示，壞了就當作還沒營業過
const keysIn = (o, table) => isObj(o) && Object.entries(o).every(([k, v]) => has(table, k) && num(v));
const MOODS = { happy: 1, ok: 1, pricey: 1, out: 1, angry: 1, none: 1 };
function lastOk(R) {
  return isObj(R) && ['cust', 'closed', 'served', 'rev', 'impulse', 'items', 'waits', 'waitSum', 'repDelta'].every(k => num(R[k]))
    && keysIn(R.mood, MOODS) && keysIn(R.byType, CUSTOMER_TYPES) && keysIn(R.notSold, PROD)
    && Array.isArray(R.shiftCust) && R.shiftCust.length === 3 && R.shiftCust.every(num)
    && isObj(R.fixSales) && Object.values(R.fixSales).every(x => isObj(x) && num(x.rev) && num(x.n) && num(x.imp));
}
export function validate(s) {
  need(isObj(s), '不是存檔');
  need(typeof s.brand === 'string' && typeof s.diff === 'string' && has(DIFFICULTY, s.diff), '遊戲設定');
  need(num(s.cash), '現金');
  need(int(s.year, 1) && int(s.month, 1, 12) && int(s.week, 1, 4) && int(s.day, 0), '日期');
  need(typeof s.weather === 'string' && has(WEATHER, s.weather), '天氣');
  need(int(s.seq, 1), '編號');
  need(isObj(s.warehouse) && PRODUCTS.every(p => int(s.warehouse[p.id], 0)) && int(s.whCap, 1), '倉庫');
  need(isObj(s.ledger) && ['rev', 'cogs', 'wages', 'rent', 'spoil', 'train', 'other'].every(k => num(s.ledger[k])), '帳本');
  need(int(s.lossStreak, 0) && typeof s.overdraft === 'boolean', '虧損紀錄');
  [s.stats, s.lastStats].forEach((m, i) => need((i && m === null) || (isObj(m) && STAT_KEYS.every(k => num(m[k]))), '月報統計'));
  need(Array.isArray(s.history) && s.history.every(h => isObj(h) && /^\d+\/\d+$/.test(h.label) && num(h.profit) && num(h.stores)), '歷史紀錄');
  need(Array.isArray(s.log) && s.log.every(x => typeof x === 'string'), '事件紀錄');
  need(Array.isArray(s.lots) && s.lots.length > 0, '城市');
  s.lots.forEach(l => need(isObj(l) && ID.test(l.id) && int(l.x) && int(l.y) && typeof l.district === 'string' && has(DISTRICTS, l.district) && num(l.traffic) && num(l.rent) && l.rent > 0 && int(l.w, 1) && int(l.d, 1) && typeof l.name === 'string', '地塊'));
  const lotIds = new Set(s.lots.map(l => l.id));
  need(Array.isArray(s.staff) && Array.isArray(s.candidates), '員工名單');
  s.staff.forEach(p => checkStaff(p, '員工')); s.candidates.forEach(p => checkStaff(p, '應徵者'));
  uniq([...s.staff, ...s.candidates].map(p => p.id), '員工編號');
  need(Array.isArray(s.stores), '店面');
  s.stores.forEach(st => checkStore(st, lotIds, new Set(s.staff.map(p => p.id))));
  need(isObj(s.rival) && num(s.rival.cash) && int(s.rival.cool, 0) && Array.isArray(s.rival.stores), '對手');
  s.rival.stores.forEach(r => need(isObj(r) && lotIds.has(r.lotId) && num(r.rep) && num(r.price) && num(r.weak), '對手店面'));
  uniq([...s.stores, ...s.rival.stores].map(x => x.lotId), '地塊佔用');
  return s;
}
function tidy(s) {
  s.stores.forEach(st => { if (st.last && !lastOk(st.last)) st.last = null; });
  ['lastSold', 'lastMissed', 'lastBoost'].forEach(k => { if (s[k] && !keysIn(s[k], PROD)) delete s[k]; });
  delete s.lastReport; // 只有營業當下會用到
  // 編號從目前最大號之後接著發
  const ids = [...s.staff, ...s.candidates, ...s.stores, ...s.stores.flatMap(st => st.fixtures)].map(x => /-(\d{1,9})$/.exec(x.id)).filter(Boolean).map(m => +m[1]);
  s.seq = ids.reduce((a, n) => Math.max(a, n + 1), s.seq);
  return s;
}

// ---------- 讀寫 ----------
export const serialize = (s) => JSON.stringify(s);
// 回傳 { ok: true, state } 或 { ok: false, error }
export function parseSave(text) {
  try {
    let s; try { s = JSON.parse(text); } catch (e) { throw new SaveError('檔案不是有效的 JSON'); }
    need(isObj(s) && Number.isInteger(s.v), '沒有版本編號');
    if (s.v > SAVE_VERSION) throw new SaveError(`這是較新版本（v${s.v}）的存檔，請先更新遊戲`);
    return { ok: true, state: tidy(validate(migrate(s))) };
  } catch (e) { return { ok: false, error: e instanceof SaveError || /^不支援/.test(e.message) ? e.message : '存檔內容不正確' }; }
}
export const corruptKeys = (storage) => Object.keys(storage).filter(k => k.startsWith(SAVE_KEY + '-corrupt-')).sort();
// 讀取進度。損毀時原文會先另存一份，再讓玩家開新遊戲；另存失敗（例如空間滿了）會標 backedUp: false
export function loadSave(storage, now = Date.now()) {
  let raw; try { raw = storage.getItem(SAVE_KEY); } catch (e) { return { status: 'none' }; }
  if (raw == null) return { status: 'none' };
  const r = parseSave(raw);
  if (r.ok) return { status: 'ok', state: r.state };
  let backedUp = false;
  try {
    if (!corruptKeys(storage).some(k => storage.getItem(k) === raw)) storage.setItem(`${SAVE_KEY}-corrupt-${now}`, raw);
    backedUp = true;
  } catch (e) { /* 存不下，交給介面提醒玩家先下載 */ }
  return { status: 'corrupt', error: r.error, raw, backedUp };
}
