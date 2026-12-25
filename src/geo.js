// 真實地圖的資料層：向量圖磚（MVT）解碼、投影、行政區查詢、依周邊真實環境推算地段與地塊。
// 純函式，不碰 DOM 與 3D，可以直接用 node 測試。
//
// 圖磚用 OpenMapTiles 格式（資料來自 OpenStreetMap）：道路、建物輪廓與高度、水域、綠地、學校、車站、商店……
import { CITIES, HOME_CITY, lotGeo } from './cities.js';
import { DISTRICTS } from './data.js';
import { TOWNS } from './towns.js';

// ---------- 投影 ----------
// 圖磚座標（Web Mercator，0～1）；世界座標：1 單位＝10 公尺，x 向東、z 向南，原點是城市中心
export const UNIT = 10;
const EARTH = 40075016.686;
export const mercX = (lng) => (lng + 180) / 360;
export const mercY = (lat) => { const s = Math.sin(lat * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
export const unLng = (x) => x * 360 - 180;
export const unLat = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI;
export function projector(lat0, lng0) {
  const k = EARTH * Math.cos(lat0 * Math.PI / 180) / UNIT; const x0 = mercX(lng0), y0 = mercY(lat0);
  return {
    k,
    toWorld: (lat, lng) => [(mercX(lng) - x0) * k, (mercY(lat) - y0) * k],
    toGeo: (x, z) => ({ lat: unLat(y0 + z / k), lng: unLng(x0 + x / k) }),
    tileAt: (x, z, zoom) => { const n = 2 ** zoom; return [Math.floor((x0 + x / k) * n), Math.floor((y0 + z / k) * n)]; },
    tileSize: (zoom) => k / 2 ** zoom,
    tileOrigin: (tx, ty, zoom) => { const n = 2 ** zoom; return [(tx / n - x0) * k, (ty / n - y0) * k]; },
  };
}
// 兩個經緯度的距離（公尺）；城市範圍內用等距近似就夠準
export function meters(a, b) {
  const c = Math.cos((a.lat + b.lat) / 2 * Math.PI / 180);
  return Math.hypot((a.lng - b.lng) * c * EARTH / 360, (a.lat - b.lat) * EARTH / 360);
}

// ---------- MVT 解碼（protobuf，只做用得到的部分） ----------
const TEXT = new TextDecoder();
class Pbf {
  constructor(buf, pos = 0, end = buf.length) { this.b = buf; this.p = pos; this.e = end; this.v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength); }
  varint() {
    let r = 0, m = 1, c;
    do { if (this.p >= this.e) throw new Error('圖磚資料不完整'); c = this.b[this.p++]; r += (c & 127) * m; m *= 128; } while (c & 128);
    return r;
  }
  sub() { const n = this.varint(); const s = this.p; this.p += n; if (this.p > this.e) throw new Error('圖磚資料不完整'); return new Pbf(this.b, s, this.p); }
  str() { const s = this.sub(); return TEXT.decode(this.b.subarray(s.p, s.e)); }
  skip(w) { if (w === 0) this.varint(); else if (w === 1) this.p += 8; else if (w === 2) this.sub(); else if (w === 5) this.p += 4; else throw new Error('圖磚格式不對'); }
  each(fn) { while (this.p < this.e) { const t = this.varint(); const at = this.p; fn(t >> 3, t & 7); if (this.p === at) this.skip(t & 7); } }
}
const zig = (n) => n % 2 ? -(n + 1) / 2 : n / 2;
function readValue(p) {
  let v = null;
  p.each((f) => {
    if (f === 1) v = p.str(); else if (f === 2) { v = p.v.getFloat32(p.p, true); p.p += 4; } else if (f === 3) { v = p.v.getFloat64(p.p, true); p.p += 8; }
    else if (f === 4 || f === 5) v = p.varint(); else if (f === 6) v = zig(p.varint()); else if (f === 7) v = !!p.varint();
  });
  return v;
}
// 幾何：回傳 [[x, y, x, y, …], …]（圖磚內座標）
function readGeometry(p) {
  const parts = []; let cur = null, x = 0, y = 0;
  while (p.p < p.e) {
    const c = p.varint(); const cmd = c & 7, n = c >> 3;
    if (cmd === 7) { if (cur) cur.push(cur[0], cur[1]); continue; }
    for (let i = 0; i < n; i++) { x += zig(p.varint()); y += zig(p.varint()); if (cmd === 1) { cur = [x, y]; parts.push(cur); } else if (cur) cur.push(x, y); }
  }
  return parts;
}
// want：只解這幾層。回傳 { 層名: { extent, features: [{ type, props, geom }] } }，type 1＝點、2＝線、3＝面
export function decodeTile(buf, want = null) {
  const out = {};
  const T = new Pbf(buf);
  T.each((f) => {
    if (f !== 3) return;
    const L = T.sub(); let name = '', extent = 4096; const keys = [], vals = [], feats = [];
    L.each((g) => { if (g === 1) name = L.str(); else if (g === 2) feats.push(L.sub()); else if (g === 3) keys.push(L.str()); else if (g === 4) vals.push(readValue(L.sub())); else if (g === 5) extent = L.varint(); });
    if (want && !want.includes(name)) return;
    out[name] = { extent, features: feats.map(F => {
      const o = { type: 0, props: {}, geom: [] };
      F.each((g) => {
        if (g === 2) { const t = F.sub(); while (t.p < t.e) { const k = t.varint(), v = t.varint(); o.props[keys[k]] = vals[v]; } }
        else if (g === 3) o.type = F.varint(); else if (g === 4) o.geom = readGeometry(F.sub());
      });
      return o;
    }) };
  });
  return out;
}
// 有號面積（環是攤平的 [x, y, …]，頭尾重複）
export function ringArea(r) { let a = 0; for (let i = 0; i + 3 < r.length; i += 2) a += r[i] * r[i + 3] - r[i + 2] * r[i + 1]; return a / 2; }
// 一個面圖徵的環 → [{ outer, holes }]：跟第一個環同方向的是外環，反方向的是洞
export function polygons(geom) {
  const out = []; let sign = 0;
  geom.forEach(r => {
    const a = ringArea(r); if (!a || r.length < 8) return;
    if (!sign) sign = Math.sign(a);
    if (Math.sign(a) === sign) out.push({ outer: r, holes: [], area: Math.abs(a) }); else if (out.length) out[out.length - 1].holes.push(r);
  });
  return out;
}
export function inRing(x, y, r) {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > y) !== (r[j + 1] > y) && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  return c;
}
export const inPoly = (x, y, P) => inRing(x, y, P.outer) && !P.holes.some(h => inRing(x, y, h));

// ---------- 圖磚 → 世界座標的地圖資料 ----------
export const NEAR_LAYERS = ['water', 'waterway', 'landcover', 'landuse', 'park', 'transportation', 'transportation_name', 'building', 'poi', 'place', 'aeroway'];
export const FAR_LAYERS = ['water', 'waterway', 'landcover', 'landuse', 'park', 'transportation', 'aeroway'];
// 道路半寬（單位＝10 公尺）；沒列到的（步道、施工中、渡輪）不當成可以開店的路
export const ROAD_HALF = { motorway: 1.1, trunk: 1.1, primary: 1.0, secondary: 0.8, tertiary: 0.6, minor: 0.4, service: 0.22, path: 0.1, track: 0.15, rail: 0.25, transit: 0.25 };
const FRONTAGE = { trunk: 1, primary: 1, secondary: 1, tertiary: 1, minor: 1 };
export const hash2 = (x, y) => { let h = Math.imul(Math.round(x * 16) | 0, 374761393) ^ Math.imul(Math.round(y * 16) | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const nameOf = (p) => p['name:zh-Hant'] || p['name:zh'] || p.name || null;

export function tileToMap(layers, ox, oz, size) {
  const m = { water: [], rivers: [], green: [], land: [], roads: [], names: [], buildings: [], pois: [], places: [], runways: [] };
  const get = (n) => layers[n]?.features || [];
  const conv = (n) => { const k = size / (layers[n]?.extent || 4096); return (r) => { const o = new Float64Array(r.length); for (let i = 0; i < r.length; i += 2) { o[i] = ox + r[i] * k; o[i + 1] = oz + r[i + 1] * k; } return o; }; };
  const polys = (n, f) => { const c = conv(n); return polygons(f.geom).map(P => ({ outer: c(P.outer), holes: P.holes.map(c), area: P.area * (size / (layers[n].extent)) ** 2 })); };
  get('water').forEach(f => { if (f.type === 3 && f.props.brunnel !== 'tunnel') polys('water', f).forEach(P => m.water.push({ ...P, cls: f.props.class })); });
  get('waterway').forEach(f => { if (f.type === 2 && f.props.brunnel !== 'tunnel') f.geom.map(conv('waterway')).forEach(pts => m.rivers.push({ pts, cls: f.props.class })); });
  get('landcover').forEach(f => { if (f.type === 3) polys('landcover', f).forEach(P => m.green.push({ ...P, cls: f.props.class, sub: f.props.subclass })); });
  get('park').forEach(f => { if (f.type === 3) polys('park', f).forEach(P => m.green.push({ ...P, cls: 'park', name: nameOf(f.props) })); });
  get('landuse').forEach(f => { if (f.type === 3) polys('landuse', f).forEach(P => m.land.push({ ...P, cls: f.props.class })); });
  get('aeroway').forEach(f => { if (f.type === 2) f.geom.map(conv('aeroway')).forEach(pts => m.runways.push({ pts, cls: f.props.class })); });
  get('transportation').forEach(f => {
    if (f.type !== 2 || f.props.brunnel === 'tunnel') return;
    const cls = f.props.class, base = String(cls || '').replace('_construction', '');
    if (!ROAD_HALF[base]) return;
    f.geom.map(conv('transportation')).forEach(pts => m.roads.push({ pts, cls: base, building: base !== cls, bridge: f.props.brunnel === 'bridge' }));
  });
  get('transportation_name').forEach(f => { const name = nameOf(f.props); if (name && f.type === 2) f.geom.map(conv('transportation_name')).forEach(pts => m.names.push({ pts, name, cls: f.props.class })); });
  get('building').forEach(f => {
    if (f.type !== 3 || f.props.hide_3d) return;
    polys('building', f).forEach(P => {
      let cx = 0, cz = 0; const n = P.outer.length / 2 - 1; for (let i = 0; i < n; i++) { cx += P.outer[i * 2] / n; cz += P.outer[i * 2 + 1] / n; }
      // 圖磚邊緣會重複畫鄰磚的建物：中心不在這塊圖磚裡的略過
      if (cx < ox || cz < oz || cx >= ox + size || cz >= oz + size || P.area < 0.08) return;
      let h = +f.props.render_height || 0; const real = h > 5.5;
      // 開放資料裡很多建物沒填高度（會給預設值 5）：用台灣街屋常見的 3～5 樓補上，大面積的當成矮廠房
      if (!real) h = P.area > 25 ? 8 : 10 + Math.floor(hash2(cx, cz) * 3) * 3.2;
      m.buildings.push({ ...P, cx, cz, h: h / UNIT, base: (+f.props.render_min_height || 0) / UNIT, real });
    });
  });
  const point = (n, f) => conv(n)(f.geom[0] || [0, 0]);
  get('poi').forEach(f => { if (f.type === 1) { const [x, z] = point('poi', f); m.pois.push({ x, z, cls: f.props.class, sub: f.props.subclass, name: nameOf(f.props), rank: +f.props.rank || 99 }); } });
  get('place').forEach(f => { if (f.type === 1) { const [x, z] = point('place', f); m.places.push({ x, z, cls: f.props.class, name: nameOf(f.props) }); } });
  return m;
}

// ---------- 找路 ----------
// 折線上離 (x, z) 最近的點：{ d, x, z, dx, dz }（dx, dz＝路的方向）
export function nearestOn(pts, x, z) {
  let best = null;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i], az = pts[i + 1], vx = pts[i + 2] - ax, vz = pts[i + 3] - az; const L2 = vx * vx + vz * vz; if (!L2) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L2)); const px = ax + vx * t, pz = az + vz * t; const d = Math.hypot(px - x, pz - z);
    if (!best || d < best.d) { const L = Math.sqrt(L2); best = { d, x: px, z: pz, dx: vx / L, dz: vz / L }; }
  }
  return best;
}
const STORE_DEPTH = 0.5; // 店面中心離路邊的距離
// 點 → 最近、可以開店的路邊。回傳 { x, z, rot（店門朝向路）, cls, d, road } 或 null（太遠）
export function snapToStreet(maps, x, z, max = 8) {
  let best = null;
  maps.forEach(m => m.roads.forEach(r => {
    if (!FRONTAGE[r.cls] || r.bridge || r.building) return;
    const q = nearestOn(r.pts, x, z); if (!q || q.d > max || (best && q.d >= best.d)) return; best = { ...q, cls: r.cls };
  }));
  if (!best) return null;
  let nx = -best.dz, nz = best.dx; if ((x - best.x) * nx + (z - best.z) * nz < 0) { nx = -nx; nz = -nz; } // 點的那一側
  const off = ROAD_HALF[best.cls] + STORE_DEPTH;
  let road = null, rd = 2.5;
  maps.forEach(m => m.names.forEach(n => { if (n.cls === 'path' || n.cls === 'rail' || n.cls === 'transit' || n.cls === 'motorway') return; const q = nearestOn(n.pts, best.x, best.z); if (q && q.d < rd) { rd = q.d; road = n.name; } }));
  return { x: best.x + nx * off, z: best.z + nz * off, rot: Math.atan2(-nx, -nz), cls: best.cls, d: best.d, road };
}
export const inWater = (maps, x, z) => maps.some(m => m.water.some(P => inPoly(x, z, P)));

// ---------- 點選：射線打到哪棟樓或哪裡的地面 ----------
// 建物放進 4 單位見方的格子裡，查一點上有沒有樓只要看一格（比逐一比對三角形快很多，手機點下去才不會頓）
const CELL = 4;
export function buildingIndex(buildings) {
  const cells = new Map(); let top = 0;
  buildings.forEach(b => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; const r = b.outer; for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]); }
    top = Math.max(top, b.h);
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) { const k = `${i},${j}`; const c = cells.get(k); if (c) c.push(b); else cells.set(k, [b]); }
  });
  return { cells, top };
}
// tiles：[{ index, ox, oz, size }]；o、d：射線起點與方向（d.y 要朝下）
export function rayCity(tiles, o, d) {
  if (d.y >= 0) return null; const top = Math.max(0, ...tiles.map(t => t.index.top)); const end = -o.y / d.y; const flat = Math.hypot(d.x, d.z);
  const step = 0.15 / Math.max(0.15, flat);
  for (let t = Math.max(0, (top - o.y) / d.y); t < end; t += step) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    for (const q of tiles) { const c = q.index.cells.get(k); if (c && c.some(b => y <= b.h && y >= b.base && inPoly(x, z, b))) return { x, y, z }; }
  }
  return { x: o.x + d.x * end, y: 0, z: o.z + d.z * end };
}
// 半徑 R 內的街邊取樣點，間隔 gap；同一格只留一個，離中心近的排前面
export function streetSamples(maps, cx, cz, R, gap) {
  const out = new Map();
  maps.forEach(m => m.roads.forEach(r => {
    if (!FRONTAGE[r.cls] || r.bridge || r.building) return; const p = r.pts;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz); if (L < 1e-6) continue;
      for (let t = Math.min(gap, L) / 2; t < L; t += gap) {
        const x = p[i] + dx / L * t, z = p[i + 1] + dz / L * t, d = Math.hypot(x - cx, z - cz); if (d > R) continue;
        const key = `${Math.floor(x / gap)},${Math.floor(z / gap)}`; if (!out.has(key)) out.set(key, { key, x: x - dz / L * 0.1, z: z + dx / L * 0.1, d });
      }
    }
  }));
  return [...out.values()].sort((a, b) => a.d - b.d);
}

// ---------- 周邊環境 → 地段 ----------
const near = (x, z, p, r) => Math.hypot(p.x - x, p.z - z) <= r;
const FOOD = { restaurant: 1, fast_food: 1, cafe: 1, bar: 1, beer: 1, ice_cream: 1 };
// 半徑 250 公尺內的建物、學校、車站、公司……（全部來自真實地圖）
export function surroundings(maps, x, z, R = 25) {
  const e = { buildings: 0, floor: 0, tall: 0, avgH: 0, shops: 0, food: 0, offices: 0, conv: 0, school: null, station: null, market: null, industrial: 0, commercial: 0, park: 0, works: 0 };
  let hSum = 0, aSum = 0; const seen = new Set(); let ds = Infinity, dt = Infinity, dm = Infinity;
  maps.forEach(m => {
    m.buildings.forEach(b => { if (Math.hypot(b.cx - x, b.cz - z) > R) return; e.buildings++; aSum += b.area; hSum += b.h * b.area; e.floor += b.area * Math.max(1, b.h / 0.33); if (b.h >= 4) e.tall++; });
    m.pois.forEach(p => {
      const d = Math.hypot(p.x - x, p.z - z); if (d > R * 1.6) return;
      const k = `${p.name}|${p.cls}|${Math.round(p.x)}|${Math.round(p.z)}`; if (seen.has(k)) return; seen.add(k);
      if ((p.cls === 'school' || p.cls === 'college') && p.sub !== 'kindergarten' && d < ds) { ds = d; e.school = p.name || '學校'; }
      if (p.cls === 'railway' && d < dt) { dt = d; e.station = p.name || '車站'; }
      if (/夜市|商圈|老街/.test(p.name || '') && d < dm) { dm = d; e.market = p.name; }
      if (d > R) return;
      if (p.sub === 'convenience') { if (d <= 20) e.conv++; } else if (FOOD[p.cls]) e.food++; else if (p.cls === 'office' || p.cls === 'bank' || p.sub === 'bank') e.offices++; else if (p.cls !== 'bus' && p.cls !== 'entrance' && p.cls !== 'park') e.shops++;
    });
    m.land.forEach(P => {
      const hit = inPoly(x, z, P); let d = hit ? 0 : nearestOn(P.outer, x, z)?.d ?? Infinity; if (d > R) return;
      const w = hit ? 1 : 0.5 * (1 - d / R);
      if (P.cls === 'industrial' || P.cls === 'quarry') e.industrial = Math.max(e.industrial, w); else if (P.cls === 'commercial' || P.cls === 'retail') e.commercial = Math.max(e.commercial, w);
      else if (['school', 'university', 'college'].includes(P.cls) && d < ds) { ds = d; e.school ||= '校園'; }
    });
    m.green.forEach(P => { if (P.cls !== 'park' && P.sub !== 'park' && P.sub !== 'garden') return; if (P.area < 60) return; const d = inPoly(x, z, P) ? 0 : nearestOn(P.outer, x, z)?.d ?? Infinity; if (d <= R) e.park = Math.max(e.park, 1 - d / R); });
    m.roads.forEach(r => { if (r.building && (nearestOn(r.pts, x, z)?.d ?? Infinity) < 15) e.works = 1; });
  });
  e.avgH = aSum ? hSum / aSum * UNIT : 0; e.schoolD = ds; e.stationD = dt; e.marketD = dm;
  return e;
}
// 給每種地段打分數，最高的當作這裡的地段；busy＝熱鬧程度 0～1（決定人潮落在該地段範圍的哪裡）
export function classify(e, cls = 'minor') {
  const prox = (d, r) => d < r ? 1 - d / r : 0; const c01 = (v) => Math.max(0, Math.min(1, v));
  const big = cls === 'trunk' || cls === 'primary' || cls === 'secondary';
  const score = {
    station: 1.7 * prox(e.stationD, 30) + 1.8 * prox(e.marketD, 25) + 0.25 * c01(e.food / 40),
    school: 1.45 * prox(e.schoolD, 28),
    office: 0.75 * c01(e.tall / 25) + 0.5 * c01(e.offices / 12) + 0.35 * e.commercial + (big ? 0.12 : 0),
    site: 1.0 * e.industrial + 0.7 * e.works,
    luxury: 0.55 * e.park * c01((e.avgH - 14) / 20) + 0.5 * c01((e.avgH - 24) / 25) * c01(1 - (e.shops + e.food) / 30),
    housing: 0.42 + 0.1 * c01(e.buildings / 150),
    suburb: 1.1 * c01(1 - e.floor / 700) + (cls === 'trunk' ? 0.15 : 0),
  };
  const district = Object.keys(score).sort((a, b) => score[b] - score[a])[0];
  const busy = c01(0.12 + 0.3 * c01((e.shops + e.food) / 60) + 0.28 * c01(e.floor / 12000) + (big ? 0.16 : cls === 'tertiary' ? 0.08 : 0) + 0.2 * prox(e.stationD, 40));
  return { district, score, busy };
}

// ---------- 行政區 ----------
const decoded = {};
function townsOf(cid) {
  return decoded[cid] ||= TOWNS[cid].map(([name, rings]) => ({ name, rings: rings.map(r => {
    const o = new Float64Array(r.length + 2); let x = 0, y = 0;
    for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; o[i] = 119 + x / 1e4; o[i + 1] = 21 + y / 1e4; }
    o[r.length] = o[0]; o[r.length + 1] = o[1]; return o;
  }) }));
}
export const townRings = (cid) => townsOf(cid);
// 經緯度 → { city, area }；不在六都裡回傳 null
export function townAt(lat, lng) {
  for (const cid of Object.keys(TOWNS)) for (const t of townsOf(cid)) if (t.rings.some(r => inRing(lng, lat, r))) return { city: cid, area: t.name };
  return null;
}
export function cityBounds(cid) {
  const b = { w: Infinity, e: -Infinity, s: Infinity, n: -Infinity };
  townsOf(cid).forEach(t => t.rings.forEach(r => { for (let i = 0; i < r.length; i += 2) { b.w = Math.min(b.w, r[i]); b.e = Math.max(b.e, r[i]); b.s = Math.min(b.s, r[i + 1]); b.n = Math.max(b.n, r[i + 1]); } }));
  return b;
}

// ---------- 街上的一點 → 可以開店的地塊 ----------
// maps：附近圖磚的資料（tileToMap）；P：projector；(x, z)：玩家點的位置
// 同一個地點每次算出來都一樣（用位置當亂數種子），所以不能靠重點幾次刷好地段
export function lotFromSpot(maps, P, cid, x, z) {
  if (inWater(maps, x, z)) return { err: '這裡是水面，不能蓋店' };
  const s = snapToStreet(maps, x, z); if (!s) return { err: '這裡離馬路太遠了，點靠近街道的地方' };
  const g = P.toGeo(s.x, s.z); const t = townAt(g.lat, g.lng);
  if (!t) return { err: '這裡不在六都範圍內' };
  if (t.city !== cid) return { err: `這裡是${CITIES[t.city].name}${t.area}，要先切換到${CITIES[t.city].short}`, city: t.city };
  const e = surroundings(maps, s.x, s.z); const k = classify(e, s.cls); const C = CITIES[cid]; const D = DISTRICTS[k.district];
  const h1 = hash2(s.x, s.z), h2 = hash2(s.z + 7, s.x - 3);
  const gross = (D.traffic[0] + (D.traffic[1] - D.traffic[0]) * k.busy) * C.trafficMul;
  // 真實世界已經有的超商會分掉一點人潮（最多 -20%）；租金照原本的人潮算，所以超商密集的地方比較不划算
  const traffic = Math.round(gross * (1 - 0.04 * Math.min(5, e.conv)) / 10) * 10;
  const rent = Math.max(1000, Math.round(gross * D.rentPer * (0.92 + 0.16 * h1) * (C.rentMul / C.trafficMul) / 1000) * 1000);
  const why = [];
  if (e.station && e.stationD <= 40) why.push(`🚉 離${/[站駅]$/.test(e.station) ? e.station : e.station + '站'}約 ${Math.round(e.stationD) * 10} 公尺`);
  if (e.market) why.push(`🏮 靠近${e.market}`);
  if (e.school && e.schoolD <= 40) why.push(`🏫 旁邊有${e.school}`);
  if (e.tall) why.push(`🏢 250 公尺內有 ${e.tall} 棟 12 樓以上的大樓`);
  if (e.industrial) why.push('🏭 工業用地'); if (e.works) why.push('🏗️ 附近道路施工中'); if (e.park) why.push('🌳 靠近公園');
  why.push(`🛍️ 周邊 ${e.shops + e.food} 家店（其中餐飲 ${e.food} 家）`);
  why.push(e.conv ? `🏪 200 公尺內已有 ${e.conv} 家超商，人潮會被分掉一些` : '🏪 200 公尺內沒有別的超商');
  return { lot: {
    id: `r-${Math.round((g.lng - 119) * 1e5)}-${Math.round((g.lat - 21) * 1e5)}`, x: Math.round((g.lng - 119) * 1e4), y: Math.round((26 - g.lat) * 1e4), real: true, lat: +g.lat.toFixed(6), lng: +g.lng.toFixed(6), rot: +s.rot.toFixed(3),
    district: k.district, traffic, rent, w: D.size[0] + Math.floor(h2 * 3) - 1, d: D.size[1] - Math.floor(h1 * 2), city: cid, area: t.area.replace(/區$/, ''), landmark: null,
    name: `${t.area}${s.road || '無名巷弄'}`, conv: Math.min(20, e.conv),
  }, why, at: { x: s.x, z: s.z, rot: s.rot } };
}
// 附近幾個空店面（150～280 公尺，對手之後可能來開在這裡）
export function nearbyLots(maps, P, lot, n = 4) {
  const [x, z] = P.toWorld(lot.lat, lot.lng); const out = []; const h = hash2(x, z) * Math.PI * 2;
  for (let i = 0; i < 12 && out.length < n; i++) {
    const a = h + i * 2.4, r = 15 + (i % 4) * 4; const q = lotFromSpot(maps, P, lot.city, x + Math.cos(a) * r, z + Math.sin(a) * r).lot;
    if (q && [lot, ...out].every(o => o.id !== q.id && meters(o, q) >= 60)) out.push(q);
  }
  return out;
}
// 舊的格子地塊（舊存檔、對手的店）在真實地圖上的位置
export function lotSpot(P, l) { const g = lotGeo(l); return P.toWorld(g.lat, g.lng); }
export { HOME_CITY };
