// 真實城市的 3D 地圖：依鏡頭位置載入圖磚，把道路、建物、河、公園蓋成 3D，放上玩家與對手的店
// 兩種細節：拉遠看全市（z12，平面），拉近看街區（z14，有建物）
import * as THREE from 'three';
import * as Geo from './geo.js';
import { fetchTile } from './tiles.js';
import { CITIES, landmarksOf, TRADE_AREA } from './cities.js';

const NEAR = 14, FAR = 12, CUT = 4;
const FAR_ONLY = 420;            // 鏡頭距離超過這個就只看全市圖
const col = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
// 配色：街區像白色的紙模型，路是冷灰，公園和水才有顏色，這樣有招牌色的店一眼就看得到
const C = {
  ground: col('#e8ecea'), res: col('#e8ecea'), com: col('#e9e6ee'), ind: col('#dfe2e4'), edu: col('#f3ecd2'), med: col('#f5dfdd'),
  grass: col('#bfe0b4'), wood: col('#8fc49a'), park: col('#a5d6a0'), sand: col('#efe6c4'), water: col('#7cc3dd'),
  walk: col('#d3dad7'), road: col('#a3aeb1'), big: col('#8794a0'), hwy: col('#e9b04a'), path: col('#f7f8f6'), rail: col('#8f8c9c'), line: col('#ffffff'), runway: col('#a9b2b8'),
};
const LAND = { residential: C.res, commercial: C.com, retail: C.com, industrial: C.ind, school: C.edu, university: C.edu, college: C.edu, kindergarten: C.edu, hospital: C.med, pitch: C.grass, playground: C.grass, cemetery: C.grass, stadium: C.com };
const GREEN = { grass: C.grass, wood: C.wood, park: C.park, sand: C.sand, farmland: C.grass, wetland: C.grass };
// 台灣街景常見的磁磚牆色與頂樓鐵皮色
const WALLS = ['#f4f5f3', '#eceeed', '#e2e6e5', '#f3ece2', '#e6dcd2', '#dde4e6', '#d3dbde', '#f1e4de', '#dfcabb'].map(col);
const GLASS = ['#a3c0d4', '#b0cad8', '#b9c9d2', '#93b2ca'].map(col);
const ROOFS = ['#dfe4e3', '#e8ebea', '#d2d9d9', '#9fc4b0', '#93b9cc', '#d39a86', '#e3e4df'].map(col);

// 會自己長大的頂點緩衝。顏色、法線用 1 byte、貼圖座標用 2 bytes 存，手機上記憶體和上傳量少將近一半
const KIND = { pos: [Float32Array, 3], col: [Uint8Array, 4, 255], nor: [Int8Array, 4, 127], uv: [Uint16Array, 2] };
class Buf {
  constructor(kind) { [this.T, this.n, this.k] = KIND[kind]; this.a = new this.T(4096 * this.n); this.i = 0; }
  push(...v) {
    const w = this.k ? 3 : v.length; if (this.i + v.length / w * (this.k ? 4 : w) > this.a.length) { const b = new this.T(this.a.length * 2); b.set(this.a); this.a = b; }
    if (this.k) for (let j = 0; j < v.length; j += 3) { this.a[this.i] = v[j] * this.k; this.a[this.i + 1] = v[j + 1] * this.k; this.a[this.i + 2] = v[j + 2] * this.k; this.a[this.i + 3] = this.k; this.i += 4; } // 湊滿 4 個 byte 才對齊
    else for (let j = 0; j < v.length; j++) this.a[this.i++] = v[j];
  }
  attr() { return new THREE.BufferAttribute(this.a.slice(0, this.i), this.n, !!this.k); }
}
function* geometry(parts) { const g = new THREE.BufferGeometry(); for (const k in parts) { g.setAttribute(k, parts[k].attr()); yield; } g.computeBoundingSphere(); yield; return g; }
// 面 → 三角形 [x, z] × 3，都朝上
function eachTri(P, fn) {
  const V = (r) => { const o = []; for (let i = 0; i + 3 < r.length; i += 2) o.push(new THREE.Vector2(r[i], r[i + 1])); return o; };
  const outer = V(P.outer), holes = P.holes.map(V); const faces = THREE.ShapeUtils.triangulateShape(outer, holes); const all = outer.concat(...holes);
  faces.forEach(([a, b, c]) => { const p = all[a], q = all[b], r = all[c]; if (!p || !q || !r) return; if ((q.y - p.y) * (r.x - p.x) - (q.x - p.x) * (r.y - p.y) < 0) fn(p, r, q); else fn(p, q, r); });
}

const CROWD_MAX = 1200; const CROWD = ['#4aa3d8', '#ffd91f', '#ec4a24'].map(h => new THREE.Color(h));
// 牆面的窗戶貼圖：一格＝一層樓高、4 公尺寬
let WINDOW = null;
function windowTex() {
  if (WINDOW) return WINDOW;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#7d8c99'; g.fillRect(12, 16, 40, 28); g.fillStyle = '#a9bccb'; g.fillRect(12, 16, 19, 28); g.fillStyle = '#d6d0c6'; g.fillRect(0, 58, 64, 6);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return WINDOW = t;
}

// ---------- 圖磚 → 幾何（產生器：做一段就讓出，畫面不會卡住） ----------
function strip(F, pts, half, y, c, dash = 0) {
  let run = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    let ax = pts[i], az = pts[i + 1], bx = pts[i + 2], bz = pts[i + 3]; const L = Math.hypot(bx - ax, bz - az); if (L < 1e-4) continue;
    const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz * half, nz = ux * half;
    const quad = (x1, z1, x2, z2) => { F.pos.push(x1 - nx, y, z1 - nz, x1 + nx, y, z1 + nz, x2 + nx, y, z2 + nz, x1 - nx, y, z1 - nz, x2 + nx, y, z2 + nz, x2 - nx, y, z2 - nz); for (let k = 0; k < 6; k++) F.col.push(...c); };
    if (dash) { for (let t = dash - run % dash; t + dash * 0.45 < L; t += dash) quad(ax + ux * t, az + uz * t, ax + ux * (t + dash * 0.45), az + uz * (t + dash * 0.45)); run += L; continue; }
    const e = half * 0.6; ax -= ux * e; az -= uz * e; bx += ux * e; bz += uz * e; quad(ax, az, bx, bz);
  }
}
function* buildFlat(F, m, ox, oz, size, y0, far) {
  const poly = (P, y, c) => eachTri(P, (p, q, r) => { F.pos.push(p.x, y, p.y, q.x, y, q.y, r.x, y, r.y); F.col.push(...c, ...c, ...c); });
  poly({ outer: [ox, oz, ox + size, oz, ox + size, oz + size, ox, oz + size, ox, oz], holes: [] }, y0, C.ground);
  const s = far ? 6 : 1; const Y = (v) => y0 + v * s; // 拉遠時各層的高度差要大一點才不會閃爍
  for (const P of m.land) if (LAND[P.cls]) { poly(P, Y(0.01), LAND[P.cls]); yield; }
  for (const P of m.green) { poly(P, Y(P.cls === 'park' ? 0.02 : 0.025), GREEN[P.cls] || C.grass); yield; }
  for (const P of m.water) { poly(P, Y(0.035), C.water); yield; }
  m.rivers.forEach(r => strip(F, r.pts, (r.cls === 'river' ? 1.2 : 0.35) * (far ? 1.6 : 1), Y(0.035), C.water)); yield;
  m.runways.forEach(r => strip(F, r.pts, r.cls === 'runway' ? 2.5 : 0.8, Y(0.045), C.runway));
  for (const r of m.roads) {
    const w = Geo.ROAD_HALF[r.cls]; const hw = r.cls === 'motorway', big = hw || r.cls === 'trunk' || r.cls === 'primary', mid = big || r.cls === 'secondary' || r.cls === 'tertiary';
    if (far) { if (mid) strip(F, r.pts, big ? 2.6 : 1.4, Y(big ? 0.07 : 0.06), hw ? C.hwy : big ? C.big : C.road); else if (r.cls === 'rail') strip(F, r.pts, 0.8, Y(0.055), C.rail); yield; continue; }
    if (r.cls === 'path' || r.cls === 'track') strip(F, r.pts, w, 0.05, C.path);
    else if (r.cls === 'rail' || r.cls === 'transit') { strip(F, r.pts, w, r.bridge ? 0.9 : 0.06, C.rail); }
    else {
      const up = hw && r.bridge ? 1.0 : r.bridge ? 0.12 : 0; // 高架的國道、快速道路抬高 10 公尺
      if (!hw && r.cls !== 'service') strip(F, r.pts, w + 0.22, 0.05 + up, C.walk);
      strip(F, r.pts, w, (big ? 0.1 : mid ? 0.085 : 0.07) + up, hw ? C.hwy : big ? C.big : C.road);
      if (mid) strip(F, r.pts, 0.035, 0.115 + up, C.line, 1);
    }
    yield;
  }
}
// at(b)：這棟樓要放進哪一塊（一張圖磚切成好幾塊，鏡頭外的那幾塊就不用畫）
function* buildBuildings(at, m, skip) {
  for (const b of m.buildings) {
    if (skip(b)) continue; const { W, R } = at(b);
    const h1 = Geo.hash2(b.cx, b.cz), h2 = Geo.hash2(b.cz, b.cx); const wall = (b.h > 6 ? GLASS[Math.floor(h1 * GLASS.length)] : WALLS[Math.floor(h1 * WALLS.length)]);
    const roof = b.h > 3 ? ROOFS[Math.floor(h2 * 3)] : ROOFS[Math.floor(h2 * ROOFS.length)]; const lo = b.base, hi = Math.max(b.h, lo + 0.2);
    const sign = Geo.ringArea(b.outer) > 0 ? 1 : -1; const dk = lo > 0.5 ? 1 : 0.72;
    [b.outer, ...b.holes].forEach(r => {
      let u = 0;
      for (let i = 0; i + 3 < r.length; i += 2) {
        let ax = r[i], az = r[i + 1], bx = r[i + 2], bz = r[i + 3]; const L = Math.hypot(bx - ax, bz - az); if (L < 0.02) continue;
        if (sign > 0) { [ax, bx] = [bx, ax]; [az, bz] = [bz, az]; }
        const nx = -(bz - az) / L, nz = (bx - ax) / L; const n = Math.max(1, Math.round(L / 0.4)), v0 = Math.round(lo / 0.33), v1 = Math.max(v0 + 1, Math.round(hi / 0.33));
        W.pos.push(ax, lo, az, bx, lo, bz, bx, hi, bz, ax, lo, az, bx, hi, bz, ax, hi, az);
        for (let k = 0; k < 6; k++) { W.nor.push(nx, 0, nz); const d = k === 0 || k === 1 || k === 3 ? dk : 1; W.col.push(wall[0] * d, wall[1] * d, wall[2] * d); }
        W.uv.push(u, v0, u + n, v0, u + n, v1, u, v0, u + n, v1, u, v1); u = (u + n) % 4096;
      }
    });
    eachTri(b, (p, q, r) => { R.pos.push(p.x, hi, p.y, q.x, hi, q.y, r.x, hi, r.y); R.nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0); R.col.push(...roof, ...roof, ...roof); });
    // 屋頂的水塔（5 樓以上的房子隨機放）
    if (b.area > 1 && b.h > 1.4 && b.h < 5 && h2 > 0.55 && Geo.inPoly(b.cx, b.cz, b)) {
      const s = 0.14, x = b.cx, z = b.cz, y = hi, t = hi + 0.3; const f = (a, c, n) => { R.pos.push(...a, ...c); for (let k = 0; k < 6; k++) { R.nor.push(...n); R.col.push(0.62, 0.66, 0.7); } };
      const A = [x - s, y, z - s], B = [x + s, y, z - s], D = [x + s, y, z + s], E = [x - s, y, z + s]; const up = (p) => [p[0], t, p[2]];
      const face = (p, q, n) => f([...q, ...p, ...up(p)], [...q, ...up(p), ...up(q)], n);
      face(A, B, [0, 0, -1]); face(B, D, [1, 0, 0]); face(D, E, [0, 0, 1]); face(E, A, [-1, 0, 0]); f([...up(A), ...up(E), ...up(D)], [...up(A), ...up(D), ...up(B)], [0, 1, 0]);
    }
    yield;
  }
}
// 樹：公園、樹林裡撒點；大馬路兩側當行道樹
function treeSpots(m, ox, oz, size, max) {
  const out = []; const inTile = (x, z) => x >= ox && z >= oz && x < ox + size && z < oz + size;
  m.green.forEach(P => {
    if (P.cls !== 'wood' && P.cls !== 'park' || P.area < 4) return; let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (let i = 0; i < P.outer.length; i += 2) { a = Math.min(a, P.outer[i]); c = Math.max(c, P.outer[i]); b = Math.min(b, P.outer[i + 1]); d = Math.max(d, P.outer[i + 1]); }
    a = Math.max(a, ox); b = Math.max(b, oz); c = Math.min(c, ox + size); d = Math.min(d, oz + size); if (c <= a || d <= b) return;
    const n = Math.min(260, Math.ceil((c - a) * (d - b) / 5));
    for (let i = 0; i < n; i++) { const x = a + (c - a) * Geo.hash2(a + i, b), z = b + (d - b) * Geo.hash2(b, a + i * 3); if (Geo.inPoly(x, z, P)) out.push([x, z]); }
  });
  m.roads.forEach(r => {
    if (!['trunk', 'primary', 'secondary'].includes(r.cls) || r.bridge) return; const w = Geo.ROAD_HALF[r.cls] + 0.12;
    for (let i = 0; i + 3 < r.pts.length; i += 2) { const x = r.pts[i], z = r.pts[i + 1], dx = r.pts[i + 2] - x, dz = r.pts[i + 3] - z, L = Math.hypot(dx, dz); for (let t = 0.8; t < L; t += 2.2) for (const s of [-1, 1]) { const px = x + dx / L * t - dz / L * w * s, pz = z + dz / L * t + dx / L * w * s; if (inTile(px, pz)) out.push([px, pz]); } }
  });
  const k = Math.max(1, out.length / max); const r = []; for (let i = 0; i < out.length; i += k) r.push(out[Math.floor(i)]); return r;
}

const POI_ICON = { railway: '🚉', school: '🏫', college: '🎓', hospital: '🏥', park: '🌳', shop: '🛍️', attraction: '📷', stadium: '🏟️', town_hall: '🏛️', library: '📚', museum: '🏛️', art_gallery: '🖼️', lodging: '🏨', office: '🏢', grocery: '🛒' };

export class CityMap {
  constructor(world, cid) {
    this.w = world; this.cid = cid; const c = CITIES[cid]; this.P = Geo.projector(c.lat, c.lng);
    this.group = new THREE.Group(); this.stores = new THREE.Group(); this.marks = new THREE.Group(); this.group.add(this.stores, this.marks);
    this.tiles = new Map(); this.labels = []; this.jobs = []; this.sites = []; this.failed = 0;
    this.flatMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.wallMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: windowTex() });
    this.roofMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.treeMat = new THREE.MeshLambertMaterial({ color: '#5fb071', flatShading: true }); this.treeGeo = new THREE.IcosahedronGeometry(0.42, 0); this.treeGeo.translate(0, 0.45, 0);
    this.lineMat = new THREE.LineBasicMaterial({ color: '#3b4f79', transparent: true, opacity: 0.55 });
    const b = Geo.cityBounds(cid); const [x0, z0] = this.P.toWorld(b.n, b.w), [x1, z1] = this.P.toWorld(b.s, b.e); this.bounds = { x0, z0, x1, z1 };
    this._borders();
    landmarksOf(cid).forEach(l => { const [x, z] = this.P.toWorld(l.lat, l.lng); this._label(null, '📍' + l.name, x, 1.5, z, 5, 2600, { bg: '#ffd91f', fg: '#15231e' }); });
  }
  // 行政區界線與區名
  _borders() {
    const pos = [];
    Geo.townRings(this.cid).forEach(t => {
      let big = null;
      t.rings.forEach(r => {
        if (!big || Math.abs(Geo.ringArea(r)) > Math.abs(Geo.ringArea(big))) big = r;
        let p = null; for (let i = 0; i < r.length; i += 2) { const q = this.P.toWorld(r[i + 1], r[i]); if (p) pos.push(p[0], 0.4, p[1], q[0], 0.4, q[1]); p = q; }
      });
      if (!big) return; let cx = 0, cy = 0, a = 0; for (let i = 0; i + 3 < big.length; i += 2) { const k = (big[i] - big[0]) * (big[i + 3] - big[1]) - (big[i + 2] - big[0]) * (big[i + 1] - big[1]); a += k; cx += (big[i] + big[i + 2] + big[0]) * k / 3; cy += (big[i + 1] + big[i + 3] + big[1]) * k / 3; }
      const [x, z] = this.P.toWorld(cy / a, cx / a); this._label(null, t.name, x, 2, z, 4, 99999, { bg: '#15231e', fg: '#fff', min: 160 });
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); this.border = new THREE.LineSegments(g, this.lineMat); this.group.add(this.border);
  }

  // ---------- 名牌：固定螢幕大小，互相擋到的時候只留重要的 ----------
  _label(tile, text, x, y, z, pri, max, { bg = '#ffffff', fg = '#3a3a3a', min = 0, size = 12 } = {}) {
    const em = [...text].reduce((a, ch) => a + (ch.charCodeAt(0) < 256 ? 0.58 : 1), 0);
    this.labels.push({ tile, text, p: new THREE.Vector3(x, y, z), pri, min, max, bg, fg, w: em * size + 12, h: size + 8, size, sp: null });
  }
  _dropLabels(fn) { this.labels = this.labels.filter(l => { if (!fn(l)) return true; if (l.sp) { this.marks.remove(l.sp); l.sp.material.map.dispose(); l.sp.material.dispose(); } return false; }); }
  redrawLabels() { this.labels.forEach(l => { if (l.sp) { this.marks.remove(l.sp); l.sp.material.map.dispose(); l.sp.material.dispose(); l.sp = null; } }); this.layoutLabels(); }
  _sprite(l) {
    const k = 3; const c = document.createElement('canvas'); c.width = Math.ceil(l.w * k); c.height = Math.ceil(l.h * k); const g = c.getContext('2d');
    g.globalAlpha = 0.95; g.fillStyle = l.bg; g.beginPath(); g.roundRect(0, 0, c.width, c.height, 7 * k); g.fill(); g.globalAlpha = 1;
    g.fillStyle = l.fg; g.font = `800 ${l.size * k}px GoRound,"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(l.text, c.width / 2, c.height / 2 + k * 0.5, c.width - 6 * k);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, sizeAttenuation: false, fog: false })); s.center.set(0.5, 0); s.position.copy(l.p); s.renderOrder = 10 + l.pri; this.marks.add(s); return s;
  }
  layoutLabels() {
    const cam = this.w.camera, cv = this.w.canvas.parentElement; const W = cv.clientWidth, H = Math.max(1, cv.clientHeight); const D = this.dist(); const v = new THREE.Vector3(); const used = [];
    cam.updateMatrixWorld(); const unit = 2 * Math.tan(cam.fov * Math.PI / 360) / H; let n = 0; const cap = W < 700 ? 22 : 45;
    this.labels.slice().sort((a, b) => b.pri - a.pri).forEach(l => {
      let show = D >= l.min && D <= l.max && n < cap;
      if (show) {
        v.copy(l.p).project(cam); const x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H; show = v.z < 1 && x > -20 && x < W + 20 && y > 0 && y < H + 10;
        const r = [x - l.w / 2 - 2, y - l.h - 2, x + l.w / 2 + 2, y + 2]; if (show && used.some(u => u[0] < r[2] && u[2] > r[0] && u[1] < r[3] && u[3] > r[1])) show = false; if (show) used.push(r);
      }
      if (show) { l.sp ||= this._sprite(l); l.sp.scale.set(l.w * unit, l.h * unit, 1); n++; } if (l.sp) l.sp.visible = show;
    });
  }

  // ---------- 鏡頭 ----------
  dist() { return this.w.camera.position.distanceTo(this.w.controls.target); }
  // 鏡頭動了：限制範圍、調整遠近平面與霧、決定要載入哪些圖磚
  onCamera() {
    const { camera: cam, controls: ct } = this.w; const b = this.bounds, t = ct.target; const dx = Math.max(b.x0, Math.min(b.x1, t.x)) - t.x, dz = Math.max(b.z0, Math.min(b.z1, t.z)) - t.z;
    if (dx || dz) { t.x += dx; t.z += dz; cam.position.x += dx; cam.position.z += dz; }
    if (Math.abs(t.y) > 0.01) { cam.position.y -= t.y; t.y = 0; }
    const D = this.dist(); cam.near = Math.max(0.2, D * 0.04); cam.far = D * 8 + 500; cam.updateProjectionMatrix();
    const fog = this.w.scene.fog; if (fog) { fog.near = D * 2 + 60; fog.far = D * 6 + 350; }
    if (!this._t) this._t = setTimeout(() => { this._t = 0; if (this.w.map === this) { this.update(); this.layoutLabels(); this.w.wake(false); } }, 90);
  }
  _wanted() {
    const D = this.dist(), t = this.w.controls.target; const out = []; const low = this.w.quality === 'low' || this.w.canvas.parentElement.clientWidth < 760;
    const ring = (zoom, R, max) => {
      const s = this.P.tileSize(zoom); const [a, b] = this.P.tileAt(t.x - R, t.z - R, zoom), [c, d] = this.P.tileAt(t.x + R, t.z + R, zoom); const L = [];
      for (let x = a; x <= c; x++) for (let y = b; y <= d; y++) { const [ox, oz] = this.P.tileOrigin(x, y, zoom); const q = Math.hypot(ox + s / 2 - t.x, oz + s / 2 - t.z); L.push({ key: `${zoom}/${x}/${y}`, z: zoom, x, y, d: Math.max(0, q - s * 0.4) }); }
      return L.sort((p, q) => p.d - q.d).slice(0, max).filter(q => q.d < R);
    };
    if (D < FAR_ONLY) out.push(...ring(NEAR, Math.max(100, Math.min(260, D * 1.3)), low ? 5 : 9));
    out.push(...ring(FAR, Math.max(500, Math.min(1500, D * 1.6)), low ? 9 : 16)); return out;
  }
  update() {
    const want = this._wanted(); this.want = new Set(want.map(q => q.key)); want.forEach(q => this._load(q));
    const D = this.dist(); const near = D < FAR_ONLY * 1.5;
    // 用不到的圖磚：放遠了先留著，太多才丟最久沒用的
    const now = performance.now(); const idle = []; this.tiles.forEach(t => { if (this.want.has(t.key)) t.used = now; else if (t.map) idle.push(t); if (t.z === NEAR && t.group) t.group.visible = near; });
    const spare = this.w.canvas.parentElement.clientWidth < 760 ? 4 : 9; idle.sort((a, b) => b.used - a.used).slice(spare).forEach(t => this._drop(t));
    this.border.visible = D > 60; this._status(); this._crowdScan(); if (this.crowdOn && Math.abs(this.dist() / this._crowdD - 1) > 0.2) this._crowdDraw();
  }
  _status() {
    const need = [...(this.want || [])].map(k => this.tiles.get(k)); const busy = need.filter(t => !t || !t.group && !t.err).length; const bad = need.filter(t => t?.err).length;
    this.w.handlers.mapStatus?.({ busy, bad, any: [...this.tiles.values()].some(t => t.group) });
  }
  _load(q) {
    let t = this.tiles.get(q.key); if (t && !(t.err && performance.now() - t.err > 8000)) return t.ready;
    t = { ...q, used: performance.now() }; this.tiles.set(q.key, t); const keep = () => this.tiles.get(q.key) === t && !this.gone;
    t.ready = fetchTile(q.z, q.x, q.y, () => !keep() || !(t.pin || this.want?.has(q.key))).then(buf => {
      if (!keep()) return null; [t.ox, t.oz] = this.P.tileOrigin(q.x, q.y, q.z); t.size = this.P.tileSize(q.z);
      t.map = Geo.tileToMap(Geo.decodeTile(buf, q.z === NEAR ? Geo.NEAR_LAYERS : Geo.FAR_LAYERS), t.ox, t.oz, t.size); this._build(t); return t.map;
    }).catch(e => { if (e.message === '不需要了') { if (this.tiles.get(q.key) === t) this.tiles.delete(q.key); } else { t.err = performance.now(); console.warn('地圖圖磚載入失敗', q.key, e.message); if (keep()) this._status(); } return null; });
    return t.ready;
  }
  _drop(t) { this.tiles.delete(t.key); t.dead = true; this._clear(t); this._dropLabels(l => l.tile === t); }
  _clear(t) { if (!t.group) return; this.group.remove(t.group); t.group.traverse(o => { if (o.isInstancedMesh) o.dispose(); else if (o.geometry) o.geometry.dispose(); }); t.group = null; }
  _build(t) { t.job = this._make(t); if (!this.jobs.includes(t)) this.jobs.push(t); if (!this._pump) { this._pump = true; setTimeout(() => this._work(), 0); } }
  _work() {
    const t0 = performance.now();
    while (this.jobs.length && performance.now() - t0 < 9) { const t = this.jobs[0]; if (t.dead || this.gone) { this.jobs.shift(); continue; } if (t.job.next().done) { this.jobs.shift(); this._status(); this._crowdScan(); this.syncSites(); this.layoutLabels(); this.w.wake(false); } }
    if (this.jobs.length && !this.gone) setTimeout(() => this._work(), 0); else this._pump = false;
  }
  *_make(t) {
    const { map: m, ox, oz, size } = t; const far = t.z === FAR; const F = { pos: new Buf('pos'), col: new Buf('col') }; yield* buildFlat(F, m, ox, oz, size, far ? -1.2 : 0, far);
    const g = new THREE.Group(); g.add(new THREE.Mesh(yield* geometry({ position: F.pos, color: F.col }), this.flatMat));
    if (!far) {
      const parts = new Map(), cut = (v) => Math.max(0, Math.min(CUT - 1, Math.floor(v / size * CUT)));
      const at = (b) => { const k = cut(b.cx - ox) * CUT + cut(b.cz - oz); if (!parts.has(k)) parts.set(k, { W: { pos: new Buf('pos'), nor: new Buf('nor'), col: new Buf('col'), uv: new Buf('uv') }, R: { pos: new Buf('pos'), nor: new Buf('nor'), col: new Buf('col') } }); return parts.get(k); };
      yield* buildBuildings(at, m, (b) => this._cleared(b));
      for (const [k, { W, R }] of parts) { if (W.pos.i) g.add(new THREE.Mesh(yield* geometry({ position: W.pos, normal: W.nor, color: W.col, uv: W.uv }), this.wallMat), new THREE.Mesh(yield* geometry({ position: R.pos, normal: R.nor, color: R.col }), this.roofMat)); parts.delete(k); }
      t.index ||= Geo.buildingIndex(m.buildings);
      const T = treeSpots(m, ox, oz, size, this.w.quality === 'low' ? 250 : 1100); yield;
      if (T.length) { const I = new THREE.InstancedMesh(this.treeGeo, this.treeMat, T.length); const M = new THREE.Matrix4(); T.forEach(([x, z], i) => { const s = 0.7 + Geo.hash2(x, z) * 0.7; M.makeScale(s, s, s).setPosition(x, 0, z); I.setMatrixAt(i, M); }); I.computeBoundingSphere(); g.add(I); }
      if (!t.labeled) { t.labeled = true; this._tileLabels(t); }
    }
    this._clear(t); t.group = g; g.visible = far || this.dist() < FAR_ONLY * 1.5; this.group.add(g);
  }
  _tileLabels(t) {
    const m = t.map; const inT = (p) => p.x >= t.ox && p.z >= t.oz && p.x < t.ox + t.size && p.z < t.oz + t.size; const seen = new Set();
    m.pois.filter(p => p.name && inT(p) && POI_ICON[p.cls] && p.sub !== 'convenience').sort((a, b) => (b.cls === 'railway') - (a.cls === 'railway') || a.rank - b.rank).slice(0, 60).forEach(p => {
      if (seen.has(p.name)) return; seen.add(p.name); const st = p.cls === 'railway';
      this._label(t, `${POI_ICON[p.cls]}${p.name.slice(0, 14)}`, p.x, 1.2, p.z, st ? 3.5 : p.rank <= 8 ? 2 : 1, st ? 420 : p.rank <= 8 ? 170 : 70, st ? { bg: '#1f6fc4', fg: '#fff' } : {});
    });
    const roads = new Set();
    m.names.filter(n => ['trunk', 'primary', 'secondary', 'tertiary', 'minor'].includes(n.cls)).sort((a, b) => b.pts.length - a.pts.length).forEach(n => {
      const i = Math.floor(n.pts.length / 4) * 2; const p = { x: n.pts[i], z: n.pts[i + 1] }; if (!inT(p) || roads.has(n.name) || roads.size > 70) return; roads.add(n.name); const big = n.cls !== 'minor' && n.cls !== 'tertiary';
      this._label(t, n.name, p.x, 0.3, p.z, big ? 1.5 : 0.5, big ? 220 : 60, { bg: '#5f6d78', fg: '#fff', size: 11 });
    });
  }

  // ---------- 選位置 ----------
  // 手指點到的地方（先看有沒有點到建物，再看地面）
  pick(ray) {
    const { origin: o, direction: d } = ray.ray; if (d.y > -0.02) return null; const maps = []; this.tiles.forEach(t => { if (t.group?.visible && t.index) maps.push(t); });
    const hit = Geo.rayCity(maps, o, d); return hit && new THREE.Vector3(hit.x, hit.y, hit.z);
  }
  // 確定 (x, z) 周圍 400 公尺的圖磚都載好了，回傳它們的資料；有一塊載不到就回傳 null
  async around(x, z, R = 42) {
    const [a, b] = this.P.tileAt(x - R, z - R, NEAR), [c, d] = this.P.tileAt(x + R, z + R, NEAR); const ps = [];
    for (let i = a; i <= c; i++) for (let j = b; j <= d; j++) { const key = `${NEAR}/${i}/${j}`; const t = this.tiles.get(key); if (t?.map) { t.used = performance.now(); ps.push(t.map); } else { const p = this._load({ key, z: NEAR, x: i, y: j }); const n = this.tiles.get(key); if (n) n.pin = true; ps.push(p); } }
    const maps = await Promise.all(ps); return maps.every(Boolean) ? maps : null;
  }
  async spot(x, z) { const maps = await this.around(x, z); if (!maps) return { err: '地圖資料還沒載好，等一下再點一次' }; return { ...Geo.lotFromSpot(maps, this.P, this.cid, x, z), maps }; }
  // ---------- 人潮圖層：沿著看得到的街邊取樣，用跟開店同一套算法估人潮；一次算一小段，離畫面中心近的先出來 ----------
  // 每次開關都重新掃一次：算到一半被關掉的話，再打開要接著算完
  setCrowd(on) {
    if (this.crowdOn === on) return; this.crowdOn = on; this.crowd ||= new Map();
    if (!this.crowdMesh) { const g = new THREE.CircleGeometry(1, 14); g.rotateX(-Math.PI / 2); this.crowdMesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false }), CROWD_MAX); this.crowdMesh.count = 0; this.crowdMesh.frustumCulled = false; this.crowdMesh.renderOrder = 3; this.group.add(this.crowdMesh); }
    this.crowdMesh.visible = on; this._crowdAt = null; if (on) this._crowdScan(); this.w.wake(false);
  }
  _crowdScan() {
    if (!this.crowdOn || this.gone || this.isFar()) return; const t = this.w.controls.target; const at = this._crowdAt;
    const ready = [...this.tiles.values()].filter(q => q.z === NEAR && q.map); const key = ready.map(q => q.key).join();
    if (at && at.key === key && Math.hypot(at.x - t.x, at.z - t.z) < 12) return; this._crowdAt = { x: t.x, z: t.z, key };
    const has = (x, z) => ready.some(q => x >= q.ox && z >= q.oz && x < q.ox + q.size && z < q.oz + q.size); const N = 42;
    this._crowdTodo = Geo.streetSamples(ready.map(q => q.map), t.x, t.z, 55, 4.5).filter(p => !this.crowd.has(p.key) && [[-N, -N], [N, -N], [-N, N], [N, N]].every(([a, b]) => has(p.x + a, p.z + b)));
    if (!this._crowdBusy) { this._crowdBusy = true; setTimeout(() => this._crowdWork(), 0); }
  }
  _crowdWork() {
    const t0 = performance.now(); const near = [...this.tiles.values()].filter(q => q.z === NEAR && q.map);
    while (this.crowdOn && !this.gone && this._crowdTodo.length && performance.now() - t0 < 8) {
      const p = this._crowdTodo.shift(); const maps = near.filter(q => p.x + 42 > q.ox && p.z + 42 > q.oz && p.x - 42 < q.ox + q.size && p.z - 42 < q.oz + q.size).map(q => q.map);
      const r = Geo.lotFromSpot(maps, this.P, this.cid, p.x, p.z); if (this.crowd.size >= CROWD_MAX) this.crowd.delete(this.crowd.keys().next().value); this.crowd.set(p.key, r.lot ? { x: r.at.x, z: r.at.z, n: r.lot.traffic } : null);
    }
    const more = this.crowdOn && !this.gone && this._crowdTodo.length; const now = performance.now();
    if (!more || now - (this._crowdDrawn || 0) > 250) { this._crowdDrawn = now; this._crowdDraw(); }
    if (more) setTimeout(() => this._crowdWork(), 0); else this._crowdBusy = false;
  }
  _crowdDraw() {
    if (this.gone || !this.crowdMesh) return; const M = new THREE.Matrix4(), c = new THREE.Color(); let i = 0, lo = Infinity, hi = 0;
    // 顏色是跟附近比出來的：至少拉開 250 人，免得差一點點就變成紅色
    this.crowd.forEach(p => { if (p) { lo = Math.min(lo, p.n); hi = Math.max(hi, p.n); } }); const span = Math.max(250, hi - lo); this._crowdD = this.dist(); const size = Math.max(0.2, Math.min(1.3, this._crowdD / 95));
    this.crowd.forEach(p => { if (!p) return; const k = (p.n - lo) / span; const s = (0.7 + k * 0.7) * size; M.makeScale(s, 1, s).setPosition(p.x, 0.24, p.z); this.crowdMesh.setMatrixAt(i, M); this.crowdMesh.setColorAt(i++, k < 0.5 ? c.lerpColors(CROWD[0], CROWD[1], k * 2) : c.lerpColors(CROWD[1], CROWD[2], k * 2 - 1)); });
    this.crowdMesh.count = i; this.crowdMesh.instanceMatrix.needsUpdate = true; if (this.crowdMesh.instanceColor) this.crowdMesh.instanceColor.needsUpdate = true; this.w.wake(false);
  }
  isFar() { return this.dist() > FAR_ONLY * 0.6; }

  // ---------- 店 ----------
  // sites：[{ lot, kind: 'mine'|'rival'|'ghost', label, color, model }]（world 給的，model 面向 +z）
  setSites(sites, areas) {
    this._dropLabels(l => l.tile === 'site'); this.stores.traverse(o => { if (o.isMesh && !o.geometry.userData.shared) o.geometry.dispose(); if (o.userData.own) o.material.dispose(); }); this.stores.clear();
    const before = this.sites.filter(s => s.kind !== 'ghost').map(s => s.lot.id).join(); this.sites = sites;
    sites.forEach(s => {
      this.stores.add(s.model); const [x, z] = Geo.lotSpot(this.P, s.lot); s.x = x; s.z = z; s.rot = s.lot.rot || 0;
      this._label('site', s.label, x, s.kind === 'ghost' ? 6 : 1.1, z, s.kind === 'rival' ? 8 : 9, 99999, { bg: s.color, fg: '#fff', size: 13 }); s.tag = this.labels[this.labels.length - 1];
      if (s.kind === 'ghost') this._own(s.model, new THREE.CylinderGeometry(0.06, 0.06, 6, 6), '#ffd91f', 0.95).position.y = 3;
      if (s.kind === 'ghost' || areas) { const r = TRADE_AREA / Geo.UNIT; const d = this._own(s.model, new THREE.CircleGeometry(r, 48), s.color, 0.08); d.rotation.x = -Math.PI / 2; d.position.y = 0.2; const e = this._own(s.model, new THREE.RingGeometry(r - 0.35, r, 64), s.color, 0.9); e.rotation.x = -Math.PI / 2; e.position.y = 0.22; }
    });
    this.syncSites();
    if (before !== sites.filter(s => s.kind !== 'ghost').map(s => s.lot.id).join()) this.tiles.forEach(t => { if (t.z === NEAR && t.map && t.group) this._build(t); }); // 蓋店的地方要拆掉原本的小房子
    this.layoutLabels(); this.w.wake();
  }
  _own(parent, geo, color, opacity) { const o = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide })); o.userData.own = true; parent.add(o); return o; }
  _maps(x, z) { const [i, j] = this.P.tileAt(x, z, NEAR); return this.tiles.get(`${NEAR}/${i}/${j}`)?.map; }
  // 圖磚載好後把店擺到街邊：舊存檔的格子地塊靠到最近的路；遇到大樓就開在一樓臨路那面，不要埋在裡面
  syncSites() {
    this.sites.forEach(s => {
      let { x, z, rot } = s; const m = this._maps(x, z);
      if (m) {
        if (!s.lot.real) { const q = Geo.snapToStreet([m], x, z, 15); if (q) ({ x, z, rot } = q); }
        const dx = Math.sin(rot), dz = Math.cos(rot); const big = m.buildings.filter(b => b.area >= 12 && Math.hypot(b.cx - x, b.cz - z) < 25);
        for (let k = 0; k < 8 && big.some(b => Geo.inPoly(x + dx * 0.35, z + dz * 0.35, b)); k++) { x += dx * 0.12; z += dz * 0.12; }
      }
      s.at = [x, z]; s.model.position.set(x, 0.06, z); s.model.rotation.y = rot; s.tag.p.x = x; s.tag.p.z = z; s.tag.sp?.position.copy(s.tag.p);
    });
  }
  _cleared(b) {
    return b.area < 12 && this.sites.some(s => { if (s.kind === 'ghost' || Math.hypot(s.x - b.cx, s.z - b.cz) > 6) return false; const [x, z] = s.at || [s.x, s.z]; const r = s.model.rotation.y, c = Math.cos(r), n = Math.sin(r); return [[0, 0], [0.7, 0], [-0.7, 0], [0.7, -0.4], [-0.7, -0.4], [0, -0.4]].some(([u, v]) => Geo.inPoly(x + u * c + v * n, z - u * n + v * c, b)); });
  }
  // 點到哪家店（用螢幕距離算，手機上比較好點）
  pickSite(px, py) {
    const W = this.w.canvas.parentElement.clientWidth, H = this.w.canvas.parentElement.clientHeight; const v = new THREE.Vector3(); let best = null, bd = 26;
    this.sites.forEach(s => { if (s.kind === 'ghost' || !s.at) return; if (s.tag.sp?.visible) { v.copy(s.tag.p).project(this.w.camera); const x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H; if (Math.abs(px - x) < s.tag.w / 2 + 4 && py < y + 6 && py > y - s.tag.h - 6) { best = s; bd = 0; } } v.set(s.at[0], 0.3, s.at[1]).project(this.w.camera); const d = Math.hypot((v.x + 1) / 2 * W - px, (1 - v.y) / 2 * H - py); if (d < bd) { bd = d; best = s; } });
    return best;
  }
  dispose() {
    this.gone = true; clearTimeout(this._t); [...this.tiles.values()].forEach(t => this._drop(t)); this.setSites([]); this._dropLabels(() => true); this.border.geometry.dispose();
    if (this.crowdMesh) { this.crowdMesh.dispose(); this.crowdMesh.geometry.dispose(); this.crowdMesh.material.dispose(); }
    [this.flatMat, this.wallMat, this.roofMat, this.treeMat, this.lineMat, this.treeGeo].forEach(o => o.dispose());
  }
}
