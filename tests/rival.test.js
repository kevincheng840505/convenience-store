// 跟對手過招、照別家店擺、分店總覽
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/sim.js';
import { RIVAL_MOVES, FIXTURES } from '../src/data.js';
import { serialize, parseSave } from '../src/save.js';

function duel(seed = 1) { // 對手的店隔壁開一家
  G.seed(seed); const s = G.newGame('測試', 'mom'); s.cash = 5e6; const r = s.rival.stores[0], rl = G.lotById(s, r.lotId);
  const l = s.lots.find(l => l.id !== rl.id && G.cheb(l, rl) <= 1 && !s.rival.stores.some(x => x.lotId === l.id));
  assert.equal(G.openStore(s, l.id), null); G.applyTemplate(s, s.stores[0]); return { s, r, st: s.stores[0] };
}
test('試吃大會：對手吸引力下降、我的來客變多，兩週後恢復', () => {
  const { s, r, st } = duel(); s.weather = 'sun'; const share = G.rivalInfo(s, r).share, me = G.storeTraffic(s, st), c0 = s.cash;
  const out = G.rivalMove(s, r.lotId, 'taste'); assert.ok(out.ok); assert.equal(s.cash, c0 - RIVAL_MOVES.taste.cost);
  assert.ok(G.rivalInfo(s, r).share < share); assert.ok(G.storeTraffic(s, st) >= me);
  G.simulateDay(s); assert.equal(r.hit, 1); G.simulateDay(s); assert.equal(r.hit, 0);
});
test('每週一招、同一家要隔三週、附近沒有店不能出招', () => {
  const { s, r } = duel(); assert.ok(!G.rivalMove(s, r.lotId, 'taste').err);
  assert.match(G.rivalMoveBlock(s, r.lotId, 'mascot'), /這週已經/); s.day++; assert.match(G.rivalMoveBlock(s, r.lotId, 'mascot'), /2 週後/); s.day += 2; assert.equal(G.rivalMoveBlock(s, r.lotId, 'mascot'), null);
  s.stores = []; assert.match(G.rivalMoveBlock(s, r.lotId, 'taste'), /附近沒有/); assert.ok(G.rivalMove(s, 'nope', 'taste').err);
});
test('挖角與踩街：有成功也有失敗，數值留在範圍內', () => {
  const seen = { poach: new Set(), mascot: new Set() };
  for (let i = 0; i < 40; i++) for (const k of ['poach', 'mascot']) {
    const { s, r, st } = duel(1); G.seed(i); const n = s.candidates.length, rep = r.rep, mine = st.rep; const out = G.rivalMove(s, r.lotId, k); seen[k].add(out.ok);
    if (k === 'poach') assert.equal(s.candidates.length, n + (out.ok ? 1 : 0)); else if (out.ok) assert.ok(r.rep < rep); else assert.equal(st.rep, mine - 3);
    assert.ok(r.rep >= 10 && r.rep <= 95);
  }
  assert.equal(seen.poach.size, 2); assert.equal(seen.mascot.size, 2);
});
test('過招的紀錄存得回來', () => {
  const { s, r } = duel(); G.rivalMove(s, r.lotId, 'taste'); const p = parseSave(serialize(s)); assert.ok(p.ok, p.error); assert.equal(p.state.rival.stores[0].hit, 2);
  s.rival.stores[0].hit = 'x'; assert.equal(parseSave(serialize(s)).ok, false);
});
test('照別家店擺：商品與售價相同，大小不同也不會擺壞，錢算得對', () => {
  const sizes = new Set(); G.seed(4); const s = G.newGame('測試', 'mom'); s.cash = 9e7;
  s.lots.filter(l => !s.rival.stores.some(r => r.lotId === l.id)).forEach(l => { const k = l.w + 'x' + l.d; if (!sizes.has(k)) { sizes.add(k); G.openStore(s, l.id); } });
  assert.ok(sizes.size > 2);
  for (const from of s.stores) for (const to of s.stores) {
    if (from === to) continue; G.applyTemplate(s, from); from.prices.tea = 27; from.fixtures.find(f => f.type === 'fridge').slots[0] = 'beer'; to.fixtures = [];
    const c0 = s.cash; const r = G.copyLayout(s, from, to);
    assert.ok(G.checkLayout(to).ok, `${from.w}x${from.d}→${to.w}x${to.d}`); assert.equal(r.put + r.skip, from.fixtures.length); assert.equal(to.prices.tea, 27);
    assert.equal(c0 - s.cash, to.fixtures.reduce((a, f) => a + FIXTURES[f.type].cost, 0));
    if (from.w === to.w && from.d === to.d && from.door === to.door) assert.equal(r.skip, 0);
    assert.ok(r.put >= Math.min(6, from.fixtures.length * 0.6), `${from.w}x${from.d}→${to.w}x${to.d} 只擺了 ${r.put}/${from.fixtures.length}`);
  }
  const [a, b] = s.stores; s.cash = 100; b.fixtures = []; assert.equal(G.copyLayout(s, a, b).put, 0); assert.equal(s.cash, 100);
});
test('分店總覽：沒排班、擺設、缺貨都列得出來', () => {
  const { s, st } = duel(); let I = G.storeIssues(s, st); assert.ok(I.some(x => x.tab === 'staff' && /3 班沒人/.test(x.text)));
  G.autoStaff(s, st); G.simulateDay(s); I = G.storeIssues(s, st); assert.ok(I.some(x => x.tab === 'stock' && /缺貨/.test(x.text)));
  st.fixtures = []; assert.equal(G.storeIssues(s, st)[0].tab, 'fixture');
});
test('剛開的分店：一鍵補貨會多備它的份', () => {
  const { s, st } = duel(); G.autoStaff(s, st); G.autoBuy(s); G.simulateDay(s); const need = () => ['tea', 'chips', 'rice'].reduce((a, p) => a + G.suggest(s, p), 0); const before = need();
  G.openStore(s, s.lots.find(l => ![...s.stores, ...s.rival.stores].some(x => x.lotId === l.id)).id); G.copyLayout(s, st, s.stores[1]); assert.ok(need() > before);
});
test('試吃大會的最後一週剛好是月底：結算時還有效', () => {
  const { s, r, st } = duel(); G.autoStaff(s, st); s.week = 4; r.hit = 1; r.weak = 2;
  r.rep = 40; st.rep = 60; for (let p = 0.95; p < 1.3 && G.rivalInfo(s, r).share >= 0.4; p += 0.01) r.price = p; assert.ok(G.rivalInfo(s, r).share < 0.4);
  r.hit = 0; assert.ok(G.rivalInfo(s, r).share >= 0.4, '沒有效果時不會吃緊'); r.hit = 1; r.weak = 2;
  st.fixtures.forEach(f => { f.slots = f.slots.map(() => null); f.stock = f.stock.map(() => 0); }); s.cash = 9e6; st.schedule = [[], [], []]; st.rep = 62;
  G.simulateDay(s); assert.ok(!s.rival.stores.includes(r), '應該關門');
});
