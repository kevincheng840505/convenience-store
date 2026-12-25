// 人物：身體合併成一塊，手腳分兩組（左腳＋右手、右腳＋左手）跟著走路擺動。每種客群有自己的打扮，遠遠看就認得出來
import * as THREE from 'three';
import { box, cachedModel, matCache, shared, TAU } from './kit3d.js';

const G = {
  torso: shared(new THREE.CapsuleGeometry(0.135, 0.17, 4, 12)), skirt: shared(new THREE.CylinderGeometry(0.12, 0.2, 0.3, 12)), head: shared(new THREE.SphereGeometry(0.19, 18, 14)), cap: shared(new THREE.SphereGeometry(0.205, 18, 10, 0, TAU, 0, Math.PI * 0.52)),
  ball: shared(new THREE.SphereGeometry(1, 10, 8)), disc: shared(new THREE.CylinderGeometry(1, 1, 1, 16)), arm: shared(new THREE.CapsuleGeometry(0.042, 0.17, 3, 8)), leg: shared(new THREE.CapsuleGeometry(0.055, 0.15, 3, 8)),
};
const mesh = (g, c, x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) => { const o = new THREE.Mesh(g, matCache(c)); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(rx, 0, rz); o.castShadow = sx * sy > 0.02 || g !== G.ball; return o; };
const bx = (w, h, d, c, x, y, z) => box(w, h, d, matCache(c), x, y, z);
const HIP = 0.62;

export function makePerson({ shirt = '#44aa88', skin = '#f6d3b0', hair = '#2b1d14', female = false, kind = '', staff = false, accent = '#f0731f' } = {}) {
  const key = ['p', shirt, skin, hair, female, kind, staff && accent].join();
  const g = cachedModel(key, () => body({ shirt, skin, hair, female, kind, staff, accent })); const pants = PANTS[kind] || '#3b4350';
  const l1 = cachedModel(key + 'a', () => limbs(-1, { shirt, skin, pants, kind, female })), l2 = cachedModel(key + 'b', () => limbs(1, { shirt, skin, pants, kind, female }));
  l1.position.y = l2.position.y = HIP; g.add(l1, l2); g.userData = { l1, l2 }; return g;
}
const PANTS = { student: '#2f4a78', office: '#2e3440', worker: '#4a5a6a', rich: '#6a4a78', night: '#23242e', driver: '#6b5a44', resident: '#7a6a58' };
// 走路：k＝走路的相位（弧度），0＝站著
export function stride(m, k) { const a = k ? Math.sin(k) * 0.5 : 0; m.userData.l1.rotation.x = a; m.userData.l2.rotation.x = -a; }

function limbs(side, { shirt, skin, pants, kind, female }) {
  const g = new THREE.Group(); const y = -HIP;
  const bare = female && (kind === 'rich' || kind === 'student'); g.add(mesh(G.leg, bare ? skin : pants, side * 0.07, y + 0.17, 0), bx(0.1, 0.06, 0.16, kind === 'worker' ? '#c79a4a' : '#24282c', side * 0.07, y + 0.03, 0.02));
  const x = -side * 0.185; g.add(mesh(G.arm, shirt, x, y + 0.56, 0, 1, 1, 1, 0, side * -0.18), mesh(G.ball, skin, x - side * 0.022, y + 0.42, 0, 0.045));
  if (side < 0 && kind === 'office') g.add(bx(0.06, 0.15, 0.22, '#5a3f2a', x + 0.03, y + 0.33, 0)); // 公事包
  if (side < 0 && kind === 'rich') g.add(bx(0.06, 0.12, 0.15, '#d8b04a', x + 0.03, y + 0.35, 0), bx(0.015, 0.08, 0.1, '#8a6a20', x + 0.03, y + 0.43, 0));
  return g;
}
function body({ shirt, skin, hair, female, kind, staff, accent }) {
  const g = new THREE.Group();
  g.add(mesh(G.torso, shirt, 0, 0.51, 0, 1.05, 1, 0.9), mesh(G.head, skin, 0, 0.9, 0, 1, 0.96, 0.96));
  // 五官
  const ink = '#1d1410'; g.add(mesh(G.ball, ink, -0.068, 0.9, 0.172, 0.022, 0.032, 0.014), mesh(G.ball, ink, 0.068, 0.9, 0.172, 0.022, 0.032, 0.014), mesh(G.ball, '#f0a0a0', -0.115, 0.85, 0.14, 0.028, 0.018, 0.016), mesh(G.ball, '#f0a0a0', 0.115, 0.85, 0.14, 0.028, 0.018, 0.016), bx(0.045, 0.012, 0.012, '#a8483e', 0, 0.835, 0.176));
  // 頭髮：後腦杓一塊＋瀏海；長髮多一塊
  g.add(mesh(G.cap, hair, 0, 0.92, -0.012, 1, 1, 1, -0.32)); [-0.1, 0, 0.1].forEach((x, i) => g.add(mesh(G.ball, hair, x, 1.02 - (i % 2 ? 0 : 0.02), 0.125, 0.065, 0.04, 0.05)));
  if (female) g.add(mesh(G.ball, hair, 0, 0.83, -0.11, 0.17, 0.2, 0.09), mesh(G.ball, hair, -0.16, 0.86, 0.02, 0.05, 0.13, 0.06), mesh(G.ball, hair, 0.16, 0.86, 0.02, 0.05, 0.13, 0.06));
  if (female && (kind === 'rich' || kind === 'student')) g.add(mesh(G.skirt, PANTS[kind], 0, 0.36, 0));
  if (staff) { // 制服：副色帽子、圍裙、名牌
    g.add(mesh(G.cap, shirt, 0, 0.955, -0.005, 1.03, 0.85, 1.03, -0.12), bx(0.26, 0.02, 0.13, shirt, 0, 0.995, 0.21), mesh(G.disc, accent, 0, 0.975, -0.005, 0.214, 0.03, 0.214), bx(0.23, 0.26, 0.03, '#ffffff', 0, 0.47, 0.115), bx(0.23, 0.035, 0.032, accent, 0, 0.585, 0.116), bx(0.07, 0.035, 0.034, '#ffd91f', 0.05, 0.54, 0.117));
    return g;
  }
  if (kind === 'student') g.add(bx(0.24, 0.27, 0.12, '#e0533d', 0, 0.55, -0.17), bx(0.18, 0.11, 0.03, '#b83e2c', 0, 0.49, -0.24), bx(0.2, 0.035, 0.17, '#ffffff', 0, 0.7, 0.05));
  else if (kind === 'office') g.add(bx(0.1, 0.2, 0.03, '#ffffff', 0, 0.58, 0.112), bx(0.035, 0.17, 0.032, '#c03a3a', 0, 0.57, 0.116));
  else if (kind === 'worker') g.add(mesh(G.cap, '#ffd22e', 0, 0.965, 0, 1.12, 0.95, 1.12), mesh(G.disc, '#ffd22e', 0, 0.975, 0.03, 0.235, 0.018, 0.25), bx(0.3, 0.035, 0.26, '#f4f7d0', 0, 0.55, 0), bx(0.3, 0.035, 0.26, '#f4f7d0', 0, 0.46, 0));
  else if (kind === 'rich') g.add(...(female ? [mesh(G.disc, '#f4ead4', 0, 1.02, 0, 0.3, 0.016, 0.3), mesh(G.cap, '#f4ead4', 0, 1.0, 0, 0.9, 0.8, 0.9), mesh(G.disc, '#6a4a78', 0, 1.035, 0, 0.187, 0.035, 0.187)] : [bx(0.13, 0.035, 0.02, '#26303a', -0.068, 0.9, 0.185), bx(0.13, 0.035, 0.02, '#26303a', 0.068, 0.9, 0.185), bx(0.09, 0.14, 0.03, '#f4ead4', 0, 0.62, 0.112)]));
  else if (kind === 'night') g.add(mesh(G.ball, shirt, 0, 0.75, -0.09, 0.17, 0.09, 0.12), mesh(G.disc, '#e8eaf0', -0.195, 0.9, 0, 0.06, 0.05, 0.06, 0, TAU / 4), mesh(G.disc, '#e8eaf0', 0.195, 0.9, 0, 0.06, 0.05, 0.06, 0, TAU / 4), bx(0.4, 0.03, 0.04, '#e8eaf0', 0, 1.1, 0));
  else if (kind === 'driver') g.add(mesh(G.cap, '#3a6ea8', 0, 0.955, -0.005, 1.03, 0.85, 1.03, -0.12), bx(0.24, 0.02, 0.14, '#2c5482', 0, 0.995, 0.21), bx(0.08, 0.3, 0.24, '#c9b080', -0.1, 0.52, 0.01), bx(0.08, 0.3, 0.24, '#c9b080', 0.1, 0.52, 0.01));
  else if (kind === 'resident') g.add(bx(0.2, 0.035, 0.16, '#ffffff', 0, 0.69, 0.05), bx(0.14, 0.09, 0.03, '#ffffff', 0, 0.5, 0.108));
  return g;
}
// 結完帳提在手上的購物袋
export function carryBag(color) { const g = cachedModel('bag' + color, () => { const m = new THREE.Group(); m.add(bx(0.16, 0.17, 0.09, '#ffffff', 0, 0.09, 0), bx(0.162, 0.05, 0.092, color, 0, 0.08, 0), bx(0.02, 0.08, 0.02, '#ffffff', -0.04, 0.21, 0), bx(0.02, 0.08, 0.02, '#ffffff', 0.04, 0.21, 0)); return m; }); g.position.set(0.25, 0.22, 0.03); return g; }
