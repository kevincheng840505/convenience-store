import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/meta.js';
import { SAVE_KEY } from '../src/save.js';
import { DAILY_TASKS } from '../src/data.js';

function fakeStorage(init = {}) {
  const o = Object.create({ getItem(k) { return Object.hasOwn(this, k) ? this[k] : null; }, setItem(k, v) { this[k] = String(v); } });
  return Object.assign(o, init);
}

test('meta 存在獨立的 key，壞掉就從頭開始', () => {
  assert.equal(M.META_KEY, SAVE_KEY + '-meta');
  const st = fakeStorage();
  assert.deepEqual(M.loadMeta(st), M.blankMeta());
  const m = M.blankMeta(); M.checkIn(m, '2026-12-14'); M.saveMeta(st, m);
  assert.deepEqual(M.loadMeta(st), m);
  assert.equal(st.getItem(SAVE_KEY), null); // 不碰主存檔
  for (const bad of ['{', '{"v":1}', JSON.stringify({ ...m, decor: -1 }), JSON.stringify({ ...m, tasks: [{ id: 'nope', n: 0, claimed: false }] })]) {
    st[M.META_KEY] = bad; assert.deepEqual(M.loadMeta(st), M.blankMeta());
  }
});

test('同一天只能簽到一次', () => {
  const m = M.blankMeta();
  const r = M.checkIn(m, '2026-12-14');
  assert.deepEqual(r, { ok: true, decor: 6, streak: 1 });
  const again = M.checkIn(m, '2026-12-14');
  assert.equal(again.ok, false);
  assert.equal(m.decor, 6); assert.equal(m.total, 1);
});

test('連續天數：隔天續、跨月跨年也算，斷一天重來', () => {
  const m = M.blankMeta();
  ['2026-12-30', '2026-12-31', '2027-01-01'].forEach(d => M.checkIn(m, d));
  assert.equal(m.streak, 3); assert.equal(M.streakNow(m, '2027-01-02'), 3);
  assert.equal(M.streakNow(m, '2027-01-03'), 0); // 昨天沒簽，顯示 0
  M.checkIn(m, '2027-01-03');
  assert.equal(m.streak, 1); assert.equal(m.best, 3);
  assert.equal(M.prevDay('2028-03-01'), '2028-02-29');
  // 簽到獎勵隨連續天數增加，有上限
  assert.ok(M.checkInReward(3) > M.checkInReward(1));
  assert.equal(M.checkInReward(30), M.checkInReward(7));
});

test('每日任務：日期決定、同一天固定、跨日重置；完成才能領，只能領一次', () => {
  const a = M.dailyTasks('2026-12-14');
  assert.deepEqual(a, M.dailyTasks('2026-12-14'));
  assert.equal(a.length, 3);
  const ev = a.map(t => DAILY_TASKS.find(x => x.id === t.id).event);
  assert.equal(new Set(ev).size, ev.length);
  const days = Array.from({ length: 20 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`);
  assert.ok(new Set(days.map(d => JSON.stringify(M.dailyTasks(d)))).size > 1, '每天要換');

  const m = M.blankMeta(); const day = '2026-12-14';
  M.rollover(m, day);
  const t = M.taskInfo(m.tasks[0]);
  assert.equal(M.claimTask(m, day, t.id).ok, false); // 還沒完成
  let done = [];
  for (let i = 0; i < t.goal; i++) done = M.track(m, day, t.event);
  assert.deepEqual(done.map(x => x.id), [t.id]);
  assert.deepEqual(M.track(m, day, t.event), []); // 完成後不再計
  assert.deepEqual(M.claimTask(m, day, t.id), { ok: true, decor: t.decor });
  assert.equal(M.claimTask(m, day, t.id).ok, false);
  assert.equal(m.decor, t.decor);
  // 隔天：任務重抽、進度歸零，累積點數保留
  M.track(m, '2026-12-15', 'nothing');
  assert.equal(m.day, '2026-12-15');
  assert.deepEqual(m.tasks, M.dailyTasks('2026-12-15'));
  assert.ok(m.tasks.every(x => x.n === 0 && !x.claimed));
  assert.equal(m.decor, t.decor);
  assert.ok(M.validMeta(m));
});

test('dateKey 用本地日期', () => {
  assert.equal(M.dateKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});
