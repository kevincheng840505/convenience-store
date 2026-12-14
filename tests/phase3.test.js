// 第 3 階段：服務設施、員工生涯（年資／專長／店長／退休／稀有度／徵才／離職回看）、地段稱號、收購、影響力、
// 集章冊、每週挑戰與排行榜、新手教學、存檔槽與自動備份、裝飾商店兌換
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/sim.js';
import * as CH from '../src/challenge.js';
import * as SL from '../src/slots.js';
import { META_KEY } from '../src/meta.js';
import { FIXTURES, SERVICES, SERVICE_RULES, JOB_ADS, MANAGER_RULES, RETIRE_WEEKS, STAMP_RULES, TUTORIAL, TUTORIAL_DONE_REWARD, CHALLENGE_RULES, BUYOUT_RULES, COIN_EXCHANGE } from '../src/data.js';
import { SAVE_KEY, parseSave, serialize, loadSave, corruptKeys } from '../src/save.js';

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
const roundTrip = (s) => { const r = parseSave(serialize(s)); assert.ok(r.ok, r.error); return r.state; };
const clone = (o) => JSON.parse(JSON.stringify(o));
function memStorage() { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), key: i => [...m.keys()][i], get length() { return m.size; }, _m: m }; }
// 找一個放得下的位置
function spot(st, type) {
  for (let z = 0; z < st.d; z++) for (let x = 0; x < st.w; x++) for (let r = 0; r < 4; r++) {
    if (G.canPlace(st, type, x, z, r)) continue;
    const before = G.checkLayout(st).bad.length; st.fixtures.push({ id: 'tmp', type, x, z, rot: r, slots: [], stock: [] });
    const ok = G.checkLayout(st).bad.length === before; st.fixtures.pop();
    if (ok) return [x, z, r];
  }
  return null;
}

// ---------- 服務設施 ----------
test('服務設施：4 種、沒有商品格、每店一台、ATM／包裹櫃是合約設備不能拆、建議配置不會拆它們', () => {
  assert.deepEqual(Object.keys(SERVICES).sort(), ['atm', 'copier', 'parcel', 'seats']);
  Object.keys(SERVICES).forEach(k => { assert.equal(FIXTURES[k].slots, 0); assert.ok(FIXTURES[k].service); });
  const s = playing(); const st = s.stores[0];
  const [x, z, r] = spot(st, 'atm'); const cash = s.cash;
  assert.equal(G.placeFixture(s, st, 'atm', x, z, r), null);
  assert.equal(s.cash, cash - FIXTURES.atm.cost);
  const atm = st.fixtures.find(f => f.type === 'atm');
  const [x2, z2, r2] = spot(st, 'atm');
  assert.match(G.placeFixture(s, st, 'atm', x2, z2, r2), /一台就夠/);
  assert.match(G.sellFixture(s, st, atm.id), /不能拆/);
  assert.ok(st.fixtures.includes(atm));
  G.applyTemplate(s, st);
  assert.ok(st.fixtures.some(f => f.id === atm.id), '套用建議配置後 ATM 還在');
  assert.equal(G.checkLayout(st).ok, true);
  // 座位區可以賣
  const sp = spot(st, 'seats'); assert.ok(sp); assert.equal(G.placeFixture(s, st, 'seats', ...sp), null);
  assert.equal(G.sellFixture(s, st, st.fixtures.find(f => f.type === 'seats').id), null);
  assert.deepEqual(roundTrip(s).stores[0].fixtures.map(f => f.type).sort(), st.fixtures.map(f => f.type).sort());
});

test('服務設施：沒擺時營業結果完全不變；擺了會多來客人、客群加成有上限、走不到就沒效果', () => {
  const a = playing(2, 5), b = playing(2, 5);
  assert.deepEqual(a.stores[0].last.byType, b.stores[0].last.byType); // 沒有設施：同 seed 同結果
  const st = b.stores[0];
  ['atm', 'parcel', 'copier', 'seats'].forEach(t => { const sp = spot(st, t); if (sp) G.placeFixture(b, st, t, ...sp, true); });
  const sb = G.serviceBonus(st);
  assert.ok(sb.list.length >= 3, '至少擺得下三種');
  Object.keys(G.serviceBonus(st).byType).forEach(k => assert.ok(sb.mult(k) <= 1 + SERVICE_RULES.cap + 1e-9));
  assert.ok(sb.rep <= SERVICE_RULES.repCap);
  G.seed(77); const ra = G.simulateStore(a, a.stores[0], G.boostsFor(a)).R;
  G.seed(77); const rb = G.simulateStore(b, st, G.boostsFor(b)).R;
  assert.ok(rb.cust > ra.cust, `${rb.cust} > ${ra.cust}`);
  assert.ok(rb.cust <= ra.cust * (1 + SERVICE_RULES.cap) + 10);
  assert.ok(rb.svcUse > 0);
  // 走不到（設施被列為 bad）就沒有加成
  const bad = st.fixtures.filter(f => FIXTURES[f.type].service).map(f => f.id);
  assert.equal(G.serviceBonus(st, bad).list.length, 0);
});

// ---------- 員工 ----------
test('員工：專長＝最高能力、年資稱呼、稀有度看能力總和＋個性', () => {
  const p = { sta: 2, spd: 5, fri: 3, care: 3, trait: 'smile', career: { weeks: 13 } };
  assert.equal(G.specialty(p).name, '收銀快手');
  assert.equal(G.seniority(p).name, '資深');
  assert.equal(G.rarity(p).id, 'rare'); // 13 + 1
  assert.equal(G.rarity({ ...p, sta: 5, fri: 5, care: 4 }).id, 'legend');
  assert.equal(G.rarity({ sta: 2, spd: 2, fri: 2, care: 2, trait: 'late' }).id, 'common');
  assert.equal(G.specialty({ sta: 3, spd: 3, fri: 3, care: 3 }).key, 'spd'); // 同分照順序
});

test('徵才：普通刊登跟以前一樣 4 人 8k；金牌獵才 2 人、比較貴、能力明顯比較好', () => {
  assert.equal(JOB_ADS.normal.cost, 8000);
  G.seed(3); const s = G.newGame('x', 'mom'); s.candidates = [];
  let cash = s.cash; assert.equal(G.jobAd(s), null); assert.equal(s.candidates.length, 4); assert.equal(s.cash, cash - 8000);
  const sum = (L) => L.reduce((a, p) => a + p.sta + p.spd + p.fri + p.care, 0) / L.length;
  const normal = [], gold = [];
  for (let i = 0; i < 40; i++) { s.candidates = []; s.cash = 1e6; G.jobAd(s, 'normal'); normal.push(...s.candidates); s.candidates = []; G.jobAd(s, 'gold'); gold.push(...s.candidates); }
  assert.equal(gold.length, 80);
  assert.ok(sum(gold) > sum(normal) + 3, `${sum(gold)} vs ${sum(normal)}`);
  s.cash = 1000; s.candidates = []; assert.equal(G.jobAd(s, 'gold'), '資金不足');
  assert.equal(G.jobAd(s, 'lottery'), '沒有這種徵才方式');
});

test('店長：條件、每店最多一位、一人只管一家、要排在店裡才有加成、離開就卸任、存檔保留', () => {
  const s = playing(1); const st = s.stores[0]; const p = s.staff[0];
  assert.ok(G.promoteBlockers(s, st, p.id).some(x => x.includes('年資')));
  Object.assign(p, { sta: 4, spd: 4, fri: 4, care: 4, mood: 80 }); p.career.weeks = MANAGER_RULES.weeks;
  const exp = p.expect;
  assert.equal(G.promote(s, st, p.id), null);
  assert.equal(st.manager, p.id); assert.equal(p.expect, exp + MANAGER_RULES.expect);
  const q = s.staff[1]; Object.assign(q, { sta: 4, spd: 4, fri: 4, care: 4, mood: 80 }); q.career.weeks = 20;
  assert.match(G.promote(s, st, q.id), /已經有店長/);
  assert.equal(G.managerOf(s, st), p);
  const back = roundTrip(s); assert.equal(back.stores[0].manager, p.id);
  // 同事心情加成、口碑加成
  // 口碑加成：同一個 seed，有店長那家這週口碑多 MANAGER_RULES.rep；同店同事心情也多一點
  const twin = clone(s); twin.stores[0].manager = null;
  const mate = s.staff.find(x => x.id !== p.id && G.staffStore(s, x.id) === st).id;
  G.seed(4); G.simulateDay(s); G.seed(4); G.simulateDay(twin);
  assert.ok(Math.abs((s.stores[0].rep - twin.stores[0].rep) - MANAGER_RULES.rep) < 1e-6, `${s.stores[0].rep} vs ${twin.stores[0].rep}`);
  const m1 = s.staff.find(x => x.id === mate), m2 = twin.staff.find(x => x.id === mate);
  if (m1 && m2) assert.ok(m1.mood > m2.mood);
  // 解雇 → 卸任
  G.fireStaff(s, p.id); assert.equal(st.manager, null);
  // 存檔：店長不是員工 → 擋下
  const bad = clone(back); bad.stores[0].manager = 'p-999'; assert.equal(parseSave(JSON.stringify(bad)).ok, false);
});

test('退休：年資滿一年才能退、進名人堂（含能力快照）、品牌點數 +2、卸任店長', () => {
  const s = playing(1); const p = s.staff[0];
  assert.match(G.retire(s, p.id), /年資/);
  p.career.weeks = RETIRE_WEEKS; const bp = s.brandPoints; s.stores[0].manager = p.id;
  assert.equal(G.retire(s, p.id), null);
  assert.equal(s.brandPoints, bp + 2);
  assert.equal(s.stores[0].manager, null);
  assert.ok(!s.staff.includes(p) && !s.stores[0].schedule.flat().includes(p.id));
  const h = s.hallOfFame[0]; assert.equal(h.name, p.name); assert.equal(h.sta, p.sta); assert.equal(h.weeks, RETIRE_WEEKS); assert.equal(h.manager, true);
  const back = roundTrip(s); assert.equal(back.hallOfFame[0].spec, h.spec);
});

test('離職名單保留能力快照、可以回看；舊格式（沒有快照）照樣能讀', () => {
  const s = playing(1); const p = s.staff[2];
  G.fireStaff(s, p.id, 'quit');
  const d = s.departed[0]; assert.equal(d.name, p.name); assert.equal(d.why, 'quit'); assert.equal(d.spd, p.spd); assert.equal(d.rarity, G.rarity(p).id);
  const old = clone(roundTrip(s)); old.departed.push({ id: 'p-1', name: '老員工', days: 3, why: 'fired', day: 0 });
  assert.ok(parseSave(JSON.stringify(old)).ok);
  old.departed[0].sta = 9; assert.equal(parseSave(JSON.stringify(old)).ok, false);
});

// ---------- 地段稱號、影響力、收購 ----------
test('地段稱號：同地段 2 家、市佔 50% 得「學區王」，給品牌點數、只升不降、算進稱號', () => {
  const s = playing(); s.cash = 5e6;
  const free = s.lots.filter(l => l.district === 'school' && !s.stores.some(x => x.lotId === l.id) && !s.rival.stores.some(r => r.lotId === l.id));
  s.rival.stores = s.rival.stores.filter(r => G.lotById(s, r.lotId).district !== 'school');
  const bp = s.brandPoints;
  G.openStore(s, free[0].id);
  assert.equal(s.districtTitles.school, 1);
  assert.equal(s.brandPoints, bp + 5 + 10 /* 開第 2 家的成就 */);
  assert.ok(G.allTitles(s).includes('學區王'));
  s.stores.pop(); G.checkDistrictTitles(s);
  assert.equal(s.districtTitles.school, 1, '店少了稱號照樣保留');
  assert.equal(roundTrip(s).districtTitles.school, 1);
});

test('城市影響力：只算目前城市、相鄰格子算罩得到；切到別的城市數字分開', () => {
  const s = playing(); s.cash = 5e6;
  G.unlockCity(s, 'ntp', { free: true });
  const t = G.influence(s, 'tpe'), n = G.influence(s, 'ntp');
  assert.equal(t.total, s.lots.filter(l => l.city === 'tpe').length);
  assert.equal(n.total, s.lots.filter(l => l.city === 'ntp').length);
  assert.ok(t.mine + t.both >= 1); assert.equal(n.mine + n.both, 0); assert.ok(n.rival + n.both >= 1);
  Object.keys(n.cells).forEach(id => assert.equal(G.lotById(s, id).city, 'ntp'));
  const my = G.lotById(s, s.stores[0].lotId);
  assert.ok(['mine', 'both'].includes(t.cells[my.id]));
});

test('對手關門 → 月底記下收購機會（有期限），存檔保留', () => {
  const s = playing(1); s.cash = 3e6;
  const my = G.lotById(s, s.stores[0].lotId);
  const near = s.lots.find(l => l.city === my.city && l.id !== my.id && Math.max(Math.abs(l.x - my.x), Math.abs(l.y - my.y)) <= 1 && !s.rival.stores.some(r => r.lotId === l.id));
  s.rival.stores = [{ lotId: near.id, rep: 10, price: 1.5, weak: 2 }]; // 口碑差又貴，就在我旁邊：這個月一定撐不下去
  s.week = 4; const closed = s.totals.rivalsClosed;
  const { month } = G.simulateDay(s);
  assert.equal(s.totals.rivalsClosed, closed + 1);
  assert.ok(month.events.some(e => e.includes('收購')));
  const offer = G.buyoutFor(s, near.id); assert.ok(offer);
  assert.equal(offer.until, s.day + BUYOUT_RULES.weeks); assert.equal(offer.price, G.buyoutPrice(near));
  assert.ok(G.buyoutFor(roundTrip(s), near.id));
});

test('收購接手：價格、免費整套設備、口碑、過期就消失', () => {
  const s = playing(1); s.cash = 3e6;
  const lot = s.lots.find(l => !s.stores.some(x => x.lotId === l.id) && !s.rival.stores.some(x => x.lotId === l.id));
  s.buyouts.push({ lotId: lot.id, until: s.day + 3, price: G.buyoutPrice(lot) });
  assert.ok(roundTrip(s).buyouts.length === 1);
  const cash = s.cash;
  assert.equal(G.buyoutStore(s, lot.id), null);
  const st = s.stores[s.stores.length - 1];
  assert.equal(s.cash, cash - G.buyoutPrice(lot));
  assert.ok(st.fixtures.length >= 5 && G.checkLayout(st).ok, '設備整套');
  assert.equal(st.rep, BUYOUT_RULES.rep);
  assert.equal(s.buyouts.length, 0);
  assert.match(G.buyoutStore(s, lot.id), /沒有可以收購/);
  // 過期
  const lot2 = s.lots.find(l => !s.stores.some(x => x.lotId === l.id) && !s.rival.stores.some(x => x.lotId === l.id));
  s.buyouts.push({ lotId: lot2.id, until: s.day, price: 1000 });
  G.autoBuy(s); G.simulateDay(s);
  assert.equal(G.buyoutFor(s, lot2.id), null);
});

// ---------- 集章冊 ----------
test('集章冊：14 格（7 客群＋7 地段）、營業累計、存檔保留、集滿給稱號與品牌點數一次', () => {
  const s = playing(2);
  const cells = G.stampCells(s); assert.equal(cells.length, 14);
  assert.ok(s.stamps.byType.student > 0); assert.equal(s.stamps.bySite.school, 2);
  assert.ok(cells.find(c => c.key === 'school' && c.kind === 'site').lv >= 1);
  assert.equal(s.stamps.count, G.stampCount(s));
  // 直接把數字灌滿：下一週結算就發獎勵
  Object.keys(s.stamps.byType).forEach(k => { s.stamps.byType[k] = STAMP_RULES.type[2]; });
  Object.keys(s.stamps.bySite).forEach(k => { s.stamps.bySite[k] = STAMP_RULES.site[2]; });
  const bp = s.brandPoints; G.autoBuy(s); const { report } = G.simulateDay(s);
  assert.equal(s.stamps.redeemed, 2);
  assert.ok(s.brandPoints >= bp + 35);
  assert.ok(report.events.some(e => e.includes('集章大師')));
  assert.ok(G.allTitles(s).includes('集章大師'));
  const back = roundTrip(s); assert.equal(back.stamps.redeemed, 2);
  const bad = clone(back); bad.stamps.byType.alien = 1; assert.equal(parseSave(JSON.stringify(bad)).ok, false);
});

// ---------- 每週挑戰 ----------
test('每週挑戰：週次格式、同一週題目固定、獨立的一局、計分與排行榜獎勵只發一次', () => {
  assert.equal(CH.weekKey(new Date(2026, 11, 14)), '2026-W51');
  assert.equal(CH.weekKey(new Date(2027, 0, 1)), '2026-W53');
  assert.equal(CH.weekKey(new Date(2026, 0, 1)), '2026-W01');
  const spec = CH.challengeSpec('2026-W51'); assert.deepEqual(spec, CH.challengeSpec('2026-W51'));
  const a = CH.newChallenge(spec), b = CH.newChallenge(spec);
  assert.equal(a.stores[0].lotId, b.stores[0].lotId);
  assert.deepEqual(a.staff.map(p => p.name), b.staff.map(p => p.name));
  assert.equal(G.lotById(a, a.stores[0].lotId).district, spec.district);
  assert.equal(a.challenge.id, '2026-W51'); assert.equal(a.tutorial.done, true);
  assert.equal(G.checkLayout(a.stores[0]).ok, true);
  assert.ok(a.stores[0].schedule.every(sh => sh.length === 2));
  const back = roundTrip(a); assert.equal(back.challenge.goal, spec.goal);
  for (let i = 0; i < spec.weeks; i++) { G.autoBuy(a); const { report } = G.simulateDay(a); CH.updateScore(a, report); }
  assert.ok(CH.challengeOver(a)); assert.ok(a.challenge.best > 0);
  const board = CH.blankBoard(); const C = { ...a.challenge, best: a.challenge.tiers[1] };
  const r1 = CH.recordRun(board, C, '晴天', 1);
  assert.equal(r1.tier, 2); assert.equal(r1.decor, CHALLENGE_RULES.rewards[0] + CHALLENGE_RULES.rewards[1]);
  const r2 = CH.recordRun(board, C, '晴天', 2); assert.equal(r2.decor, 0, '同一級不重複發');
  const r3 = CH.recordRun(board, { ...C, best: C.tiers[2] }, '晴天', 3); assert.equal(r3.decor, CHALLENGE_RULES.rewards[2]); assert.equal(r3.rank, 1);
  assert.ok(CH.validBoard(board)); assert.equal(board.weeks['2026-W51'].runs.length, 3);
  const st = memStorage(); CH.saveBoard(st, board); assert.deepEqual(CH.loadBoard(st), board);
  st.setItem(CH.BOARD_KEY, '{"v":1,"weeks":{"x":1}}'); assert.deepEqual(CH.loadBoard(st), CH.blankBoard());
});

test('排行榜、挑戰、存檔槽、備份、meta 的 key 都不一樣，也不會被當成損毀備份', () => {
  const keys = [...SL.SLOT_KEYS, SL.ACTIVE_KEY, ...SL.BACKUP_KEYS, CH.CH_KEY, CH.BOARD_KEY, META_KEY];
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(SL.SLOT_KEYS[0], SAVE_KEY);
  const st = memStorage(); keys.forEach(k => st.setItem(k, 'x'));
  const fake = Object.fromEntries([...st._m.entries()]);
  assert.deepEqual(corruptKeys(fake), []);
});

// ---------- 新手教學 ----------
test('新手教學：開店→設備→排班→進貨→營業→報表→調價依狀態推進、每步給裝飾點、可跳過、舊存檔不擋', () => {
  G.seed(9); const s = G.newGame('x', 'mom');
  assert.equal(G.tutorialStep(s).id, 'open'); assert.deepEqual(G.tutorialAdvance(s), []);
  const lot = s.lots.find(l => !s.rival.stores.some(r => r.lotId === l.id)); G.openStore(s, lot.id);
  assert.equal(G.tutorialAdvance(s).length, 1); assert.equal(G.tutorialStep(s).id, 'fixture');
  G.applyTemplate(s, s.stores[0]); G.tutorialAdvance(s); assert.equal(G.tutorialStep(s).id, 'staff');
  for (let i = 0; i < 3; i++) { const c = s.candidates.find(p => p.trait !== 'student'); G.hire(s, c.id); G.toggleShift(s, s.stores[0], i, c.id); }
  G.tutorialAdvance(s); assert.equal(G.tutorialStep(s).id, 'stock');
  G.autoBuy(s); G.tutorialAdvance(s); assert.equal(G.tutorialStep(s).id, 'run');
  G.simulateDay(s); G.tutorialAdvance(s); assert.equal(G.tutorialStep(s).id, 'report');
  G.tutorialSeen(s, 'price'); G.tutorialAdvance(s); assert.equal(G.tutorialStep(s).id, 'report', '照順序，不能跳步');
  G.tutorialSeen(s, 'report'); const pts = s.decor.points; const got = G.tutorialAdvance(s);
  assert.ok(got.some(g => g.done)); assert.equal(G.tutorialStep(s), null); assert.equal(s.tutorial.done, true);
  assert.equal(s.decor.points, pts + TUTORIAL.at(-1).reward + TUTORIAL.at(-2).reward + TUTORIAL_DONE_REWARD);
  assert.deepEqual(G.tutorialAdvance(s), [], '完成後不會再發');
  // 跳過
  const t = G.newGame('y', 'mom'); G.skipTutorial(t); assert.equal(G.tutorialStep(t), null); assert.equal(roundTrip(t).tutorial.done, true);
});

// ---------- 存檔槽與備份 ----------
test('存檔槽：3 槽、第 1 槽就是 SAVE_KEY、切換、複製、刪除、壞檔標示', () => {
  const st = memStorage(); const s = playing(1);
  assert.equal(SL.activeSlot(st), 0);
  assert.equal(SL.writeSlot(st, 0, serialize(s)), true);
  assert.equal(loadSave(st).status, 'ok', '舊版讀法（SAVE_KEY）照樣讀得到第 1 槽');
  assert.equal(SL.slotInfo(st, 1).empty, true);
  assert.equal(SL.copySlot(st, 0, 1), null);
  assert.equal(SL.slotInfo(st, 1).brand, '測試');
  assert.equal(loadSave(st, 0, SL.SLOT_KEYS[1]).status, 'ok');
  assert.equal(SL.setActive(st, 2), null); assert.equal(SL.activeSlot(st), 2);
  assert.match(SL.setActive(st, 3), /沒有/); st.setItem(SL.ACTIVE_KEY, 'zz'); assert.equal(SL.activeSlot(st), 0);
  assert.match(SL.copySlot(st, 2, 0), /空的/);
  assert.match(SL.copySlot(st, 1, 1), /同一個/);
  st.setItem(SL.SLOT_KEYS[2], '{bad'); assert.equal(SL.slotInfo(st, 2).corrupt, true); assert.match(SL.copySlot(st, 2, 0), /壞/);
  // 壞檔讀取時的損毀備份一律放在 SAVE_KEY-corrupt-
  const r = loadSave(st, 123, SL.SLOT_KEYS[2]); assert.equal(r.status, 'corrupt');
  assert.ok(st.getItem(SAVE_KEY + '-corrupt-123'));
  assert.equal(SL.deleteSlot(st, 1), null); assert.equal(SL.slotInfo(st, 1).empty, true);
  assert.equal(SL.listSlots(st).length, 3);
});

test('自動備份：最近 3 份、新的在前、同內容不重複、可以還原到指定槽', () => {
  const st = memStorage(); const s = playing(0);
  const texts = [];
  for (let i = 0; i < 5; i++) { G.autoBuy(s); G.simulateDay(s); texts.push(serialize(s)); SL.backup(st, 0, texts[i], 1000 + i); }
  assert.equal(SL.backup(st, 0, texts[4], 2000), false, '同一份不重複備份');
  const L = SL.listBackups(st); assert.equal(L.length, 3);
  assert.deepEqual(L.map(b => b.at), [1004, 1003, 1002]);
  assert.ok(L.every(b => b.ok && b.slot === 0));
  assert.equal(SL.restoreBackup(st, 2, 1), null);
  assert.equal(st.getItem(SL.SLOT_KEYS[1]), texts[2]);
  assert.match(SL.restoreBackup(st, 2, 7), /沒有/);
  st.setItem(SL.BACKUP_KEYS[0], 'garbage'); assert.equal(SL.listBackups(st).length, 2);
});

// ---------- 裝飾商店 ----------
test('裝飾商店：代幣換裝飾點、清單列出裝飾與外觀、沒有任何現金或付費路徑', () => {
  const s = playing(0); s.seasonCoins.snow = 3;
  const cash = s.cash, pts = s.decor.points;
  assert.equal(G.exchangeCoins(s, 'snow', 2), null);
  assert.equal(s.seasonCoins.snow, 1); assert.equal(s.decor.points, pts + 2 * COIN_EXCHANGE.snow);
  assert.match(G.exchangeCoins(s, 'snow', 5), /不足/); assert.match(G.exchangeCoins(s, 'gold', 1), /不能兌換/);
  assert.equal(s.cash, cash);
  const cat = G.shopCatalog(s);
  assert.ok(cat.some(x => x.kind === 'decor') && cat.some(x => x.kind === 'sign') && cat.some(x => x.kind === 'uniform'));
  cat.forEach(x => assert.ok(!('cash' in x.item) && !('price' in x.item), '沒有用現金買的東西'));
});

test('舊的 v5 開發存檔（沒有第 3 階段欄位）讀得進來，自動補齊', () => {
  const s = playing(1); const o = clone(s);
  delete o.buyouts; delete o.stamps.byType; delete o.stamps.bySite; delete o.totals.questCash; o.stores.forEach(st => delete st.manager);
  const r = parseSave(JSON.stringify(o)); assert.ok(r.ok, r.error);
  assert.deepEqual(r.state.buyouts, []); assert.equal(r.state.stores[0].manager, null); assert.equal(r.state.totals.questCash, 0);
  assert.equal(Object.keys(r.state.stamps.byType).length, 7);
});

// ---------- PWA ----------
import { readFileSync, readdirSync } from 'node:fs';
test('PWA：service worker 預先快取全部 src 模組、路徑都是相對的；manifest 用相對路徑', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  readdirSync(new URL('../src/', import.meta.url)).filter(f => /\.(js|css)$/.test(f)).forEach(f => assert.ok(sw.includes(`'src/${f}'`), `sw.js 沒有快取 src/${f}`));
  assert.match(sw, /const VERSION = '[^']+'/);
  assert.ok(!/'\/(src|vendor|icons|index)/.test(sw), '不能用 / 開頭的絕對路徑（GitHub Pages 子路徑會壞）');
  const m = JSON.parse(readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
  assert.equal(m.start_url, './'); assert.equal(m.scope, './');
  m.icons.forEach(i => { assert.ok(!i.src.startsWith('/')); readFileSync(new URL('../' + i.src, import.meta.url)); });
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /rel="manifest" href="manifest\.webmanifest"/); assert.match(html, /register\('sw\.js'\)/);
});
