// 店門外的街道與天色：公寓、路樹、路燈、機車、路過的人車。外面的東西全部用自己的材質，天黑時一起變暗，店裡照樣亮著
import * as THREE from 'three';
import { BOX, PAINT, bake, box, canvasTex, matCache } from './kit3d.js';
import { makePerson, stride } from './people3d.js';

// 天色：[幾點, 天空, 太陽顏色, 太陽強度, 環境光強度, 街道明暗色, 夜晚程度]
const SKY = [
  [0, '#0f1a36', '#ffe9c4', 1.0, 1.55, '#4a5a8a', 1], [4.6, '#1a2748', '#ffe9c4', 1.0, 1.5, '#525f8c', 1], [5.8, '#e8a988', '#ffd0a0', 1.5, 1.35, '#c8a6a4', 0.35], [7.2, '#a9d6ea', '#fff2da', 2.2, 1.35, '#fff6ea', 0],
  [12, '#9fd4ee', '#fffaf0', 2.4, 1.4, '#ffffff', 0], [16, '#a9d3e6', '#fff0d2', 2.3, 1.35, '#fff4e2', 0], [17.8, '#f0a070', '#ffc48a', 1.9, 1.3, '#f0bc9c', 0.25], [19, '#3a3a68', '#ffe2b8', 1.15, 1.45, '#7a76a4', 0.85], [20.5, '#131f3e', '#ffe9c4', 1.0, 1.55, '#4e5e8e', 1], [24, '#0f1a36', '#ffe9c4', 1.0, 1.55, '#4a5a8a', 1],
];
const _a = new THREE.Color(), _b = new THREE.Color();
const mixHex = (out, a, b, k) => out.copy(_a.set(a)).lerp(_b.set(b), k);
const WALLS = ['#d8cbb4', '#c9d2cf', '#dcbfa8', '#cfc8dc', '#c4cfbd', '#e2d6c2'];
const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

export class Street {
  constructor(world, W, D, { seed = 1, weather = 'sun', low = false, sign = '#3f8f4a' } = {}) {
    this.world = world; this.W = W; this.D = D; this.g = new THREE.Group(); this.hour = 9; const wet = this.wet = weather === 'rain' || weather === 'typhoon'; this.dull = wet ? 0.72 : weather === 'cloud' || weather === 'cold' ? 0.88 : 1;
    this.out = PAINT.clone(); this.out.userData = {}; this.lit = new THREE.MeshStandardMaterial({ color: '#8fa6b4', emissive: '#ffd98a', emissiveIntensity: 0, roughness: 0.4 }); this.lit.userData = {};
    this.glow = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, map: canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, 'rgba(255,226,160,1)'); r.addColorStop(1, 'rgba(255,200,110,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }) });
    this.sides = []; this._ground(wet); this._blocks(seed); this._props(seed, sign);
    this.traffic = new THREE.Group(); this.g.add(this.traffic); this.traffic.visible = !low; this._traffic(seed);
    if (wet) this._rain(weather === 'typhoon' ? 520 : 300);
  }
  // 把一組零件併起來，換成會隨天色變暗的材質
  _add(parts, keep) { const g = new THREE.Group(); g.add(...parts); bake(g); g.traverse(o => { if (o.isMesh && o.material === PAINT) o.material = this.out; }); (keep || this.g).add(g); return g; }
  _b(w, h, d, c, x, y, z) { return box(w, h, d, c === 'lit' ? this.lit : matCache(c), x, y, z); }
  _ground(wet) {
    const { W, D } = this, b = (...a) => { const o = this._b(...a); o.castShadow = false; return o; }; const cx = W / 2, L = 70, P = [];
    P.push(b(L, 0.06, 40, '#a9b0ae', cx, -0.06, -20 + D), b(L, 0.08, 2.6, '#c3c7c2', cx, -0.045, D + 1.35), b(L, 0.1, 0.16, '#8f9693', cx, -0.03, D + 2.7));
    for (let x = -14; x < W + 14; x += 1.3) P.push(b(0.025, 0.004, 2.5, '#adb2ad', x, -0.003, D + 1.35)); [0.5, 1.35, 2.2].forEach(z => P.push(b(W + 28, 0.004, 0.025, '#adb2ad', cx, -0.003, D + z)));
    P.push(b(L, 0.05, 7, wet ? '#434b57' : '#555c66', cx, -0.09, D + 6.3), b(L, 0.055, 0.1, '#e2574a', cx, -0.087, D + 3.05), b(L, 0.08, 2.6, '#c3c7c2', cx, -0.045, D + 11.1)); // 路邊紅線
    for (let x = -20; x < W + 20; x += 2.4) P.push(b(1.2, 0.055, 0.1, '#f2f2ea', x, -0.087, D + 6.3));
    for (let i = 0; i < 6; i++) P.push(b(0.42, 0.055, 6, '#f2f2ea', W + 3 + i * 0.8, -0.086, D + 6.3)); // 斑馬線
    this._add(P); const sp = new THREE.Mesh(new THREE.PlaneGeometry(W + 4, 6), this.glow); sp.rotation.x = -Math.PI / 2; sp.position.set(cx, 0.01, D + 1.6); sp.renderOrder = 2; this.g.add(sp); this.spill = sp; // 店裡的光灑在人行道上
  }
  // 公寓：後面一排、左右各一排。鏡頭轉到那一側時整排藏起來，不會擋住店
  _blocks(seed) {
    const { W, D } = this; const apt = (x, z, w, d, h, n, face) => {
      const c = WALLS[Math.floor(hash(seed + n) * WALLS.length)], P = [this._b(w, h, d, c, x, h / 2, z), this._b(w + 0.16, 0.14, d + 0.16, '#9aa09c', x, h + 0.05, z)]; const fl = Math.floor((h - 1.5) / 1.15);
      const alongX = face === 'z'; const len = alongX ? w : d, cols = Math.max(2, Math.floor(len / 1.35)); const off = (alongX ? d : w) / 2 * (face === '-x' ? -1 : 1);
      const put = (u, y, uw, h2, dep, col) => alongX ? this._b(uw, h2, dep, col, x + u, y, z + off + dep / 2 * 0.9) : this._b(dep, h2, uw, col, x + off + Math.sign(off) * dep / 2 * 0.9, y, z + u);
      P.push(put(0, 0.7, len - 0.5, 1.25, 0.05, hash(n * 3 + seed) > 0.5 ? '#8c979b' : '#b0a48e'), put(0, 1.5, len - 0.1, 0.22, 0.4, ['#c8553d', '#3f77a8', '#d8a13a', '#5b8f5c'][Math.floor(hash(n * 5 + seed) * 4)])); // 一樓鐵門與遮雨棚
      for (let f = 0; f < fl; f++) for (let i = 0; i < cols; i++) {
        const u = (i + 0.5) / cols * len - len / 2, y = 2.25 + f * 1.15, r = hash(seed + n * 31 + f * 7 + i); P.push(put(u, y, 0.8, 0.72, 0.04, r > 0.42 ? 'lit' : '#5f6d78'), put(u, y - 0.42, 0.92, 0.06, 0.16, '#eef0ec'));
        if (r > 0.72) P.push(put(u + 0.1, y - 0.6, 0.42, 0.26, 0.28, '#dfe4e2')); else if (r < 0.2) P.push(put(u, y - 0.12, 0.9, 0.5, 0.22, '#9aa8a2')); // 冷氣、鐵窗
      }
      if (hash(n + 9) > 0.4) P.push(this._b(0.8, 0.8, 0.8, '#c9d2d6', x + w * 0.2, h + 0.55, z), this._b(1.4, 0.9, 1.2, '#b9b2a4', x - w * 0.2, h + 0.5, z)); return P; // 水塔、樓梯間
    };
    const side = (fn, parts) => { const o = this._add(parts); o.traverse(m => { m.castShadow = false; }); this.sides.push([o, fn]); };
    let P = []; for (let x = -13, i = 0; x < W + 12; i++) { const w = 3.6 + hash(seed + i * 2) * 2.4; P.push(...apt(x + w / 2, -4, w - 0.12, 4.6, 4.2 + Math.floor(hash(seed + i) * 3) * 1.15, i, 'z')); x += w; } side((c) => c.z > -0.5, P);
    side((c) => c.x > -1.2, apt(-3.6, D / 2 - 0.2, 4.4, D + 0.2, 4.2, 40, 'x')); side((c) => c.x < W + 1.2, apt(W + 3.6, D / 2 - 0.2, 4.4, D + 0.2, 3.1, 41, '-x'));
    P = []; for (let x = -13, i = 0; x < W + 12; i++) { const w = 4 + hash(seed + 60 + i) * 2.2; const a = apt(x + w / 2, D + 15.4, w - 0.12, 4.6, 3.1 + Math.floor(hash(seed + 70 + i) * 2) * 1.15, 60 + i, 'z'); P.push(...a); x += w; } side((c) => c.z < D + 12, P);
  }
  _props(seed, sign) {
    const { W, D } = this, P = [], b = (...a) => this._b(...a); const cone = (r, y, x, z, c) => { const o = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), matCache(c)); o.position.set(x, y, z); o.castShadow = true; return o; };
    [-4.2, W + 2.2].forEach((x, i) => { P.push(b(0.16, 1.5, 0.16, '#6d5238', x, 0.75, D + 2.2), cone(0.72, 1.95, x, D + 2.2, '#5c9a50'), cone(0.5, 2.4, x + 0.3, D + 2.05, '#6cab5c'), cone(0.48, 2.15, x - 0.4, D + 2.35, '#4f8a46'), b(0.8, 0.06, 0.8, '#7a5f45', x, 0.01, D + 2.2)); });
    [-1.6, W + 5].forEach(x => { P.push(b(0.09, 3.6, 0.09, '#59646a', x, 1.8, D + 2.45), b(0.08, 0.08, 1.1, '#59646a', x, 3.6, D + 2.95), b(0.2, 0.08, 0.42, 'lit', x, 3.55, D + 3.4)); const gl = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), this.glow); gl.rotation.x = -Math.PI / 2; gl.position.set(x, 0.012, D + 3); gl.renderOrder = 2; this.g.add(gl); });
    ['#d8493c', '#f2f2ee', '#3f7fc0'].forEach((c, i) => P.push(...scooter(b, -2.5 - i * 0.62, D + 1.0, c))); // 騎樓前停一排機車
    P.push(b(0.1, 2.7, 0.1, '#59646a', W + 0.75, 1.35, D + 0.75)); this._add(P);
    // 落地招牌燈箱：晚上最亮的東西
    this.pole = new THREE.MeshStandardMaterial({ color: sign, emissive: sign, emissiveIntensity: 0.25 }); const tex = canvasTex(64, 128, (g) => { g.fillStyle = sign; g.fillRect(0, 0, 64, 128); g.fillStyle = '#fff'; g.font = '800 34px GoRound,sans-serif'; g.textAlign = 'center'; g.fillText('24', 32, 58); g.fillText('H', 32, 94); g.fillRect(0, 108, 64, 7); }); this.pole.color.set('#fff'); this.pole.emissive.set('#fff'); this.pole.map = this.pole.emissiveMap = tex;
    const s = new THREE.Mesh(BOX, this.pole); s.scale.set(0.62, 1.2, 0.2); s.position.set(W + 0.75, 2.5, D + 0.75); s.castShadow = true; this.g.add(s);
  }
  _traffic(seed) {
    const { W, D } = this; const b = (...a) => this._b(...a); this.movers = [];
    const car = (c, van) => { const P = [b(1.9, 0.42, 0.85, c, 0, 0.36, 0), b(van ? 1.5 : 1.05, van ? 0.55 : 0.36, 0.78, van ? c : '#3a4650', van ? 0.12 : -0.05, van ? 0.8 : 0.72, 0), b(van ? 0.3 : 1.0, 0.04, 0.74, van ? '#3a4650' : c, van ? -0.72 : -0.05, van ? 0.62 : 0.91, 0)]; [[-0.6, 0.4], [0.6, 0.4], [-0.6, -0.4], [0.6, -0.4]].forEach(([x, z]) => P.push(b(0.32, 0.32, 0.1, '#22262a', x, 0.17, z))); P.push(b(0.04, 0.1, 0.6, 'lit', 0.96, 0.42, 0)); return P; };
    const moto = (c) => { const P = scooter(b, 0, 0, c, true); P.push(b(0.26, 0.4, 0.26, '#5a6a8a', -0.1, 0.85, 0), b(0.24, 0.24, 0.24, '#f2f2ee', -0.04, 1.16, 0)); return P; };
    [['#f2c12e', 0, 1], ['#e9ecee', 1, 1], ['#5b8fc0', 0, -1], ['m#d8493c', 0, 1], ['m#3a3f4a', 0, -1]].forEach(([c, van, dir], i) => {
      const o = this._add(c[0] === 'm' ? moto(c.slice(1)) : car(c, van), this.traffic); o.rotation.y = dir > 0 ? 0 : Math.PI; this.movers.push({ o, dir, z: D + (dir > 0 ? 7.9 : 4.6) + (c[0] === 'm' ? -0.9 * dir : 0), v: 5.5 + hash(seed + i) * 3, gap: 44 + hash(seed + i + 9) * 40, at: hash(seed + i + 3) * 60 });
    });
    ['resident', 'office', 'student', 'night'].forEach((kind, i) => {
      const o = makePerson({ kind, female: i % 2 === 0, shirt: ['#c9785a', '#5d6b7a', '#4f8fe8', '#3a3f8f'][i] }); o.traverse(m => { if (m.isMesh && m.material === PAINT) m.material = this.out; });
      if (this.wet) { const u = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.22, 8), this.out); const n = u.geometry.attributes.position.count; const c = new THREE.Color(['#e8564a', '#f2c12e', '#4a90d0', '#5bab6a'][i]); u.geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3)); u.position.set(0.1, 1.35, 0); o.add(u); }
      const dir = i % 2 ? 1 : -1; o.rotation.y = dir * Math.PI / 2; this.traffic.add(o); this.movers.push({ o, dir, person: true, z: D + (i < 2 ? 1.95 : 11 + i * 0.2), v: 0.75 + hash(seed + i + 20) * 0.35, gap: 30, at: hash(seed + i + 30) * 30 });
    });
    this.tick(0);
  }
  _rain(n) {
    const P = new Float32Array(n * 6), { W, D } = this; this.drops = [];
    for (let i = 0; i < n; i++) { const x = -7 + hash(i) * (W + 14); let z = -2 + hash(i + 500) * (D + 11); if (x > -0.4 && x < W + 0.4 && z < D + 0.5) z = D + 0.5 + hash(i + 700) * 8; this.drops.push([x, hash(i + 900) * 7, z]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#cfe2f2', transparent: true, opacity: 0.45 })); this.rain.frustumCulled = false; this.g.add(this.rain); this.tick(0);
  }
  // 路上的人車與雨：sec＝現實秒數（不跟遊戲倍速，十倍速時才不會亂飛）
  tick(sec) {
    if (this.traffic.visible) this.movers.forEach(m => { const u = ((m.at + sec * m.v) % m.gap) / m.gap; const x = -this.W / 2 + (m.dir > 0 ? u : 1 - u) * m.gap - (m.gap - this.W * 2) / 2; m.o.position.set(x, m.person ? 0 : -0.06, m.z); if (m.person) stride(m.o, sec * 7 + m.at); });
    if (this.rain) { const a = this.rain.geometry.attributes.position; this.drops.forEach(([x, y, z], i) => { const h = 7 - ((y + sec * 11) % 7); a.setXYZ(i * 2, x, h, z); a.setXYZ(i * 2 + 1, x - 0.04, h + 0.28, z); }); a.needsUpdate = true; }
  }
  // 依鏡頭位置藏掉會擋住店的那一排房子。回傳有沒有變
  cull(cam) { let ch = false; this.sides.forEach(([o, f]) => { const v = f(cam); if (o.visible !== v) { o.visible = v; ch = true; } }); return ch; }
  // 換成幾點的天色
  setHour(h) {
    this.hour = h; let i = 0; while (i < SKY.length - 2 && SKY[i + 1][0] <= h) i++; const A = SKY[i], B = SKY[i + 1], k = (h - A[0]) / (B[0] - A[0]); const lerp = (n) => A[n] + (B[n] - A[n]) * k; const { world: w } = this, night = this.night = lerp(6);
    w.scene.background ||= new THREE.Color(); mixHex(w.scene.background, A[1], B[1], k); if (this.dull < 1) w.scene.background.multiplyScalar(this.dull).lerp(_a.set('#8b98a4'), (1 - night) * (1 - this.dull)); if (w.scene.fog) w.scene.fog.color.copy(w.scene.background);
    mixHex(w.sun.color, A[2], B[2], k); w.sun.intensity = lerp(3) * (0.4 + 0.6 * this.dull); w.hemi.intensity = lerp(4); mixHex(this.out.color, A[5], B[5], k).multiplyScalar(this.dull);
    this.lit.emissiveIntensity = night * 1.1; this.glow.opacity = night * 0.55; this.pole.emissiveIntensity = 0.25 + night * 0.75;
    // 太陽從東邊走到西邊，晚上改成店裡的燈從正上方照
    const u = Math.max(0, Math.min(1, (h - 6) / 12.5)), s = Math.max(this.W, this.D) + 2, sx = night > 0.5 ? 0.25 : 1.0 - 1.5 * u, sy = night > 0.5 ? 2 : 1.3 + Math.sin(u * Math.PI) * 0.5; w.sun.position.set(this.W / 2 + s * sx, s * sy, this.D / 2 + s * 0.9);
  }
  dispose() { this.out.dispose(); this.lit.dispose(); this.glow.map?.dispose(); this.glow.dispose(); this.pole.map?.dispose(); this.pole.dispose(); }
}
function scooter(b, x, z, c, side = false) { // side＝車頭朝 +x
  const p = (w, h, d, col, u, y, v = 0) => side ? b(w, h, d, col, x + u, y, z + v) : b(d, h, w, col, x + v, y, z + u);
  return [p(0.26, 0.26, 0.08, '#22262a', -0.4, 0.14), p(0.26, 0.26, 0.08, '#22262a', 0.42, 0.14), p(0.5, 0.24, 0.24, c, -0.3, 0.42), p(0.4, 0.07, 0.24, c, 0.08, 0.24), p(0.1, 0.62, 0.24, c, 0.34, 0.5), p(0.46, 0.08, 0.22, '#2c3034', -0.28, 0.58), p(0.06, 0.05, 0.48, '#2c3034', 0.3, 0.86), p(0.03, 0.1, 0.1, 'lit', 0.41, 0.66)];
}
