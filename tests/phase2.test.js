// 第 2 階段：六都、節慶週次、季節任務與代幣、裝飾、外觀、等級、真實日期氛圍
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/sim.js';
import * as P from '../src/progress.js';
import * as M from '../src/meta.js';
import { DISTRICTS, DECOR, DECOR_RULES, SIGN_COLORS, STORE_LEVELS, BRAND_LEVELS, PROD } from '../src/data.js';
import { CITIES, CITY_IDS, HOME_CITY, CELL_KEY, WATER, OTHER, GRID_W, GRID_H, isLand, landmarksOf, areaAt, overviewXY, UNLOCK_RESERVE, makeCityLots } from '../src/cities.js';
import { festivalsAt } from '../src/festival.js';
import { parseSave, serialize, validate } from '../src/save.js';

function playing(weeks = 0, seed = 11) {
  G.seed(seed);
  const s = G.newGame('測試', 'mom');
  const lot = s.lots.find(l => l.district === 'school' && !s.rival.stores.some(r => r.lotId === l.id));
  G.openStore(s, lot.id); G.applyTemplate(s, s.stores[0]);
  for (let i = 0; i < 6; i++) G.hire(s, s.candidates[0].id);
  s.staff.forEach((p, i) => G.toggleShift(s, s.stores[0], i % 3, p.id));
  for (let i = 0; i < weeks; i++) { G.autoBuy(s); G.simulateDay(s); }
  return s;
}
const clone = (o) => JSON.parse(JSON.stringify(o));
const roundTrip = (s) => { const r = parseSave(serialize(s)); assert.ok(r.ok, r.error); return r.state; };

// ---------- 六都資料 ----------
test('六都都在：格子大小、地段只用既有 7 種、區名與地標各自不重複', () => {
  assert.deepEqual(CITY_IDS, ['tpe', 'ntp', 'tyn', 'txg', 'tnn', 'khh']);
  const allLm = [];
  for (const cid of CITY_IDS) {
    const C = CITIES[cid];
    assert.equal(C.grid.length, GRID_H, cid); assert.equal(C.area.length, GRID_H, cid);
    C.grid.forEach((row, y) => {
      assert.equal(row.length, GRID_W, cid);
      [...row].forEach((ch, x) => {
        assert.ok(isLand(ch) || ch === WATER || ch === OTHER, `${cid} ${x},${y}`);
        if (isLand(ch)) { assert.ok(DISTRICTS[CELL_KEY[ch]]); assert.ok(areaAt(cid, x, y), `${cid} ${x},${y} 沒有行政區`); }
      });
    });
    const names = Object.values(C.areas);
    assert.equal(new Set(names).size, names.length, `${cid} 區名重複`);
    assert.ok(names.length >= 10, `${cid} 區太少`);
    const types = new Set([...C.grid.join('')].filter(isLand));
    assert.ok(types.size >= 5, `${cid} 地段種類太少`);
    const L = landmarksOf(cid);
    assert.ok(L.length >= 8, cid);
    L.forEach(l => { assert.ok(isLand(C.grid[l.y][l.x]), `${l.name} 在海上`); allLm.push(l.name); });
    assert.equal(new Set(L.map(l => `${l.x},${l.y}`)).size, L.length, `${cid} 兩個地標擠在同一格`);
  }
  assert.equal(new Set(allLm).size, allLm.length, '地標名稱重複');
});

test('地理相對位置：北在上、東在右；城市南北順序；海在西側', () => {
  for (const cid of CITY_IDS) {
    const L = landmarksOf(cid);
    for (const a of L) for (const b of L) {
      if (a.lat - b.lat > 0.02) assert.ok(a.y <= b.y, `${cid}：${a.name} 比 ${b.name} 北，格子卻在南邊`);
      if (a.lng - b.lng > 0.02) assert.ok(a.x >= b.x, `${cid}：${a.name} 比 ${b.name} 東，格子卻在西邊`);
    }
    // 海岸：有海的城市，海全部在西半邊（台灣西部的城市海都在西側／西北側）
    CITIES[cid].grid.forEach(row => [...row].forEach((ch, x) => { if (ch === WATER) assert.ok(x < GRID_W / 2, `${cid} 海不在西側`); }));
  }
  ['tyn', 'txg', 'tnn', 'khh'].forEach(cid => assert.ok(CITIES[cid].grid.some(r => r.includes(WATER)), `${cid} 應該靠海`));
  // 由北到南：台北／新北 → 桃園 → 台中 → 台南 → 高雄（概覽圖 y 越大越南）
  const y = (cid) => overviewXY(CITIES[cid].lng, CITIES[cid].lat)[1];
  const x = (cid) => overviewXY(CITIES[cid].lng, CITIES[cid].lat)[0];
  assert.ok(y('tyn') < y('txg') && y('txg') < y('tnn') && y('tnn') < y('khh'));
  assert.ok(y('tpe') < y('txg') && y('ntp') < y('txg'));
  assert.ok(x('tyn') < x('tpe'), '桃園在台北西邊');
  // 新北包住台北：中間那塊標成別的城市
  assert.ok(CITIES.ntp.grid.join('').includes(OTHER));
});

test('租金與人流反映城市：台北最貴，南部比較便宜；地段照格子表', () => {
  const avg = (cid, k) => { const L = makeCityLots(cid, () => 0.5); return L.reduce((a, l) => a + l[k], 0) / L.length; };
  const rentPerTraffic = (cid) => { const L = makeCityLots(cid, () => 0.5); return L.reduce((a, l) => a + l.rent / l.traffic, 0) / L.length; };
  for (const cid of CITY_IDS.slice(1)) assert.ok(rentPerTraffic(cid) < rentPerTraffic('tpe'), `${cid} 每位客人的租金應該比台北便宜`);
  assert.ok(avg('tnn', 'rent') < avg('tpe', 'rent'));
  for (const cid of CITY_IDS) makeCityLots(cid, () => 0.5).forEach(l => {
    assert.equal(l.district, CELL_KEY[CITIES[cid].grid[l.y][l.x]]); assert.equal(l.city, cid); assert.ok(l.area);
  });
});

// ---------- 解鎖 ----------
test('解鎖條件逐城遞增；品牌等級、店數、現金不夠都會擋', () => {
  const U = CITY_IDS.slice(1).map(c => CITIES[c].unlock);
  for (let i = 1; i < U.length; i++) { assert.ok(U[i].lv >= U[i - 1].lv); assert.ok(U[i].stores >= U[i - 1].stores); assert.ok(U[i].cost > U[i - 1].cost); }
  const s = playing();
  const lv = G.brandLevel(s);
  let chk = G.unlockCheck(s, 'ntp', 1); assert.equal(chk.ok, false); assert.ok(chk.need.some(n => n.includes('品牌等級')));
  s.cash = 100; chk = G.unlockCheck(s, 'ntp', 9); assert.equal(chk.ok, false); assert.ok(chk.need.some(n => n.includes('現金')));
  s.cash = CITIES.ntp.unlock.cost + UNLOCK_RESERVE; chk = G.unlockCheck(s, 'ntp', 9); assert.ok(chk.ok, chk.need.join());
  chk = G.unlockCheck(s, 'khh', 9); assert.ok(chk.need.some(n => n.includes('家店')), '高雄要更多店');
  // 真的解鎖：條件不夠回傳錯誤、不扣錢
  const cash0 = s.cash;
  if (lv < CITIES.ntp.unlock.lv) { assert.ok(G.unlockCity(s, 'ntp')); assert.equal(s.cash, cash0); }
  s.brandPoints = 500; // 拉高品牌等級
  assert.ok(G.brandLevel(s) >= CITIES.ntp.unlock.lv);
  assert.equal(G.unlockCity(s, 'ntp'), null);
  assert.equal(s.cash, cash0 - CITIES.ntp.unlock.cost);
  assert.deepEqual(s.cities, { unlocked: ['tpe', 'ntp'], current: 'ntp' });
  assert.ok(G.lotsIn(s, 'ntp').length > 30);
  assert.ok(s.rival.stores.some(r => G.lotById(s, r.lotId).city === 'ntp'), '新城市有對手');
  assert.equal(G.unlockCity(s, 'ntp'), '已經解鎖了');
  assert.doesNotThrow(() => validate(s));
  roundTrip(s);
});

// ---------- 舊存檔 ----------
test('舊存檔（v4、沒有城市）整份遷入台北，地塊與店面原封不動', () => {
  const s = playing(2);
  const old = clone(s); old.v = 4;
  for (const k of ['quests', 'collection', 'achievements', 'brandPoints', 'title', 'decor', 'seasonCoins', 'stamps', 'tutorial', 'challenge', 'districtTitles', 'hallOfFame', 'departed', 'totals', 'cities', 'look', 'levelSeen']) delete old[k];
  [...old.staff, ...old.candidates].forEach(p => delete p.career);
  old.stores.forEach(st => { delete st.life; delete st.decor; });
  // 第 1 版的城市：舊的地段排法、舊路名（跟新的台北格子不一樣也要原樣保留）
  const OLD = ['SSSHHLLL', 'SSSHHLLL', 'WWOOOHHH', 'WWOOTTHH', 'WWHHTTSS', 'UUUUUUSS'];
  old.lots.forEach(l => { delete l.city; delete l.area; delete l.landmark; l.district = CELL_KEY[OLD[l.y][l.x]]; l.name = `舊路 ${l.x * 12 + 3} 號`; });
  const lots0 = clone(old.lots);
  const r = parseSave(serialize(old)); assert.ok(r.ok, r.error);
  const n = r.state;
  assert.equal(n.v, 5);
  assert.deepEqual(n.cities, { unlocked: [HOME_CITY], current: HOME_CITY });
  n.lots.forEach((l, i) => {
    for (const k of ['id', 'x', 'y', 'district', 'traffic', 'rent', 'w', 'd', 'name']) assert.deepEqual(l[k], lots0[i][k], k);
    assert.equal(l.city, 'tpe'); assert.equal(l.area, areaAt('tpe', l.x, l.y));
  });
  assert.deepEqual(n.stores.map(x => x.lotId), s.stores.map(x => x.lotId));
  n.stores.forEach(st => assert.deepEqual(st.decor, []));
  assert.equal(n.levelSeen.brand, G.brandLevel(n), '舊檔已達的等級不會再跳升級提示');
  G.autoBuy(n); G.simulateDay(n); roundTrip(n);
});

test('第 1 階段開發中存的 v5 檔（沒有第 2 階段欄位）照樣讀得進來，版本維持 5', () => {
  const s = playing(1); const o = clone(s);
  for (const k of ['cities', 'look', 'levelSeen']) delete o[k];
  o.quests.event && delete o.quests.event; o.seasonCoins = 0;
  o.decor = { points: 3, owned: [], placed: { [o.stores[0].id]: ['plant'] } };
  o.lots.forEach(l => { delete l.city; delete l.area; delete l.landmark; }); o.stores.forEach(st => delete st.decor);
  const r = parseSave(serialize(o)); assert.ok(r.ok, r.error);
  assert.equal(r.state.v, 5); assert.equal(r.state.cities.current, 'tpe');
  assert.deepEqual(r.state.seasonCoins, { snow: 0, lucky: 0 });
  assert.deepEqual(r.state.stores[0].decor, ['plant'], '第 1 階段預留的 decor.placed 搬到店上');
  // 城市欄位壞掉要擋
  const bad = clone(r.state); bad.cities.current = 'khh'; assert.equal(parseSave(serialize(bad)).ok, false);
  const bad2 = clone(r.state); bad2.lots[0].city = 'mars'; assert.equal(parseSave(serialize(bad2)).ok, false);
});

// ---------- 切換城市 ----------
test('切換城市保留各城店面；不同城市的店不互搶客人；可以一起營業', () => {
  const s = playing(1);
  const tpeStore = clone(s.stores[0]);
  s.cash = 3000000;
  assert.equal(G.unlockCity(s, 'txg', { free: true }), null);
  assert.equal(s.cities.current, 'txg');
  const lot = G.lotsIn(s, 'txg').find(l => !s.rival.stores.some(r => r.lotId === l.id) && l.district === 'office');
  assert.equal(G.openStore(s, lot.id), null);
  const st2 = s.stores[1]; G.applyTemplate(s, st2);
  s.cash = 3000000; // 只測切換，不測錢
  while (s.candidates.length < 3) assert.equal(G.jobAd(s), null);
  for (let i = 0; i < 3; i++) G.hire(s, s.candidates[0].id);
  s.staff.slice(-3).forEach((p, i) => G.toggleShift(s, st2, i, p.id));
  assert.match(G.storeName(s, st2), /台中/);
  assert.equal(G.switchCity(s, 'tpe'), null); assert.equal(s.cities.current, 'tpe');
  assert.equal(G.switchCity(s, 'khh'), '這個城市還沒解鎖');
  assert.equal(s.stores[0].lotId, tpeStore.lotId); assert.deepEqual(s.stores[0].fixtures, tpeStore.fixtures);
  assert.deepEqual(G.storesIn(s, 'tpe').map(x => x.id), [s.stores[0].id]);
  assert.deepEqual(G.storesIn(s, 'txg').map(x => x.id), [st2.id]);
  // 同樣的 x,y 在不同城市不算相鄰
  const a = G.lotById(s, s.stores[0].lotId); const b = G.lotsIn(s, 'txg').find(l => l.x === a.x && l.y === a.y);
  if (b) assert.equal(G.cheb(a, b), Infinity);
  const n = roundTrip(s);
  G.autoBuy(n); const { report } = G.simulateDay(n);
  assert.equal(report.stores.length, 2); assert.ok(report.stores.every(r => r.cust > 0));
  assert.equal(n.cities.current, 'tpe');
});

// ---------- 節慶 ----------
const at = (s, month, week) => { s.month = month; s.week = week; return s; };
test('節慶依遊戲內月份與週次精確觸發：冬至 12/W3、聖誕 12/W4、跨年 1/W1', () => {
  assert.deepEqual(festivalsAt(12, 3).map(f => f.id), ['dongzhi']);
  assert.deepEqual(festivalsAt(12, 4).map(f => f.id), ['xmas']);
  assert.deepEqual(festivalsAt(1, 1).map(f => f.id), ['newyear']);
  for (const [m, w] of [[12, 1], [12, 2], [1, 2], [11, 4]]) assert.deepEqual(festivalsAt(m, w), [], `${m}/${w}`);
  const s = playing(); s.weather = 'sun';
  const ratio = (pid, m, w, m2, w2) => (G.boostsFor(at(s, m, w))[pid] || 1) / (G.boostsFor(at(s, m2, w2))[pid] || 1);
  assert.equal(ratio('tangyuan', 12, 3, 12, 2), 3); assert.equal(ratio('gingertea', 12, 3, 12, 2), 2);
  assert.equal(ratio('xmascake', 12, 4, 12, 2), 3); assert.equal(ratio('cocoa', 12, 4, 12, 2), 2); assert.equal(ratio('giftmini', 12, 4, 12, 2), 3);
  assert.equal(ratio('luckybag', 1, 1, 1, 2), 3); assert.equal(ratio('sparkling', 1, 1, 1, 2), 2); assert.equal(ratio('latesnack', 1, 1, 1, 2), 2);
  // 跨年三樣商品在 1 月都進得到貨
  ['luckybag', 'sparkling', 'latesnack'].forEach(p => assert.ok(G.inSeason(p, 1), p));
  ['tangyuan', 'gingertea', 'xmascake', 'cocoa', 'giftmini'].forEach(p => assert.ok(G.inSeason(p, 12), p));
  // 人流：聖誕、跨年週比平常多
  assert.equal(G.festival(at(s, 12, 4)).id, 'xmas');
  const B = G.bannerInfo(at(s, 12, 3));
  assert.equal(B.active[0].name, '冬至'); assert.equal(B.next.f.id, 'xmas'); assert.equal(B.next.weeksAway, 1);
  assert.ok(B.active[0].items.find(i => i.id === 'tangyuan').buyable);
});

test('季節任務：節慶週才出、給季節代幣；一般週沒有', () => {
  const s = playing(); s.quests.event = [];
  at(s, 12, 2); assert.deepEqual(P.genEventQuests(s), []);
  at(s, 12, 4); const qs = P.genEventQuests(s);
  assert.ok(qs.length >= 1); qs.forEach(q => { assert.equal(q.scope, 'event'); assert.equal(q.coin, 'snow'); assert.ok(q.coins > 0); assert.equal(q.cash, 0); assert.ok(q.target > 0); });
  at(s, 1, 1); assert.ok(P.genEventQuests(s).every(q => q.coin === 'lucky'));
  // 達標就給代幣
  at(s, 12, 4); s.quests.event = P.genEventQuests(s); s.quests.week = []; s.quests.month = [];
  const q = s.quests.event.find(x => x.tpl === 'festcrowd');
  P.advanceQuests(s, { stores: 1, rev: 0, items: 0, served: q.target + 1, cust: 0, happy: 0, outN: 0, coffee: 0, maxRep: 50, byType: {}, byCat: {}, byProd: {} }, s.day);
  assert.equal(s.seasonCoins.snow, q.coins);
  assert.doesNotThrow(() => validate(s));
});

test('口碑任務目標調低：週任務守住目前水準就好', () => {
  const s = playing(); s.stores[0].rep = 60; s.quests.last = { ...s.quests.last, maxRep: 60 };
  const q = P.makeQuest(s, 'rep', 'week', () => 0.5);
  assert.ok(q.target <= 60, `目標 ${q.target}`);
});

// ---------- 裝飾、外觀、錢包 ----------
test('裝飾點兩池：先扣這局任務點數，不夠再扣簽到點數；合計顯示正確', () => {
  const s = playing(); const meta = M.blankMeta();
  s.decor.points = 10; meta.decor = 30;
  assert.equal(G.pointsTotal(s, meta), 40);
  assert.equal(G.buyDecor(s, s.stores[0], 'cat', 'pts', meta), null); // 40 點
  assert.equal(s.decor.points, 0); assert.equal(meta.decor, 0);
  s.decor.points = 20; meta.decor = 5;
  assert.equal(G.buyDecor(s, s.stores[0], 'plant', 'pts', meta), null); // 15 點全部從這局扣
  assert.equal(s.decor.points, 5); assert.equal(meta.decor, 5);
  assert.match(G.buyDecor(s, s.stores[0], 'lights', 'pts', meta), /不足/);
  assert.equal(s.decor.points, 5); assert.equal(meta.decor, 5, '失敗不扣');
  // 代幣兌換
  s.seasonCoins.snow = 6;
  assert.equal(G.buyDecor(s, s.stores[0], 'xmastree', 'coin', meta), null); assert.equal(s.seasonCoins.snow, 0);
  assert.deepEqual(s.stores[0].decor, ['cat', 'plant', 'xmastree']);
  assert.equal(G.removeDecor(s.stores[0], 'cat'), null);
  assert.match(G.buyDecor(s, s.stores[0], 'cat', 'coin', meta), /代幣/, '沒有代幣價的裝飾不能用代幣換');
  assert.equal(G.buyDecor(s, s.stores[0], 'plant', 'pts', meta), '這家店已經擺了');
  assert.doesNotThrow(() => validate(s));
});

test('裝飾加成有上限、活動結束照樣保留', () => {
  const st = { decor: Object.keys(DECOR).slice(0, DECOR_RULES.max) };
  const b = G.decorBonus(st);
  assert.ok(b.rep <= DECOR_RULES.repCap && b.traffic <= DECOR_RULES.trafficCap);
  const s = playing(); s.stores[0].decor = ['xmastree', 'lights']; at(s, 12, 4);
  const t0 = G.storeTraffic(s, s.stores[0]); s.stores[0].decor = []; const t1 = G.storeTraffic(s, s.stores[0]);
  assert.ok(t0 > t1 && t0 / t1 < 1.04, `${t0} vs ${t1}`);
  s.stores[0].decor = ['xmastree']; at(s, 3, 2); G.autoBuy(s); G.simulateDay(s);
  assert.deepEqual(s.stores[0].decor, ['xmastree']);
});

test('招牌色、制服色：等級到了免費、季節色只能用代幣或點數換，不能用現金', () => {
  const s = playing(); const meta = M.blankMeta(); const cash = s.cash;
  assert.equal(G.signColor(s), SIGN_COLORS.green);
  assert.match(G.setLook(s, 'sign', 'xmas'), /還沒解鎖/);
  assert.match(G.buyLook(s, 'sign', 'xmas', 'pts', meta), /代幣/);
  s.seasonCoins.snow = 8; assert.equal(G.buyLook(s, 'sign', 'xmas', 'coin', meta), null);
  assert.equal(G.signColor(s), SIGN_COLORS.xmas); assert.equal(s.cash, cash);
  assert.match(G.buyLook(s, 'sign', 'wine', 'coin', meta), /Lv/);
  assert.equal(G.setLook(s, 'sign', 'auto'), null);
  s.brandPoints = 500; // 等級夠高，自動換成更高級的顏色
  assert.notEqual(G.signColor(s), SIGN_COLORS.green);
  assert.ok(G.signColor(s).lv <= G.brandLevel(s));
  meta.decor = 30; assert.equal(G.buyLook(s, 'uniform', 'mint', 'pts', meta), null); assert.equal(G.uniformColor(s), '#5ac8a8');
  roundTrip(s);
});

// ---------- 等級 ----------
test('等級由累計數字推算（不另外存）；升級提示只跳一次', () => {
  const s = playing();
  const st = s.stores[0];
  assert.equal(G.storeLevel(st), 1); assert.equal(G.brandLevel(s), 1);
  st.life.rev = 50000 * STORE_LEVELS[2].xp; assert.equal(G.storeLevel(st), 3);
  st.life.rev = 0; st.life.weeks = STORE_LEVELS[1].xp; assert.equal(G.storeLevel(st), 2);
  st.life.weeks = 0; st.rep = 50 + STORE_LEVELS[1].xp * 2; assert.equal(G.storeLevel(st), 2, '口碑也算');
  st.rep = 50;
  s.brandPoints = BRAND_LEVELS[1].xp; assert.equal(G.brandLevel(s), 2);
  s.brandPoints = 0; s.totals.maxStores = 4; assert.equal(G.brandLevel(s), BRAND_LEVELS.findLastIndex(b => b.xp <= 40) + 1, '店數 ×10');
  s.totals.maxStores = 1; s.totals.rev = 500000 * BRAND_LEVELS[2].xp; assert.equal(G.brandLevel(s), 3, '總營收');
  assert.ok(!('brandLevel' in s) && !('level' in st), '等級本身不存檔');
  const I = G.brandLevelInfo(s); assert.equal(I.lv, 3); assert.equal(I.title, BRAND_LEVELS[2].title);
});

test('營業後升級會在報告裡提示一次，再營業不重複', () => {
  const s = playing(1);
  s.brandPoints += BRAND_LEVELS[1].xp + 5; // 下一週一定升級
  G.autoBuy(s); const r1 = G.simulateDay(s).report;
  assert.ok(r1.levelUps.some(u => u.kind === 'brand'));
  assert.ok(r1.events.some(e => e.includes('品牌升到')));
  G.autoBuy(s); const r2 = G.simulateDay(s).report;
  assert.ok(!r2.levelUps.some(u => u.kind === 'brand'));
  assert.equal(s.levelSeen.brand, G.brandLevel(s));
});

// ---------- 真實日期氛圍（只是外觀，存在 meta） ----------
test('真實 12 月觸發冬季氛圍；不影響遊戲內經濟；看過的記在 meta', () => {
  assert.deepEqual(G.realSeason(new Date(2026, 11, 14)), { winter: true, key: 'winter-2026', label: '12 月冬季' });
  assert.equal(G.realSeason(new Date(2026, 11, 25)).label, '聖誕快樂');
  assert.equal(G.realSeason(new Date(2027, 0, 5)).key, 'winter-2026');
  assert.equal(G.realSeason(new Date(2027, 2, 1)).winter, false);
  // 經濟只看遊戲月份：同一個遊戲狀態，加成不會因為真實日期而不同（boostsFor 不讀 Date）
  const s = playing(); at(s, 6, 2);
  assert.deepEqual(G.activeFestivals(s), []);
  const meta = M.blankMeta();
  assert.equal(M.seasonNotice(meta, 'winter-2026'), true); assert.equal(M.seasonNotice(meta, 'winter-2026'), false);
  assert.equal(M.seasonNotice(meta, null), false);
  assert.ok(M.validMeta(meta));
  const old = M.blankMeta(); delete old.season; assert.ok(M.validMeta(old), '舊的 meta 沒有 season 也有效');
  assert.ok(!('season' in s) && !('realSeason' in s), '主存檔不放真實日期的東西');
});

