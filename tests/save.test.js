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
