// 留存系統：任務、圖鑑、成就、各種之後階段要用的欄位預設值（不碰 DOM、不用全域亂數，可以直接用 node 測試）
// 這裡只 import data.js，sim.js 與 save.js 都可以用，不會循環。
import {
  PRODUCTS, PROD, CAT_NAMES, CUSTOMER_TYPES, DISTRICTS, QUEST_TEMPLATES, QUEST_RULES, CAT_TITLES, ACHIEVEMENTS,
} from './data.js';

const WEEK = 7; // 一天代表一週（跟 sim.js 一樣）
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 任務用自己的亂數（由遊戲狀態決定），不會打亂 sim.js 的亂數序列：同一個 seed 的營業結果跟以前一樣
export function mkRand(n) {
  let a = n >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export function hashStr(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

// 週數（day）↔ 日期：每年 12 個月、每月 4 週
export const dayDate = (d) => ({ year: Math.floor(d / 48) + 1, month: Math.floor(d % 48 / 4) + 1, week: d % 4 + 1 });
export const dayLabel = (d) => { const t = dayDate(d); return `${t.year}/${t.month}/W${t.week}`; };

// ---------- 預設值 ----------
export const blankQuests = () => ({ week: [], month: [], log: [], n: 0, last: null });
export const blankEntry = () => ({ sold: 0, best: 0, out: 0, first: -1 });
export const blankTotals = () => ({ rev: 0, weeks: 0, profitMonths: 0, rivalsClosed: 0, noOutWeeks: 0, questsDone: 0, questsFailed: 0, maxStores: 0 });
export const blankCareer = (joined = -1) => ({ joined, weeks: 0, xp: 0, lv: 1 });
export const blankLife = () => ({ rev: 0, weeks: 0 });
export const DEPART_WHY = { quit: '離職', fired: '解雇', poached: '被挖角' };
export const DEPART_MAX = 30;

// 缺什麼補什麼（已經有的不動）：新遊戲與存檔升級共用
export function fillDefaults(s) {
  s.quests ??= blankQuests();
  s.collection ??= {};
  PRODUCTS.forEach(p => { s.collection[p.id] ??= blankEntry(); });
  s.achievements ??= {};
  s.brandPoints ??= 0;
  s.title ??= null;
  s.decor ??= { points: 0, owned: [], placed: {} };
  s.seasonCoins ??= 0;
  s.stamps ??= { count: 0, redeemed: 0 };
  s.tutorial ??= { step: 0, done: false, seen: [] };
  if (s.challenge === undefined) s.challenge = null;
  s.districtTitles ??= {};
  s.hallOfFame ??= [];
  s.departed ??= [];
  s.totals ??= blankTotals();
  [...s.staff, ...s.candidates].forEach(p => { p.career ??= blankCareer(); });
  s.stores.forEach(st => {
    st.life ??= blankLife();
    PRODUCTS.forEach(p => { if (typeof st.prices[p.id] !== 'number') st.prices[p.id] = p.ref; });
  });
  PRODUCTS.forEach(p => { if (!Number.isInteger(s.warehouse[p.id])) s.warehouse[p.id] = 0; });
  return s;
}

// ---------- 等級（由累計數字推算，不另外存） ----------
export const storeLevel = (st) => Math.min(10, 1 + Math.floor(Math.sqrt((st.life?.rev || 0) / 500000)));
export const brandLevel = (s) => Math.min(20, 1 + Math.floor(Math.sqrt((s.brandPoints || 0) / 10)));

// ---------- 每週數據 ----------
// Rs：每家店當天的營業結果（sim.js 的 R）；回傳換算成整週的數字，任務、上週基準都用它
export function weekMetrics(Rs, stores) {
  const m = { stores: stores.length, rev: 0, items: 0, served: 0, cust: 0, happy: 0, outN: 0, coffee: 0, maxRep: 0, byType: {}, byCat: {} };
  Rs.forEach(R => {
    m.rev += R.rev * WEEK; m.items += R.items * WEEK; m.served += R.served * WEEK; m.cust += R.cust * WEEK;
    m.happy += R.mood.happy * WEEK; m.outN += R.outN * WEEK; m.coffee += (R.sold.coffee || 0) * WEEK;
    for (const k in R.byType) m.byType[k] = (m.byType[k] || 0) + R.byType[k] * WEEK;
    for (const k in R.sold) { const c = PROD[k].cat; m.byCat[c] = (m.byCat[c] || 0) + R.sold[k] * WEEK; }
  });
  m.maxRep = stores.reduce((a, st) => Math.max(a, st.rep), 0);
  return m;
}
const metricOf = (m, tpl, param) => {
  const T = QUEST_TEMPLATES[tpl];
  if (T.param) return m[T.metric]?.[param] || 0;
  return m[T.metric] || 0;
};

// ---------- 任務 ----------
const shownSet = (s) => { const set = new Set(); s.stores.forEach(st => st.fixtures.forEach(f => f.slots.forEach(p => p && set.add(p)))); return set; };
const niceRound = (x) => { if (x < 10) return Math.max(1, Math.round(x)); const step = 10 ** (Math.floor(Math.log10(x)) - 1); return Math.round(x / step) * step; };
const round100 = (x) => Math.round(x / 100) * 100;

// 某個任務在目前規模下，一週大概會有多少（有上週數據就照上週、依店數比例調整；沒有就用每店預估值）
export function estimate(s, tpl, param) {
  const T = QUEST_TEMPLATES[tpl]; const n = Math.max(1, s.stores.length); const L = s.quests.last;
  if (T.kind === 'peak') return s.stores.reduce((a, st) => Math.max(a, st.rep), 0);
  if (L && L.stores > 0 && L.served > 0) return metricOf(L, tpl, param) * n / L.stores;
  // 還沒有數據（剛開店）：用每店預估值再打七折，新店第一週通常還沒上軌道
  const NEW = 0.7;
  if (T.param === 'type') return s.stores.reduce((a, st) => a + (DISTRICTS[s.lots.find(l => l.id === st.lotId).district].mix[param] || 0), 0) * 3500 * NEW;
  if (T.param === 'cat') {
    const shown = [...shownSet(s)]; if (!shown.length) return 0;
    return QUEST_TEMPLATES.items.base * n * shown.filter(p => PROD[p].cat === param).length / shown.length * NEW;
  }
  return T.base * n * (T.kind === 'cap' ? 1 : NEW);
}
// 這個模板現在能不能出、要配哪個參數
function pickParam(s, tpl, rng) {
  const T = QUEST_TEMPLATES[tpl]; const shown = shownSet(s);
  if (T.need && !shown.has(T.need)) return undefined;
  if (T.kind === 'peak' && estimate(s, tpl) >= 93) return undefined;
  if (T.param === 'type') {
    const share = {};
    s.stores.forEach(st => { const D = DISTRICTS[s.lots.find(l => l.id === st.lotId).district]; for (const k in D.mix) share[k] = (share[k] || 0) + D.mix[k]; });
    const ok = Object.keys(share).filter(k => share[k] >= 0.1 * s.stores.length || share[k] >= 0.15).sort();
    return ok.length ? ok[Math.floor(rng() * ok.length)] : undefined;
  }
  if (T.param === 'cat') {
    const cats = [...new Set([...shown].map(p => PROD[p].cat))].sort();
    return cats.length ? cats[Math.floor(rng() * cats.length)] : undefined;
  }
  return null;
}
// 建一個任務。weeks：任務期間有幾週（週任務 1；月任務＝本月剩下的週數）
export function makeQuest(s, tpl, scope, rng, param = pickParam(s, tpl, rng)) {
  if (param === undefined) return null;
  const T = QUEST_TEMPLATES[tpl]; const R = QUEST_RULES;
  const weeks = scope === 'week' ? 1 : 5 - s.week;
  const v = estimate(s, tpl, param);
  if (T.kind !== 'peak' && !(v > 0)) return null;
  // 目標約在上週水準附近：照常經營大概一半機會，認真衝一下就做得到（數字是用 balance harness 的機器人量出來的）
  let target;
  if (T.kind === 'sum') target = niceRound(v * weeks * (scope === 'week' ? 0.93 + rng() * 0.14 : 0.97 + rng() * 0.08));
  else if (T.kind === 'cap') target = niceRound(Math.max(WEEK * Math.max(1, s.stores.length), v * 0.8) * weeks);
  else target = Math.min(scope === 'week' ? 95 : 98, Math.floor(v) + (scope === 'week' ? 1 : weeks));
  const rev = Math.max(0, estimate(s, 'revenue'));
  const cash = T.pay === 'cash' ? Math.max(R.minCash, round100(rev * weeks * (scope === 'week' ? R.weekCash : R.monthCash))) : 0;
  const rep = T.pay === 'rep' ? (scope === 'week' ? R.weekRep : R.monthRep) : 0;
  return { id: s.quests.n++, tpl, param, scope, target, prog: 0, start: s.day, end: s.day + weeks - 1, cash, rep, decor: scope === 'week' ? R.weekDecor : R.monthDecor };
}
const questRng = (s, salt) => mkRand(hashStr(`${s.brand}|${s.day}|${s.quests.n}|${salt}`) ^ (s.lots[0]?.traffic || 0));
export function genWeekQuests(s) {
  const rng = questRng(s, 'w'); const keys = Object.keys(QUEST_TEMPLATES); const out = [];
  // 洗牌後依序挑能出的，不重複模板
  for (let i = keys.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [keys[i], keys[j]] = [keys[j], keys[i]]; }
  for (const k of keys) { if (out.length >= QUEST_RULES.weekN) break; const q = makeQuest(s, k, 'week', rng); if (q) out.push(q); }
  return out;
}
export function genMonthQuest(s) {
  const rng = questRng(s, 'm'); const keys = Object.keys(QUEST_TEMPLATES).filter(k => QUEST_TEMPLATES[k].kind !== 'peak' || s.week <= 2);
  for (let tries = 0; tries < keys.length * 2; tries++) { const q = makeQuest(s, keys[Math.floor(rng() * keys.length)], 'month', rng); if (q) return q; }
  return null;
}
// 有店、而且這段期間還沒有任務就補上
export function ensureQuests(s) {
  if (!s.stores.length || s.gameOver) return;
  if (!s.quests.week.length) s.quests.week = genWeekQuests(s);
  if (!s.quests.month.length) { const q = genMonthQuest(s); if (q) s.quests.month = [q]; }
}
export function questText(q) {
  const T = QUEST_TEMPLATES[q.tpl];
  const p = T.param === 'type' ? CUSTOMER_TYPES[q.param]?.name : T.param === 'cat' ? CAT_NAMES[q.param] : '';
  return T.text.replace('{n}', Math.round(q.target).toLocaleString('en-US')).replace('{p}', p || '');
}
export const questTitle = (q) => `${q.scope === 'week' ? '週' : '月'}・${QUEST_TEMPLATES[q.tpl].name}`;
// 進度 0～1（cap 類：用掉多少額度）
export function questRatio(q) { return clamp(q.prog / Math.max(1, q.target), 0, 1); }
export function rewardText(q) { return [q.cash ? `$${q.cash.toLocaleString('en-US')}` : '', q.rep ? `全店口碑 +${q.rep}` : '', q.decor ? `裝飾點 +${q.decor}` : ''].filter(Boolean).join('、'); }

// 這週結束：更新進度、結算到期或提早達成的任務。day＝剛營業完的那一週
export function advanceQuests(s, m, day) {
  const ev = [];
  const settle = (q, ok) => {
    if (ok) {
      s.cash += q.cash; s.decor.points += q.decor;
      if (q.rep) s.stores.forEach(st => { st.rep = clamp(st.rep + q.rep, 0, 100); });
      s.totals.questsDone++;
      ev.push(`✅ 任務完成「${QUEST_TEMPLATES[q.tpl].name}」：${questText(q)}，獎勵 ${rewardText(q)}`);
    } else { s.totals.questsFailed++; ev.push(`❌ 任務失敗「${QUEST_TEMPLATES[q.tpl].name}」：${questText(q)}`); }
    s.quests.log.unshift({ t: `${questTitle(q)}：${questText(q)}`, ok, day });
    s.quests.log.length = Math.min(s.quests.log.length, QUEST_RULES.logMax);
  };
  for (const scope of ['week', 'month']) {
    s.quests[scope] = s.quests[scope].filter(q => {
      if (q.start > day) return true;
      const T = QUEST_TEMPLATES[q.tpl]; const v = metricOf(m, q.tpl, q.param);
      let ok = null;
      if (T.kind === 'sum') { q.prog += v; if (q.prog >= q.target) ok = true; }
      else if (T.kind === 'peak') { q.prog = Math.max(q.prog, v); if (q.prog >= q.target) ok = true; }
      else { q.prog += v; if (q.prog > q.target || !m.served) ok = false; } // 沒營業的週不算守住
      if (ok === null && day >= q.end) ok = T.kind === 'cap';
      if (ok === null) return true;
      settle(q, ok); return false;
    });
  }
  s.quests.last = m;
  return ev;
}

// ---------- 圖鑑 ----------
// sold／missed：當天各商品的數量（未換算）；shown：開門時有陳列的商品
export function recordCollection(s, sold, missed, shown, day) {
  const fresh = [];
  shown.forEach(pid => { const c = s.collection[pid]; if (c.first < 0) c.first = day; });
  PRODUCTS.forEach(p => {
    const c = s.collection[p.id]; const w = (sold[p.id] || 0) * WEEK;
    if (w && !c.sold) fresh.push(p.name);
    c.sold += w; c.best = Math.max(c.best, w); c.out += (missed[p.id] || 0) * WEEK;
  });
  return fresh;
}
// 各分類：賣過幾種／共幾種、拿到稱號沒
export function catProgress(s) {
  return Object.keys(CAT_NAMES).map(cat => {
    const list = PRODUCTS.filter(p => p.cat === cat); const sold = list.filter(p => s.collection[p.id].sold > 0).length;
    return { cat, name: CAT_NAMES[cat], title: CAT_TITLES[cat], sold, total: list.length, done: sold === list.length };
  });
}
export const catTitles = (s) => catProgress(s).filter(c => c.done).map(c => c.title);

// ---------- 成就 ----------
export function achStats(s) {
  return {
    maxStores: Math.max(s.totals.maxStores, s.stores.length), profitMonths: s.totals.profitMonths,
    maxRep: s.stores.reduce((a, st) => Math.max(a, st.rep), 0), noOutWeeks: s.totals.noOutWeeks, rivalsClosed: s.totals.rivalsClosed,
    months: s.history.length, rev: s.totals.rev, questsDone: s.totals.questsDone, catsDone: catProgress(s).filter(c => c.done).length,
  };
}
// 新達成的成就：記下達成的週、加品牌點數，回傳訊息
export function checkAchievements(s, day = s.day) {
  const st = achStats(s); const ev = [];
  ACHIEVEMENTS.forEach(a => {
    if (s.achievements[a.id] != null || st[a.stat] < a.goal) return;
    s.achievements[a.id] = day; s.brandPoints += a.bp;
    ev.push(`🏆 達成成就「${a.name}」：獲得稱號「${a.title}」、品牌點數 +${a.bp}`);
  });
  return ev;
}
export const allTitles = (s) => [...ACHIEVEMENTS.filter(a => s.achievements[a.id] != null).map(a => a.title), ...catTitles(s)];

// ---------- 每週結算（simulateDay 在日期往前推之前呼叫） ----------
// info：{ Rs, sold, missed, shown, day }
export function recordWeek(s, { Rs, sold, missed, shown, day }) {
  const ev = [];
  const m = weekMetrics(Rs, s.stores);
  s.totals.rev += m.rev; s.totals.weeks++;
  s.totals.maxStores = Math.max(s.totals.maxStores, s.stores.length);
  if (s.stores.length && m.served > 0 && m.outN === 0) s.totals.noOutWeeks++;
  s.stores.forEach((st, i) => { if (Rs[i]) { st.life.rev += Rs[i].rev * WEEK; st.life.weeks++; } });
  const before = new Set(catTitles(s));
  const fresh = recordCollection(s, sold, missed, shown, day);
  if (fresh.length) ev.push(`📖 圖鑑新增 ${fresh.length} 項：${fresh.slice(0, 6).join('、')}${fresh.length > 6 ? '…' : ''}`);
  catTitles(s).filter(t => !before.has(t)).forEach(t => ev.push(`🏅 分類全部賣過，獲得稱號「${t}」`));
  ev.push(...advanceQuests(s, m, day));
  return ev;
}
// 日期往前推、月底結算完之後：成就、補新任務
export function afterAdvance(s, month) {
  if (month && month.profit > 0) s.totals.profitMonths++;
  const ev = checkAchievements(s, Math.max(0, s.day - 1));
  ensureQuests(s);
  return ev;
}

// ---------- 員工生涯與離職名單 ----------
export function recordDeparture(s, p, why) {
  s.departed.unshift({ id: p.id, name: p.name, days: p.days, why, day: s.day });
  s.departed.length = Math.min(s.departed.length, DEPART_MAX);
}
