import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/sim.js';
import { FIXTURES } from '../src/data.js';

function setup(district = 'school', seed = 7) {
  G.seed(seed);
  const s = G.newGame('測試', 'mom');
  const lot = s.lots.find(l => l.district === district && !s.rival.stores.some(r => r.lotId === l.id));
  assert.equal(G.openStore(s, lot.id), null);
  const st = s.stores[0];
  return { s, st };
}
function staffUp(s, st, n = 6) {
  for (let i = 0; i < n; i++) G.hire(s, s.candidates[0].id);
  s.staff.forEach((p, i) => G.toggleShift(s, st, i % 3, p.id));
}

test('建議配置在每一種地段都能直接營業', () => {
  for (const d of ['site', 'school', 'office', 'luxury', 'housing', 'suburb', 'station']) {
    const { s, st } = setup(d);
    const r = G.applyTemplate(s, st);
    assert.ok(r.ok, `${d}: ${r.problems.join('、')}`);
    assert.ok(st.fixtures.some(f => f.type === 'counter'));
  }
});

test('不能擋住大門、不能疊在一起', () => {
  const { st } = setup();
  const [ex, ez] = G.entryCells(st)[0];
  assert.match(G.canPlace(st, 'shelf', ex, ez, 0), /大門|範圍/);
  assert.equal(G.canPlace(st, 'shelf', 1, 1, 0), null);
  st.fixtures.push({ id: 'x', type: 'shelf', x: 1, z: 1, rot: 0, slots: [], stock: [] });
  assert.match(G.canPlace(st, 'shelf', 1, 1, 0), /已經有東西/);
});

test('被包圍的貨架會被標成走不到', () => {
  const { s, st } = setup();
  G.placeFixture(s, st, 'counter', 5, st.d - 2, 2);
  G.placeFixture(s, st, 'rack', 0, 0, 0);       // 角落的書報架
  G.placeFixture(s, st, 'shelf', 0, 1, 2, true); // 擋住它的正面
  const chk = G.checkLayout(st);
  assert.ok(chk.bad.length >= 1);
});

test('一整天的營業：有營收、有客人、錢的帳對得上', () => {
  const { s, st } = setup('office');
  G.applyTemplate(s, st); staffUp(s, st); G.autoBuy(s);
  const cash0 = s.cash;
  const { report, replays } = G.simulateDay(s);
  const R = report.stores[0];
  assert.ok(R.cust > 200 && R.served > 100, `來客 ${R.cust} 結帳 ${R.served}`);
  assert.ok(report.rev > 0 && report.wages > 0);
  assert.ok(replays[st.id].customers.length > 0);
  assert.ok(s.cash > cash0 - report.wages); // 至少收到營收
  assert.equal(s.week, 2);
});

test('同一座貨架，放在櫃台旁比放在角落賣得好', () => {
  const run = (nearCounter) => {
    let total = 0;
    for (let k = 0; k < 4; k++) {
      const { s, st } = setup('school', 100 + k);
      G.placeFixture(s, st, 'counter', st.door + 3, st.d - 2, 2, true);
      G.placeFixture(s, st, 'fridge', 0, 0, 0, true);
      const x = nearCounter ? st.door + 5 : st.w - 2;
      const z = nearCounter ? st.d - 2 : 0;
      G.placeFixture(s, st, 'shelf', x, z, nearCounter ? 2 : 0, true);
      const f = st.fixtures[st.fixtures.length - 1]; f.slots = ['gum', 'choco', 'battery', 'chips'];
      staffUp(s, st); G.autoBuy(s); for (const p of ['gum', 'choco', 'battery', 'chips']) G.buy(s, p, 300);
      const { report } = G.simulateDay(s);
      total += report.stores[0].fixSales[f.id]?.n || 0;
    }
    return total;
  };
  const near = run(true), far = run(false);
  assert.ok(near > far, `櫃台旁 ${near} 件，角落 ${far} 件`);
});

test('心情很差的店員會離職', () => {
  const { s, st } = setup();
  G.applyTemplate(s, st); staffUp(s, st, 3);
  s.staff.forEach(p => { p.mood = 5; p.wage = 196; p.expect = 300; });
  for (let i = 0; i < 6 && s.staff.length; i++) { G.autoBuy(s); G.simulateDay(s); }
  assert.ok(s.staff.length < 3);
});

test('連續兩個月虧損會破產', () => {
  const { s } = setup();
  s.lossStreak = 1; s.week = 4; s.ledger.rev = 0; // 沒營業、只付房租
  G.simulateDay(s);
  assert.equal(s.gameOver, true);
});

test('套用建議配置只收實際留下來的設備錢，擺不下的要全額退', () => {
  // office 的小店面（8 格寬）會有貨架擋到別人而被撤回，過去每次撤回都損失 80%
  for (let k = 0; k < 12; k++) {
    for (const d of ['office', 'station', 'school']) {
      const { s, st } = setup(d, k);
      const cash0 = s.cash;
      G.applyTemplate(s, st);
      const value = st.fixtures.reduce((a, f) => a + FIXTURES[f.type].cost, 0);
      assert.equal(cash0 - s.cash, value, `${d} seed ${k}`);
    }
  }
});

test('錢不夠時套用建議配置不會賣掉別的設備', () => {
  const { s, st } = setup('school');
  s.cash = 70000;
  G.applyTemplate(s, st);
  const value = st.fixtures.reduce((a, f) => a + FIXTURES[f.type].cost, 0);
  assert.equal(70000 - s.cash, value);
  assert.ok(st.fixtures.some(f => f.type === 'counter'));
});

test('動線快取：移動設備後會重算', () => {
  const { s, st } = setup();
  G.placeFixture(s, st, 'rack', 0, 0, 0, true);
  const before = G.navOf(st);
  assert.equal(G.navOf(st), before); // 沒動就用同一份
  const at = () => G.navOf(st).toFixture(G.navOf(st).entry, st.fixtures[0]).cell;
  assert.deepEqual(at(), [0, 1]);
  G.moveFixture(st, st.fixtures[0].id, 2, 0, 0);
  assert.notEqual(G.navOf(st), before);
  assert.deepEqual(at(), [2, 1]);
});

test('離店路線走到大門，長度跟最短路徑一樣', () => {
  const { s, st } = setup('suburb'); G.applyTemplate(s, st);
  const nav = G.navOf(st);
  for (const f of st.fixtures) {
    const { cell, d } = nav.toFixture(nav.entry, f);
    const p = nav.toEntry(cell);
    assert.equal(p.length, d);
    if (d) assert.deepEqual(p[p.length - 1], nav.entry);
  }
});

test('快照第一張完整，之後只記有變的貨架', () => {
  const { s, st } = setup('office');
  G.applyTemplate(s, st); staffUp(s, st); G.autoBuy(s);
  const { snapshots } = G.simulateDay(s).replays[st.id];
  const size = (sn) => Object.keys(sn.stock).length;
  const full = size(snapshots[0]);
  assert.equal(full, st.fixtures.filter(f => f.type !== 'counter').length);
  assert.ok(snapshots.slice(1).some(sn => size(sn) < full));
  let prev = { ...snapshots[0].stock };
  for (const sn of snapshots.slice(1)) for (const id in sn.stock) { assert.ok(prev[id]); prev[id] = sn.stock[id]; }
});
