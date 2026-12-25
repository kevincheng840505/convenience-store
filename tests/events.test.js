// 突發事件、店鋪評鑑、每週走勢、客人小卡
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/sim.js';
import { EVENTS, EVENT_RULES } from '../src/events.js';
import { TREND_MAX, STAR_REWARD, starOf } from '../src/review.js';
import { serialize, parseSave } from '../src/save.js';
import { thought, custName } from '../src/person.js';
import { PRODUCTS } from '../src/data.js';

function game(brand = '測試') {
  G.seed(11); const s = G.newGame(brand, 'mom'); s.cash = 5e6; const l = s.lots.find(l => !s.rival.stores.some(x => x.lotId === l.id)); G.openStore(s, l.id); G.applyTemplate(s, s.stores[0]);
  G.autoStaff(s, s.stores[0]); s.autoStock = true; G.skipTutorial(s); return s;
}
const week = (s) => { G.autoRestock(s); return G.simulateDay(s); };
const clone = (x) => JSON.parse(JSON.stringify(x));

test('突發事件：每一件的每個選項都能選，錢和口碑合理，存檔讀得回來', () => {
  const seen = new Set();
  for (let n = 0; n < 60 && seen.size < Object.keys(EVENTS).length; n++) {
    const s = game('測' + n); s.warehouse.rice = s.warehouse.sandwich = 200; week(s); week(s); PRODUCTS.slice(0, 8).forEach(p => { s.warehouse[p.id] = 150; });
    for (let d = 0; d < 6; d++) {
      const ev = G.pendingEvent(s);
      if (ev) {
        seen.add(ev.id); assert.ok(ev.text && ev.who && ev.options.length >= 2, ev.id); assert.ok(ev.options.some(o => !o.why && !o.cost), `${ev.id} 要有不花錢的選項`);
        ev.options.forEach((o, i) => {
          if (o.why) return; const t = clone(s), e = G.pendingEvent(t); assert.equal(e.id, ev.id); const goods = () => PRODUCTS.reduce((a, p) => a + t.warehouse[p.id] * p.cost, 0); const c0 = t.cash + goods(), l0 = t.ledger.other; const r = G.resolveEvent(t, e, i);
          assert.ok(r.text, `${ev.id}/${i}`); assert.equal(c0 - t.cash - goods(), t.ledger.other - l0, `${ev.id}/${i}：現金＋存貨的變化要等於帳上的損益`);
          assert.equal(G.pendingEvent(t), null); assert.ok(G.resolveEvent(t, e, i).error); const back = parseSave(serialize(t)); assert.ok(back.ok, back.error); assert.deepEqual(back.state.fx, t.fx);
        });
      }
      s.day++;
    }
  }
  assert.deepEqual([...seen].sort(), Object.keys(EVENTS).sort());
});
test('突發事件：效果只管下一次營業；教學中、挑戰中不會出現；同一件隔一陣子才會再來', () => {
  const s = game(); week(s); s.fx = [{ id: 'temple', traffic: 1.2 }]; const st = s.stores[0]; const a = G.storeTraffic(s, st); s.fx = []; const b = G.storeTraffic(s, st); assert.ok(Math.abs(a / b - 1.2) < 0.02);
  s.fx = [{ id: 'temple', traffic: 1.2 }]; week(s); assert.deepEqual(s.fx, []);
  const last = {}; let n = 0;
  for (let i = 0; i < 120; i++) { s.day++; const ev = G.pendingEvent(s); if (!ev) continue; n++; if (last[ev.id] != null) assert.ok(s.day - last[ev.id] >= EVENT_RULES.again); last[ev.id] = s.day; s.eventLast[ev.id] = s.day; }
  assert.ok(n > 40 && n < 100, String(n));
  for (let i = 0; i < 20; i++) { s.day++; s.tutorial.done = false; assert.equal(G.pendingEvent(s), null); s.tutorial.done = true; s.challenge = { id: 'x' }; assert.equal(G.pendingEvent(s), null); s.challenge = null; }
});
test('評鑑：五項 0～100，擺設壞掉分數會掉；第一次拿到星星給裝飾點，掉下來不重複給', () => {
  const s = game(); const st = s.stores[0]; assert.equal(G.reviewStore(s, st), null); const p0 = s.decor.points; const { report } = week(s); const r = G.reviewStore(s, st);
  assert.equal(r.items.length, 5); r.items.forEach(x => assert.ok(x.v >= 0 && x.v <= 100 && x.tip, x.id)); assert.equal(r.stars, starOf(r.score)); assert.equal(st.star, r.stars);
  assert.ok(s.decor.points - p0 >= STAR_REWARD.slice(2, r.stars + 1).reduce((a, b) => a + b, 0)); assert.equal(report.stars.length, r.stars > 1 ? 1 : 0);
  const best = st.star; st.decor = ['plant', 'cat', 'lantern', 'lights']; assert.ok(G.reviewStore(s, st).score > r.score); st.fixtures = st.fixtures.filter(f => f.type !== 'counter'); assert.ok(G.reviewStore(s, st).score < r.score + 6);
  const d = clone(s); d.stores[0].star = 5; const { report: r2 } = week(d); assert.equal(r2.stars.length, 0); assert.equal(d.stores[0].star, 5); assert.ok(best >= 1);
});
test('走勢：每週一筆、有上限；舊存檔沒有這些欄位也讀得進來', () => {
  const s = game(); for (let i = 0; i < 3; i++) week(s); assert.equal(s.trend.length, 3); s.trend = Array.from({ length: TREND_MAX }, (_, i) => ({ d: i, rev: 1, profit: 1, cust: 1, rep: 50 })); week(s); assert.equal(s.trend.length, TREND_MAX);
  const old = clone(s); ['fx', 'eventAt', 'eventLast', 'trend'].forEach(k => delete old[k]); old.stores.forEach(st => delete st.star); const r = parseSave(serialize(old)); assert.ok(r.ok, r.error); assert.deepEqual(r.state.trend, []);
  const bad = clone(s); bad.fx = [{ id: 'temple', traffic: 99 }]; assert.equal(parseSave(serialize(bad)).ok, false);
});
test('客人小卡：整天每一位客人、每個時間點都說得出在做什麼，手上的東西跟結帳一致', () => {
  const s = game(); const { replays } = week(s); const rp = replays[s.stores[0].id];
  rp.customers.forEach(c => { assert.ok(custName(c)); for (let t = c.t0; t <= c.t1; t += 0.7) { const q = thought(c, t); assert.ok(q.face && q.doing && q.say && !/undefined|「」/.test(q.say)); assert.ok(q.got.length <= c.bought.length); } if (!c.angry && c.end) assert.equal(thought(c, c.end).got.length, c.bought.length); });
});
