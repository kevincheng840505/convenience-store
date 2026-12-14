import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/sim.js';
import * as P from '../src/progress.js';
import { PRODUCTS, PROD, QUEST_TEMPLATES, QUEST_RULES, ACHIEVEMENTS } from '../src/data.js';
import { parseSave, serialize } from '../src/save.js';

function playing(weeks = 0, seed = 11, district = 'school') {
  G.seed(seed);
  const s = G.newGame('測試', 'mom');
  const lot = s.lots.find(l => l.district === district && !s.rival.stores.some(r => r.lotId === l.id));
  G.openStore(s, lot.id); G.applyTemplate(s, s.stores[0]);
  for (let i = 0; i < 6; i++) G.hire(s, s.candidates[0].id);
  s.staff.forEach((p, i) => G.toggleShift(s, s.stores[0], i % 3, p.id));
  for (let i = 0; i < weeks; i++) { G.autoBuy(s); G.simulateDay(s); }
  return s;
}
// 一週的假數據
const metrics = (o = {}) => ({ stores: 1, rev: 280000, items: 7000, served: 3500, cust: 3800, happy: 2500, outN: 300, coffee: 450, maxRep: 60, byType: { student: 1500 }, byCat: { cold: 2000 }, ...o });
const quest = (s, tpl, scope = 'week', o = {}) => ({ ...P.makeQuest(s, tpl, scope, () => 0.5, QUEST_TEMPLATES[tpl].param ? o.param : null), ...o });

// ---------- 任務 ----------
test('任務生成：開店就有 3 個不重複的週任務和 1 個月任務，沒開店就沒有', () => {
  G.seed(1); const empty = G.newGame('空', 'mom'); G.ensureQuests(empty);
  assert.equal(empty.quests.week.length, 0); assert.equal(empty.quests.month.length, 0);
  const s = playing();
  assert.equal(s.quests.week.length, QUEST_RULES.weekN);
  assert.equal(new Set(s.quests.week.map(q => q.tpl)).size, 3);
  assert.equal(s.quests.month.length, 1);
  s.quests.week.forEach(q => { assert.equal(q.end, s.day); assert.ok(q.target > 0); assert.ok(q.decor > 0); });
  const m = s.quests.month[0]; assert.equal(m.end, s.day + 4 - s.week);
  assert.ok(parseSave(serialize(s)).ok);
});

test('任務生成用自己的亂數：同樣狀態出同樣任務，不影響營業亂數', () => {
  const a = playing(), b = playing();
  assert.deepEqual(a.quests, b.quests);
  G.seed(5); const x = G.rnd(0, 1); G.seed(5); P.genWeekQuests(a); assert.equal(G.rnd(0, 1), x);
});

test('任務目標依店數與上週表現縮放；獎金是週營收的小比例', () => {
  const s = playing();
  s.quests.last = metrics();
  const one = P.estimate(s, 'items');
  assert.equal(one, 7000);
  const lot = s.lots.find(l => !s.stores.some(x => x.lotId === l.id) && !s.rival.stores.some(r => r.lotId === l.id));
  s.cash = 1e7; G.openStore(s, lot.id);
  assert.equal(P.estimate(s, 'items'), 14000);
  const q = quest(s, 'items');
  assert.ok(q.target >= 14000 * 0.93 && q.target <= 14000 * 1.07, `${q.target}`); // 上週水準附近
  for (const r of [0, 0.999]) { const t = P.makeQuest(s, 'items', 'week', () => r, null).target; assert.ok(t >= 14000 * 0.92 && t <= 14000 * 1.08, `${r}: ${t}`); }
  const qm = quest(s, 'revenue', 'month');
  assert.ok(qm.target >= 560000 * (5 - s.week) * 0.96 && qm.target <= 560000 * (5 - s.week) * 1.06, `${qm.target}`);
  const w = quest(s, 'revenue');
  assert.ok(w.cash > 0 && w.cash <= 560000 * 0.02, `${w.cash}`); // 兩家店週營收 56 萬
  assert.equal(quest(s, 'happy').cash, 0); assert.equal(quest(s, 'happy').rep, QUEST_RULES.weekRep);
  // 沒有咖啡機就不出咖啡任務
  s.stores.forEach(st => st.fixtures.forEach(f => { f.slots = f.slots.map(p => p === 'coffee' ? null : p); }));
  assert.equal(P.makeQuest(s, 'coffee', 'week', () => 0.5), null);
});

test('任務結算：達標給獎勵、沒達標失敗、月任務期限內不結算', () => {
  const s = playing(); const day = s.day;
  const ok = quest(s, 'items', 'week', { target: 5000 });
  const fail = quest(s, 'served', 'week', { target: 99999 });
  const mon = quest(s, 'revenue', 'month', { target: 1e7, end: day + 3 });
  s.quests.week = [ok, fail]; s.quests.month = [mon]; s.quests.event = []; // 開局是跨年週，先把季節任務拿掉
  const cash = s.cash, decor = s.decor.points;
  const ev = P.advanceQuests(s, metrics(), day);
  assert.equal(s.cash, cash + ok.cash);
  assert.equal(s.decor.points, decor + ok.decor);
  assert.equal(s.totals.questsDone, 1); assert.equal(s.totals.questsFailed, 1);
  assert.equal(s.quests.week.length, 0);
  assert.deepEqual(s.quests.month.map(q => q.prog), [280000]); // 月任務還在跑
  assert.ok(ev.some(e => e.startsWith('✅')) && ev.some(e => e.startsWith('❌')));
  assert.deepEqual(s.quests.log.map(x => x.ok), [false, true]);
  // 月任務提早達標就提早結算
  P.advanceQuests(s, metrics({ rev: 1e7 }), day + 1);
  assert.equal(s.quests.month.length, 0); assert.equal(s.totals.questsDone, 2);
});

test('任務結算：缺貨上限超過就失敗、守到期限才成功、沒營業不算；口碑任務加全店口碑', () => {
  const s = playing(); const day = s.day;
  s.quests.month = []; s.quests.event = [];
  s.quests.week = [quest(s, 'stockout', 'week', { target: 100 })];
  P.advanceQuests(s, metrics({ outN: 101 }), day); assert.equal(s.totals.questsFailed, 1);
  s.quests.week = [quest(s, 'stockout', 'week', { target: 100 })];
  P.advanceQuests(s, metrics({ outN: 0, served: 0 }), day); assert.equal(s.totals.questsFailed, 2);
  const rep = s.stores[0].rep;
  s.quests.week = [quest(s, 'stockout', 'week', { target: 100 })];
  P.advanceQuests(s, metrics({ outN: 50 }), day);
  assert.equal(s.totals.questsDone, 1); assert.equal(s.stores[0].rep, Math.min(100, rep + QUEST_RULES.weekRep));
  // 月度缺貨上限：還沒到期就不算成功
  s.quests.month = [quest(s, 'stockout', 'month', { target: 100, end: day + 2 })];
  P.advanceQuests(s, metrics({ outN: 10 }), day); assert.equal(s.quests.month.length, 1);
  P.advanceQuests(s, metrics({ outN: 10 }), day + 2); assert.equal(s.quests.month.length, 0); assert.equal(s.totals.questsDone, 2);
});

test('實際營業：每週結算後都換一組新任務，結果有記錄', () => {
  const s = playing(6);
  assert.equal(s.quests.week.length, 3);
  assert.ok(s.quests.week.every(q => q.start === s.day));
  assert.equal(s.quests.log.length, QUEST_RULES.logMax); // 只留最近 20 筆
  assert.ok(s.totals.questsDone + s.totals.questsFailed >= 18);
  assert.ok(s.log.some(l => /任務(完成|失敗)/.test(l)));
  assert.ok(parseSave(serialize(s)).ok);
});

// ---------- 圖鑑 ----------
test('圖鑑：累計銷量、最佳週、缺貨次數、首次上架', () => {
  G.seed(1); const s = G.newGame('圖', 'mom');
  let fresh = P.recordCollection(s, { water: 10 }, { water: 2 }, new Set(['water', 'tea']), 3);
  assert.deepEqual(fresh, ['礦泉水']);
  fresh = P.recordCollection(s, { water: 4, tea: 1 }, {}, new Set(['water', 'tea']), 4);
  assert.deepEqual(fresh, ['冰綠茶']);
  assert.deepEqual(s.collection.water, { sold: 98, best: 70, out: 14, first: 3 });
  assert.deepEqual(s.collection.tea, { sold: 7, best: 7, out: 0, first: 3 });
  assert.equal(s.collection.soda.first, -1);
});

test('圖鑑：實際營業後的累計等於每週賣量 ×7 的總和', () => {
  const s = playing(); const sum = {};
  for (let i = 0; i < 3; i++) { G.autoBuy(s); G.simulateDay(s); for (const k in s.lastSold) sum[k] = (sum[k] || 0) + s.lastSold[k] * 7; }
  for (const p of PRODUCTS) assert.equal(s.collection[p.id].sold, sum[p.id] || 0, p.id);
  assert.ok(s.collection.coffee.first === 0);
});

test('分類全部賣過就拿到稱號', () => {
  G.seed(1); const s = G.newGame('圖', 'mom');
  assert.deepEqual(P.catTitles(s), []);
  PRODUCTS.filter(p => p.cat === 'coffee').forEach(p => { s.collection[p.id].sold = 1; });
  assert.deepEqual(P.catTitles(s), ['咖啡師']);
  const c = P.catProgress(s).find(x => x.cat === 'cold');
  assert.equal(c.total, PRODUCTS.filter(p => p.cat === 'cold').length); assert.equal(c.done, false);
});

// ---------- 成就 ----------
test('成就：達成條件就解鎖一次，給稱號與品牌點數', () => {
  const s = playing();
  const bp0 = s.brandPoints;
  assert.equal(s.achievements.branch, undefined);
  s.stores[0].rep = 91;
  s.history = Array.from({ length: 12 }, (_, i) => ({ label: `1/${i + 1}`, profit: 1, stores: 1 }));
  s.totals.profitMonths = 1; s.totals.rivalsClosed = 1; s.totals.noOutWeeks = 1;
  const ev = P.checkAchievements(s, 5);
  const ids = ['profit', 'rep90', 'noout', 'rivalko', 'year1'];
  ids.forEach(id => assert.equal(s.achievements[id], 5, id));
  const bp = ACHIEVEMENTS.filter(a => ids.includes(a.id)).reduce((a, x) => a + x.bp, 0);
  assert.equal(s.brandPoints, bp0 + bp);
  assert.equal(ev.length, ids.length);
  assert.deepEqual(P.checkAchievements(s, 6), []); // 不會重複給
  assert.ok(P.allTitles(s).includes('老字號'));
  // 開分店當下就解鎖
  const lot = s.lots.find(l => !s.stores.some(x => x.lotId === l.id) && !s.rival.stores.some(r => r.lotId === l.id));
  s.cash = 1e7; G.openStore(s, lot.id);
  assert.ok(s.achievements.branch != null);
  assert.ok(parseSave(serialize(s)).ok);
});

test('成就：零缺貨一週與趕走對手的計數', () => {
  const s = playing();
  P.recordWeek(s, { Rs: [{ rev: 1000, items: 10, served: 10, cust: 10, mood: { happy: 5 }, outN: 0, sold: {}, byType: {} }], sold: {}, missed: {}, shown: new Set(), day: s.day });
  assert.equal(s.totals.noOutWeeks, 1);
  assert.ok(P.afterAdvance(s, null).some(e => e.includes('貨源充足')));
  // 對手只剩一間很弱的店，月底關門
  G.seed(2); s.rival.stores = [{ ...s.rival.stores[0], weak: 2, rep: 10, price: 1.3 }]; s.rival.stores[0].lotId = s.lots.find(l => G.cheb(l, G.lotById(s, s.stores[0].lotId)) === 1 && !s.stores.some(x => x.lotId === l.id)).id;
  s.stores[0].rep = 100; s.week = 4; s.cash = 1e7;
  G.autoBuy(s); G.simulateDay(s);
  assert.equal(s.totals.rivalsClosed, 1);
  assert.ok(s.achievements.rivalko != null);
});

// ---------- 季節商品 ----------
test('季節商品：只有當季能進貨、建議量為 0；預設陳列不會自動擺', () => {
  const s = playing();
  s.month = 7;
  assert.match(G.buy(s, 'xmascake', 10), /不是當季/);
  assert.equal(G.buy(s, 'sparkling', 10), null);
  assert.equal(s.warehouse.sparkling, 10);
  assert.equal(G.boostsFor(s).xmascake, 0.15);
  s.stores[0].fixtures.find(f => f.type === 'chiller').slots[0] = 'xmascake';
  assert.equal(G.suggest(s, 'xmascake'), 0);
  for (const st of s.stores) for (const f of st.fixtures) for (const p of f.slots) assert.ok(!p || !PROD[p].season || p === 'xmascake');
});

test('季節商品：當季有陳列會多賣，而且有寫進圖鑑', () => {
  const run = (stock) => {
    const s = playing(0, 31, 'luxury'); s.month = 12; s.week = 4;
    const f = s.stores[0].fixtures.find(x => x.type === 'chiller');
    if (stock) { f.slots[0] = 'xmascake'; f.stock[0] = 0; G.buy(s, 'xmascake', 200); }
    G.autoBuy(s); G.seed(77); G.simulateDay(s);
    return s;
  };
  const a = run(true), b = run(false);
  assert.ok(a.lastSold.xmascake > 0, '聖誕蛋糕有賣出');
  assert.ok(a.collection.xmascake.sold > 0 && b.collection.xmascake.sold === 0);
  assert.ok(a.stores[0].last.rev > 0 && b.stores[0].last.rev > 0);
});
