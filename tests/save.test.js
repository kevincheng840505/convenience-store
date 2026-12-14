import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/sim.js';
import { SAVE_KEY, SAVE_VERSION, serialize, parseSave, loadSave, corruptKeys } from '../src/save.js';

function playing(weeks = 2) {
  G.seed(11);
  const s = G.newGame('測試', 'mom');
  const lot = s.lots.find(l => l.district === 'school' && !s.rival.stores.some(r => r.lotId === l.id));
  G.openStore(s, lot.id); G.applyTemplate(s, s.stores[0]);
  for (let i = 0; i < 6; i++) G.hire(s, s.candidates[0].id);
  s.staff.forEach((p, i) => G.toggleShift(s, s.stores[0], i % 3, p.id));
  for (let i = 0; i < weeks; i++) { G.autoBuy(s); G.simulateDay(s); }
  return s;
}
const clone = (o) => JSON.parse(JSON.stringify(o));
// localStorage 的替身：內容就是自己的屬性，跟瀏覽器一樣可以 Object.keys
function fakeStorage(init = {}, quota = false) {
  const o = Object.create({ getItem(k) { return Object.hasOwn(this, k) ? this[k] : null; }, setItem(k, v) { if (quota) throw new Error('quota'); this[k] = String(v); } });
  return Object.assign(o, init);
}

test('v2 舊存檔會升級，撞號的設備會換新編號', () => {
  const s = clone(playing()); s.v = 2; s.seq = 1;
  const fx = s.stores[0].fixtures; fx.forEach((f, i) => { f.id = 'fabcd' + i; }); fx[1].id = fx[0].id;
  const r = parseSave(serialize(s));
  assert.ok(r.ok, r.error);
  assert.equal(r.state.v, SAVE_VERSION);
  const ids = r.state.stores[0].fixtures.map(f => f.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('太新、太舊或沒有版本的存檔會被拒絕', () => {
  for (const v of [SAVE_VERSION + 1, 1, null, 'x']) assert.equal(parseSave(serialize({ ...clone(playing(0)), v })).ok, false);
});

test('內容被改壞的存檔會被擋下來', () => {
  const base = playing();
  const cases = {
    現金不是數字: s => { s.cash = null; },
    未知天氣: s => { s.weather = 'constructor'; },
    未知設備: s => { s.stores[0].fixtures[0].type = 'toString'; },
    庫存長度不對: s => { s.stores[0].fixtures.find(f => f.slots.length).stock.pop(); },
    排班指到不存在的人: s => { s.stores[0].schedule[0].push('nobody'); },
    倉庫少商品: s => { delete s.warehouse.water; },
    店面位置不存在: s => { s.stores[0].lotId = '99-99'; },
    編號夾帶HTML: s => { s.staff[0].id = '"><img src=x>'; },
    員工撞號: s => { s.candidates[0].id = s.staff[0].id; },
  };
  for (const [name, f] of Object.entries(cases)) { const s = clone(base); f(s); assert.equal(parseSave(serialize(s)).ok, false, name); }
  assert.equal(parseSave('{"v":3,').ok, false);
  assert.equal(parseSave('[]').ok, false);
});

test('損毀的存檔會保留原文，重複讀取不會一直多存', () => {
  const raw = '{"v":2,"cash":';
  const st = fakeStorage({ [SAVE_KEY]: raw });
  const r = loadSave(st, 1);
  assert.equal(r.status, 'corrupt'); assert.equal(r.backedUp, true); assert.equal(r.raw, raw);
  loadSave(st, 2);
  assert.equal(corruptKeys(st).length, 1);
  assert.equal(st.getItem(corruptKeys(st)[0]), raw);
  st.setItem(SAVE_KEY, serialize(playing(0))); // 開新遊戲蓋掉原檔，備份還在
  assert.equal(loadSave(st).status, 'ok');
  assert.equal(corruptKeys(st).length, 1);
});

test('備份寫不進去時會說出來', () => {
  assert.equal(loadSave(fakeStorage({ [SAVE_KEY]: 'xx' }, true)).backedUp, false);
  assert.equal(loadSave(fakeStorage()).status, 'none');
});

test('讀檔後發的新編號不會跟舊的相撞', () => {
  const s = playing(); s.seq = 1; // 就算 seq 被改掉也要接得上
  const r = parseSave(serialize(s)).state;
  r.week = 4; G.simulateDay(r); r.cash = 1e7; G.jobAd(r);
  const ids = [...r.staff, ...r.candidates, ...r.stores, ...r.stores.flatMap(x => x.fixtures)].map(x => x.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('存檔 round-trip：讀回來的內容一樣，接著玩的結果也一樣', () => {
  const s = playing(5); // 跨過一次月底
  const r = parseSave(serialize(s));
  assert.ok(r.ok, r.error);
  const { lastReport, ...kept } = clone(s);
  assert.deepEqual(clone(r.state), kept);
  assert.equal(serialize(parseSave(serialize(r.state)).state), serialize(r.state));
  const go = (x) => { G.seed(99); G.autoBuy(x); G.simulateDay(x); const { lastReport: _, ...rest } = clone(x); return rest; };
  assert.deepEqual(go(r.state), go(s));
});

test('剛開局、還沒開店的存檔也能讀回來', () => {
  G.seed(1); const s = G.newGame('空', 'doctor');
  assert.ok(parseSave(serialize(s)).ok);
});

// 用新遊戲的狀態拆掉 v5 才有的東西，當作 v4 舊存檔
const SEASONAL = ['tangyuan', 'gingertea', 'xmascake', 'cocoa', 'luckybag', 'giftmini', 'sparkling', 'latesnack'];
function asV4(s) {
  const o = clone(s); o.v = 4;
  for (const k of ['quests', 'collection', 'achievements', 'brandPoints', 'title', 'decor', 'seasonCoins', 'stamps', 'tutorial', 'challenge', 'districtTitles', 'hallOfFame', 'departed', 'totals']) delete o[k];
  [...o.staff, ...o.candidates].forEach(p => delete p.career);
  o.stores.forEach(st => { delete st.life; SEASONAL.forEach(id => delete st.prices[id]); });
  SEASONAL.forEach(id => delete o.warehouse[id]);
  // 第 2 階段（六都、裝飾、外觀、等級提示）的欄位 v4 也沒有
  for (const k of ['cities', 'look', 'levelSeen']) delete o[k];
  o.lots.forEach(l => { delete l.city; delete l.area; delete l.landmark; });
  o.stores.forEach(st => delete st.decor);
  return o;
}
test('v4 舊存檔升級到 v5：新欄位補齊、季節商品齊全、舊資料保留', async () => {
  const { PRODUCTS, ACHIEVEMENTS } = await import('../src/data.js');
  const { validate } = await import('../src/save.js');
  assert.equal(SAVE_VERSION, 5);
  assert.deepEqual(PRODUCTS.filter(p => p.season).map(p => p.id).sort(), SEASONAL.slice().sort());
  const s = playing(5); // 跨過一次月底，有歷史紀錄
  const old = asV4(s);
  assert.equal(parseSave(serialize({ ...old, v: 5 })).ok, false, '沒升級的話 v5 驗證要擋下來');
  const r = parseSave(serialize(old));
  assert.ok(r.ok, r.error);
  const n = r.state;
  assert.equal(n.v, 5);
  assert.doesNotThrow(() => validate(n));
  // 舊資料原封不動
  assert.equal(n.cash, s.cash); assert.equal(n.brand, s.brand); assert.equal(n.day, s.day);
  assert.deepEqual(n.stores.map(x => [x.id, x.lotId, x.rep, x.fixtures]), s.stores.map(x => [x.id, x.lotId, x.rep, x.fixtures]));
  assert.deepEqual(n.staff.map(p => [p.id, p.name, p.wage, p.mood]), s.staff.map(p => [p.id, p.name, p.wage, p.mood]));
  assert.deepEqual(n.history, s.history);
  // 新商品：每間店有預設售價、倉庫是 0、圖鑑有紀錄
  for (const p of PRODUCTS) {
    assert.ok(Number.isInteger(n.warehouse[p.id]), p.id);
    n.stores.forEach(st => assert.ok(st.prices[p.id] > 0, p.id));
    assert.ok(n.collection[p.id], p.id);
  }
  SEASONAL.forEach(id => { assert.equal(n.warehouse[id], 0); assert.equal(n.stores[0].prices[id], PRODUCTS.find(p => p.id === id).ref); });
  // 能推算的有推算：累計營收、獲利月數、員工年資、上架紀錄
  assert.equal(n.totals.rev, s.history.reduce((a, h) => a + h.rev, 0) + s.ledger.rev);
  assert.equal(n.totals.weeks, s.day);
  assert.equal(n.totals.profitMonths, s.history.filter(h => h.profit > 0).length);
  n.staff.forEach(p => { assert.equal(p.career.weeks, p.days); assert.equal(p.career.joined, s.day - p.days); });
  assert.ok(n.collection.coffee.first >= 0 && n.collection.coffee.sold > 0);
  assert.equal(n.stores[0].life.rev, n.totals.rev);
  assert.equal(n.tutorial.done, true);
  // 已符合的成就直接補發（例如有月份獲利），品牌點數跟著加
  const got = ACHIEVEMENTS.filter(a => n.achievements[a.id] != null);
  assert.equal(n.brandPoints, got.reduce((a, x) => a + x.bp, 0));
  if (n.totals.profitMonths) assert.ok(n.achievements.profit != null);
  // 升級後可以接著玩、再存再讀
  G.autoBuy(n); G.simulateDay(n);
  assert.ok(parseSave(serialize(n)).ok);
  assert.equal(n.quests.week.length, 3);
});

test('v5 留存欄位壞掉會被擋下來，預設值可以通過', () => {
  const base = playing(2);
  const cases = {
    任務模板不存在: s => { s.quests.week[0].tpl = 'nope'; },
    任務目標不是數字: s => { s.quests.week[0].target = 'x'; },
    週任務跨週: s => { s.quests.week[0].end = s.quests.week[0].start + 2; },
    圖鑑少商品: s => { delete s.collection.xmascake; },
    圖鑑最佳週大於累計: s => { s.collection.water.best = s.collection.water.sold + 7; },
    未知成就: s => { s.achievements.hack = 1; },
    品牌點數負數: s => { s.brandPoints = -1; },
    裝飾點小數: s => { s.decor.points = 1.5; },
    員工沒有資歷: s => { delete s.staff[0].career; },
    店面沒有累計: s => { delete s.stores[0].life; },
    季節商品沒售價: s => { delete s.stores[0].prices.cocoa; },
    季節商品沒倉庫: s => { delete s.warehouse.cocoa; },
    地段稱號未知地段: s => { s.districtTitles.moon = 1; },
    離職原因未知: s => { s.departed.push({ id: 'p-1', name: 'x', days: 1, why: 'alien', day: 0 }); },
    挑戰缺編號: s => { s.challenge = {}; },
  };
  for (const [name, f] of Object.entries(cases)) { const s = clone(base); f(s); assert.equal(parseSave(serialize(s)).ok, false, name); }
  const ok = clone(base);
  ok.challenge = { id: 'speedrun' }; ok.districtTitles.school = 2; ok.hallOfFame.push({ name: '晴天便利' });
  ok.decor.owned.push('sign-xmas'); ok.stores[0].decor.push('xmastree', 'lights'); ok.seasonCoins.snow = 3;
  assert.ok(parseSave(serialize(ok)).ok);
});
