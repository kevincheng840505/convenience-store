// 宣傳活動、自動補貨、幫忙排班
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/sim.js';
import { PROMOS } from '../src/data.js';
import { serialize, parseSave } from '../src/save.js';

function game(stores = 1) {
  G.seed(11); const s = G.newGame('測試', 'mom'); s.cash = 5e6;
  for (let i = 0; i < stores; i++) { const l = s.lots.find(l => ![...s.stores, ...s.rival.stores].some(x => x.lotId === l.id)); assert.equal(G.openStore(s, l.id), null); G.applyTemplate(s, s.stores[i]); }
  return s;
}
const clone = (x) => JSON.parse(JSON.stringify(x));

test('宣傳活動：依店數解鎖，費用記帳，反悔全額退', () => {
  const s = game(); const c0 = s.cash;
  assert.match(G.startPromo(s, 'points'), /要有 3 家店/); assert.equal(s.cash, c0);
  assert.equal(G.startPromo(s, 'flyer'), null); assert.equal(s.cash, c0 - PROMOS.flyer.cost); assert.equal(s.ledger.other, PROMOS.flyer.cost);
  assert.equal(G.startPromo(s, 'sale'), null); assert.equal(s.cash, c0 - PROMOS.sale.cost); // 換一檔：前一檔退錢
  G.cancelPromo(s); assert.equal(s.cash, c0); assert.equal(s.ledger.other, 0); assert.equal(s.promo, null);
  const m = game(3); assert.equal(G.promoCost(m, 'flyer'), PROMOS.flyer.cost * 3);
  s.cash = 100; assert.equal(G.startPromo(s, 'flyer'), '資金不足');
  // 排好活動後又開分店：退的是當初付的錢，不能靠差額超支
  const n = game(1); G.startPromo(n, 'flyer'); G.openStore(n, n.lots.find(l => ![...n.stores, ...n.rival.stores].some(x => x.lotId === l.id)).id); n.cash = 0; assert.equal(G.startPromo(n, 'flyer'), '資金不足'); assert.equal(n.cash, 0);
});

test('宣傳活動：來客變多、只管一週，連著辦效果剩一半', () => {
  const s = game(); G.autoStaff(s, s.stores[0]); s.weather = 'sun'; const base = G.storeTraffic(s, s.stores[0]);
  G.startPromo(s, 'flyer'); assert.ok(Math.abs(G.storeTraffic(s, s.stores[0]) / base - 1.12) < 0.02);
  G.autoBuy(s); const { report } = G.simulateDay(s);
  assert.equal(report.promo, 'flyer'); assert.equal(s.promo, null);
  G.startPromo(s, 'flyer'); assert.equal(s.promo.k, 0.5); G.cancelPromo(s);
  s.day += 3; G.startPromo(s, 'flyer'); assert.equal(s.promo.k, 1);
});

test('九五折：結帳價變低，標價不動', () => {
  const s = game(); G.autoStaff(s, s.stores[0]); const before = { ...s.stores[0].prices };
  G.autoBuy(s); G.startPromo(s, 'sale'); const { replays } = G.simulateDay(s);
  const sold = replays[s.stores[0].id].customers.flatMap(c => c.bought); assert.ok(sold.length > 0);
  sold.forEach(b => assert.equal(b.price, Math.round(before[b.pid] * 0.95)));
  assert.deepEqual(s.stores[0].prices, before);
});

test('自動補貨：關著不動，月底那週留下房租', () => {
  const s = game(); assert.equal(G.autoRestock(s), null);
  s.autoStock = true; const rent = G.lotById(s, s.stores[0].lotId).rent;
  s.week = 4; s.cash = rent + 3000; const r = G.autoRestock(s);
  assert.ok(r.spent > 0 && r.spent <= 3000); assert.ok(s.cash >= rent);
  s.cash = rent - 1; assert.equal(G.autoRestock(s).spent, 0); assert.equal(s.cash, rent - 1);
});

test('幫忙排班：三班都有人，工讀生不排大夜，已經排好的不動', () => {
  for (let k = 0; k < 10; k++) {
    G.seed(k); const s = game(); const st = s.stores[0]; const r = G.autoStaff(s, st);
    if (!r.left) assert.ok(st.schedule.every(sh => sh.length === 1));
    st.schedule[2].forEach(id => assert.notEqual(s.staff.find(p => p.id === id).trait, 'student'));
    const was = clone(st.schedule); G.autoStaff(s, st); if (!r.left) assert.deepEqual(st.schedule, was);
  }
});

test('存檔：新欄位存得回來，舊存檔自動補上，壞的擋下來', () => {
  const s = game(); G.startPromo(s, 'flyer'); s.autoStock = true; s.promoLast.sale = 2;
  const r = parseSave(serialize(s)); assert.ok(r.ok, r.error); assert.deepEqual(r.state.promo, s.promo); assert.equal(r.state.autoStock, true);
  const old = clone(s); delete old.promo; delete old.promoLast; delete old.autoStock;
  const o = parseSave(serialize(old)); assert.ok(o.ok, o.error); assert.equal(o.state.promo, null); assert.equal(o.state.autoStock, false);
  const bad = clone(s); bad.promo.id = '<b>'; assert.equal(parseSave(serialize(bad)).ok, false);
});
