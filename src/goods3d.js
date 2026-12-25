// 架上的商品：每種外形（瓶子、罐子、飯糰、泡麵碗……）一個 InstancedMesh，商品顏色由每個實例給
import * as THREE from 'three';
import { FIXTURES, PROD } from './data.js';
import { BOX, mergeParts, shared, TAU } from './kit3d.js';

const cyl = (r1, r2, h, n = 8) => new THREE.CylinderGeometry(r1, r2, h, n);
const W = '#ffffff', DARK = '#26302c';
// 每種外形：size＝[寬, 高, 深]（公尺）、geo＝以底部中心為原點的零件。顏色 null＝商品自己的顏色
const SHAPES = {
  bottle: { size: [0.12, 0.31, 0.12], geo: () => [[cyl(0.055, 0.055, 0.2), null, [0, 0.1, 0]], [cyl(0.022, 0.055, 0.06), null, [0, 0.23, 0]], [cyl(0.024, 0.024, 0.04, 6), W, [0, 0.28, 0]], [cyl(0.057, 0.057, 0.075), W, [0, 0.1, 0]]] },
  can: { size: [0.115, 0.19, 0.115], geo: () => [[cyl(0.052, 0.052, 0.16), null, [0, 0.08, 0]], [cyl(0.043, 0.052, 0.015), '#d5dcde', [0, 0.167, 0]], [cyl(0.0535, 0.0535, 0.035), W, [0, 0.1, 0]]] },
  carton: { size: [0.13, 0.3, 0.13], geo: () => [[BOX, null, [0, 0.11, 0], [0.11, 0.22, 0.11]], [cyl(0.001, 0.078, 0.06, 4), '#4a90d0', [0, 0.25, 0], [1, 1, 1], [0, TAU / 8, 0]], [BOX, '#4a90d0', [0, 0.28, 0], [0.11, 0.03, 0.02]], [BOX, '#4a90d0', [0, 0.07, 0], [0.113, 0.06, 0.113]]] },
  bag: { size: [0.19, 0.25, 0.12], geo: () => [[cyl(0.105, 0.115, 0.2, 4), null, [0, 0.115, 0], [1.1, 1, 0.62], [0, TAU / 8, 0]], [BOX, null, [0, 0.225, 0], [0.165, 0.03, 0.02]], [BOX, null, [0, 0.012, 0], [0.175, 0.024, 0.03]], [BOX, W, [0, 0.125, 0.0], [0.13, 0.06, 0.106]]] },
  box: { size: [0.18, 0.2, 0.12], geo: () => [[BOX, null, [0, 0.09, 0], [0.16, 0.18, 0.1]], [BOX, W, [0, 0.105, 0.001], [0.12, 0.06, 0.103]]] },
  small: { size: [0.1, 0.13, 0.09], geo: () => [[BOX, null, [0, 0.055, 0], [0.085, 0.11, 0.07]], [BOX, W, [0, 0.085, 0.001], [0.087, 0.02, 0.071]]] },
  roll: { size: [0.27, 0.27, 0.2], geo: () => [[BOX, null, [0, 0.125, 0], [0.25, 0.25, 0.18]], [BOX, '#6db5e0', [0, 0.12, 0.001], [0.252, 0.09, 0.181]], [cyl(0.045, 0.045, 0.01, 10), W, [0, 0.12, 0.092], [1, 1, 1], [TAU / 4, 0, 0]]] },
  tall: { size: [0.085, 0.3, 0.09], geo: () => [[BOX, W, [0, 0.14, -0.005], [0.07, 0.28, 0.012]], [cyl(0.018, 0.018, 0.23, 6), null, [0, 0.13, 0.012]]] },
  bowl: { size: [0.18, 0.15, 0.18], geo: () => [[cyl(0.08, 0.055, 0.12, 10), null, [0, 0.06, 0]], [cyl(0.084, 0.084, 0.012, 10), W, [0, 0.125, 0]], [cyl(0.076, 0.066, 0.035, 10), W, [0, 0.07, 0], [1.02, 1, 1.02]]] },
  cup: { size: [0.13, 0.15, 0.13], geo: () => [[cyl(0.055, 0.04, 0.11, 10), null, [0, 0.055, 0]], [cyl(0.058, 0.058, 0.012, 10), W, [0, 0.115, 0]]] },
  onigiri: { size: [0.16, 0.16, 0.11], geo: () => [[cyl(0.085, 0.085, 0.07, 3), null, [0, 0.055, 0], [1, 1, 1], [TAU / 4, TAU / 2, 0]], [BOX, DARK, [0, 0.035, 0], [0.075, 0.07, 0.075]]] },
  wedge: { size: [0.16, 0.14, 0.12], geo: () => [[cyl(0.085, 0.085, 0.09, 3), null, [0, 0.05, 0], [1, 1, 1], [TAU / 4, 0, 0]], [cyl(0.075, 0.075, 0.03, 3), '#7cb85a', [0, 0.052, 0], [1.05, 1, 1.05], [TAU / 4, 0, 0]]] },
  tray: { size: [0.25, 0.09, 0.19], geo: () => [[BOX, DARK, [0, 0.025, 0], [0.23, 0.05, 0.17]], [BOX, null, [-0.045, 0.055, 0], [0.12, 0.025, 0.14]], [BOX, '#fbf7ea', [0.065, 0.055, 0.02], [0.08, 0.025, 0.1]], [BOX, '#7cb85a', [0.065, 0.055, -0.055], [0.08, 0.025, 0.035]]] },
  ball: { size: [0.11, 0.1, 0.11], geo: () => [[new THREE.SphereGeometry(0.048, 8, 6), null, [0, 0.045, 0], [1, 0.95, 1]]] },
  dog: { size: [0.1, 0.09, 0.2], geo: () => [[new THREE.CapsuleGeometry(0.035, 0.11, 3, 8), '#e9b878', [0, 0.035, 0], [1.2, 1, 1], [TAU / 4, 0, 0]], [new THREE.CapsuleGeometry(0.02, 0.14, 3, 6), null, [0, 0.062, 0], [1, 1, 1], [TAU / 4, 0, 0]]] },
  pop: { size: [0.1, 0.05, 0.2], geo: () => [[BOX, null, [0, 0.02, -0.02], [0.075, 0.035, 0.14]], [BOX, '#e8cf9a', [0, 0.02, 0.075], [0.02, 0.012, 0.05]]] },
  mag: { size: [0.2, 0.26, 0.05], geo: () => [[BOX, null, [0, 0.125, 0], [0.18, 0.25, 0.018]], [BOX, W, [0, 0.215, 0.002], [0.15, 0.035, 0.018]], [BOX, W, [-0.03, 0.05, 0.002], [0.08, 0.02, 0.018]]] },
  gift: { size: [0.2, 0.21, 0.17], geo: () => [[BOX, null, [0, 0.085, 0], [0.17, 0.17, 0.14]], [BOX, '#ffd84a', [0, 0.086, 0], [0.03, 0.174, 0.144]], [BOX, '#ffd84a', [0, 0.086, 0], [0.174, 0.03, 0.144]], [new THREE.SphereGeometry(0.03, 6, 5), '#ffd84a', [-0.025, 0.185, 0]], [new THREE.SphereGeometry(0.03, 6, 5), '#ffd84a', [0.025, 0.185, 0]]] },
};
const SHAPE_OF = {
  water: 'bottle', tea: 'bottle', soda: 'bottle', sparkling: 'bottle', milk: 'carton', energy: 'can', cancoffee: 'can', beer: 'can', chips: 'bag', choco: 'small', cookie: 'box', noodle: 'bowl', gum: 'small', tissue: 'roll', battery: 'small', toothbrush: 'tall', umbrella: 'tall',
  rice: 'onigiri', sandwich: 'wedge', bento: 'tray', dessert: 'cup', popsicle: 'pop', icecream: 'cup', egg: 'ball', hotdog: 'dog', oden: 'bowl', paper: 'mag', magazine: 'mag', comic: 'mag', coffee: 'cup',
  tangyuan: 'tray', gingertea: 'cup', xmascake: 'gift', cocoa: 'cup', luckybag: 'gift', giftmini: 'gift', latesnack: 'tray',
};
export const shapeOf = (pid) => SHAPE_OF[pid] || 'box';
const geos = new Map();
const geoOf = (k) => { if (!geos.has(k)) geos.set(k, mergeParts(SHAPES[k].geo())); return geos.get(k); };

// 固定色的部分（標籤、瓶蓋）不跟商品顏色相乘
const MAT = shared(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.02 }));
MAT.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float tag;').replace('#include <color_vertex>', 'vColor = vec3( 1.0 );\n#ifdef USE_INSTANCING_COLOR\nvColor = mix( color * instanceColor.xyz, color, tag );\n#endif');
};
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0), _m = new THREE.Matrix4(), _c = new THREE.Color();
export const PER_SLOT = 10; // 一格最多畫幾個

// 一格要怎麼排：依外形的大小算幾欄幾列，太高的等比縮小
function arrange(sl, pid) {
  const s = SHAPES[shapeOf(pid)].size, k = Math.min(1.12, sl.h / s[1], sl.w / s[0]); const w = s[0] * k + 0.012, d = s[2] * k + 0.015, depth = sl.dep || 0.5;
  const cols = Math.min(5, Math.max(1, Math.floor(sl.w / w + 0.01))), rows = sl.mag ? 1 : Math.min(3, Math.max(1, Math.floor(depth / d))); return { k, cols, rows: Math.min(rows, Math.floor(PER_SLOT / cols) || 1), gx: sl.w / cols, d };
}

export class Goods {
  // groups：[{ g, f }]，g.userData.slots 是每格的位置
  constructor(root, list) {
    this.root = root; this.byId = new Map(list.map(o => [o.f.id, o])); this.meshes = new Map(); const need = {};
    list.forEach(({ f }) => f.slots.forEach(pid => { if (pid) { const k = shapeOf(pid); need[k] = (need[k] || 0) + PER_SLOT; } }));
    for (const k in need) {
      const m = new THREE.InstancedMesh(geoOf(k), MAT, need[k]); m.receiveShadow = false; m.frustumCulled = false; m.userData.next = 0;
      for (let i = 0; i < need[k]; i++) { m.setMatrixAt(i, HIDE); m.setColorAt(i, _c); } this.meshes.set(k, m); root.add(m);
    }
    list.forEach(o => { o.levels = []; o.at = o.f.slots.map(pid => { if (!pid) return -1; const m = this.meshes.get(shapeOf(pid)); const at = m.userData.next; m.userData.next += PER_SLOT; return at; }); this.fill(o.f); });
  }
  // 照庫存重畫這一座；等級沒變就不動。回傳有沒有動到畫面
  fill(f) {
    const o = this.byId.get(f.id); if (!o) return false; const F = FIXTURES[f.type]; let changed = false;
    o.g.userData.slots.forEach((sl, i) => {
      const pid = o.f.slots[i]; if (!pid || !F.cap) return; const A = arrange(sl, pid), n = Math.ceil(Math.min(1, (f.stock?.[i] || 0) / F.cap) * A.cols * A.rows); if (o.levels[i] === n) return;
      changed = true; o.levels[i] = n; const m = this.meshes.get(shapeOf(pid)), at = o.at[i]; _c.set(PROD[pid].color);
      for (let k = 0; k < PER_SLOT; k++) {
        if (k >= n) { m.setMatrixAt(at + k, HIDE); continue; }
        const c = k % A.cols, r = Math.floor(k / A.cols);
        _m.makeRotationX(sl.mag ? -0.18 : 0).scale(new THREE.Vector3(A.k, A.k, A.k)).setPosition(sl.x - sl.w / 2 + A.gx * (c + 0.5), sl.y, sl.front - A.d / 2 - r * A.d); m.setMatrixAt(at + k, _m.premultiply(o.g.matrix)); m.setColorAt(at + k, _c);
      }
      m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
    return changed;
  }
  dispose() { this.meshes.forEach(m => { this.root.remove(m); m.dispose(); }); }
}
