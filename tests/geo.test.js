// 真實地圖：圖磚解碼、投影、行政區、由周邊環境推算地段、在街上開店
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Geo from '../src/geo.js';
import * as G from '../src/sim.js';
import { CITIES, CITY_IDS, landmarksOf, lotGeo, lotDist, nearestCell } from '../src/cities.js';
import { DISTRICTS } from '../src/data.js';
import { serialize, parseSave } from '../src/save.js';

// ---------- 迷你 MVT 編碼器（只給測試用） ----------
const varint = (n, o) => { while (n > 127) { o.push(n % 128 | 128); n = Math.floor(n / 128); } o.push(n); };
const bytes = (f, b, o) => { varint(f << 3 | 2, o); varint(b.length, o); for (const x of b) o.push(x); };
const utf = (s) => new TextEncoder().encode(s); const zz = (n) => n < 0 ? -2 * n - 1 : 2 * n;
function encode(layers) {
  const T = [];
  for (const [name, feats] of Object.entries(layers)) {
    const L = [], K = [], V = []; bytes(1, utf(name), L);
    feats.forEach(({ type, props, geom }) => {
      const F = [], tags = [], g = []; let x = 0, y = 0;
      for (const [k, v] of Object.entries(props)) { if (!K.includes(k)) K.push(k); V.push(v); varint(K.indexOf(k), tags); varint(V.length - 1, tags); }
      geom.forEach(r => { const d = (i) => { varint(zz(r[i] - x), g); varint(zz(r[i + 1] - y), g); x = r[i]; y = r[i + 1]; }; varint(9, g); d(0); if (r.length > 2) { varint((r.length / 2 - 1) << 3 | 2, g); for (let i = 2; i < r.length; i += 2) d(i); } if (type === 3) varint(15, g); });
      bytes(2, tags, F); varint(24, F); varint(type, F); bytes(4, g, F); bytes(2, F, L);
    });
    K.forEach(k => bytes(3, utf(k), L));
    V.forEach(v => { const o = []; if (typeof v === 'string') bytes(1, utf(v), o); else { varint(25, o); o.push(...new Uint8Array(new Float64Array([v]).buffer)); } bytes(4, o, L); });
    varint(40, L); varint(4096, L); bytes(3, L, T);
  }
  return Uint8Array.from(T);
}
const sq = (x, y, r) => [x - r, y - r, x + r, y - r, x + r, y + r, x - r, y + r];

const P = Geo.projector(CITIES.tpe.lat, CITIES.tpe.lng);
// 在大安區放一塊假的街區：中間一條東西向大馬路，其他由 extra 決定
const at = P.toWorld(25.0335, 121.5435); const [tx, ty] = P.tileAt(...at, 14); const [ox, oz] = P.tileOrigin(tx, ty, 14); const size = P.tileSize(14);
const k = 4096 / size; const cx = Math.round((at[0] - ox) * k), cy = Math.round((at[1] - oz) * k);
const block = (extra = {}) => {
  const L = { transportation: [{ type: 2, props: { class: 'secondary' }, geom: [[0, cy, 4096, cy]] }], transportation_name: [{ type: 2, props: { class: 'secondary', name: '測試路' }, geom: [[0, cy, 4096, cy]] }],
    building: Array.from({ length: 120 }, (_, i) => ({ type: 3, props: { render_height: 12 }, geom: [sq(cx + (i % 12 - 6) * 60 + 30, cy + (Math.floor(i / 12) - 5) * 60 + 50, 20)] })), ...extra };
  return [Geo.tileToMap(Geo.decodeTile(encode(L), Geo.NEAR_LAYERS), ox, oz, size)];
};
const poi = (props, dx = 60, dy = 40) => ({ type: 1, props, geom: [[cx + dx, cy + dy]] });
const spot = (maps, dz = 2) => Geo.lotFromSpot(maps, P, 'tpe', at[0], at[1] + dz);

test('圖磚解碼：圖層、屬性（中文、數字）、洞、只解需要的層；壞資料丟錯誤而不是當掉', () => {
  const hole = [40, 40, 40, 60, 60, 60, 60, 40];
  const T = Geo.decodeTile(encode({ building: [{ type: 3, props: { render_height: 508.2, name: '台北 101' }, geom: [sq(50, 50, 50), hole] }], poi: [poi({ class: 'shop' })] }), ['building']);
  assert.deepEqual(Object.keys(T), ['building']); const f = T.building.features[0];
  assert.equal(f.props.render_height, 508.2); assert.equal(f.props.name, '台北 101');
  const [p] = Geo.polygons(f.geom); assert.equal(p.holes.length, 1); assert.ok(Geo.inPoly(10, 10, p)); assert.ok(!Geo.inPoly(50, 50, p));
  assert.deepEqual(Geo.decodeTile(new Uint8Array(0)), {});
  assert.throws(() => Geo.decodeTile(encode({ poi: [poi({ class: 'shop' })] }).slice(0, -5)));
});

test('投影：來回一致、1 單位＝10 公尺、北邊在 -z', () => {
  const [x, z] = P.toWorld(25.05, 121.55); const g = P.toGeo(x, z);
  assert.ok(Math.abs(g.lat - 25.05) < 1e-9 && Math.abs(g.lng - 121.55) < 1e-9); assert.ok(z < 0 && x > 0);
  const m = Geo.meters({ lat: 25.04, lng: 121.54 }, { lat: 25.05, lng: 121.55 }); assert.ok(Math.abs(Math.hypot(x, z) * 10 - m) / m < 0.01);
});

test('行政區：已知地點落在正確的區；地標都在自己的城市裡', () => {
  assert.deepEqual(Geo.townAt(25.0339, 121.5645), { city: 'tpe', area: '信義區' });
  assert.deepEqual(Geo.townAt(25.0143, 121.4627), { city: 'ntp', area: '板橋區' });
  assert.deepEqual(Geo.townAt(22.6315, 120.3019), { city: 'khh', area: '新興區' });
  assert.equal(Geo.townAt(24.0, 122.5), null);
  CITY_IDS.forEach(cid => landmarksOf(cid).forEach(l => assert.equal(Geo.townAt(l.lat, l.lng)?.city, cid, l.name)));
});

test('街上的地塊：靠路、門朝路、有路名和行政區、同一點結果固定、數值在合理範圍', () => {
  const maps = block(); const r = spot(maps); assert.ok(!r.err, r.err); const l = r.lot; const D = DISTRICTS[l.district];
  assert.equal(l.name, '大安區測試路'); assert.equal(l.area, '大安'); assert.deepEqual(spot(maps).lot, l);
  assert.ok(r.at.z > at[1]); assert.ok(Math.cos(r.at.rot) < -0.99, '門要朝北（路在北邊）');
  assert.ok(l.traffic >= D.traffic[0] * 0.8 && l.traffic <= D.traffic[1]); assert.ok(l.rent > 0 && l.w >= 5 && l.d >= 5);
  assert.ok(Math.cos(spot(maps, -2).at.rot) > 0.99);
});

test('地段由周邊真實環境決定', () => {
  assert.equal(spot(block()).lot.district, 'housing');
  assert.equal(spot(block({ poi: [poi({ class: 'railway', subclass: 'station', name: '測試' })] })).lot.district, 'station');
  assert.equal(spot(block({ poi: [poi({ class: 'school', name: '測試國小' })] })).lot.district, 'school');
  assert.equal(spot(block({ building: Array.from({ length: 40 }, (_, i) => ({ type: 3, props: { render_height: 60 }, geom: [sq(cx + (i % 8 - 4) * 90, cy + 60 + Math.floor(i / 8) * 80, 35)] })), poi: Array.from({ length: 12 }, (_, i) => poi({ class: 'office', name: '公司' + i }, i * 20, 80)) })).lot.district, 'office');
  assert.equal(spot(block({ landuse: [{ type: 3, props: { class: 'industrial' }, geom: [sq(cx, cy, 400)] }] })).lot.district, 'site');
  assert.equal(spot(block({ building: [] })).lot.district, 'suburb');
});

test('附近已經有的超商會分掉人潮，租金不會變便宜', () => {
  const none = spot(block()).lot, many = spot(block({ poi: Array.from({ length: 5 }, (_, i) => poi({ class: 'shop', subclass: 'convenience', name: '超商' + i }, i * 30)) }));
  assert.equal(many.lot.conv, 5); assert.ok(many.lot.traffic < none.traffic); assert.ok(many.lot.rent >= none.rent);
});

test('不能蓋的地方：水面、離路太遠、別的城市', () => {
  assert.match(spot(block({ water: [{ type: 3, props: { class: 'river' }, geom: [sq(cx, cy, 300)] }] })).err, /水/);
  assert.match(spot(block(), 40).err, /太遠/);
  const other = Geo.lotFromSpot(block(), P, 'ntp', at[0], at[1] + 2); assert.equal(other.city, 'tpe'); assert.match(other.err, /切換/);
});

test('在街上開店：寫進存檔、可以營業、太近不能再開、失敗不留下地塊、300 公尺內互搶', () => {
  G.seed(5); const s = G.newGame('測試', 'mom'); const maps = block(); const { lot } = spot(maps); const n0 = s.lots.length;
  const poor = { ...s, cash: 10, lots: s.lots.slice() }; assert.match(G.openStoreAt(poor, lot), /資金不足/); assert.equal(poor.lots.length, n0);
  const around = Geo.nearbyLots(maps, P, lot); assert.ok(around.length >= 2);
  assert.equal(G.openStoreAt(s, lot, around), null); assert.equal(s.stores.length, 1); assert.equal(s.lots.length, n0 + 1 + around.length);
  assert.match(G.openStoreAt(s, { ...lot, id: 'r-1-1' }), /太靠近/);
  around.forEach(a => assert.ok(lotDist(a, lot) <= 1.2, '附近的店面要在商圈裡'));
  const solo = G.storeTraffic(s, s.stores[0]); s.rival.stores.push({ lotId: around[0].id, rep: 60, price: 1, weak: 0 });
  assert.ok(G.storeTraffic(s, s.stores[0]) < solo);
  const r = parseSave(serialize(s)); assert.ok(r.ok, r.error); assert.equal(r.state.lots.find(l => l.id === lot.id).lat, lot.lat);
  const bad = JSON.parse(serialize(s)); bad.lots.find(l => l.id === lot.id).lat = 'x'; assert.equal(parseSave(JSON.stringify(bad)).ok, false);
  G.applyTemplate(s, s.stores[0]); s.candidates.filter(p => p.trait !== 'student').slice(0, 3).forEach((p, i) => { G.hire(s, p.id); G.toggleShift(s, s.stores[0], i, p.id); }); G.autoBuy(s);
  assert.ok(G.simulateStore(s, s.stores[0], G.boostsFor(s)));
});

test('舊的格子地塊在真實地圖上：都落在自己城市附近，兩塊格子地塊仍用格子距離', () => {
  G.seed(1); const s = G.newGame('測試', 'mom'); CITY_IDS.filter(c => c !== 'tpe').forEach(c => G.unlockCity(s, c, { free: true }));
  s.lots.forEach(l => { const g = lotGeo(l), c = CITIES[l.city]; assert.ok(Geo.meters(g, c) < 60000, l.id); });
  const [a, b] = ['0-0', '1-1'].map(id => G.lotById(s, id)); assert.equal(lotDist(a, b), 1);
});

test('真實地塊在簡易地圖上對應到城市裡的格子', () => {
  assert.deepEqual(nearestCell({ x: 3, y: 2, city: 'tpe' }), { x: 3, y: 2 });
  CITY_IDS.forEach(cid => landmarksOf(cid).forEach(m => assert.deepEqual(nearestCell({ real: true, lat: m.lat, lng: m.lng, city: cid }), { x: m.x, y: m.y }, m.name)));
});
