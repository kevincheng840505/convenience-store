// 平衡回歸測試（小樣本）。完整數據請跑 node tests/balance-harness.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/sim.js';
import { playGame, measure, priceCurve } from './balance-harness.js';

test('harness：同樣的 seed 量出同樣的結果', () => {
  assert.deepEqual(measure({ games: 2, months: 2 }), measure({ games: 2, months: 2 }));
});

test('首月破產率：普通難度為 0', () => {
  for (const bot of ['novice', 'sloppy', 'steady']) assert.equal(measure({ games: 4, months: 1, bot }).firstMonthBankrupt, 0, bot);
});

test('對手展店至少隔兩個月', () => {
  for (let seed = 0; seed < 3; seed++) {
    const { rivalOpens } = playGame({ seed, diff: 'doctor', bot: 'novice', months: 8 });
    rivalOpens.slice(1).forEach((m, i) => assert.ok(m - rivalOpens[i] >= 2, rivalOpens.join()));
  }
});

test('價格曲線：單調遞減、沒有突然的轉折', () => {
  for (let r = 0.5; r < 2; r += 0.01) { assert.ok(G.buyProb(r + 0.01) <= G.buyProb(r) + 1e-12); assert.ok(G.buyProb(r) >= 0 && G.buyProb(r) <= 1); }
  assert.ok(priceCurve().worst < 0.15);
});

function game() { G.seed(3); const s = G.newGame('測試', 'mom'); const l = s.lots.find(x => !s.rival.stores.some(r => r.lotId === x.id)); G.openStore(s, l.id); return s; }

test('心情差的店員一定先預警一週才會走', () => {
  for (let k = 0; k < 20; k++) {
    G.seed(k); const s = game(); G.seed(k + 50);
    G.hire(s, s.candidates[0].id); const p = s.staff[0]; p.mood = 5; p.wage = 196; p.expect = 300; p.trait = null;
    const { report } = G.simulateDay(s);
    assert.equal(s.staff.length, 1);
    assert.ok(report.events.some(e => e.includes(p.name) && e.includes('可能會離職')));
  }
});

// 直接設好帳面再過月底（沒有客人上門，當月只多扣房租）
function monthEnd(s, { rev, loss, cash, streak = 0 }) {
  const rent = G.lotById(s, s.stores[0].lotId).rent;
  s.week = 4; s.lossStreak = streak; s.cash = cash + rent;
  s.ledger = { ...G.blankLedger(), rev, cogs: rev + loss - rent };
  return G.simulateDay(s).month;
}
test('破產緩衝：第二個月小虧可以多撐一個月，大虧或第三個月就破產', () => {
  const run = (o) => { const s = game(); monthEnd(s, { cash: 500000, ...o }); return s.gameOver; };
  assert.equal(run({ rev: 400000, loss: 40000, streak: 1 }), false);  // 虧 10%
  assert.equal(run({ rev: 400000, loss: 80000, streak: 1 }), true);   // 虧 20%
  assert.equal(run({ rev: 400000, loss: 40000, streak: 1, cash: 100 }), true); // 付不出下個月房租
  assert.equal(run({ rev: 400000, loss: 40000, streak: 2 }), true);   // 第三個月
});

test('破產緩衝：透支 15 萬以內通融一個月，還不出來或透支太多就破產', () => {
  const s = game(); monthEnd(s, { rev: 400000, loss: 1000, cash: -100000 });
  assert.equal(s.gameOver, false); assert.equal(s.overdraft, true);
  monthEnd(s, { rev: 400000, loss: -5000, cash: -50000 });
  assert.equal(s.gameOver, true);
  const b = game(); monthEnd(b, { rev: 400000, loss: 1000, cash: -200000 });
  assert.equal(b.gameOver, true);
});

test('月報拆成來客、缺貨、排隊、報廢四個成因', () => {
  const prev = { ...G.blankStats(), cust: 1000 };
  const c = G.monthCauses({ cust: 800, closed: 100, served: 500, rev: 40000, outN: 30, outLost: 900, queueN: 10, queueLost: 600, spoil: 2000 }, prev);
  assert.deepEqual(c.traffic, { n: 800, prev: 1000, closed: 100, lost: 100 * 80 + 200 * 50 });
  assert.deepEqual([c.out.lost, c.queue.lost, c.spoil.lost, c.spoil.rate], [900, 600, 2000, 0.05]);
  const { state } = playGame({ seed: 1, months: 1 });
  assert.ok(state.lastStats.cust > 0); assert.equal(state.stats.cust, 0);
});
