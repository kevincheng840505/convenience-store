// 遊戲邏輯（不碰 DOM、不碰 3D），可以直接用 node 測試
import {
  CUSTOMER_TYPES, PRODUCTS, PROD, FIXTURES, TIER_MULT, DISTRICTS,
  SURNAMES, GIVEN, TRAITS, SHIFTS, MIN_WAGE, WEATHER, DIFFICULTY, RIVAL_NAME, OPEN_COST,
  inSeason, SEASON_WANT, OFF_SEASON_BOOST, SERVICES, SERVICE_RULES, JOB_ADS, BUYOUT_RULES, RIVAL_MOVES, RIVAL_RULES,
} from './data.js';
import { SAVE_VERSION } from './save.js';
import * as P from './progress.js';
import { CITIES, HOME_CITY, makeCityLots, unlockCheck, lotDist, TRADE_AREA } from './cities.js';
import { brandLevel, levelTrafficBonus, levelUps } from './levels.js';
import { activeFestivals, festivalBoost } from './festival.js';
import { decorBonus } from './shop.js';
import { key, fixtureSize, accessCells, entryCells, canPlace, navOf, pathFrom, checkLayout } from './grid.js';
import * as X from './staffx.js';
import { addBuyout, buyoutFor } from './empire.js';
import { promoEffect, endPromo } from './promo.js';
import { endEvents } from './events.js';
import { recordStars, recordTrend } from './review.js';

// 格子邏輯搬到 grid.js，這裡照樣匯出，外面用 G.xxx 的地方不用改
export { footprint, accessCells, entryCells, occupancy, canPlace, walkGrid, bfs, navOf, counterNear, checkLayout } from './grid.js';
// 任務、圖鑑、成就的純函式在 progress.js，這裡一併匯出
export {
  ensureQuests, questText, questTitle, questRatio, rewardText, catProgress, catTitles, achStats, allTitles, storeLevel, brandLevel, dayLabel, DEPART_WHY,
} from './progress.js';
export { inSeason } from './data.js';
export { storeLevelInfo, brandLevelInfo, levelTrafficBonus, signColor, uniformColor, lookUnlocked } from './levels.js';
export { activeFestivals, bannerInfo, nextFestival, realSeason } from './festival.js';
export { buyDecor, removeDecor, decorBonus, buyLook, setLook, payPoints, pointsTotal, costText, exchangeCoins, shopCatalog } from './shop.js';
export { unlockCheck } from './cities.js';
export { specialty, seniority, rarity, rarityScore, managerOf, isManager, promote, demote, promoteBlockers, canRetire, retire, snapshot } from './staffx.js';
export { districtShare, districtTier, districtTitleName, districtTitleList, checkDistrictTitles, influence, buyoutFor, buyoutPrice } from './empire.js';
export { promoCost, promoFresh, promoBlock, startPromo, cancelPromo, promoEffect } from './promo.js';
export { pendingEvent, resolveEvent, eventNote } from './events.js';
export { reviewStore, STAR_AT } from './review.js';
export { stampCells, stampCount, stampTitles } from './stamps.js';
export { tutorialStep, tutorialSeen, tutorialAdvance, skipTutorial } from './tutorial.js';

// ---------- 亂數 ----------
let rand = Math.random;
export function seed(n) {
  let a = n >>> 0;
  rand = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const rnd = (a, b) => a + rand() * (b - a);
export const rint = (a, b) => Math.floor(rnd(a, b + 1));
export const pick = (arr) => arr[Math.floor(rand() * arr.length)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const fmt = (n) => Math.round(n).toLocaleString('en-US');
function weighted(entries) { // [[key, w], ...]
  let t = 0; for (const e of entries) t += e[1];
  let r = rand() * t; for (const e of entries) { if ((r -= e[1]) <= 0) return e[0]; }
  return entries[entries.length - 1][0];
}
// 編號由遊戲狀態的 seq 發放並跟著存檔走，重新整理後也不會撞號
const newId = (s, p) => `${p}-${s.seq++}`;

// 最小堆積：每個元素只會在裡面一份（at＝位置），排序鍵變小後再 put 一次就會往上浮
function makeHeap(cmp) {
  const h = [];
  const set = (i, x) => { h[i] = x; x.at = i; };
  const up = (i) => { const x = h[i]; while (i > 0) { const p = (i - 1) >> 1; if (cmp(x, h[p]) >= 0) break; set(i, h[p]); i = p; } set(i, x); };
  const down = (i) => {
    const x = h[i];
    for (;;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && cmp(h[c + 1], h[c]) < 0) c++; if (cmp(h[c], x) >= 0) break; set(i, h[c]); i = c; }
    set(i, x);
  };
  return {
    put(x) { if (x.at < 0) { h.push(x); x.at = h.length - 1; } up(x.at); },
    pop() { if (!h.length) return null; const top = h[0], last = h.pop(); top.at = -1; if (h.length) { h[0] = last; down(0); } return top; },
  };
}

// ---------- 城市 ----------
// 起始城市台北：用遊戲的亂數產生（每格呼叫次數跟舊版一樣，同一個 seed 的後續亂數序列不變）
export function makeCity() { return makeCityLots(HOME_CITY, () => rand()); }
export const lotById = (s, id) => s.lots.find(l => l.id === id);
// 兩塊地的距離（<= 1 算同一個商圈，會互搶客人），見 cities.js
export const cheb = lotDist;
export const lotsIn = (s, cid) => s.lots.filter(l => l.city === cid);
export const cityOfStore = (s, st) => lotById(s, st.lotId)?.city || HOME_CITY;
export const storesIn = (s, cid) => s.stores.filter(st => cityOfStore(s, st) === cid);
// 解鎖新城市：花錢（跟開店一樣是資本支出，不進月報損益，不會因此被判虧損）、產生地塊、對手進駐
// free：測試與 balance harness 用，不檢查條件也不花錢。地塊與對手位置用自己的亂數，不打亂營業亂數
export function unlockCity(s, cid, { free = false } = {}) {
  const C = CITIES[cid]; if (!C) return '沒有這個城市';
  if (s.cities.unlocked.includes(cid)) return '已經解鎖了';
  if (!free) { const chk = unlockCheck(s, cid, brandLevel(s)); if (!chk.ok) return '還不能解鎖：' + chk.need.join('、'); s.cash -= C.unlock.cost; }
  const r = P.mkRand(P.hashStr(`${s.brand}|${cid}|${s.day}`));
  const lots = makeCityLots(cid, r); s.lots.push(...lots);
  const d = DIFFICULTY[s.diff] || DIFFICULTY.mom;
  const order = lots.slice().sort((a, b) => a.id < b.id ? -1 : 1).map(l => [l, r()]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
  for (let i = 0; i < d.rivalStart && i < order.length; i++) s.rival.stores.push({ lotId: order[i].id, rep: 55, price: 0.98 + r() * 0.08, weak: 0 });
  s.cities.unlocked.push(cid); s.cities.current = cid;
  addLog(s, `🗺️ 進軍${C.name}！${RIVAL_NAME}在這裡已經有 ${Math.min(d.rivalStart, lots.length)} 家店`);
  return null;
}
export function switchCity(s, cid) { if (!s.cities.unlocked.includes(cid)) return '這個城市還沒解鎖'; s.cities.current = cid; return null; }

export function lotReport(s, lot) {
  const D = DISTRICTS[lot.district];
  const rivals = s.rival.stores.filter(r => r.lotId !== lot.id && cheb(lotById(s, r.lotId), lot) <= 1).length;
  const mine = s.stores.filter(st => st.lotId !== lot.id && cheb(lotById(s, st.lotId), lot) <= 1).length;
  const eff = lot.traffic / (1 + 0.45 * (rivals + mine));
  const ratio = eff * 4 * 7 * 25 / lot.rent; // 粗估月毛利 / 月租
  const stars = clamp(Math.round((ratio - 4) / 2.2), 1, 5);
  const lines = {
    5: '這塊地我看了四十年，錯過會後悔喔！', 4: '人潮不錯、租金也合理，可以考慮。', 3: '普普通通，要看你怎麼經營。',
    2: '租金壓力不小，或是競爭太激烈。', 1: '少年仔，這裡我不太推薦啦……',
  };
  const warn = [];
  if (rivals) warn.push(`附近有 ${rivals} 家${RIVAL_NAME}`);
  if (mine) warn.push('離你自己的店太近，會互搶客人');
  return { D, stars, line: lines[stars], warn, rivals, mine, cost: openCost(s, lot) };
}
export const openCost = (s, lot) => OPEN_COST + lot.rent * 2;

// ---------- 新遊戲 ----------
export function newGame(brand, diffKey = 'mom') {
  const d = DIFFICULTY[diffKey] || DIFFICULTY.mom;
  const s = {
    v: SAVE_VERSION, brand: brand || '晴天便利', diff: diffKey, cash: d.cash,
    year: 1, month: 1, week: 1, day: 0,
    lots: makeCity(), stores: [], staff: [], candidates: [],
    warehouse: Object.fromEntries(PRODUCTS.map(p => [p.id, 0])), whCap: 6000,
    ledger: blankLedger(), lossStreak: 0, history: [], log: [],
    rival: { cash: d.rivalCash, stores: [], cool: 0 }, weather: 'sun', gameOver: false, won: false, seq: 1,
    overdraft: false, stats: blankStats(), lastStats: null,
  };
  P.fillDefaults(s); // 任務、圖鑑、成就等留存欄位
  const free = s.lots.slice().sort(() => rand() - 0.5);
  for (let i = 0; i < d.rivalStart; i++) s.rival.stores.push({ lotId: free[i].id, rep: 55, price: rnd(0.98, 1.06), weak: 0 });
  s.candidates = Array.from({ length: 8 }, () => newStaff(s));
  s.weather = rollWeather(s.month);
  return s;
}
export function blankLedger() { return { rev: 0, cogs: 0, wages: 0, rent: 0, spoil: 0, train: 0, other: 0 }; }
// 當月的經營成因累計（已換算成整週）：來客、關店流失、結帳人數、缺貨／排隊少賺的金額、報廢
export function blankStats() { return { cust: 0, closed: 0, served: 0, rev: 0, outN: 0, outLost: 0, queueN: 0, queueLost: 0, spoil: 0 }; }
export const dateText = (s) => `第 ${s.year} 年 ${s.month} 月 第 ${s.week} 週`;
export function addLog(s, msg) { s.log.unshift(`${s.year}/${s.month}/W${s.week}　${msg}`); s.log.length = Math.min(s.log.length, 80); }

// ---------- 開店 ----------
export function openStore(s, lotId, cost = null) {
  const lot = lotById(s, lotId);
  if (!lot) return '找不到這塊地';
  if (s.stores.some(x => x.lotId === lotId) || s.rival.stores.some(r => r.lotId === lotId)) return '這塊地已經有店了';
  cost ??= openCost(s, lot);
  if (s.cash < cost) return `資金不足，需要 $${fmt(cost)}`;
  s.cash -= cost;
  const prices = Object.fromEntries(PRODUCTS.map(p => [p.id, p.ref]));
  const st = {
    id: newId(s, 'st'), lotId, w: lot.w, d: lot.d, door: Math.floor(lot.w / 2) - 1, rep: 50,
    fixtures: [], prices, schedule: [[], [], []], last: null, opened: s.day, idx: s.stores.length, decor: [], manager: null,
  };
  st.life = P.blankLife(); st.star = 0;
  s.stores.push(st);
  addLog(s, `🎉 ${s.brand}・${storeName(s, st)} 開張`);
  s.totals.maxStores = Math.max(s.totals.maxStores, s.stores.length);
  P.checkAchievements(s).forEach(m => addLog(s, m));
  s.levelSeen.stores[st.id] = 1;
  P.ensureQuests(s);
  P.checkDistrictTitles(s).forEach(m => addLog(s, m));
  return null;
}
// 在真實地圖上選的位置開店：地塊（geo.js 的 lotFromSpot 算出來的）開店成功才寫進存檔。
// around：附近的空店面，之後對手可能來開在這裡
export const SPOT_GAP = 40; // 兩家店至少隔幾公尺
export function spotTaken(s, lot) {
  const hit = [...s.stores, ...s.rival.stores].map(o => lotById(s, o.lotId)).find(l => lotDist(l, lot) * TRADE_AREA < SPOT_GAP);
  return hit ? '這裡太靠近已經有的店了，換個位置' : null;
}
export function openStoreAt(s, lot, around = []) {
  const known = lotById(s, lot.id);
  const err = (lot.city !== s.cities.current && '要先切換到那個城市') || spotTaken(s, lot); if (err) return err;
  if (!known) s.lots.push(lot);
  const e = openStore(s, lot.id);
  if (e) { if (!known) s.lots.pop(); return e; }
  around.forEach(l => { if (!lotById(s, l.id)) s.lots.push(l); });
  return null;
}
// 收購對手關門的舊店：價格含整套設備（免費套用建議配置），口碑從 BUYOUT_RULES.rep 開始（老客人還記得這裡）
export function buyoutStore(s, lotId) {
  const b = buyoutFor(s, lotId); if (!b) return '這裡沒有可以收購的店';
  if (s.cash < b.price) return `資金不足，需要 $${fmt(b.price)}`;
  const err = openStore(s, lotId, b.price); if (err) return err;
  const st = s.stores[s.stores.length - 1];
  applyTemplate(s, st, true); st.rep = BUYOUT_RULES.rep;
  s.buyouts = s.buyouts.filter(x => x !== b);
  addLog(s, `🤝 收購了${RIVAL_NAME}的舊店面（${lotById(s, lotId).name}），設備直接沿用`);
  return null;
}
export function storeName(s, st) {
  const lot = lotById(s, st.lotId); const C = CITIES[lot.city] || CITIES[HOME_CITY];
  return (s.stores.indexOf(st) === 0 ? '總店' : `${s.stores.indexOf(st) + 1} 號店`) + `（${C.short}${lot.area || ''}・${DISTRICTS[lot.district].name}）`;
}

// ---------- 店面擺設（格子與動線的計算在 grid.js） ----------
export function placeFixture(s, st, type, x, z, rot, free = false) {
  const err = canPlace(st, type, x, z, rot); if (err) return err;
  const F = FIXTURES[type];
  if (F.service && st.fixtures.some(f => f.type === type)) return `${F.name}一家店一台就夠了`;
  if (!free) { if (s.cash < F.cost) return '資金不足'; s.cash -= F.cost; }
  // 預設放進還沒擺的商品
  const shown = new Set(st.fixtures.flatMap(f => f.slots));
  const cands = PRODUCTS.filter(p => F.cats.includes(p.cat) && !p.season); // 季節商品要玩家自己選
  const slots = [];
  for (let i = 0; i < F.slots; i++) {
    const p = cands.find(c => !shown.has(c.id) && !slots.includes(c.id)) || cands[i % Math.max(1, cands.length)];
    slots.push(p ? p.id : null);
  }
  const f = { id: newId(s, 'f'), type, x, z, rot, slots, stock: slots.map(() => 0) };
  st.fixtures.push(f);
  return null;
}
export function moveFixture(st, fid, x, z, rot) {
  const f = st.fixtures.find(q => q.id === fid); if (!f) return '找不到';
  const err = canPlace(st, f.type, x, z, rot, fid); if (err) return err;
  Object.assign(f, { x, z, rot }); return null;
}
export function sellFixture(s, st, fid) {
  const f = st.fixtures.find(q => q.id === fid); if (!f) return '找不到';
  if (FIXTURES[f.type].fixed) return `${FIXTURES[f.type].name}是廠商合約設備，不能拆，只能移動`;
  f.slots.forEach((pid, i) => { if (pid) s.warehouse[pid] += f.stock[i] || 0; });
  s.cash += Math.round(FIXTURES[f.type].cost * 0.6);
  st.fixtures = st.fixtures.filter(q => q !== f);
  return null;
}
export function setSlot(s, st, fid, i, pid) {
  const f = st.fixtures.find(q => q.id === fid); if (!f) return;
  if (f.slots[i] && f.stock[i]) s.warehouse[f.slots[i]] += f.stock[i];
  f.slots[i] = pid || null; f.stock[i] = 0;
}

// 範本：幫玩家擺一套可以直接營業的配置。服務設施（ATM、包裹櫃……）留在原位不動（全額退費只退商品設備）
// free：不花錢（收購舊店時用）
export function applyTemplate(s, st, free = false) {
  const keep = st.fixtures.filter(f => FIXTURES[f.type].service);
  const drop = st.fixtures.filter(f => !FIXTURES[f.type].service);
  drop.forEach(f => f.slots.forEach((pid, i) => { if (pid) s.warehouse[pid] += f.stock[i] || 0; }));
  s.cash += drop.reduce((a, f) => a + FIXTURES[f.type].cost, 0); st.fixtures = keep;
  const W = st.w, D = st.d, dx = st.door;
  const tryPut = (type, x, z, rot) => {
    if (canPlace(st, type, x, z, rot)) return false;
    const before = new Set(checkLayout(st).bad);
    if (placeFixture(s, st, type, x, z, rot, free)) return false; // 錢不夠
    const chk = checkLayout(st);
    const f = st.fixtures[st.fixtures.length - 1];
    // 這一座讓某些設備（包含自己）變成走不到／沒貼櫃台：撤掉、全額退
    if (chk.bad.some(id => !before.has(id)) && !FIXTURES[type].isCounter) { st.fixtures.pop(); if (!free) s.cash += FIXTURES[type].cost; return false; }
    return true;
  };
  // 收銀櫃台：門的右手邊，面向店內
  tryPut('counter', dx + 3, D - 2, 2);
  tryPut('hot', dx + 2, D - 2, 2);
  tryPut('coffee', dx + 5, D - 2, 2);
  // 後牆：冷藏櫃與鮮食櫃
  const back = ['fridge', 'fridge', 'chiller', 'fridge', 'chiller', 'fridge'];
  for (let x = 0, i = 0; x + 1 < W; x += 2, i++) tryPut(back[i % back.length], x, 0, 0);
  // 中島貨架
  const xs = W >= 11 ? [1, 3, 6, 8] : W >= 9 ? [1, 3, 6] : [1, 4];
  xs.forEach(x => { if (D >= 7) { tryPut('shelf', x, 2, 2); tryPut('shelf', x, 3, 0); } else tryPut('shelf', x, 2, 0); });
  // 門邊：冰櫃與書報
  tryPut('freezer', 0, D - 3, 1) || tryPut('freezer', 0, D - 2, 0);
  tryPut('rack', dx - 1, D - 1, 2) || tryPut('rack', 0, D - 1, 1);
  if (W >= 11) tryPut('shelf', W - 1, 2, 3);
  return checkLayout(st);
}

// 照另一家店擺：貨架、陳列的商品、售價都複製過去。店面大小不同時，靠左靠右、靠裡靠外的相對位置照舊，放不下的略過
// 舊設備（服務設施除外）全額退，新設備照價買。回傳 { put, skip, ok }
export function copyLayout(s, from, to) {
  const drop = to.fixtures.filter(f => !FIXTURES[f.type].service); drop.forEach(f => f.slots.forEach((pid, i) => { if (pid) s.warehouse[pid] += f.stock[i] || 0; }));
  s.cash += drop.reduce((a, f) => a + FIXTURES[f.type].cost, 0); to.fixtures = to.fixtures.filter(f => FIXTURES[f.type].service); to.prices = { ...from.prices };
  const list = from.fixtures.filter(f => !FIXTURES[f.type].service).sort((a, b) => !!FIXTURES[b.type].isCounter - !!FIXTURES[a.type].isCounter); let put = 0;
  for (const f of list) {
    const [w, d] = fixtureSize(f); const front = f.z + d / 2 > from.d / 2;
    const xs = [f.x - from.door + to.door, f.x + w / 2 < from.w / 2 ? f.x : f.x + to.w - from.w]; if (!front) xs.reverse(); // 前半的設備（櫃台那一排）跟著門走，後半跟著牆走
    const z = front ? f.z + to.d - from.d : f.z; const n = to.fixtures.length, before = new Set(checkLayout(to).bad);
    for (const x of new Set(xs)) {
      if (placeFixture(s, to, f.type, x, z, f.rot)) continue;
      if (!FIXTURES[f.type].isCounter && checkLayout(to).bad.some(id => !before.has(id))) { to.fixtures.pop(); s.cash += FIXTURES[f.type].cost; continue; }
      to.fixtures[n].slots = f.slots.slice(); put++; break;
    }
  }
  return { put, skip: list.length - put, ok: checkLayout(to).ok };
}
// 這家店現在有什麼要處理的（報表的分店總覽用）：[{ tab, text }]，嚴重的在前面
export function storeIssues(s, st) {
  const out = [], R = st.last, add = (tab, text) => out.push({ tab, text });
  if (!checkLayout(st).ok) add('fixture', '擺設有問題');
  const empty = st.schedule.filter(sh => !sh.length).length; if (empty) add('staff', `${empty} 班沒人`);
  if (R?.cust > 0) {
    if (R.mood.angry > R.cust * 0.08) add('staff', `${R.mood.angry} 人排太久走掉`);
    if (R.outN > R.cust * 0.12) add('stock', `缺貨 ${R.outN} 次`);
    if (R.mood.pricey > R.cust * 0.15) add('price', `${R.mood.pricey} 人嫌貴`);
  }
  const sad = s.staff.filter(p => p.mood < MOOD_WARN && st.schedule.some(sh => sh.includes(p.id))).length; if (sad) add('staff', `${sad} 人心情很差`);
  return out;
}

// ---------- 員工 ----------
export function newStaff(s, q = 0) {
  const st = () => clamp(rint(1, 3) + (rand() < 0.15 + q * 0.2 ? 1 : 0) + q, 1, 5);
  const p = { id: newId(s, 'p'), name: pick(SURNAMES) + pick(GIVEN), sta: st(), spd: st(), fri: st(), care: st(), mood: rint(55, 75), days: 0, trained: -1 };
  p.trait = rand() < 0.75 ? pick(Object.keys(TRAITS)) : null;
  const sum = p.sta + p.spd + p.fri + p.care;
  p.expect = Math.max(MIN_WAGE, Math.round(MIN_WAGE + (sum - 6) * 9 + rnd(0, 18) - (p.trait === 'student' ? 14 : 0)));
  p.wage = p.expect;
  p.look = { hair: pick(['#2b1d14', '#1a1a1a', '#6b3f22', '#b9813a', '#7a7a7a']), skin: pick(['#f6d3b0', '#efc39b', '#e2ae84']), female: rand() < 0.5 };
  p.career = P.blankCareer();
  return p;
}
export const staffLevel = (p) => (p.sta + p.spd + p.fri + p.care) / 4;
export const staffStore = (s, pid) => s.stores.find(st => st.schedule.some(sh => sh.includes(pid)));
export function hire(s, pid) {
  const i = s.candidates.findIndex(c => c.id === pid); if (i < 0) return '找不到';
  if (s.staff.length >= 8 * Math.max(1, s.stores.length) + 2) return '人太多了，先開分店吧';
  const p = s.candidates.splice(i, 1)[0]; p.career.joined = s.day;
  s.staff.push(p); return null;
}
export function fireStaff(s, pid, why = 'fired') {
  const p = s.staff.find(x => x.id === pid); if (p) P.recordDeparture(s, p, why);
  X.clearManager(s, pid);
  s.stores.forEach(st => st.schedule = st.schedule.map(sh => sh.filter(x => x !== pid)));
  s.staff = s.staff.filter(p => p.id !== pid);
}
export function toggleShift(s, st, shift, pid) {
  const p = s.staff.find(x => x.id === pid); if (!p) return;
  const sh = st.schedule[shift];
  if (sh.includes(pid)) { st.schedule[shift] = sh.filter(x => x !== pid); return null; }
  const other = staffStore(s, pid);
  if (other && other !== st) return `${p.name} 已經排在 ${storeName(s, other)}，一個人只能待一家店`;
  if (shift === 2 && p.trait === 'student') return '工讀生不能排大夜班';
  if (sh.length >= 3) return '一班最多 3 個人';
  sh.push(pid); return null;
}
// 幫忙排班：空著的班次先用沒排班的員工，不夠就從應徵者裡錄取平均能力最好的。回傳 { hired, left }（left＝還缺人的班數）
export function autoStaff(s, st) {
  let hired = 0;
  for (const shift of [2, 0, 1]) { // 大夜最難找人（工讀生不能排），先排
    if (st.schedule[shift].length) continue;
    const ok = (p) => !(shift === 2 && p.trait === 'student'), best = (a, b) => staffLevel(b) - staffLevel(a);
    let p = s.staff.filter(x => !staffStore(s, x.id) && ok(x)).sort(best)[0];
    if (!p) { const c = s.candidates.filter(ok).sort(best)[0]; if (c && !hire(s, c.id)) { p = c; hired++; } }
    if (p) toggleShift(s, st, shift, p.id);
  }
  return { hired, left: st.schedule.filter(sh => !sh.length).length };
}
export const trainCost = (p, k) => 6000 * p[k];
export function train(s, pid, k) {
  const p = s.staff.find(x => x.id === pid); if (!p) return;
  if (p.trained === s.day) return '這週已經訓練過了';
  if (p[k] >= 5) return '已經滿級';
  const c = trainCost(p, k); if (s.cash < c) return '資金不足';
  s.cash -= c; s.ledger.train += c; p[k]++; p.trained = s.day; p.mood = clamp(p.mood + 4, 0, 100); p.expect += 8;
  return null;
}
export function bonus(s, pid) {
  const p = s.staff.find(x => x.id === pid); if (!p) return;
  if (s.cash < 5000) return '資金不足';
  s.cash -= 5000; s.ledger.other += 5000; p.mood = clamp(p.mood + 15, 0, 100); return null;
}
// 徵才：normal＝普通刊登（跟以前一樣），gold＝金牌獵才（貴、人少、品質好；15% 機會是更高一級的人才）
export function jobAd(s, kind = 'normal') {
  const A = JOB_ADS[kind]; if (!A) return '沒有這種徵才方式';
  if (s.cash < A.cost) return '資金不足';
  if (s.candidates.length >= 14) return '應徵者已經夠多了';
  s.cash -= A.cost; s.ledger.other += A.cost;
  for (let i = 0; i < A.n; i++) s.candidates.push(newStaff(s, kind === 'gold' ? (rand() < 0.15 ? 2 : 1) : rand() < 0.25 ? 1 : 0));
  return null;
}

// ---------- 進貨 ----------
export const whUsed = (s) => PRODUCTS.reduce((a, p) => a + s.warehouse[p.id], 0);
export function buy(s, pid, qty) {
  if (!inSeason(pid, s.month)) return `${PROD[pid].name}不是當季商品，進不到貨`;
  qty = Math.min(Math.floor(qty), s.whCap - whUsed(s));
  if (qty <= 0) return '倉庫滿了';
  const c = PROD[pid].cost;
  if (s.cash < c * qty) qty = Math.floor(s.cash / c);
  if (qty <= 0) return '資金不足';
  s.cash -= c * qty; s.warehouse[pid] += qty; return null;
}
export function soldEverywhere(s) { const set = new Set(); s.stores.forEach(st => st.fixtures.forEach(f => f.slots.forEach(p => p && set.add(p)))); return set; }
export function suggest(s, pid) {
  if (!inSeason(pid, s.month) || !soldEverywhere(s).has(pid)) return 0;
  const shelf = s.stores.reduce((a, st) => a + st.fixtures.reduce((b, f) => b + f.slots.reduce((c, q, i) => c + (q === pid ? f.stock[i] : 0), 0), 0), 0);
  const cap = s.stores.reduce((a, st) => a + st.fixtures.reduce((b, f) => b + f.slots.reduce((c, q) => c + (q === pid ? FIXTURES[f.type].cap : 0), 0), 0), 0);
  const last = s.lastSold?.[pid];
  let want = last != null ? Math.ceil((last + (s.lastMissed?.[pid] || 0) * 0.7) * 1.15) : Math.ceil(cap * 1.6);
  // 剛開的分店還沒有賣量可以參考，照它的陳列量另外多備一份
  if (last != null) want += Math.ceil(s.stores.reduce((q, st) => q + (st.last ? 0 : st.fixtures.reduce((b, f) => b + f.slots.filter(x => x === pid).length * FIXTURES[f.type].cap, 0)), 0) * 1.6);
  want = Math.max(want, cap);
  const b = boostsFor(s);
  want = Math.ceil(want * (b[pid] || 1) / (s.lastBoost?.[pid] || 1));
  return Math.max(0, want - s.warehouse[pid] - shelf);
}
// keep：手上至少留多少現金不拿去進貨
export function autoBuy(s, keep = 0) {
  let spent = 0; s.cash -= keep; const before = s.cash; let msg = null;
  for (const p of PRODUCTS) { const q = suggest(s, p.id); if (q) { const e = buy(s, p.id, q); if (e) { msg = e; if (e === '資金不足') break; } } }
  spent = before - s.cash; s.cash += keep; return { spent, msg };
}
// 開門前自動補貨（s.autoStock 打開時）；月底那週先把房租留下來
export function autoRestock(s) {
  if (!s.autoStock) return null;
  return autoBuy(s, s.week === 4 ? s.stores.reduce((a, st) => a + lotById(s, st.lotId).rent, 0) : 0);
}
export const whUpCost = (s) => 60000 + (s.whCap - 6000) * 10;
export function upgradeWarehouse(s) { const c = whUpCost(s); if (s.cash < c) return '資金不足'; s.cash -= c; s.whCap += 3000; return null; }

// ---------- 天氣節慶 ----------
export function rollWeather(m) {
  const r = rand(); const summer = m >= 6 && m <= 9, winter = m === 12 || m <= 2;
  if (summer && r < 0.08) return 'typhoon';
  if (summer && r < 0.35) return 'hot';
  if (winter && r < 0.2) return 'cold';
  if (r < 0.55) return 'sun';
  if (r < 0.75) return 'cloud';
  return 'rain';
}
// 這週的節慶（第一個；同一週有好幾個時加成都算，見 activeFestivals）
export const festival = (s) => activeFestivals(s)[0] || null;
export function boostsFor(s) {
  const b = {}; const mul = (src) => { if (src) for (const k in src) b[k] = (b[k] || 1) * src[k]; };
  const m = s.month;
  if (m >= 6 && m <= 9) mul({ water: 1.4, tea: 1.3, soda: 1.3, popsicle: 2, icecream: 1.6, oden: 0.5 });
  if (m === 12 || m <= 2) mul({ oden: 1.8, egg: 1.4, coffee: 1.2, popsicle: 0.4, icecream: 0.5 });
  mul(WEATHER[s.weather].boost); mul(festivalBoost(activeFestivals(s)).boost); mul(promoEffect(s).boost);
  PRODUCTS.forEach(p => { if (p.season && !inSeason(p.id, m)) b[p.id] = OFF_SEASON_BOOST; }); // 過季：節慶加成也不算
  return b;
}

// ---------- 價格與口碑 ----------
// 購買意願曲線的控制點 [售價／行情, 機率, 斜率]，中間用 Hermite 曲線平滑相接，漲一點點價不會突然掉客
const BUY_CURVE = [[0.85, 1, 0], [1.0, 0.94, -0.75], [1.35, 0.555, -1.2], [1.8, 0, 0]];
export function buyProb(ratio) {
  if (ratio <= BUY_CURVE[0][0]) return 1;
  for (let i = 1; i < BUY_CURVE.length; i++) {
    const [x1, y1, m1] = BUY_CURVE[i]; if (ratio > x1) continue;
    const [x0, y0, m0] = BUY_CURVE[i - 1]; const h = x1 - x0, t = (ratio - x0) / h;
    return y0 + t * t * (3 - 2 * t) * (y1 - y0) + t * (1 - t) * h * ((1 - t) * m0 - t * m1);
  }
  return 0;
}
export function priceIndex(st) {
  const shown = [...new Set(st.fixtures.flatMap(f => f.slots).filter(Boolean))];
  if (!shown.length) return 1;
  return shown.reduce((a, id) => a + st.prices[id] / PROD[id].ref, 0) / shown.length;
}
const repMult = (rep) => 0.6 + rep / 100 * 0.8;
function storeScore(st) { return repMult(st.rep) * clamp(1 + (1.05 - priceIndex(st)) * 0.8, 0.7, 1.3); }
const rivalScore = (r) => repMult(r.rep) * clamp(1 + (1.05 - r.price) * 0.8, 0.7, 1.3) * (r.hit > 0 ? RIVAL_RULES.hitK : 1);

export function storeTraffic(s, st) {
  const lot = lotById(s, st.lotId); const me = storeScore(st);
  let comp = 0;
  s.stores.forEach(o => { if (o !== st && cheb(lotById(s, o.lotId), lot) <= 1) comp += storeScore(o) * 0.6; });
  s.rival.stores.forEach(r => { if (cheb(lotById(s, r.lotId), lot) <= 1) comp += rivalScore(r) * 0.6; });
  const share = comp ? Math.min(1, me / (me + comp) * 1.35) : 1;
  // 等級與裝飾的人流加成都很小、有上限（見 data.js LEVEL_BONUS、DECOR_RULES）
  const bonus = 1 + levelTrafficBonus(s, st) + decorBonus(st).traffic;
  return Math.round(lot.traffic * Math.min(1.4, me) * share * WEATHER[s.weather].traffic * festivalBoost(activeFestivals(s)).traffic * (st.harass ? 0.85 : 1) * bonus * promoEffect(s).traffic);
}

// ---------- 服務設施（ATM、包裹櫃、座位區、事務機） ----------
// 擺得好（走得到）的才算；每種只算一台。traffic＋byType[客群] 合計有上限；rep 也有上限
export function serviceBonus(st, bad = checkLayout(st).bad) {
  const badSet = new Set(bad); const out = { traffic: 0, byType: {}, rep: 0, list: [] };
  const seen = new Set();
  st.fixtures.forEach(f => {
    const S = SERVICES[f.type]; if (!S || badSet.has(f.id) || seen.has(f.type)) return;
    seen.add(f.type); out.list.push(f); out.traffic += S.traffic || 0; out.rep += S.rep || 0;
    for (const k in S.byType) out.byType[k] = (out.byType[k] || 0) + S.byType[k];
  });
  out.rep = Math.min(SERVICE_RULES.repCap, out.rep);
  out.mult = (type) => 1 + Math.min(SERVICE_RULES.cap, out.traffic + (out.byType[type] || 0));
  return out;
}

// ---------- 一天的營業模擬 ----------
const STEP = 0.18;     // 走一格要幾分鐘
const DAY_MIN = 1440;  // 06:00 開始的 24 小時
const shiftOf = (t) => t < 480 ? 0 : t < 960 ? 1 : 2;
const hourToT = (h) => ((h - 6 + 24) % 24) * 60;

export function simulateStore(s, st, boosts) {
  const lot = lotById(s, st.lotId); const D = DISTRICTS[lot.district];
  // 地方特色：這個城市的店有幾樣商品特別好賣（台北沒有，舊存檔的結果不變）
  const cb = CITIES[lot.city]?.boost;
  if (cb) { boosts = { ...boosts }; for (const k in cb) boosts[k] = (boosts[k] || 1) * cb[k]; }
  const promo = promoEffect(s); const price = Object.fromEntries(Object.entries(st.prices).map(([k, v]) => [k, promo.price === 1 ? v : Math.max(1, Math.round(v * promo.price))])); // 這週實際的結帳價
  const layout = checkLayout(st);
  const badSet = new Set(layout.bad);
  const nav = navOf(st); const { grid, entry } = nav;
  const outside = [st.door, st.d + 1];
  const staffById = Object.fromEntries(s.staff.map(p => [p.id, p]));
  const sched = st.schedule.map(sh => sh.map(id => staffById[id]).filter(Boolean));
  // 遲到：常遲到的人有 30% 機率晚一小時
  const lateMap = {}; sched.forEach(sh => sh.forEach(p => { if (p.trait === 'late' && rand() < 0.3) lateMap[p.id] = true; }));
  const onDuty = (t) => { const sh = shiftOf(t); return sched[sh].filter(p => !(lateMap[p.id] && t - sh * 480 < 60)); };

  // 設備資訊
  const counters = st.fixtures.filter(f => FIXTURES[f.type].isCounter && !badSet.has(f.id));
  const counterAcc = counters.map(c => accessCells(c).find(([x, z]) => grid.ok(x, z)) || accessCells(c)[0]);
  const live = st.fixtures.filter(f => !FIXTURES[f.type].isCounter && !badSet.has(f.id));
  const accOf = new Map(); // 走道格 → 面對它的設備
  live.forEach(f => accessCells(f).forEach(c => { const k = key(...c); if (!accOf.has(k)) accOf.set(k, []); accOf.get(k).push(f); }));
  const nearCounter = new Set();
  live.forEach(f => { if (accessCells(f).some(([x, z]) => counterAcc.some(([cx, cz]) => Math.abs(cx - x) + Math.abs(cz - z) <= 2))) nearCounter.add(f.id); });
  const nearDoor = new Set();
  live.forEach(f => { if (accessCells(f).some(([x, z]) => Math.abs(x - entry[0]) + Math.abs(z - entry[1]) <= 3)) nearDoor.add(f.id); });
  const where = {}; // 商品 → [{f, i}]
  live.forEach(f => f.slots.forEach((pid, i) => { if (pid) (where[pid] ||= []).push({ f, i }); }));
  // 有陳列的當季商品：會吸引一些客人特地來買（沒擺就不會多抽亂數，原本的營業結果不變）
  const seasonal = Object.keys(where).filter(pid => PROD[pid].season && inSeason(pid, s.month)).sort();
  // 開店前把架子補滿
  const cap = (f) => FIXTURES[f.type].cap;
  live.forEach(f => f.slots.forEach((pid, i) => { if (!pid) return; const need = cap(f) - f.stock[i]; const g = Math.min(need, s.warehouse[pid]); f.stock[i] += g; s.warehouse[pid] -= g; }));

  // 補貨（店員有空時從倉庫補）
  let lastT = 0, restockPool = 0; let restocked = 0;
  // 待補清單：只有賣到七成以下的陳列位才排進來，用最小堆積依「剩餘比例」取最空的（同比例照擺設順序）
  const slotOf = new Map(); let slotN = 0;
  live.forEach(f => f.slots.forEach((pid, i) => { if (pid) slotOf.set(f.id + ':' + i, { f, i, pid, n: slotN++, at: -1 }); }));
  const ratioOf = (sl) => sl.f.stock[sl.i] / cap(sl.f);
  const lowHeap = makeHeap((a, b) => ratioOf(a) - ratioOf(b) || a.n - b.n);
  // 已經在堆積裡的一定要重新浮動，否則庫存變少後順序會壞掉
  const markLow = (sl) => { if (sl.at >= 0 || (ratioOf(sl) < 0.7 && s.warehouse[sl.pid] > 0)) lowHeap.put(sl); };
  slotOf.forEach(markLow);
  const dirty = new Set(); // 上次快照後庫存有變的設備
  function restockUntil(t) {
    for (let m = lastT; m < t; m += 10) {
      const span = Math.min(10, t - m);
      restockPool += onDuty(m).reduce((a, p) => a + (0.25 + 0.1 * p.care) * (p.trait === 'quick' ? 2 : 1), 0) * span;
    }
    lastT = t;
    while (restockPool >= 1) {
      const sl = lowHeap.pop();
      if (!sl) { restockPool = Math.min(restockPool, 30); break; }
      const g = Math.min(Math.floor(restockPool), cap(sl.f) - sl.f.stock[sl.i], s.warehouse[sl.pid]);
      if (g <= 0) continue; // 倉庫被同商品的別格補光了（營業中不會再進貨），不用再排
      sl.f.stock[sl.i] += g; s.warehouse[sl.pid] -= g; restockPool -= g; restocked += g; dirty.add(sl.f);
      markLow(sl);
    }
  }

  // 產生客人
  const traffic = layout.ok || counters.length ? storeTraffic(s, st) : 0;
  const arrivals = [];
  // 服務設施多帶來的客人：每個客群照比例多來幾位，他們會先走去用設施（沒有設施時跟以前完全一樣）
  const svc = serviceBonus(st, layout.bad);
  for (const [type, share] of Object.entries(D.mix)) {
    const T = CUSTOMER_TYPES[type];
    const x = traffic * share * promo.mix(type) * rnd(0.92, 1.08);
    const base = Math.round(x), n = svc.list.length ? Math.round(x * svc.mult(type)) : base;
    for (let i = 0; i < n; i++) {
      const h = weighted(T.hours.map((w, hh) => [hh, w]));
      arrivals.push({ type, t: hourToT(h) + rand() * 60, svc: i >= base });
    }
  }
  // 每個客群要去哪一台：對這個客群加成最大的那台（沒有就第一台）
  const svcFor = (type) => svc.list.slice().sort((a, b) => (SERVICES[b.type].byType[type] || 0) - (SERVICES[a.type].byType[type] || 0))[0];
  arrivals.sort((a, b) => a.t - b.t);

  const R = {
    traffic, cust: 0, served: 0, closed: 0, rev: 0, cogs: 0, items: 0, impulse: 0, planned: 0,
    mood: { happy: 0, ok: 0, pricey: 0, out: 0, angry: 0, none: 0 }, byType: {}, sold: {}, missed: {}, notSold: {},
    fixSales: {}, waitSum: 0, waits: 0, shiftCust: [0, 0, 0], outN: 0, outLost: 0, queueLost: 0, svcUse: 0,
  };
  const customers = [];
  const snapshots = [];
  let snapT = 0;
  // 第一張存全部貨架，之後只存跟上一張比有變的
  const snap = (t, list) => { snapshots.push({ t, stock: Object.fromEntries([...list].map(f => [f.id, f.stock.slice()])) }); dirty.clear(); };
  snap(0, live);

  for (const a of arrivals) {
    while (snapT + 60 <= a.t) { snapT += 60; restockUntil(snapT); snap(snapT, dirty); }
    restockUntil(a.t);
    const T = CUSTOMER_TYPES[a.type];
    R.cust++; R.byType[a.type] = (R.byType[a.type] || 0) + 1;
    if (!onDuty(a.t).length || !counters.length) { R.closed++; continue; }
    R.shiftCust[shiftOf(a.t)]++;
    // 想買什麼
    const likes = Object.entries(T.like).map(([pid, w]) => [pid, w * (boosts[pid] || 1)]);
    const nWant = 1 + (rand() < 0.45 * T.spend ? 1 : 0) + (rand() < 0.15 * T.spend ? 1 : 0);
    const wants = []; for (let i = 0; i < nWant; i++) { const p = weighted(likes); if (!wants.includes(p)) wants.push(p); }
    for (const pid of seasonal) if (rand() < SEASON_WANT * (PROD[pid].fans[a.type] || 0) * (boosts[pid] || 1) && !wants.includes(pid)) wants.push(pid);
    const c = { type: a.type, t0: a.t, path: [], emotes: [], bought: [], planned: wants.length, wants, lack: [] };
    const visited = new Set(); let impulseN = 0, notFound = 0, outN = 0, priceyN = 0;
    let cur = entry; let t = a.t;
    c.path.push([t, outside[0], outside[1]]); t += 0.4; c.path.push([t, cur[0], cur[1]]);
    // 決定行程
    const stops = [];
    wants.forEach(pid => {
      const locs = where[pid];
      if (!locs) { notFound++; c.lack.push(pid); R.notSold[pid] = (R.notSold[pid] || 0) + 1; return; }
      const withStock = locs.filter(l => l.f.stock[l.i] > 0);
      const pool = withStock.length ? withStock : locs;
      let best = pool[0], bd = 1e9;
      pool.forEach(l => { const { d } = nav.toFixture(entry, l.f); if (d < bd) { bd = d; best = l; } });
      stops.push({ pid, f: best.f, i: best.i, planned: true });
    });
    if (a.svc) { stops.push({ f: svcFor(a.type), browse: true }); R.svcUse++; }
    if (rand() < T.browse && live.length) stops.push({ f: pick(live), browse: true });
    // 依距離排序（就近先拿）
    const ordered = []; let from = cur; const rest = stops.slice();
    while (rest.length) {
      let bi = 0, bd = 1e9;
      rest.forEach((sp, i) => { const { d } = nav.toFixture(from, sp.f); if (d < bd) { bd = d; bi = i; } });
      const sp = rest.splice(bi, 1)[0]; sp.acc = nav.toFixture(from, sp.f).cell; if (sp.acc) { ordered.push(sp); from = sp.acc; }
    }
    const tryImpulse = (cell) => {
      const fs = accOf.get(key(...cell)); if (!fs) return;
      for (const f of fs) {
        if (visited.has(f.id)) continue; visited.add(f.id);
        f.slots.forEach((pid, i) => {
          if (!pid || impulseN >= 2 || f.stock[i] <= 0 || wants.includes(pid)) return;
          const P = PROD[pid];
          let p = 0.03 * P.impulse * ((T.like[pid] || 0) * 0.6 + 0.4) * TIER_MULT[FIXTURES[f.type].tiers[i]] * (boosts[pid] || 1);
          if (nearCounter.has(f.id) && P.impulseZone) p *= 2.4; else if (nearCounter.has(f.id)) p *= 1.3;
          if (nearDoor.has(f.id)) p *= 1.15;
          p *= buyProb(price[pid] / P.ref * (0.6 + 0.4 * T.sens) - (st.rep - 50) / 400);
          if (rand() < p) { impulseN++; take(f, i, pid, true); }
        });
      }
    };
    const take = (f, i, pid, imp) => {
      f.stock[i]--; dirty.add(f); markLow(slotOf.get(f.id + ':' + i)); c.bought.push({ pid, price: price[pid], f: f.id, imp });
      c.emotes.push([t, imp ? '✨' : '🛒']);
    };
    const walk = (to) => {
      const steps = pathFrom(nav.from(cur), cur, to);
      for (const stp of steps) { t += STEP; c.path.push([t, stp[0], stp[1]]); tryImpulse(stp); }
      cur = to;
    };
    tryImpulse(cur);
    for (const sp of ordered) {
      walk(sp.acc); t += sp.browse ? 0.8 : 0.5; c.path.push([t, cur[0], cur[1]]);
      if (sp.browse) { tryImpulse(cur); continue; }
      visited.add(sp.f.id);
      const P = PROD[sp.pid];
      if (sp.f.stock[sp.i] <= 0) { outN++; R.missed[sp.pid] = (R.missed[sp.pid] || 0) + 1; R.outN++; R.outLost += price[sp.pid]; c.emotes.push([t, '😞']); continue; }
      const ratio = price[sp.pid] / P.ref * (0.55 + 0.45 * T.sens) - (st.rep - 50) / 400;
      const pr = buyProb(ratio) * (FIXTURES[sp.f.type].tiers[sp.i] === 'low' ? 0.96 : 1);
      if (rand() < pr) take(sp.f, sp.i, sp.pid, false);
      else { priceyN++; c.emotes.push([t, '❓']); }
      // 在架前也可能順手拿同一座的其他東西
      sp.f.slots.forEach((pid, i) => {
        if (!pid || pid === sp.pid || impulseN >= 2 || sp.f.stock[i] <= 0 || wants.includes(pid)) return;
        if (rand() < 0.04 * PROD[pid].impulse * TIER_MULT[FIXTURES[sp.f.type].tiers[i]] * buyProb(price[pid] / PROD[pid].ref)) { impulseN++; take(sp.f, i, pid, true); }
      });
    }
    // 去結帳或直接離開
    if (c.bought.length) {
      const b = nav.from(cur); let ci = 0, bd = 1e9;
      counterAcc.forEach((ac, i) => { const d = b.dist.get(key(...ac)); if (d != null && d < bd) { bd = d; ci = i; } });
      walk(counterAcc[ci]); c.counter = ci; c.arrive = t;
    } else {
      walk(entry); t += 0.4; c.path.push([t, outside[0], outside[1]]); c.t1 = t;
    }
    c.notFound = notFound; c.outN = outN; c.priceyN = priceyN; c.impulseN = impulseN;
    customers.push(c);
  }
  restockUntil(DAY_MIN);
  snap(DAY_MIN, dirty);

  // 排隊結帳
  const regFree = counters.map(() => 0);
  const queue = customers.filter(c => c.arrive != null).sort((a, b) => a.arrive - b.arrive);
  for (const c of queue) {
    const T = CUSTOMER_TYPES[c.type];
    const duty = onDuty(c.arrive).slice().sort((a, b) => b.spd - a.spd);
    const open = Math.max(1, Math.min(counters.length, duty.length));
    let ri = c.counter < open ? c.counter : 0;
    for (let i = 0; i < open; i++) if (regFree[i] < regFree[ri]) ri = i;
    const cashier = duty[ri] || duty[0];
    const start = Math.max(c.arrive, regFree[ri]);
    const wait = start - c.arrive;
    const friTol = cashier ? 1 + (cashier.fri - 3) * 0.08 + (cashier.trait === 'smile' ? 0.15 : 0) : 1;
    c.register = ri; c.cashier = cashier?.name;
    if (!cashier || wait > T.patience * friTol) {
      // 等太久，東西放回去就走
      c.angry = true; c.start = c.arrive + Math.min(wait, T.patience * friTol); c.end = c.start;
      c.bought.forEach(b => { const f = st.fixtures.find(q => q.id === b.f); const i = f.slots.indexOf(b.pid); if (i >= 0) f.stock[i]++; });
      c.emotes.push([c.end, '💢']);
    } else {
      const svc = (1.5 - 0.2 * (cashier.spd)) + 0.12 * c.bought.length + (c.bought.some(b => b.pid === 'coffee') ? 0.9 : 0) + (c.bought.some(b => PROD[b.pid].cat === 'hot') ? 0.3 : 0);
      c.start = start; c.end = start + Math.max(0.4, svc); regFree[ri] = c.end;
      R.waitSum += wait; R.waits++;
    }
    // 離開
    const steps = nav.toEntry(counterAcc[c.counter]);
    let t = c.end; c.leave = [];
    for (const stp of steps) { t += STEP; c.leave.push([t, stp[0], stp[1]]); }
    t += 0.4; c.leave.push([t, outside[0], outside[1]]); c.t1 = t;
  }

  // 結算每位客人
  for (const c of customers) {
    let mood;
    if (c.angry) { mood = 'angry'; R.queueLost += c.bought.reduce((a, b) => a + b.price, 0); }
    else if (c.outN && c.outN >= c.bought.length) mood = 'out';
    else if (c.priceyN && c.priceyN >= c.bought.length) mood = 'pricey';
    else if (!c.bought.length) mood = 'none';
    else {
      const avg = c.bought.reduce((a, b) => a + b.price / PROD[b.pid].ref, 0) / c.bought.length;
      const wait = (c.start ?? c.arrive) - c.arrive;
      mood = avg <= 1.02 && wait < 2 && !c.outN ? 'happy' : 'ok';
    }
    c.mood = mood; R.mood[mood]++;
    if (!c.angry && c.bought.length) {
      R.served++;
      c.bought.forEach(b => {
        const P = PROD[b.pid]; R.rev += b.price; R.cogs += P.cost; R.items++;
        R.sold[b.pid] = (R.sold[b.pid] || 0) + 1;
        const fs = (R.fixSales[b.f] ||= { rev: 0, n: 0, imp: 0 }); fs.rev += b.price; fs.n++; if (b.imp) { fs.imp++; R.impulse++; } else R.planned++;
      });
      c.emotes.push([c.end, { happy: '😄', ok: '🙂', pricey: '🙂', out: '😐', none: '🙂' }[mood]]);
    } else if (!c.angry && !c.bought.length) {
      c.emotes.push([c.t1 - 0.5, mood === 'out' ? '😞' : mood === 'pricey' ? '💸' : '😐']);
    }
  }
  R.restocked = restocked;
  R.layoutProblems = layout.problems;
  return { R, replay: { customers, snapshots, sched: sched.map(sh => sh.map(p => ({ id: p.id, name: p.name, look: p.look }))), counterAcc } };
}

// 一整天（＝一週）
export const WEEK = 7;
export function simulateDay(s) {
  const boosts = boostsFor(s);
  const report = { date: dateText(s), weather: s.weather, fest: activeFestivals(s).map(f => f.name).join('、') || null, stores: [], events: [], rev: 0, cogs: 0, wages: 0, spoil: 0 };
  P.ensureQuests(s);
  const shown = soldEverywhere(s); const day0 = s.day; const Rs = [];
  rivalDaily(s, report);
  const replays = {}; const sold = {}; const missed = {};
  for (const st of s.stores) {
    const { R, replay } = simulateStore(s, st, boosts);
    replays[st.id] = replay;
    // 口碑
    const n = Math.max(1, R.cust - R.closed);
    const M = R.mood;
    let d = (M.happy * 1 + M.ok * 0.35 - M.pricey * 0.4 - M.out * 0.8 - M.angry * 1.4 - M.none * 0.25) / n * 8;
    const ids = st.schedule.flat(); const team = s.staff.filter(p => ids.includes(p.id));
    if (team.length) d += (team.reduce((a, p) => a + p.fri + (p.trait === 'smile' ? 1 : 0), 0) / team.length - 3) * 0.5;
    if (R.closed > R.cust * 0.2) d -= 3;
    d += (50 - st.rep) * 0.03;
    d += decorBonus(st).rep; // 裝飾：每週一點點口碑
    d += serviceBonus(st).rep + X.managerRep(s, st); // 座位區、店長：也是一點點
    d += promoEffect(s).rep;
    d = clamp(d, -6, 6); st.rep = clamp(st.rep + d, 0, 100); R.repDelta = d;
    st.last = R; st.harass = 0; Rs.push(R);
    report.stores.push({ id: st.id, name: storeName(s, st), ...R });
    for (const k in R.sold) sold[k] = (sold[k] || 0) + R.sold[k];
    for (const k in R.missed) missed[k] = (missed[k] || 0) + R.missed[k];
    const M2 = s.stats; M2.cust += R.cust * WEEK; M2.closed += R.closed * WEEK; M2.served += R.served * WEEK; M2.rev += R.rev * WEEK;
    M2.outN += R.outN * WEEK; M2.outLost += R.outLost * WEEK; M2.queueN += M.angry * WEEK; M2.queueLost += R.queueLost * WEEK;
    report.rev += R.rev * WEEK; report.cogs += R.cogs * WEEK;
  }
  // 薪水（每班 8 小時 × 7 天）
  s.staff.forEach(p => { const n = s.stores.reduce((a, st) => a + st.schedule.filter(sh => sh.includes(p.id)).length, 0); report.wages += n * 8 * p.wage * WEEK; });
  // 報廢：熱食打烊全丟；鮮食架上與倉庫各壞 35%
  let spoil = 0;
  s.stores.forEach(st => st.fixtures.forEach(f => f.slots.forEach((pid, i) => {
    if (!pid) return; const P = PROD[pid];
    if (P.dayEnd) { spoil += f.stock[i] * P.cost; f.stock[i] = 0; }
    else if (P.perish) { const k = Math.floor(f.stock[i] * 0.35); spoil += k * P.cost; f.stock[i] -= k; }
  })));
  PRODUCTS.forEach(P => { if (P.perish || P.dayEnd) { const k = Math.floor(s.warehouse[P.id] * (P.dayEnd ? 0.15 : 0.35)); spoil += k * P.cost; s.warehouse[P.id] -= k; } });
  // 「一天代表一週」：畫面上看到的是代表性的一天，其餘六天由廠商自動補同樣的貨
  report.spoil = spoil * WEEK; s.stats.spoil += report.spoil;
  const dayCogs = report.cogs / WEEK;
  s.cash += report.rev - dayCogs * (WEEK - 1) - spoil * (WEEK - 1) - report.wages;
  Object.assign(s.ledger, { rev: s.ledger.rev + report.rev, cogs: s.ledger.cogs + report.cogs, wages: s.ledger.wages + report.wages, spoil: s.ledger.spoil + report.spoil });
  report.profit = report.rev - report.cogs - report.wages - report.spoil;
  report.promo = endPromo(s); endEvents(s);
  s.lastSold = sold; s.lastMissed = missed; s.lastBoost = boosts;

  recordTrend(s, report); report.stars = recordStars(s).map(x => ({ id: x.st.id, name: storeName(s, x.st), stars: x.stars, decor: x.decor }));
  report.stars.forEach(x => addLog(s, `⭐ ${x.name} 評鑑拿到 ${x.stars} 顆星`));
  staffEndOfDay(s, report);
  // 圖鑑、任務進度與結算（獎金在月底付房租之前入帳）
  P.recordWeek(s, { Rs, sold, missed, shown, day: day0 }).forEach(m => { report.events.push(m); addLog(s, m); });

  s.day++;
  let month = null;
  if (s.week === 4) { month = endMonth(s); s.week = 1; s.month++; if (s.month > 12) { s.month = 1; s.year++; } } else s.week++;
  s.rival.stores.forEach(r => { if (r.hit) r.hit--; }); // 月底結算完才扣：最後一週的效果也要算進這個月
  P.afterAdvance(s, month).forEach(m => { report.events.push(m); addLog(s, m); });
  report.levelUps = levelUps(s); report.levelUps.forEach(u => { report.events.push(u.text); addLog(s, u.text); });
  s.weather = rollWeather(s.month);
  s.lastReport = report;
  return { report, month, replays };
}

export const MOOD_WARN = 35; // 心情低於這個數就有離職風險
function staffEndOfDay(s, report) {
  const quits = []; const warns = [];
  s.staff.forEach(p => {
    p.days++;
    const st = staffStore(s, p.id);
    const shifts = st ? st.schedule.map((sh, i) => sh.includes(p.id) ? i : -1).filter(i => i >= 0) : [];
    let dm = clamp((p.wage / p.expect - 1) * (p.trait === 'picky' ? 45 : 25), -7, 6);
    if (!shifts.length) dm -= 4;
    if (shifts.length >= 2) dm -= 9 * (shifts.length - 1) - (p.sta - 3) * 2;
    if (shifts.includes(2) && p.trait !== 'owl') dm -= 2.5 - p.sta * 0.3;
    if (st && st.last) {
      shifts.forEach(i => { const per = st.last.shiftCust[i] / Math.max(1, st.schedule[i].length); if (per > 160) dm -= Math.min(6, (per - 160) / 25); });
      dm += (st.rep - 50) * 0.04;
    }
    dm += (62 - p.mood) * 0.06;
    dm += X.managerMood(s, p.id); // 同店有店長帶：心情好一點
    if (p.trait === 'loyal' && dm < 0) dm *= 0.55;
    p.mood = clamp(p.mood + dm, 0, 100); p.lastMoodDelta = dm;
    if (shifts.length) { p.career.weeks++; p.career.xp += shifts.length; }
    const lv = staffLevel(p);
    let leave = null;
    // 心情離職一定先預警：第一次掉到 35 以下只會抱怨，下一週還是沒改善才可能走
    const warned = p.warned; p.warned = p.mood < MOOD_WARN;
    if (p.warned && !warned) warns.push(`⚠️ ${p.name} 心情很差（${Math.round(p.mood)}），再不處理可能會離職：調薪、發獎金或少排點班。`);
    if (warned && p.mood < 20 && rand() < 0.4) leave = `😢 ${p.name} 遞了辭呈：「這裡做不下去了……」`;
    else if (warned && p.mood < MOOD_WARN && rand() < 0.1) leave = `😕 ${p.name} 說家裡有事，不做了。`;
    else if (lv >= 3.25 && p.mood < 55 && p.trait !== 'loyal' && rand() < 0.04 && s.rival.stores.length) leave = `🐳 ${p.name} 被${RIVAL_NAME}用高薪挖走了！`;
    if (leave) quits.push([p.id, leave]);
  });
  quits.forEach(([id, msg]) => { fireStaff(s, id, msg.startsWith('🐳') ? 'poached' : 'quit'); report.events.push(msg); addLog(s, msg); });
  warns.forEach(msg => { report.events.push(msg); addLog(s, msg); });
}

const OVERDRAFT = 150000; // 最多能透支多少
const SMALL_LOSS = 0.15;  // 虧損在營收的這個比例以內算小虧
// 把整月拆成四個成因：來客、缺貨、排隊、報廢。lost＝估計少賺的營業額（報廢是實際成本）
export function monthCauses(m, prev) {
  const spend = m.served ? m.rev / m.served : 0;            // 客單價
  const perCust = m.cust ? m.rev / m.cust : 0;              // 每位上門的客人平均帶來的營業額
  return {
    traffic: { n: m.cust, prev: prev ? prev.cust : null, closed: m.closed, lost: Math.round(m.closed * spend + (prev ? Math.max(0, prev.cust - m.cust) * perCust : 0)) },
    out: { n: m.outN, lost: Math.round(m.outLost) },
    queue: { n: m.queueN, lost: Math.round(m.queueLost) },
    spoil: { rate: m.rev ? m.spoil / m.rev : 0, lost: Math.round(m.spoil) },
  };
}
function endMonth(s) {
  const rent = s.stores.reduce((a, st) => a + lotById(s, st.lotId).rent, 0);
  s.cash -= rent; s.ledger.rent += rent;
  const L = s.ledger; const profit = L.rev - L.cogs - L.wages - L.rent - L.spoil - L.train - L.other;
  const rep = { label: `第 ${s.year} 年 ${s.month} 月`, ...L, profit, cash: s.cash, events: [] };
  s.history.push({ label: `${s.year}/${s.month}`, profit, rev: L.rev, cash: s.cash, stores: s.stores.length });
  s.lossStreak = profit < 0 ? s.lossStreak + 1 : 0;
  // 破產緩衝：透支不多可以周轉一個月；第二個月只是小虧、而且還付得出下個月房租，再給一個月
  const inDebt = s.cash < 0;
  const dead = inDebt && (s.overdraft || s.cash < -OVERDRAFT);
  const smallLoss = -profit <= L.rev * SMALL_LOSS && s.cash >= rent;
  if (dead) { s.gameOver = true; rep.events.push('💀 現金見底，付不出房租……'); }
  else if (s.lossStreak >= 3 || (s.lossStreak === 2 && !smallLoss)) { s.gameOver = true; rep.events.push(`💀 連續${s.lossStreak >= 3 ? '三' : '兩'}個月虧損，銀行抽銀根了……`); }
  else {
    if (inDebt) rep.events.push(`🏦 現金透支了！銀行只通融一個月，下個月底前要把 $${fmt(-s.cash)} 補回來，不然就破產。`);
    if (s.lossStreak === 2) rep.events.push('⚠️ 連兩個月小虧，銀行再給你一個月，下個月還虧就破產！');
    else if (s.lossStreak === 1) rep.events.push('⚠️ 本月虧損！下個月再虧很多就會破產。');
  }
  s.overdraft = inDebt;
  rep.causes = monthCauses(s.stats, s.lastStats); s.lastStats = s.stats; s.stats = blankStats();
  s.ledger = blankLedger();
  const keep = s.candidates.slice(0, 2);
  s.candidates = [...keep, ...Array.from({ length: 4 + s.stores.length }, (_, i) => newStaff(s, i === 0 && s.stores.length > 2 ? 1 : 0))].slice(0, 12);
  rivalMonthly(s, rep);
  if (!s.won && s.stores.length >= 6 && s.cash >= 5000000) { s.won = true; rep.events.push('🏆 6 家店、現金 500 萬，你成了巷口便利王！可以繼續玩。'); }
  return rep;
}

// ---------- 對手 ----------
// 這家對手店附近（會互搶客人）的我的店
export const storesNear = (s, r) => { const l = lotById(s, r.lotId); return s.stores.filter(st => cheb(lotById(s, st.lotId), l) <= 1); };
const rivalShare = (s, r) => rivalScore(r) / (rivalScore(r) + storesNear(s, r).reduce((a, st) => a + storeScore(st), 0) * 0.8);
// 對手店的狀況：state＝good 生意好／ok 普通／bad 吃緊、left＝照這樣再幾個月會關門（null＝不會）
export function rivalInfo(s, r) {
  const share = rivalShare(s, r), near = storesNear(s, r);
  return { near, share, state: share < 0.4 ? 'bad' : share < 0.55 ? 'ok' : 'good', left: share < 0.4 || r.weak ? Math.max(1, RIVAL_RULES.close - r.weak) : null, hit: r.hit || 0 };
}
export function rivalMoveBlock(s, lotId, k) {
  const M = RIVAL_MOVES[k], r = s.rival.stores.find(x => x.lotId === lotId); if (!M || !r) return '這裡沒有對手的店';
  if (!storesNear(s, r).length) return '附近沒有你的店，搶不到它的客人';
  if (s.rival.moved === s.day) return '這週已經出過招了';
  if (r.last != null && s.day - r.last < RIVAL_RULES.storeWait) return `它還在提防你，${RIVAL_RULES.storeWait - (s.day - r.last)} 週後再來`;
  return s.cash < M.cost ? '資金不足' : null;
}
// 出招：每週一次。回傳 { err } 或 { ok, text }
export function rivalMove(s, lotId, k) {
  const err = rivalMoveBlock(s, lotId, k); if (err) return { err };
  const M = RIVAL_MOVES[k], r = s.rival.stores.find(x => x.lotId === lotId); const name = lotById(s, lotId).name;
  s.cash -= M.cost; s.ledger.other += M.cost; s.rival.moved = s.day; r.last = s.day; s.rival.angry = lotId;
  let ok = true, text;
  if (M.risk && rand() < M.risk) { ok = false; storesNear(s, r).forEach(st => { st.rep = clamp(st.rep - 3, 0, 100); }); text = `${M.icon} 吉祥物在${RIVAL_NAME}門口跌了一跤，被拍下來傳開了，自己的口碑 -3`; }
  else if (M.fail && rand() < M.fail) { ok = false; text = `${M.icon} 挖角失敗，對方笑笑說「我在這裡很好」`; }
  else {
    if (M.hit) r.hit = M.hit; if (M.rep) r.rep = clamp(r.rep + M.rep, 10, 95);
    if (k === 'poach') s.candidates.unshift(newStaff(s, 1));
    text = `${M.icon} ${{ taste: `${name}那家${RIVAL_NAME}的客人被香味拉過來了`, mascot: `吉祥物大受歡迎，${name}那家${RIVAL_NAME}口碑大跌`, poach: `挖角成功！${s.candidates[0].name} 來應徵了` }[k]}`;
  }
  addLog(s, text); return { ok, text };
}
function rivalDaily(s, report) {
  // 上週被你出招的那家可能回擊，對象是它附近的店
  const foe = s.rival.angry && s.rival.stores.find(r => r.lotId === s.rival.angry); s.rival.angry = null;
  if (foe && rand() < RIVAL_RULES.fightBack) { const near = storesNear(s, foe); if (near.length) { const st = pick(near); st.harass = 1; report.events.push(`😤 ${RIVAL_NAME}回敬你一招，在「${storeName(s, st)}」門口大放送，這週客人少了一點`); return; } }
  if (!s.stores.length || !s.rival.stores.length) return;
  if (rand() < 0.1) {
    const st = pick(s.stores); st.harass = 1;
    report.events.push(`😤 ${RIVAL_NAME}在「${storeName(s, st)}」附近發免費試喝，搶走一些客人`);
  }
}
const RIVAL_COOLDOWN = 2;
function rivalMonthly(s, rep) {
  const R = s.rival; const d = DIFFICULTY[s.diff] || DIFFICULTY.mom;
  R.stores.forEach(r => {
    const rl = lotById(s, r.lotId);
    const share = rivalShare(s, r);
    R.cash += Math.round(rl.traffic * share * 25 * 7 * 4 * 0.12 - rl.rent);
    r.rep = clamp(r.rep + rnd(-3, 3) + (58 - r.rep) * 0.15, 10, 95);
    r.weak = share < 0.4 ? r.weak + 1 : 0;
  });
  R.stores.filter(r => r.weak >= RIVAL_RULES.close).forEach(r => {
    s.totals.rivalsClosed++; const l = lotById(s, r.lotId); addBuyout(s, l, s.day);
    rep.events.push(`🎉 ${RIVAL_NAME}（${l.name}）撐不下去，關門了！舊店面 ${BUYOUT_RULES.weeks} 週內可以收購接手（到城市地圖點那塊地）`);
  });
  R.stores = R.stores.filter(r => r.weak < RIVAL_RULES.close);
  R.cash += 80000;
  if (R.cool > 0) R.cool--; // 展店冷卻：開完一家至少隔兩個月
  // 每個城市最多 rivalMax 家（只有台北時跟以前一樣）；只會開在已解鎖的城市
  const perCity = {}; R.stores.forEach(r => { const c = lotById(s, r.lotId)?.city; perCity[c] = (perCity[c] || 0) + 1; });
  if (!R.cool && R.cash > 500000 && R.stores.length < d.rivalMax * s.cities.unlocked.length && rand() < 0.5) {
    const free = s.lots.filter(l => s.cities.unlocked.includes(l.city) && (perCity[l.city] || 0) < d.rivalMax && !s.stores.some(st => st.lotId === l.id) && !R.stores.some(r => r.lotId === l.id));
    let best = null, bs = -1;
    free.forEach(l => {
      const near = s.stores.filter(st => cheb(lotById(s, st.lotId), l) <= 1).length;
      const sc = l.traffic / Math.sqrt(l.rent) * (1 + 0.4 * near) * rnd(0.8, 1.2);
      if (sc > bs) { bs = sc; best = l; }
    });
    if (best) { R.cool = RIVAL_COOLDOWN; R.cash -= 450000; R.stores.push({ lotId: best.id, rep: 50, price: rnd(0.95, 1.05), weak: 0 }); rep.events.push(`🐳 ${RIVAL_NAME}在${CITIES[best.city]?.short || ''}${DISTRICTS[best.district].name}「${best.name}」開了新店`); }
  }
}
