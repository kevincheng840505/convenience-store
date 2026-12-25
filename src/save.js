// 存檔：序列化、驗證、版本升級、損毀備份（不碰 DOM，storage 由外面傳進來，可以直接用 node 測試）
import { EVENTS, fxOk } from './events.js';
import { TREND_MAX } from './review.js';
import { PROD, PRODUCTS, FIXTURES, DISTRICTS, TRAITS, WEATHER, DIFFICULTY, CUSTOMER_TYPES, CAT_NAMES, QUEST_TEMPLATES, ACHIEVEMENTS, FESTIVALS, COINS, DECOR, DECOR_RULES, SIGN_COLORS, UNIFORMS, BRAND_LEVELS, STORE_LEVELS,
  SPECIALTIES, RARITY, HALL_MAX, BUYOUT_RULES, STAMP_RULES, CHALLENGE_GOALS, PROMOS } from './data.js';
import { fillDefaults, fillPhase2, checkAchievements, blankTotals, DEPART_WHY, DEPART_MAX } from './progress.js';
import { CITIES, HOME_CITY, tagHomeLot } from './cities.js';

const STAT_KEYS = ['cust', 'closed', 'served', 'rev', 'outN', 'outLost', 'queueN', 'queueLost', 'spoil'];
const blankStats = () => Object.fromEntries(STAT_KEYS.map(k => [k, 0]));

export const SAVE_KEY = 'xiangkou-3d-save-v2';
export const SAVE_VERSION = 5;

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
  // v4 → v5：留存系統（任務、圖鑑、成就、裝飾、員工生涯……）、8 種季節商品、六都地圖。
  // 之後階段要用的欄位也在這裡一次補齊；能從舊資料推算的就推算，其餘給預設值
  // 舊的單一城市整份就是台北：地塊的位置、地段、人潮、租金、名稱都不動，只補上城市與真實行政區名
  4(s) {
    if (Array.isArray(s.lots)) s.lots.forEach(l => { if (l && typeof l === 'object') tagHomeLot(l); });
    s.cities = { unlocked: [HOME_CITY], current: HOME_CITY };
    const T = (s.totals ??= blankTotals());
    const H = Array.isArray(s.history) ? s.history : [];
    T.rev = H.reduce((a, h) => a + (Number.isFinite(h?.rev) ? h.rev : 0), 0) + (Number.isFinite(s.ledger?.rev) ? s.ledger.rev : 0);
    T.weeks = Number.isInteger(s.day) ? s.day : 0;
    T.profitMonths = H.filter(h => h?.profit > 0).length;
    T.maxStores = Math.max(s.stores.length, ...H.map(h => Number.isInteger(h?.stores) ? h.stores : 0));
    // 圖鑑：現在有陳列的商品，首次上架算在它所在最早開的店；上次賣量當作最佳週銷量的下限
    if (!s.collection) {
      s.collection = {};
      PRODUCTS.forEach(p => {
        const w = (Number.isFinite(s.lastSold?.[p.id]) ? s.lastSold[p.id] : 0) * 7;
        const opened = s.stores.filter(st => st.fixtures.some(f => f.slots.includes(p.id))).map(st => Number.isInteger(st.opened) ? st.opened : T.weeks);
        s.collection[p.id] = { sold: w, best: w, out: 0, first: opened.length ? Math.min(...opened) : -1 };
      });
    }
    // 各店累計：營業週數＝開張到現在；營收依營業週數比例分攤總營收（舊檔沒有分店紀錄，只能估）
    const wk = s.stores.map(st => Math.max(0, T.weeks - (Number.isInteger(st.opened) ? st.opened : T.weeks)));
    const wsum = wk.reduce((a, b) => a + b, 0);
    s.stores.forEach((st, i) => { st.life ??= { rev: wsum ? Math.round(T.rev * wk[i] / wsum) : 0, weeks: wk[i] }; });
    s.staff.forEach(p => { p.career ??= { joined: Math.max(0, T.weeks - (Number.isInteger(p.days) ? p.days : 0)), weeks: Number.isInteger(p.days) ? p.days : 0, xp: 0, lv: 1 }; });
    s.tutorial ??= { step: 0, done: true, seen: [] }; // 老玩家不用再看教學
    fillDefaults(s); // 其餘欄位、應徵者、新商品的售價與倉庫
    checkAchievements(s); // 已經符合的成就直接給（品牌點數也跟著補）
  },
};
export function migrate(s) {
  const was = s.v;
  while (s.v < SAVE_VERSION) {
    const step = MIGRATIONS[s.v];
    if (!step) throw new Error(`不支援的存檔版本 v${s.v}`);
    const from = s.v; step(s); s.v = from + 1;
  }
  // v5 尚未發布：第 1 階段開發時存的 v5 檔只缺第 2 階段的欄位，補上就好（版本號維持 5）
  if (was === SAVE_VERSION) fillPhase2(s);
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

const str = (v, max = 40) => typeof v === 'string' && v.length <= max;
const intMap = (o, table, a = 0, b = Infinity) => isObj(o) && Object.entries(o).every(([k, v]) => has(table, k) && int(v, a, b));
function checkStaff(p, where) {
  need(isObj(p) && ID.test(p.id) && typeof p.name === 'string', `${where}資料`);
  ['sta', 'spd', 'fri', 'care'].forEach(k => need(int(p[k], 1, 5), `${where}${p.name}的能力`));
  ['mood', 'days', 'trained', 'expect', 'wage'].forEach(k => need(num(p[k]), `${where}${p.name}的 ${k}`));
  need(p.expect > 0, `${where}${p.name}的期望薪資`);
  need(p.trait === null || has(TRAITS, p.trait), `${where}${p.name}的個性`);
  need(isObj(p.look) && COLOR.test(p.look.hair) && COLOR.test(p.look.skin), `${where}${p.name}的外觀`);
  const c = p.career;
  need(isObj(c) && int(c.joined, -1) && int(c.weeks, 0) && int(c.xp, 0) && int(c.lv, 1, 10), `${where}${p.name}的資歷`);
}
function checkStore(st, lotIds, staffIds) {
  need(isObj(st) && ID.test(st.id) && lotIds.has(st.lotId), '店面位置');
  need(st.manager === null || (typeof st.manager === 'string' && staffIds.has(st.manager)), '店長');
  need(Array.isArray(st.decor) && st.decor.length <= DECOR_RULES.max && st.decor.every(x => typeof x === 'string' && has(DECOR, x)), '店面裝飾');
  uniq(st.decor, '店面裝飾');
  need(int(st.w, 4, 30) && int(st.d, 4, 30) && int(st.door, 0, st.w - 2), '店面尺寸');
  need(num(st.rep) && int(st.star, 0, 5), '店面口碑');
  need(isObj(st.life) && num(st.life.rev) && st.life.rev >= 0 && int(st.life.weeks, 0), '店面累計');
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
  s.lots.forEach(l => need(isObj(l) && ID.test(l.id) && int(l.x) && int(l.y) && typeof l.district === 'string' && has(DISTRICTS, l.district) && num(l.traffic) && num(l.rent) && l.rent > 0 && int(l.w, 1) && int(l.d, 1) && typeof l.name === 'string'
    && typeof l.city === 'string' && has(CITIES, l.city) && str(l.area) && (l.landmark === null || str(l.landmark))
    && (l.real === undefined || (l.real === true && num(l.lat) && num(l.lng) && num(l.rot) && l.lat > 21 && l.lat < 26 && l.lng > 119 && l.lng < 123)), '地塊'));
  uniq(s.lots.map(l => l.id), '地塊編號');
  const C = s.cities;
  need(isObj(C) && Array.isArray(C.unlocked) && C.unlocked.length >= 1 && C.unlocked.every(c => typeof c === 'string' && has(CITIES, c)) && C.unlocked.includes(HOME_CITY) && C.unlocked.includes(C.current), '城市解鎖');
  uniq(C.unlocked, '城市解鎖');
  need(s.lots.every(l => C.unlocked.includes(l.city)) && C.unlocked.every(c => s.lots.some(l => l.city === c)), '城市地塊');
  const lotIds = new Set(s.lots.map(l => l.id));
  need(Array.isArray(s.staff) && Array.isArray(s.candidates), '員工名單');
  s.staff.forEach(p => checkStaff(p, '員工')); s.candidates.forEach(p => checkStaff(p, '應徵者'));
  uniq([...s.staff, ...s.candidates].map(p => p.id), '員工編號');
  need(Array.isArray(s.stores), '店面');
  s.stores.forEach(st => checkStore(st, lotIds, new Set(s.staff.map(p => p.id))));
  need(isObj(s.rival) && (s.rival.moved === undefined || int(s.rival.moved, 0)) && (s.rival.angry == null || (typeof s.rival.angry === 'string' && ID.test(s.rival.angry))) && num(s.rival.cash) && int(s.rival.cool, 0) && Array.isArray(s.rival.stores), '對手');
  s.rival.stores.forEach(r => need(isObj(r) && lotIds.has(r.lotId) && num(r.rep) && num(r.price) && num(r.weak) && (r.hit === undefined || int(r.hit, 0, 9)) && (r.last === undefined || int(r.last, 0)), '對手店面'));
  uniq([...s.stores, ...s.rival.stores].map(x => x.lotId), '地塊佔用');
  uniq(s.stores.map(st => st.manager).filter(Boolean), '店長（一個人只能當一家店的店長）');
  need(typeof s.autoStock === 'boolean' && intMap(s.promoLast, PROMOS) && (s.promo === null || (isObj(s.promo) && typeof s.promo.id === 'string' && has(PROMOS, s.promo.id) && num(s.promo.k) && s.promo.k > 0 && s.promo.k <= 1 && int(s.promo.cost, 0))), '宣傳活動');
  need(int(s.eventAt, -1) && intMap(s.eventLast, EVENTS) && Array.isArray(s.fx) && s.fx.length <= 5 && s.fx.every(fxOk), '突發事件');
  need(Array.isArray(s.trend) && s.trend.length <= TREND_MAX && s.trend.every(t => isObj(t) && int(t.d, 0) && ['rev', 'profit', 'cust', 'rep'].every(k => num(t[k]))), '每週走勢');
  need(Array.isArray(s.buyouts) && s.buyouts.length <= BUYOUT_RULES.max && s.buyouts.every(b => isObj(b) && lotIds.has(b.lotId) && int(b.until, 0) && int(b.price, 1)), '收購機會');
  checkProgress(s);
  return s;
}
// ---------- 留存欄位 ----------
// 離職名單、名人堂的能力快照（第 3 階段才有，舊紀錄沒有也可以）
const RARE = Object.fromEntries(RARITY.map(r => [r.id, r]));
const snapOk = (d) => d.sta === undefined || (['sta', 'spd', 'fri', 'care'].every(k => int(d[k], 1, 5)) && (d.trait === null || has(TRAITS, d.trait)) && int(d.weeks, 0) && typeof d.rarity === 'string' && has(RARE, d.rarity));
const METRIC_KEYS = ['stores', 'rev', 'items', 'served', 'cust', 'happy', 'outN', 'coffee', 'maxRep'];
const FEST_IDS = Object.fromEntries(FESTIVALS.map(f => [f.id, f]));
function questOk(q, scope) {
  if (!isObj(q) || !int(q.id, 0) || !has(QUEST_TEMPLATES, q.tpl) || q.scope !== scope) return false;
  const T = QUEST_TEMPLATES[q.tpl];
  if (!!T.event !== (scope === 'event')) return false; // 季節任務模板只能出現在 event
  const paramOk = T.param === 'type' ? typeof q.param === 'string' && has(CUSTOMER_TYPES, q.param)
    : T.param === 'cat' ? typeof q.param === 'string' && has(CAT_NAMES, q.param)
      : T.param === 'prod' ? typeof q.param === 'string' && has(PROD, q.param) : q.param === null;
  const eventOk = scope !== 'event' || (typeof q.fest === 'string' && has(FEST_IDS, q.fest) && typeof q.coin === 'string' && has(COINS, q.coin) && int(q.coins, 0, 99));
  return paramOk && eventOk && num(q.target) && q.target >= 0 && num(q.prog) && q.prog >= 0 && int(q.start, 0) && int(q.end, q.start)
    && (scope === 'month' || q.end === q.start) && q.end - q.start < 4 && int(q.cash, 0) && num(q.rep) && q.rep >= 0 && int(q.decor, 0);
}
function checkProgress(s) {
  const Q = s.quests;
  need(isObj(Q) && Array.isArray(Q.week) && Array.isArray(Q.month) && Array.isArray(Q.event) && Array.isArray(Q.log) && int(Q.n, 0), '任務');
  need(Q.week.length <= 6 && Q.week.every(q => questOk(q, 'week')) && Q.month.length <= 2 && Q.month.every(q => questOk(q, 'month')), '任務內容');
  need(Q.event.length <= 6 && Q.event.every(q => questOk(q, 'event')), '季節任務');
  uniq([...Q.week, ...Q.month, ...Q.event].map(q => q.id), '任務編號');
  need([...Q.week, ...Q.month, ...Q.event].every(q => q.id < Q.n), '任務編號');
  need(Q.log.length <= 50 && Q.log.every(x => isObj(x) && str(x.t, 200) && typeof x.ok === 'boolean' && int(x.day, 0)), '任務紀錄');
  need(Q.last === null || (isObj(Q.last) && METRIC_KEYS.every(k => num(Q.last[k]) && Q.last[k] >= 0) && keysIn(Q.last.byType, CUSTOMER_TYPES) && keysIn(Q.last.byCat, CAT_NAMES) && (Q.last.byProd === undefined || keysIn(Q.last.byProd, PROD))), '任務基準');
  need(isObj(s.collection) && Object.keys(s.collection).every(k => has(PROD, k)), '圖鑑');
  need(PRODUCTS.every(p => { const c = s.collection[p.id]; return isObj(c) && int(c.sold, 0) && int(c.best, 0) && c.best <= c.sold && int(c.out, 0) && int(c.first, -1); }), '圖鑑紀錄');
  const ACH = Object.fromEntries(ACHIEVEMENTS.map(a => [a.id, a]));
  need(intMap(s.achievements, ACH, 0), '成就');
  need(int(s.brandPoints, 0) && (s.title === null || str(s.title, 20)), '品牌點數與稱號');
  const D = s.decor;
  need(isObj(D) && int(D.points, 0) && Array.isArray(D.owned) && D.owned.length <= 100 && D.owned.every(x => typeof x === 'string' && ID.test(x)), '裝飾');
  need(isObj(s.seasonCoins) && Object.keys(COINS).every(k => int(s.seasonCoins[k], 0)) && Object.keys(s.seasonCoins).every(k => has(COINS, k)), '季節代幣');
  need(isObj(s.look) && (s.look.sign === 'auto' || (typeof s.look.sign === 'string' && has(SIGN_COLORS, s.look.sign))) && typeof s.look.uniform === 'string' && has(UNIFORMS, s.look.uniform), '招牌與制服');
  const LS = s.levelSeen;
  need(isObj(LS) && int(LS.brand, 1, BRAND_LEVELS.length) && isObj(LS.stores) && Object.entries(LS.stores).every(([k, v]) => ID.test(k) && int(v, 1, STORE_LEVELS.length)), '等級紀錄');
  need(isObj(s.stamps) && int(s.stamps.count, 0) && int(s.stamps.redeemed, 0, STAMP_RULES.rewards.length) && keysIn(s.stamps.byType, CUSTOMER_TYPES) && keysIn(s.stamps.bySite, DISTRICTS)
    && Object.values(s.stamps.byType).every(v => v >= 0) && Object.values(s.stamps.bySite).every(v => v >= 0), '集章冊');
  need(isObj(s.tutorial) && int(s.tutorial.step, 0) && typeof s.tutorial.done === 'boolean' && Array.isArray(s.tutorial.seen) && s.tutorial.seen.every(x => str(x)), '教學進度');
  const CH = s.challenge;
  need(CH === null || (isObj(CH) && str(CH.id) && ID.test(CH.id)
    && (CH.goal === undefined || (typeof CH.goal === 'string' && has(CHALLENGE_GOALS, CH.goal) && int(CH.weeks, 1, 52) && int(CH.start, 0) && num(CH.best) && Array.isArray(CH.tiers) && CH.tiers.length === 3 && CH.tiers.every(num)))), '挑戰');
  need(intMap(s.districtTitles, DISTRICTS, 0, 10), '地段稱號');
  need(Array.isArray(s.hallOfFame) && s.hallOfFame.length <= HALL_MAX && s.hallOfFame.every(h => isObj(h) && str(h.name, 40) && snapOk(h) && (h.spec === undefined || (typeof h.spec === 'string' && has(SPECIALTIES, h.spec)))), '名人堂');
  need(Array.isArray(s.departed) && s.departed.length <= DEPART_MAX && s.departed.every(d => isObj(d) && ID.test(d.id) && str(d.name) && num(d.days) && has(DEPART_WHY, d.why) && int(d.day, 0) && snapOk(d)), '離職名單');
  const T = s.totals;
  need(isObj(T) && Object.keys(blankTotals()).every(k => num(T[k]) && T[k] >= 0), '累計紀錄');
}
function tidy(s) {
  s.buyouts = s.buyouts.filter(b => !s.stores.some(st => st.lotId === b.lotId) && !s.rival.stores.some(r => r.lotId === b.lotId));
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
// key：哪個存檔槽（預設第 1 槽＝SAVE_KEY）；損毀備份一律存在 SAVE_KEY-corrupt-時間
export function loadSave(storage, now = Date.now(), key = SAVE_KEY) {
  let raw; try { raw = storage.getItem(key); } catch (e) { return { status: 'none' }; }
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
