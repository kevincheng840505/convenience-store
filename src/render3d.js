// 3D 畫面：城市地圖與店內（Three.js）
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { FIXTURES, PROD, DISTRICTS, CUSTOMER_TYPES, DECOR } from './data.js';
import { CITIES, HOME_CITY, GRID_W, GRID_H, WATER, OTHER, landmarksOf, areaCenters, lotIdOf, lotGeo, nearestCell } from './cities.js';
import { DIRS, fixtureSize, accessCells } from './grid.js';
import { CityMap } from './citymap3d.js';

const TAU = Math.PI * 2;
// 標了 shared 的材質／幾何／貼圖是整場共用的，清場時不能 dispose
const shared = (o) => { o.userData.shared = true; return o; };
// 共用材質：同樣顏色與參數只建一份
const MATS = new Map();
const matCache = (color, extra) => {
  const k = extra ? color + JSON.stringify(extra) : color;
  if (!MATS.has(k)) MATS.set(k, shared(new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.02, ...extra })));
  return MATS.get(k);
};
const SELECT_MAT = shared(new THREE.MeshBasicMaterial({ color: '#ff8a1a', side: THREE.DoubleSide }));
// 釋放一棵物件樹佔用的 GPU 資源（Sprite 的幾何是 three 內部共用的，不動）
function disposeTree(root) {
  root.traverse(o => {
    if (o.geometry && !o.isSprite && !o.geometry.userData.shared) o.geometry.dispose();
    for (const m of [].concat(o.material || [])) {
      if (m.userData.shared) continue;
      Object.values(m).forEach(v => { if (v && v.isTexture && !v.userData.shared) v.dispose(); });
      m.dispose();
    }
  });
}
function clearLayer(g) { disposeTree(g); g.clear(); }
let lowQuality = false;

const BOX = shared(new THREE.BoxGeometry(1, 1, 1));
const BULB = shared(new THREE.SphereGeometry(0.05, 6, 6));
// 只有夠大的東西才投影子，層板、窗戶、小裝飾不進陰影貼圖
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(BOX, m); o.scale.set(w, h, d); o.position.set(x, y, z); o.castShadow = h >= 0.3 && Math.max(w, d) >= 0.3; o.receiveShadow = true; return o; };

// ---------- 合併零件：一個模型裡同材質的方塊併成一個 Mesh，畫一次就好 ----------
// 手機的瓶頸是「一個畫面要下幾次繪製指令」。單色的零件把顏色寫進頂點，全部共用 PAINT 一個材質；
// 透明、發光、有貼圖的照材質各併一組。Sprite、多材質的 Mesh、標了 keep 的（會動的腳）原樣留著
const PAINT = shared(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.02 }));
const isPlain = (m) => m.isMeshStandardMaterial && m.userData.shared && !m.transparent && !m.wireframe && m.roughness === 0.75 && m.metalness === 0.02 && m.emissive.getHex() === 0;
function bake(root) {
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(); const groups = new Map(); const gone = [];
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.material.map || o.userData.keep || !o.visible) return;
    const m = isPlain(o.material) ? PAINT : o.material; if (!groups.has(m)) groups.set(m, []); groups.get(m).push(o); gone.push(o);
  });
  if (gone.length < 2) return root;
  const N = new THREE.Matrix3(), M = new THREE.Matrix4(), v = new THREE.Vector3();
  const made = [...groups].map(([mat, list]) => {
    const nv = list.reduce((a, o) => a + o.geometry.attributes.position.count, 0), ni = list.reduce((a, o) => a + (o.geometry.index?.count ?? o.geometry.attributes.position.count), 0);
    const P = new Float32Array(nv * 3), Q = new Float32Array(nv * 3), C = mat === PAINT ? new Float32Array(nv * 3) : null, I = new (nv > 65535 ? Uint32Array : Uint16Array)(ni);
    let a = 0, b = 0;
    for (const o of list) {
      const g = o.geometry, gp = g.attributes.position, gn = g.attributes.normal, c = o.material.color; M.multiplyMatrices(inv, o.matrixWorld); N.getNormalMatrix(M);
      for (let i = 0; i < gp.count; i++) {
        v.fromBufferAttribute(gp, i).applyMatrix4(M).toArray(P, (a + i) * 3); v.fromBufferAttribute(gn, i).applyMatrix3(N).normalize().toArray(Q, (a + i) * 3);
        if (C) c.toArray(C, (a + i) * 3);
      }
      const n = g.index ? g.index.count : gp.count; for (let i = 0; i < n; i++) I[b + i] = a + (g.index ? g.index.getX(i) : i);
      a += gp.count; b += n;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); if (C) g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
    const o = new THREE.Mesh(g, mat); o.castShadow = !mat.transparent && list.some(x => x.castShadow); o.receiveShadow = list.some(x => x.receiveShadow); return o;
  });
  gone.forEach(o => { o.removeFromParent(); if (!o.geometry.userData.shared) o.geometry.dispose(); });
  root.add(...made); return root;
}
// 同一種模型只合併一次，之後拿同一份幾何來用（件數有上限，換很多次招牌色也不會一直長）
const MODELS = new Map();
function cachedModel(key, build) {
  let m = MODELS.get(key);
  if (!m) {
    if (MODELS.size > 160) { MODELS.forEach(o => o.traverse(x => x.geometry?.userData.model && x.geometry.dispose())); MODELS.clear(); } // 還在畫面上的下次畫會自動重新上傳
    m = bake(build()); m.traverse(o => { if (o.geometry && !o.isSprite && !o.geometry.userData.shared) { shared(o.geometry); o.geometry.userData.model = true; } }); MODELS.set(key, m);
  }
  return m.clone();
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// 招牌的畫法（街上的店、店裡掛的招牌共用）：底色、白字、下緣白＋副色兩條色帶
function signPaint(g, w, h, name, sc) {
  g.fillStyle = sc.main; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(0, h * 0.74, w, h * 0.1); g.fillStyle = sc.accent; g.fillRect(0, h * 0.84, w, h * 0.16);
  g.font = `800 ${h * 0.56}px GoRound,"PingFang TC","Microsoft JhengHei","Noto Sans TC",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(name, w / 2, h * 0.39, w * 0.92);
}
const emojiCache = new Map();
function emojiSprite(e, scale = 0.55) {
  if (!emojiCache.has(e)) emojiCache.set(e, shared(new THREE.SpriteMaterial({ depthTest: false, map: shared(canvasTex(96, 96, (g) => {
    g.fillStyle = '#fff'; g.strokeStyle = '#15231e'; g.lineWidth = 5;
    g.beginPath(); g.roundRect(6, 6, 84, 70, 20); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(38, 74); g.lineTo(48, 90); g.lineTo(58, 74); g.fill();
    g.font = '46px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, 48, 43);
  })) })));
  const s = new THREE.Sprite(emojiCache.get(e));
  s.scale.set(scale, scale, scale); s.renderOrder = 10; return s;
}
function textSprite(text, { bg = 'rgba(255,255,255,.92)', fg = '#15231e', size = 34, scale = 0.9 } = {}) {
  const tmp = document.createElement('canvas').getContext('2d'); tmp.font = `bold ${size}px GoRound,sans-serif`;
  const w = Math.ceil(tmp.measureText(text).width) + 24, h = size + 18;
  const t = canvasTex(w, h, (g) => { g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, h, 12); g.fill(); g.font = `bold ${size}px GoRound,"PingFang TC","Microsoft JhengHei","Noto Sans TC",sans-serif`; g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 2); });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false })); s.scale.set(scale * w / h * 0.32, scale * 0.32, 1); s.renderOrder = 9; return s;
}

// ---------- 店面裝飾（st.decor）：簡單的小模型，k＝縮放 ----------
function decorModel(id, k = 1) {
  if (!DECOR[id]) return null;
  const g = new THREE.Group(); const M = (c, e) => matCache(c, e);
  const cone = (r, h, c, y) => { const o = new THREE.Mesh(new THREE.ConeGeometry(r, h, 10), M(c)); o.position.y = y; o.castShadow = true; return o; };
  const ball = (r, c, x, y, z = 0, e) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), M(c, e)); o.position.set(x, y, z); o.castShadow = true; return o; };
  if (id === 'xmastree') {
    g.add(box(0.12, 0.2, 0.12, M('#6a4a2a'), 0, 0.1, 0)); g.add(cone(0.45, 0.6, '#2f7a3a', 0.45), cone(0.35, 0.5, '#3a8a44', 0.8), cone(0.22, 0.4, '#45a050', 1.08));
    g.add(ball(0.07, '#ffd84a', 0, 1.32, 0, { emissive: '#ffd84a', emissiveIntensity: 0.8 }));
    [['#ff4a4a', 0.2, 0.5, 0.3], ['#4ab8ff', -0.22, 0.7, 0.2], ['#ffd84a', 0.1, 0.95, 0.2]].forEach(([c, x, y, z]) => g.add(ball(0.05, c, x, y, z, { emissive: c, emissiveIntensity: 0.6 })));
  } else if (id === 'snowman') { g.add(ball(0.28, '#fbfbff', 0, 0.28), ball(0.19, '#fbfbff', 0, 0.68)); g.add(box(0.04, 0.04, 0.14, M('#f07a1a'), 0, 0.7, 0.2)); g.add(box(0.26, 0.05, 0.26, M('#c8283a'), 0, 0.85, 0)); }
  else if (id === 'lights') { g.add(box(0.04, 1.2, 0.04, M('#5a3a1a'), -0.4, 0.6, 0), box(0.04, 1.2, 0.04, M('#5a3a1a'), 0.4, 0.6, 0)); const cols = ['#ff4a4a', '#ffd84a', '#4aff7a', '#4ab8ff']; for (let i = 0; i < 7; i++) { const b = new THREE.Mesh(BULB, M(cols[i % 4], { emissive: cols[i % 4], emissiveIntensity: 0.9 })); b.scale.setScalar(1.4); b.position.set(-0.4 + i * 0.8 / 6, 1.15 - Math.sin(i / 6 * Math.PI) * 0.15, 0); g.add(b); } }
  else if (id === 'couplet') { g.add(box(0.18, 0.9, 0.03, M('#d42a2a'), -0.35, 0.85, 0), box(0.18, 0.9, 0.03, M('#d42a2a'), 0.35, 0.85, 0), box(0.6, 0.16, 0.03, M('#d42a2a'), 0, 1.4, 0)); g.add(box(0.1, 0.1, 0.035, M('#f2c12e'), -0.35, 1.0, 0), box(0.1, 0.1, 0.035, M('#f2c12e'), 0.35, 1.0, 0)); }
  else if (id === 'lantern') { g.add(box(0.03, 0.4, 0.03, M('#5a3a1a'), 0, 1.4, 0)); const l = ball(0.2, '#e0302a', 0, 1.05, 0, { emissive: '#ff5a3a', emissiveIntensity: 0.5 }); l.scale.y = 0.85; g.add(l); g.add(box(0.12, 0.06, 0.12, M('#f2c12e'), 0, 0.85, 0), box(0.04, 0.15, 0.04, M('#f2c12e'), 0, 0.75, 0)); }
  else if (id === 'plant') { g.add(box(0.3, 0.28, 0.3, M('#b0603a'), 0, 0.14, 0)); g.add(ball(0.25, '#4f9a4a', 0, 0.5)); }
  else if (id === 'cat') { g.add(box(0.3, 0.32, 0.22, M('#fbf6ec'), 0, 0.16, 0)); g.add(ball(0.15, '#fbf6ec', 0, 0.44)); g.add(box(0.06, 0.18, 0.05, M('#fbf6ec'), 0.17, 0.5, 0.02)); g.add(box(0.3, 0.04, 0.23, M('#d42a2a'), 0, 0.3, 0)); }
  g.scale.setScalar(k); return g;
}

// ---------- 人物 ----------
const GEO = {
  body: shared(new THREE.CapsuleGeometry(0.15, 0.22, 4, 10)), head: shared(new THREE.SphereGeometry(0.19, 16, 12)),
  hair: shared(new THREE.SphereGeometry(0.2, 16, 10, 0, TAU, 0, Math.PI * 0.55)), eye: shared(new THREE.SphereGeometry(0.025, 6, 6)), blush: shared(new THREE.SphereGeometry(0.03, 6, 6)),
};
// 身體整個合併成一塊（同樣打扮的人共用），只有兩隻腳會動、分開放
export function makePerson({ shirt = '#4a8', skin = '#f6d3b0', hair = '#2b1d14', apron = false, female = false } = {}) {
  const g = cachedModel(['person', shirt, skin, hair, apron && accentColor, female].join(), () => personBody({ shirt, skin, hair, apron, female }));
  const legM = matCache('#3a3530');
  const l1 = box(0.1, 0.28, 0.1, legM, -0.07, 0.14, 0); const l2 = box(0.1, 0.28, 0.1, legM, 0.07, 0.14, 0);
  l1.castShadow = l2.castShadow = false; g.add(l1, l2); g.userData = { l1, l2 }; return g;
}
function personBody({ shirt, skin, hair, apron, female }) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(GEO.body, matCache(shirt)); body.position.y = 0.5; body.castShadow = true; g.add(body);
  if (apron) { const a = box(0.22, 0.24, 0.04, matCache(accentColor), 0, 0.46, 0.14); g.add(a); }
  const head = new THREE.Mesh(GEO.head, matCache(skin)); head.position.y = 0.88; head.castShadow = true; g.add(head);
  const hairM = matCache(hair);
  const cap = new THREE.Mesh(GEO.hair, hairM); cap.position.y = 0.9; cap.rotation.x = -0.25; g.add(cap);
  if (female) { const tail = box(0.16, 0.22, 0.08, hairM, 0, 0.8, -0.17); g.add(tail); }
  const eyeM = matCache('#1d1410');
  const e1 = new THREE.Mesh(GEO.eye, eyeM); e1.position.set(-0.07, 0.88, 0.175);
  const e2 = e1.clone(); e2.position.x = 0.07; g.add(e1, e2);
  const blush = matCache('#f3a0a0');
  const b1 = new THREE.Mesh(GEO.blush, blush); b1.position.set(-0.11, 0.83, 0.15); const b2 = b1.clone(); b2.position.x = 0.11; g.add(b1, b2);
  return g;
}

// ---------- 陳列設備模型（本地座標：正面朝 +z，寬 F.w、深 F.d） ----------
// 每種設備一筆定義，傳入 { W, D, H, color }（實際寬、深、高與代表色）：
//   parts：組成的方塊 [寬, 高, 深, 顏色, x, y, z, 材質參數?]
//   slots：每格商品擺放的位置 { x, y, w, h, flat?, mag? }（flat＝平放兩排，mag＝書報直立）
// BRAND 是佔位字，畫的時候換成玩家的招牌色：設備頂端的色條跟招牌同一套
const BRAND = 'brand', BASE = '#eef1f0', BOARD = '#ffffff', RAIL = '#ffd91f';
let brandColor = '#3f8f4a', accentColor = '#f0731f';
// 上下兩層、左右各一格
const twoTier = (W, pad, yHigh, yLow, h) => [[-W / 4, yHigh], [W / 4, yHigh], [-W / 4, yLow], [W / 4, yLow]].map(([x, y]) => ({ x, y, w: W / 2 - pad, h }));
const FIXTURE_MODELS = {
  shelf: {
    parts: ({ W, D, H, color }) => [
      [W, 0.1, D, '#5d6b70', 0, 0.05, 0], [W, H, 0.06, color, 0, H / 2, -D / 2 + 0.03], [W, 0.16, 0.08, BRAND, 0, H + 0.06, -D / 2 + 0.04],
      [0.05, H, D, color, -W / 2, H / 2, 0], [0.05, H, D, color, W / 2, H / 2, 0],
      ...[0.12, 0.75].flatMap(y => [[W, 0.04, D, BOARD, 0, y, 0], [W, 0.07, 0.02, RAIL, 0, y, D / 2 + 0.01]]), // 層板前緣的價格卡
    ],
    slots: ({ W }) => twoTier(W, 0.1, 0.79, 0.16, 0.3),
  },
  fridge: {
    parts: ({ W, D, H }) => [
      // 空心的櫃子，隔著玻璃看得到商品；櫃內的燈用會發光的背板，不用真的光源（每盞光源都會拖慢整個畫面）
      [W, H, 0.06, '#e9f1f5', 0, H / 2, -D / 2], [0.05, H, D, '#e9f1f5', -W / 2 + 0.025, H / 2, 0], [0.05, H, D, '#e9f1f5', W / 2 - 0.025, H / 2, 0], [W, 0.18, D, '#e9f1f5', 0, 0.09, 0], [W, 0.05, D, '#e9f1f5', 0, H - 0.2, 0],
      [W - 0.1, H - 0.38, 0.02, '#eaf7ff', 0, H / 2 - 0.02, -D / 2 + 0.045, { emissive: '#bfe6ff', emissiveIntensity: 0.55 }],
      [W - 0.1, H - 0.38, 0.02, '#bfe8ff', 0, H / 2 - 0.02, D / 2, { transparent: true, opacity: 0.18, roughness: 0.1 }],
      [W + 0.01, 0.19, D + 0.02, BRAND, 0, H - 0.085, 0], ...[0.2, 0.95].map(y => [W - 0.1, 0.03, D - 0.1, '#cfd8dc', 0, y, 0]),
    ],
    slots: ({ W }) => twoTier(W, 0.15, 0.98, 0.23, 0.34),
  },
  chiller: {
    parts: ({ W, D, H, color }) => [
      [W, 0.5, D, '#e8eeea', 0, 0.25, 0], [W, H - 0.5, 0.1, color, 0, 0.5 + (H - 0.5) / 2, -D / 2 + 0.05],
      [W + 0.01, 0.12, D * 0.6 + 0.01, BRAND, 0, H - 0.04, -D * 0.2], [W - 0.1, 0.03, D - 0.2, '#dfe8e2', 0, 0.92, -0.05],
    ],
    slots: ({ W }) => { const third = (W - 0.15) / 3; return [-1, 0, 1].map(i => ({ x: i * third, y: 0.52, w: third - 0.08, h: 0.2, flat: true })); },
  },
  freezer: {
    parts: ({ W, D, H }) => [[W, H, D, '#f2f6fa', 0, H / 2, 0], [W - 0.1, 0.02, D - 0.1, '#cdeeff', 0, H + 0.01, 0, { transparent: true, opacity: 0.35, roughness: 0.05 }]],
    slots: ({ W, H }) => [-W / 4, W / 4].map(x => ({ x, y: H - 0.22, w: W / 2 - 0.12, h: 0.18, flat: true })),
  },
  hot: {
    parts: ({ W, D }) => [[W, 0.9, D, BASE, 0, 0.45, 0], [W + 0.01, 0.14, D + 0.01, BRAND, 0, 0.72, 0], [W - 0.1, 0.28, D - 0.15, '#ffe6c0', 0, 1.05, 0, { transparent: true, opacity: 0.35 }], [W, 0.06, D, '#b8323a', 0, 1.22, 0]],
    slots: () => [-0.2, 0.2].map(x => ({ x, y: 0.92, w: 0.34, h: 0.12, flat: true })),
  },
  rack: {
    parts: ({ W, D, H, color }) => [[W, 0.06, D, '#5d6b70', 0, 0.03, 0], [W, H, 0.05, color, 0, H / 2, -D / 2 + 0.05], ...[0.3, 0.75, 1.2].map(y => [W, 0.03, 0.18, '#c9d1d1', 0, y, -D / 2 + 0.15])],
    slots: ({ W }) => [1.22, 0.77, 0.32].map(y => ({ x: 0, y, w: W - 0.15, h: 0.25, mag: true })),
  },
  coffee: {
    parts: ({ W, D }) => [[W, 0.9, D, BASE, 0, 0.45, 0], [W + 0.01, 0.14, D + 0.01, BRAND, 0, 0.72, 0], [0.5, 0.55, 0.45, '#3a2a24', 0, 1.18, -0.05], [0.18, 0.1, 0.12, '#e0e0e0', 0, 1.0, 0.2], [0.5, 0.08, 0.46, '#c0392b', 0, 1.48, -0.05]],
    slots: () => [{ x: 0.3, y: 0.9, w: 0.2, h: 0.12, flat: true }],
  },
  counter: {
    parts: ({ W, D }) => [
      [W, 1.0, D, BASE, 0, 0.5, 0], [W + 0.02, 0.2, D + 0.02, BRAND, 0, 0.72, 0], [W + 0.02, 0.05, D + 0.02, 'accent', 0, 0.58, 0], [W + 0.04, 0.06, D + 0.04, '#46545a', 0, 1.02, 0], [0.35, 0.25, 0.3, '#333', -W / 4, 1.18, -0.05],
      [0.3, 0.18, 0.03, '#7fe08a', -W / 4, 1.38, -0.1, { emissive: '#3a8a3a', emissiveIntensity: 0.6 }], [0.5, 0.05, 0.35, '#efe6d6', W / 4, 1.07, 0],
    ],
  },
  // ---- 服務設施（沒有商品格） ----
  atm: {
    parts: ({ W, D, H, color }) => [
      [W, H, D, color, 0, H / 2, -0.02], [W - 0.16, 0.3, 0.03, '#9fd6f5', 0, H - 0.55, D / 2 - 0.01, { emissive: '#4a9ad0', emissiveIntensity: 0.5 }],
      [W - 0.2, 0.06, 0.18, '#d8d8d8', 0, H - 0.95, D / 2 + 0.05], [W, 0.16, D + 0.02, '#f2c12e', 0, H - 0.08, 0],
      [0.25, 0.04, 0.03, '#222', 0, H - 1.15, D / 2 + 0.01],
    ],
  },
  parcel: {
    parts: ({ W, D, H, color }) => [
      [W, H, D, color, 0, H / 2, -0.02],
      ...[0, 1, 2, 3].flatMap(r => [-1, 0, 1].map(c => [W / 3 - 0.08, 0.36, 0.02, '#f6dca0', c * W / 3, 0.3 + r * 0.42, D / 2 - 0.01])),
      [0.3, 0.22, 0.03, '#333', W / 3, 1.25, D / 2 + 0.01, { emissive: '#3a8a3a', emissiveIntensity: 0.4 }],
    ],
  },
  seats: {
    parts: ({ W, D, color }) => [
      [W, 0.06, D * 0.45, '#e2c79c', 0, 0.95, -D / 4], [0.06, 0.95, 0.06, '#5d6b70', -W / 2 + 0.1, 0.47, -D / 4], [0.06, 0.95, 0.06, '#5d6b70', W / 2 - 0.1, 0.47, -D / 4],
      ...[-W / 3, 0, W / 3].flatMap(x => [[0.3, 0.05, 0.3, color, x, 0.62, D / 6], [0.05, 0.6, 0.05, '#777', x, 0.3, D / 6]]),
    ],
  },
  copier: {
    parts: ({ W, D, H, color }) => [
      [W, H - 0.25, D, color, 0, (H - 0.25) / 2, 0], [W - 0.05, 0.22, D - 0.1, '#cfcfcf', 0, H - 0.12, -0.03],
      [0.3, 0.15, 0.03, '#2a2a2a', W / 4, H - 0.05, D / 2 - 0.08, { emissive: '#3a6a9a', emissiveIntensity: 0.5 }], [W - 0.2, 0.04, 0.25, '#ffffff', 0, 0.6, D / 2 + 0.05],
    ],
  },
};
// 城市影響力圖層的顏色
const INF_COLORS = { mine: '#4fc05a', rival: '#3a7ad8', both: '#e8a33a' };
function fixtureModel(type) {
  const F = FIXTURES[type], def = FIXTURE_MODELS[type]; const size = { W: F.w - 0.08, D: F.d - 0.12, H: F.h, color: F.color };
  const g = cachedModel(['fix', type, brandColor, accentColor].join(), () => {
    const m = new THREE.Group(); def.parts(size).forEach(([w, h, d, color, x, y, z, extra]) => m.add(box(w, h, d, matCache(color === BRAND ? brandColor : color === 'accent' ? accentColor : color, extra), x, y, z))); return m;
  });
  g.userData.slots = def.slots ? def.slots(size) : [];
  return g;
}

// 全店的商品是一個 InstancedMesh：每格固定佔 GOODS 個位置，畫幾個看「庫存等級」，等級沒變就不動。回傳有沒有動到畫面
const GOODS = 6;
const GOODS_MAT = shared(new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.02 }));
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0), _m = new THREE.Matrix4(), _c = new THREE.Color();
function fillSlots(mesh, g, f) {
  const F = FIXTURES[f.type]; let changed = false; const levels = (g.userData.levels ||= []);
  g.userData.slots.forEach((sl, i) => {
    const pid = f.slots[i]; const fill = pid && F.cap ? Math.min(1, (f.stock?.[i] || 0) / F.cap) : 0;
    const cols = 3, rows = sl.flat ? 2 : 1;
    const n = Math.ceil(fill * cols * rows);
    const level = n ? pid + ':' + n : '';
    if ((levels[i] || '') === level) return;
    changed = true; levels[i] = level; const at = g.userData.goods + i * GOODS, bw = sl.w / cols - 0.02; if (n) _c.set(PROD[pid].color);
    for (let k = 0; k < GOODS; k++) {
      if (k >= n) { mesh.setMatrixAt(at + k, HIDE); continue; }
      const c = k % cols, r = Math.floor(k / cols); const d = sl.mag ? 0.03 : sl.flat ? 0.18 : 0.25, z = sl.mag ? -F.d / 2 + 0.2 : sl.flat ? -0.12 + r * 0.22 : 0.05;
      _m.makeScale(bw, sl.h, d).setPosition(sl.x - sl.w / 2 + bw / 2 + c * (bw + 0.02), sl.y + sl.h / 2, z); mesh.setMatrixAt(at + k, _m.premultiply(g.matrix)); mesh.setColorAt(at + k, _c);
    }
  });
  if (changed) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
  return changed;
}

function fixtureWorldPos(f) {
  const [fw, fd] = fixtureSize(f); return { x: f.x + fw / 2, z: f.z + fd / 2 };
}
const rotY = (rot) => [0, Math.PI / 2, Math.PI, -Math.PI / 2][rot];

// ---------- 主類別 ----------
export class World {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // 只轉鏡頭時影子不會變，場景有動才重畫陰影貼圖
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 300);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true; this.controls.maxPolarAngle = 1.25; this.controls.minPolarAngle = 0.35;
    this.controls.screenSpacePanning = false;
    this.ray = new THREE.Raycaster(); this.mouse = new THREE.Vector2();
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.hemi = new THREE.HemisphereLight('#f7fbff', '#8d949c', 1.3); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff9ee', 2.2); this.sun.castShadow = true; { const n = matchMedia('(pointer: coarse)').matches ? 1024 : 2048; this.sun.shadow.mapSize.set(n, n); } // 手機的影子貼圖小一號
    this.sun.shadow.bias = -0.0005; this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.mode = null; this.handlers = {}; this.tool = null; this.ghost = null;
    this.clockFn = null; this.anim = null;
    const ro = new ResizeObserver(() => this.resize()); ro.observe(canvas.parentElement);
    this.resize();
    this._bindPointer();
    this.controls.addEventListener('change', () => { if (this.mode === 'map') this.map.onCamera(); this.wake(false); });
    this._mapControls(false);
    canvas.addEventListener('webglcontextrestored', () => this.wake());
    this.wake();
  }
  // 要求重畫。平常沒動畫、鏡頭也沒動時整個迴圈是停的，改了畫面就要叫醒它；scene＝場景內容有變（要連陰影一起更新）
  wake(scene = true) {
    this._dirty = true; if (scene) this._sceneDirty = true;
    if (!this._looping) { this._looping = true; requestAnimationFrame((t) => this._frame(t)); }
  }
  // 畫質：low＝不畫陰影、解析度 1 倍
  setQuality(q) {
    this.quality = q; lowQuality = q === 'low';
    this.sun.castShadow = !lowQuality && this.mode !== 'map';
    if (lowQuality && this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    this._ratio = Math.min(2, window.devicePixelRatio || 1); this.renderer.setPixelRatio(lowQuality ? 1 : this._ratio);
    this.resize();
  }
  // 自動降解析度：連續動的畫面平均慢於每秒 30 張，就把解析度降一級（最低 1 倍）；重新切畫質會恢復
  _pace(now) {
    const dt = now - (this._last || 0); this._last = now; if (lowQuality || !(dt > 0 && dt < 250)) { this._slow = null; return; } // 剛醒來或切走分頁不算
    const q = (this._slow ||= { n: 0, ms: 0 }); q.n++; q.ms += dt; if (q.n < 45) return;
    const avg = q.ms / q.n; this._slow = null; if (avg < 34 || this._ratio <= 1) return;
    this._ratio = Math.max(1, this._ratio - 0.35); this.renderer.setPixelRatio(this._ratio); this.resize();
  }
  resize() {
    const p = this.canvas.parentElement; const w = p.clientWidth, h = p.clientHeight;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / Math.max(1, h);
    // 面板蓋住的地方（左、右、上、下）不算可視區：把畫面中心移到沒被擋住的區域
    const I = this.insets || { l: 0, r: 0, t: 0, b: 0 };
    const sx = Math.round((I.r - I.l) / 2), sy = Math.round((I.b - I.t) / 2);
    if (sx || sy) this.camera.setViewOffset(w, h, sx, sy, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    const key = `${w}x${h}`;
    if (this._size && this._size !== key && this.camBase && this.mode !== 'map') this._frame3d();
    if (this.mode === 'map') this.map.onCamera();
    this._size = key; this.wake(); // setSize 會清空畫布
  }
  // 把鏡頭平移到某一點（手機上選地塊時，讓那塊地留在抽屜上方看得到的地方）
  focus(x, z) {
    const d = new THREE.Vector3(x, 0, z).sub(this.controls.target);
    this.controls.target.add(d); this.camera.position.add(d); this.controls.update();
  }
  // 地圖模式：單指（左鍵）平移、雙指縮放加旋轉、右鍵旋轉；其他場景照舊單指旋轉
  _mapControls(on) {
    const c = this.controls; c.mouseButtons = on ? { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE } : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    c.touches = on ? { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE } : { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    c.zoomToCursor = on; c.maxPolarAngle = on ? 1.4 : 1.25; c.minPolarAngle = on ? 0.05 : 0.35;
  }
  setInsets(i) { const o = this.insets; if (o && ['l', 'r', 't', 'b'].every(k => o[k] === i[k])) return; this.insets = i; this.resize(); }
  setPanels(left, right) { this.setInsets({ l: left, r: right, t: 0, b: 0 }); }
  // 依可視區的大小調整鏡頭距離：手機直向時畫面窄，要拉遠才看得到整間店
  _fitScale() {
    const p = this.canvas.parentElement; const w = p.clientWidth, h = Math.max(1, p.clientHeight);
    const I = this.insets || { l: 0, r: 0, t: 0, b: 0 };
    const vw = Math.max(80, w - I.l - I.r), vh = Math.max(80, h - I.t - I.b);
    return Math.min(2.6, Math.max(1, h / vh, (h * 1.05) / vw));
  }
  _frame3d() {
    const { target, offset, minD, maxD } = this.camBase; const k = this._fitScale();
    this.controls.target.copy(target); this.camera.position.copy(target).addScaledVector(offset, k);
    this.controls.minDistance = minD; this.controls.maxDistance = maxD * k; this.controls.update();
  }
  _setCam(target, pos, minD, maxD) {
    this.camBase = { target: target.clone(), offset: pos.clone().sub(target), minD, maxD }; this._frame3d();
  }
  clear() {
    if (this.mode === 'map') this._leaveMap();
    this.scene.remove(this.root); disposeTree(this.root);
    this.root = new THREE.Group(); this.scene.add(this.root); this.ghost = null; this.goods?.dispose(); this.goods = null; this.agents = null; this.anim = null; this.wake();
  }
  // ===== 真實城市地圖 =====
  // ghost：正在看的地塊（還沒開店）；areas：畫出每家店 300 公尺的商圈。地圖物件會留著，進店裡再回來不用重新載入
  showMap(s, { ghost = null, areas = false } = {}) {
    const cid = s.cities?.current || HOME_CITY; const fresh = this.mode !== 'map' || this.map?.cid !== cid;
    if (fresh) {
      const back = this.map?.cid === cid ? this.mapCam : null; this.clear(); this.state = s;
      if (this.map && this.map.cid !== cid) { this.map.dispose(); this.map = null; }
      this.map ||= new CityMap(this, cid); this.mode = 'map'; this.scene.add(this.map.group); this._mapControls(true);
      const sky = this.look?.winter ? '#dbe7f0' : '#cfe8f4'; this.scene.background = new THREE.Color(sky); this.scene.fog = new THREE.Fog(sky, 200, 2000);
      this.sun.castShadow = false; this.sun.position.set(300, 700, 400); this.sun.target.position.set(0, 0, 0); this.sun.intensity = 2.0; this.hemi.intensity = 1.7;
      this.controls.minDistance = 9; this.controls.maxDistance = 2200;
      if (back) { this.controls.target.copy(back.t); this.camera.position.copy(back.p); this.controls.update(); }
      else {
        const st = s.stores.map(o => s.lots.find(l => l.id === o.lotId)).filter(l => (l.city || HOME_CITY) === cid).pop(); const c = CITIES[cid].start || CITIES[cid];
        const g = st ? lotGeo(st) : { lat: c.lat, lng: c.lng }; this._lookAt(...this.map.P.toWorld(g.lat, g.lng), 95);
      }
      this.map.onCamera();
    }
    this.state = s; const sc = this._sign(); const at = (id) => s.lots.find(l => l.id === id); const here = (l) => l && (l.city || HOME_CITY) === cid;
    const sites = [];
    s.stores.forEach(st => { const l = at(st.lotId); if (here(l)) sites.push({ lot: l, kind: 'mine', label: `🏪 ${s.brand}`, color: sc.main, model: this._shopModel(true, st) }); });
    s.rival.stores.forEach(r => { const l = at(r.lotId); if (here(l)) sites.push({ lot: l, kind: 'rival', label: '🐳 大鯨超商', color: '#2f6db5', model: this._shopModel(false) }); });
    // 對手關門、還能收購的舊店面：對手已經不在名單裡，要另外標出來才點得到
    s.buyouts.forEach(b => { const l = at(b.lotId); if (b.until >= s.day && here(l) && !sites.some(q => q.lot.id === l.id)) sites.push({ lot: l, kind: 'buyout', label: '🤝 舊店面可收購', color: '#8a6a2a', model: this._shopModel(false) }); });
    if (ghost && !sites.some(q => q.lot.id === ghost.id)) sites.push({ lot: ghost, kind: 'ghost', label: '📌 蓋在這裡？', color: '#e0611a', model: this._shopModel(true) });
    this.map.setSites(sites, areas); this.wake();
  }
  _leaveMap() {
    this.mapCam = { t: this.controls.target.clone(), p: this.camera.position.clone() }; this.scene.remove(this.map.group); this._mapControls(false);
    this.camera.near = 0.1; this.camera.far = 300; this.camera.updateProjectionMatrix(); this.sun.castShadow = !lowQuality; this.sun.intensity = 2.2; this.hemi.intensity = 1.3; this.fly = null; this.mode = null;
  }
  _lookAt(x, z, D) { this.controls.target.set(x, 0, z); this.camera.position.set(x + D * 0.18, D * 0.72, z + D * 0.68); this.controls.update(); }
  // 飛到 (x, z)；D＝鏡頭距離（不給就維持目前的遠近）
  flyTo(x, z, D = null) {
    const t0 = this.controls.target.clone(), o0 = this.camera.position.clone().sub(t0); const d0 = o0.length(); const d1 = D || d0; const t1 = new THREE.Vector3(x, 0, z); let s = null;
    const ms = Math.min(1100, 350 + t0.distanceTo(t1) * 1.5);
    this.fly = (now) => { s ??= now; const k = Math.min(1, (now - s) / ms), e = k * k * (3 - 2 * k); this.controls.target.lerpVectors(t0, t1, e); this.camera.position.copy(this.controls.target).addScaledVector(o0, (d0 * (d1 / d0) ** e) / d0); if (k >= 1) this.fly = null; this._dirty = true; this.map?.onCamera(); };
    this.wake(false);
  }
  // 街邊的店：亮著的玻璃店面、三色帶招牌（寫店名）、側招、屋頂冷氣
  _shopModel(mine, st = null) {
    const sc = mine ? this._sign() : { main: '#1f5fae', accent: '#8fd0ff' }; const g = new THREE.Group(); const name = mine ? this.state?.brand || '便利商店' : '大鯨超商';
    g.add(box(1.8, 0.5, 0.95, matCache('#f7f9f8'), 0, 0.25, 0), box(1.7, 0.03, 0.85, matCache('#aab4b6'), 0, 0.515, 0));
    const sign = this._fascia(name, sc), roof = matCache('#d9e0df'); const face = new THREE.Mesh(BOX, [sign, sign, roof, roof, sign, sign]); face.scale.set(1.9, 0.24, 1.02); face.position.y = 0.45; g.add(face);
    g.add(box(1.62, 0.29, 0.02, matCache('#fff6d2', { emissive: '#fff0b8', emissiveIntensity: 0.75 }), 0, 0.17, 0.48)); [-0.8, -0.4, 0.05, 0.4, 0.8].forEach(x => g.add(box(0.025, 0.3, 0.03, matCache('#6d7a80'), x, 0.17, 0.49)));
    g.add(box(0.07, 0.42, 0.2, matCache(sc.main, { emissive: sc.main, emissiveIntensity: 0.5 }), 0.96, 0.72, 0.4), box(0.075, 0.07, 0.205, matCache(sc.accent), 0.96, 0.56, 0.4)); // 側招
    [-0.5, -0.15].forEach(x => g.add(box(0.24, 0.13, 0.2, matCache('#dfe5e6'), x, 0.6, -0.15)));
    if (mine && this.look?.winter) this._bulbs(g, 1.8, 0.6, 0.53);
    if (st) this._miniDecor(g, st.decor); return bake(g);
  }
  redrawSigns() { this._fasciaCache?.clear(); this.map?.redrawLabels(); this.wake(); }
  // 招牌材質：同樣的店名和顏色只畫一次
  _fascia(name, sc) {
    const k = `${name}|${sc.main}|${sc.accent}`; const cache = (this._fasciaCache ||= new Map()); if (cache.has(k)) return cache.get(k);
    const tex = shared(canvasTex(512, 64, (g, w, h) => signPaint(g, w, h, name, sc)));
    const m = shared(new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.45 })); cache.set(k, m); return m;
  }
  _setSun(cx, cz, span) {
    this.sun.position.set(cx + span * 0.6, span * 1.4, cz + span * 0.9); this.sun.target.position.set(cx, 0, cz);
    const c = this.sun.shadow.camera; c.left = -span; c.right = span; c.top = span; c.bottom = -span; c.near = 0.5; c.far = span * 4; c.updateProjectionMatrix();
  }

  // ===== 城市 =====
  // 外觀設定（由 main.js 給）：sign＝招牌主色／副色、uniform＝制服色、winter＝現實 12 月的冬季氛圍（只是外觀）
  setLook(look) { this.look = { ...this.look, ...look }; const sc = this._sign(); brandColor = sc.main; accentColor = sc.accent; }
  // 城市影響力圖層：{ lotId: 'mine'|'rival'|'both'|null } 或 null（關掉）；下次 showCity 生效
  setInfluence(cells) { this.influence = cells || null; }
  _sign() { return this.look?.sign || { main: '#3f8f4a', accent: '#f0731f' }; }
  showCity(s, selId) {
    const cid = s.cities?.current || HOME_CITY; const C = CITIES[cid];
    // 只是換選取的地塊時，鏡頭留在原地，不要每點一下就跳回去（換城市就重新取景）
    const keepCam = this.mode === 'city' && this.cityId === cid ? { t: this.controls.target.clone(), p: this.camera.position.clone() } : null;
    this.clear(); this.mode = 'city'; this.state = s; this.cityId = cid;
    const winter = !!this.look?.winter;
    const sky = winter ? '#dbe7f0' : '#cfe8f4';
    this.scene.background = new THREE.Color(sky); this.scene.fog = new THREE.Fog(sky, 40, 90);
    const SP = 3.2; const H = GRID_H, W = GRID_W;
    const cx = (W - 1) * SP / 2, cz = (H - 1) * SP / 2;
    this.root.add(box(W * SP + 6, 0.1, H * SP + 6, matCache('#6a6e72'), cx, -0.05, cz));
    // 斑馬線點綴
    for (let x = 0; x < W - 1; x++) for (let z = 0; z < H; z++) this.root.add(box(0.08, 0.02, 0.9, matCache('#e8e2c8'), x * SP + SP / 2, 0.01, z * SP));
    // 海（~）與別的城市（#，例如新北中間的台北市）
    const waterM = matCache('#4a9ad0', { roughness: 0.25 });
    let other = null;
    C.grid.forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === WATER) { const w = box(SP, 0.06, SP, waterM, x * SP, 0.0, y * SP); w.castShadow = false; this.root.add(w); }
      else if (ch === OTHER) { this.root.add(box(2.9, 0.12, 2.9, matCache('#9a9a9a'), x * SP, 0.06, y * SP)); (other ||= []).push([x, y]); }
    }));
    // 地圖外側的海岸：海那一側（看格子最外圈有沒有 ~）整排鋪海
    const edgeSea = { w: C.grid.some(r => r[0] === WATER), n: [...C.grid[0]].some(c => c === WATER) };
    if (edgeSea.w) { const w = box(3, 0.06, H * SP + 6, waterM, -SP / 2 - 1.5, 0.0, cz); w.castShadow = false; this.root.add(w); }
    if (edgeSea.n) { const w = box(W * SP + 6, 0.06, 3, waterM, cx, 0.0, -SP / 2 - 1.5); w.castShadow = false; this.root.add(w); }
    (C.rivers || []).forEach(r => { if (r.side === 'west') { const w = box(1.2, 0.05, H * SP + 6, waterM, -SP / 2 - 0.9, 0.0, cz); w.castShadow = false; this.root.add(w); } });
    if (other) {
      const ox = other.reduce((a, p) => a + p[0], 0) / other.length, oy = other.reduce((a, p) => a + p[1], 0) / other.length;
      const lab = textSprite('台北市（另一個城市）', { bg: 'rgba(80,80,80,.85)', fg: '#fff', size: 32, scale: 2.6 }); lab.position.set(ox * SP, 1.2, oy * SP); this.root.add(lab);
    }
    // 方位：北在上
    const north = textSprite('▲ 北', { bg: 'rgba(40,60,90,.85)', fg: '#fff', size: 32, scale: 2.4 }); north.position.set(cx, 0.8, -SP * 0.95); this.root.add(north);
    bake(this.root); this.lotMeshes = [];
    const sc = this._sign();
    s.lots.filter(l => (l.city || HOME_CITY) === cid && !l.real).forEach(l => {
      const D = DISTRICTS[l.district]; const x = l.x * SP, z = l.y * SP;
      const g = new THREE.Group(); g.position.set(x, 0, z);
      const tile = box(2.7, 0.14, 2.7, matCache(D.color), 0, 0.07, 0); tile.userData.lotId = l.id; tile.userData.keep = true; g.add(tile); this.lotMeshes.push(tile);
      g.add(box(2.9, 0.06, 2.9, matCache('#d8d2c4'), 0, 0.03, 0));
      this._decorate(g, l.district, l);
      const mine = s.stores.find(st => st.lotId === l.id); const riv = s.rival.stores.find(r => r.lotId === l.id);
      if (mine || riv) {
        const shop = new THREE.Group(); shop.position.set(0, 0.14, 0.75);
        shop.add(box(1.5, 0.75, 0.9, matCache('#f7f9f8'), 0, 0.375, 0));
        shop.add(box(1.55, 0.22, 0.95, matCache(mine ? sc.main : '#2f6db5'), 0, 0.8, 0));
        shop.add(box(1.55, 0.06, 0.96, matCache(mine ? sc.accent : '#9fd0ff'), 0, 0.66, 0));
        shop.add(box(1.2, 0.4, 0.02, matCache('#bfe8ff', { emissive: '#bfe8ff', emissiveIntensity: 0.3 }), 0, 0.3, 0.46));
        if (mine && winter) this._bulbs(shop, 1.5, 0.93, 0.49);
        if (mine) this._miniDecor(shop, mine.decor);
        const lab = textSprite(mine ? `${s.brand}` : '大鯨超商', { bg: mine ? sc.main : '#2f6db5', fg: '#fff', size: 30, scale: 1.1 }); lab.position.set(0, 1.35, 0); shop.add(lab);
        g.add(shop);
      } else {
        const post = box(0.06, 0.7, 0.06, matCache('#8a6a4a'), 0.8, 0.45, 0.9); g.add(post);
        const sign = box(0.55, 0.3, 0.04, matCache('#fff3c0'), 0.8, 0.85, 0.9); g.add(sign);
      }
      const inf = this.influence?.[l.id];
      // 影響力：地塊四邊鋪一圈有顏色的邊框（浮在地塊上面，從斜上方的鏡頭也看得到）
      if (inf) {
        const M = matCache(INF_COLORS[inf], { emissive: INF_COLORS[inf], emissiveIntensity: 0.35 });
        [[0, -1.3, 2.8, 0.2], [0, 1.3, 2.8, 0.2], [-1.3, 0, 0.2, 2.8], [1.3, 0, 0.2, 2.8]].forEach(([x, z, w, d]) => { const b = box(w, 0.05, d, M, x, 0.17, z); b.castShadow = false; g.add(b); });
      }
      if (l.id === selId) { const ring = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.75, 40), SELECT_MAT); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.2; g.add(ring); this.selRing = ring; }
      this.root.add(bake(g));
    });
    // 在真實地圖上選的店：畫在最近那一格前面的路上（同一格有好幾家就往旁邊排）
    const taken = {};
    s.lots.filter(l => l.real && (l.city || HOME_CITY) === cid).forEach(l => {
      const mine = s.stores.find(st => st.lotId === l.id), riv = s.rival.stores.some(r => r.lotId === l.id), old = s.buyouts.some(b => b.lotId === l.id && b.until >= s.day); if (!mine && !riv && !old) return;
      const c = nearestCell(l); const n = taken[`${c.x},${c.y}`] = (taken[`${c.x},${c.y}`] ?? -1) + 1;
      const g = this._shopModel(!!mine, mine); g.scale.setScalar(0.6); g.position.set(c.x * SP - 1 + n % 3, 0.06, c.y * SP + SP / 2 + Math.floor(n / 3) * 0.3);
      g.traverse(o => { if (o.isMesh) { o.userData.lotId = l.id; this.lotMeshes.push(o); } });
      const lab = textSprite(mine ? s.brand : riv ? '大鯨超商' : '舊店面可收購', { bg: mine ? sc.main : riv ? '#2f6db5' : '#8a6a2a', fg: '#fff', size: 30, scale: 1.8 }); lab.position.set(0, 1.4, 0); g.add(lab);
      if (l.id === selId) { const ring = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.75, 32), SELECT_MAT); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring); }
      this.root.add(g);
    });
    // 地標：角落的小模型＋名牌
    landmarksOf(cid).forEach(L => {
      const g = new THREE.Group(); g.position.set(L.x * SP - 1.05, 0.14, L.y * SP - 1.05);
      this._landmark(g, L.kind);
      const lab = textSprite('📍' + L.name, { bg: '#ffd91f', fg: '#15231e', size: 30, scale: 2.0 }); lab.position.set(0.6, 2.6, 0.6); g.add(lab);
      this.root.add(bake(g));
    });
    // 行政區名：浮在該區格子中心的上方
    areaCenters(cid).forEach(a => {
      const lab = textSprite(a.name + '區', { bg: 'rgba(21,35,30,.82)', fg: '#fff', size: 32, scale: 2.6 }); lab.position.set(a.x * SP, 4.2, a.y * SP + 0.4); this.root.add(lab);
    });
    this._setSun(cx, cz, 18);
    if (keepCam) { this.controls.target.copy(keepCam.t); this.camera.position.copy(keepCam.p); this.controls.update(); }
    else this._setCam(new THREE.Vector3(cx, 0, cz), new THREE.Vector3(cx + 4, 20, cz + 19), 8, 45);
  }
  // 一排彩色小燈泡（冬季氛圍、燈串裝飾）
  _bulbs(g, w, y, z) {
    const cols = ['#ff4a4a', '#ffd84a', '#4aff7a', '#4ab8ff'];
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Mesh(BULB, matCache(cols[i % 4], { emissive: cols[i % 4], emissiveIntensity: 0.9 }));
      b.position.set(-w / 2 + 0.1 + i * (w - 0.2) / 5, y, z); g.add(b);
    }
  }
  // 城市地圖上店門口的小裝飾（只放前兩件，太小看不清楚）
  _miniDecor(g, list = []) {
    list.slice(0, 2).forEach((id, i) => {
      const m = decorModel(id, 0.45); if (!m) return; m.position.set(i ? 0.95 : -0.95, 0, 0.35); g.add(m);
    });
  }
  // 地標小模型（依種類）
  _landmark(g, kind) {
    const M = (c, e) => matCache(c, e);
    if (kind === 'tower') { g.add(box(0.35, 2.0, 0.35, M('#7fa8c8', { metalness: 0.4, roughness: 0.3 }), 0, 1.0, 0)); g.add(box(0.2, 0.5, 0.2, M('#9fc0d8'), 0, 2.25, 0)); }
    else if (kind === 'station') { g.add(box(0.7, 0.45, 0.45, M('#e8d8b8'), 0, 0.22, 0)); g.add(box(0.8, 0.08, 0.55, M('#b8323a'), 0, 0.5, 0)); }
    else if (kind === 'market') { for (let i = 0; i < 3; i++) { const lan = new THREE.Mesh(BULB, M('#ff5a3a', { emissive: '#ff5a3a', emissiveIntensity: 0.8 })); lan.scale.setScalar(2); lan.position.set(-0.3 + i * 0.3, 0.75, 0); g.add(lan); } g.add(box(0.8, 0.05, 0.05, M('#5a3a1a'), 0, 0.85, 0)); g.add(box(0.05, 0.85, 0.05, M('#5a3a1a'), -0.4, 0.42, 0), box(0.05, 0.85, 0.05, M('#5a3a1a'), 0.4, 0.42, 0)); }
    else if (kind === 'temple') { g.add(box(0.7, 0.4, 0.5, M('#c8463a'), 0, 0.2, 0)); const r = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.3, 4), M('#e0a030')); r.rotation.y = Math.PI / 4; r.position.y = 0.55; g.add(r); }
    else if (kind === 'park' || kind === 'spring') { const t = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), M(kind === 'spring' ? '#9fd6f5' : '#3f9a4a')); t.position.y = 0.4; g.add(t); }
    else if (kind === 'airport') { g.add(box(0.9, 0.04, 0.2, M('#444'), 0, 0.03, 0)); g.add(box(0.12, 0.6, 0.12, M('#e8e8e8'), 0.3, 0.3, -0.2)); g.add(box(0.25, 0.15, 0.25, M('#9fd6f5'), 0.3, 0.67, -0.2)); }
    else if (kind === 'campus') { g.add(box(0.7, 0.5, 0.4, M('#c06a4a'), 0, 0.25, 0)); g.add(box(0.15, 0.85, 0.15, M('#d8b88a'), 0, 0.42, 0.25)); }
    else if (kind === 'port') { g.add(box(0.12, 1.2, 0.12, M('#e0402a'), 0, 0.6, 0)); g.add(box(0.8, 0.08, 0.08, M('#e0402a'), 0.3, 1.2, 0)); g.add(box(0.4, 0.3, 0.3, M('#2f6db5'), 0.3, 0.15, 0.2)); }
    else if (kind === 'factory') { g.add(box(0.8, 0.4, 0.5, M('#a8a8a0'), 0, 0.2, 0)); g.add(box(0.12, 0.9, 0.12, M('#777'), 0.3, 0.45, -0.15)); }
    else g.add(box(0.15, 0.9, 0.15, M('#f0731f'), 0, 0.45, 0));
  }
  _decorate(g, k, l) {
    const r = (a, b) => a + ((l.x * 7 + l.y * 13) % 10) / 10 * (b - a);
    if (k === 'school') {
      g.add(box(2.2, 0.9, 0.8, matCache('#f2e2c0'), 0, 0.6, -0.8)); g.add(box(2.25, 0.08, 0.85, matCache('#c0603a'), 0, 1.07, -0.8));
      g.add(box(0.04, 1.4, 0.04, matCache('#aaa'), -1.1, 0.8, -0.2)); g.add(box(0.35, 0.22, 0.02, matCache('#e8463a'), -0.92, 1.4, -0.2));
      for (let i = 0; i < 5; i++) g.add(box(0.28, 0.25, 0.02, matCache('#9fd6f5'), -0.85 + i * 0.42, 0.65, -0.39));
    } else if (k === 'site') {
      g.add(box(1.6, 0.06, 1.0, matCache('#a8864a'), -0.2, 0.15, -0.6));
      g.add(box(0.12, 2.6, 0.12, matCache('#f2c12e'), 0.9, 1.4, -0.9)); g.add(box(2.2, 0.1, 0.1, matCache('#f2c12e'), 0.2, 2.65, -0.9));
      g.add(box(0.03, 0.9, 0.03, matCache('#555'), -0.6, 2.2, -0.9)); g.add(box(0.3, 0.2, 0.3, matCache('#777'), -0.6, 1.7, -0.9));
      g.add(box(1.0, r(0.6, 1.2), 0.8, matCache('#c8c0b0', { wireframe: true }), -0.5, 0.6, -0.6));
      g.add(box(0.5, 0.3, 0.4, matCache('#e8a33a'), 0.2, 0.3, 0.1));
    } else if (k === 'office') {
      const h1 = r(2.4, 4.2), h2 = r(1.8, 3.2);
      g.add(box(1.0, h1, 0.9, matCache('#8aa0c0', { metalness: 0.3, roughness: 0.3 }), -0.6, h1 / 2, -0.7));
      g.add(box(0.9, h2, 0.8, matCache('#a8b8cf', { metalness: 0.3, roughness: 0.3 }), 0.6, h2 / 2, -0.75));
    } else if (k === 'luxury') {
      g.add(box(1.4, 0.7, 0.9, matCache('#fbf4ea'), -0.3, 0.5, -0.7));
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.0, 0.5, 4), matCache('#8a4a3a')); roof.position.set(-0.3, 1.1, -0.7); roof.rotation.y = Math.PI / 4; roof.castShadow = true; g.add(roof);
      [[0.9, -0.9], [1.0, -0.2]].forEach(([x, z]) => { g.add(box(0.08, 0.4, 0.08, matCache('#6a4a2a'), x, 0.35, z)); const t = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), matCache('#4f9a4a')); t.position.set(x, 0.75, z); t.castShadow = true; g.add(t); });
    } else if (k === 'housing') {
      const h = r(1.2, 2.2);
      g.add(box(2.0, h, 0.9, matCache('#e8d8c0'), 0, h / 2, -0.75));
      for (let i = 0; i < 4; i++) for (let j = 0; j < Math.floor(h / 0.45); j++) g.add(box(0.3, 0.2, 0.02, matCache('#9fd6f5'), -0.7 + i * 0.47, 0.35 + j * 0.45, -0.29));
    } else if (k === 'suburb') {
      g.add(box(2.7, 0.02, 0.5, matCache('#555'), 0, 0.15, -0.9));
      [[-1, -0.3], [1, -0.4], [-0.2, -0.45]].forEach(([x, z]) => { const t = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.8, 8), matCache('#3f7a3a')); t.position.set(x, 0.55, z); t.castShadow = true; g.add(t); });
      g.add(box(0.5, 0.25, 0.25, matCache('#d05a3a'), 0.4, 0.28, -0.9));
    } else if (k === 'station') {
      g.add(box(2.4, 1.0, 0.8, matCache('#d8c8b0'), 0, 0.6, -0.8)); g.add(box(2.5, 0.12, 0.9, matCache('#5a6a7a'), 0, 1.15, -0.8));
      for (let i = 0; i < 4; i++) { const lan = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), matCache('#ff5a3a', { emissive: '#ff5a3a', emissiveIntensity: 0.8 })); lan.position.set(-0.9 + i * 0.6, 1.35, -0.35); g.add(lan); }
    }
  }

  // ===== 店內 =====
  showStore(s, st) {
    this.clear(); this.mode = 'store'; this.state = s; this.store = st;
    this.scene.background = new THREE.Color('#16243f'); this.scene.fog = null;
    const W = st.w, D = st.d;
    // 地板
    const floorTex = canvasTex(W * 32, D * 32, (g) => { for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) { g.fillStyle = (x + z) % 2 ? '#e3eaea' : '#f8fbfa'; g.fillRect(x * 32, z * 32, 32, 32); } g.strokeStyle = 'rgba(0,0,0,.05)'; for (let x = 0; x <= W; x++) { g.beginPath(); g.moveTo(x * 32, 0); g.lineTo(x * 32, D * 32); g.stroke(); } });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.6 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(W / 2, 0, D / 2); floor.receiveShadow = true; this.root.add(floor); this.floor = floor;
    // 外面人行道
    this.root.add(box(W + 6, 0.05, 4, matCache('#7f8ca0'), W / 2, -0.03, D + 2));
    this.root.add(box(W + 6, 0.05, 3, matCache('#3a4760'), W / 2, -0.05, D + 5.5));
    // 牆
    const sc = this._sign(); const wallM = matCache('#f6f9f8'); const trim = matCache(sc.main);
    this.root.add(box(W + 0.3, 2.8, 0.15, wallM, W / 2, 1.4, -0.075));
    this.root.add(box(0.15, 2.8, D, wallM, -0.075, 1.4, D / 2), box(0.15, 2.8, D, wallM, W + 0.075, 1.4, D / 2));
    this.root.add(box(W + 0.3, 0.12, 0.17, trim, W / 2, 0.06, -0.06));
    this.root.add(box(0.17, 0.12, D, trim, -0.06, 0.06, D / 2), box(0.17, 0.12, D, trim, W + 0.06, 0.06, D / 2));
    // 前面：矮牆 + 玻璃，留門
    const glass = matCache('#cdeeff', { transparent: true, opacity: 0.18, roughness: 0.05 });
    for (let x = 0; x < W; x++) {
      if (x === st.door || x === st.door + 1) continue;
      this.root.add(box(1, 0.4, 0.12, matCache('#dfe6e5'), x + 0.5, 0.2, D + 0.06));
      const gl = box(1, 1.6, 0.04, glass, x + 0.5, 1.2, D + 0.06); gl.castShadow = false; this.root.add(gl);
    }
    this.root.add(box(0.1, 2.2, 0.16, matCache('#888'), st.door, 1.1, D + 0.06), box(0.1, 2.2, 0.16, matCache('#888'), st.door + 2, 1.1, D + 0.06));
    // 招牌（掛在前面上方）
    const signTex = canvasTex(1024, 128, (g, w, h) => signPaint(g, w, h, s.brand + '　24H', sc));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(W - 0.4, 7), Math.min(W - 0.4, 7) / 8), new THREE.MeshStandardMaterial({ map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 0.35 }));
    sign.position.set(W / 2, 2.4, 0.02); this.root.add(sign);
    // 門外的裝飾（獨立於貨架，不佔格子）：依序擺在門的兩側人行道上
    const spots = [[st.door - 0.7, D + 0.7], [st.door + 2.7, D + 0.7], [st.door - 1.7, D + 0.8], [st.door + 3.7, D + 0.8]];
    (st.decor || []).forEach((id, i) => { const m = decorModel(id, 1); if (!m || !spots[i]) return; m.position.set(Math.max(0.4, Math.min(W - 0.4, spots[i][0])), 0, spots[i][1]); this.root.add(m); });
    // 現實 12 月：店門上方掛一排燈（只是外觀）
    if (this.look?.winter) { const lg = new THREE.Group(); lg.position.set(W / 2, 0, D + 0.12); this._bulbs(lg, Math.min(W - 0.4, 6), 2.15, 0); this.root.add(lg); }
    // 門口地墊與入口標示
    const mat2 = box(2, 0.02, 0.8, matCache(sc.main), st.door + 1, 0.01, D - 0.4); mat2.castShadow = false; this.root.add(mat2);
    bake(this.root); // 牆、玻璃、人行道、裝飾：靜態的全部併起來
    // 動線熱度圖層
    this.heat = new THREE.Group(); this.root.add(this.heat);
    // 設備
    this.fixGroups = new Map();
    this.fixLayer = new THREE.Group(); this.root.add(this.fixLayer);
    this.renderFixtures();
    // 店員
    this.staffLayer = new THREE.Group(); this.root.add(this.staffLayer);
    this.agentLayer = new THREE.Group(); this.root.add(this.agentLayer);
    this._setSun(W / 2, D / 2, Math.max(W, D) + 2);
    const m = Math.max(W, D);
    this._setCam(new THREE.Vector3(W / 2, 0, D / 2 + 0.5), new THREE.Vector3(W / 2 + m * 0.4, m * 1.25, D / 2 + 0.5 + m * 1.2), 5, 30);
  }
  renderFixtures(bad = []) {
    const st = this.store; clearLayer(this.fixLayer); this.fixGroups.clear(); this.wake();
    const badSet = new Set(bad); let slots = 0; st.fixtures.forEach(f => { slots += FIXTURES[f.type].slots || 0; });
    if (this.goods) { this.root.remove(this.goods); this.goods.dispose(); }
    const goods = this.goods = new THREE.InstancedMesh(BOX, GOODS_MAT, Math.max(1, slots * GOODS)); goods.receiveShadow = true; goods.frustumCulled = false; goods.count = slots * GOODS; slots = 0;
    for (let i = 0; i < goods.count; i++) { goods.setMatrixAt(i, HIDE); goods.setColorAt(i, _c); } this.root.add(goods);
    st.fixtures.forEach(f => {
      const g = fixtureModel(f.type); const p = fixtureWorldPos(f);
      g.position.set(p.x, 0, p.z); g.rotation.y = rotY(f.rot);
      g.userData.goods = slots * GOODS; slots += FIXTURES[f.type].slots || 0; g.updateMatrix(); fillSlots(goods, g, f);
      g.traverse(o => { o.userData.fid = f.id; });
      if (badSet.has(f.id)) { const warn = textSprite('⚠ 走不到／要貼櫃台', { bg: '#c0392b', fg: '#fff', size: 26, scale: 0.9 }); warn.position.set(0, FIXTURES[f.type].h + 0.5, 0); g.add(warn); }
      if (this.selected === f.id) { const ring = box(FIXTURES[f.type].w + 0.2, 0.03, FIXTURES[f.type].d + 0.2, SELECT_MAT, 0, 0.02, 0); g.add(ring); }
      this.fixLayer.add(g); this.fixGroups.set(f.id, g);
    });
  }
  updateStock(stockMap) {
    this.store.fixtures.forEach(f => {
      const g = this.fixGroups.get(f.id); if (!g) return;
      if (stockMap && !stockMap[f.id]) return; // 快照只記有變的貨架
      const tmp = { ...f, stock: stockMap ? stockMap[f.id] : f.stock };
      if (fillSlots(this.goods, g, tmp)) this.wake();
    });
  }
  showStaff(list) { // list: [{name, look, at:[x,z], face}]
    clearLayer(this.staffLayer); this.wake();
    list.forEach(p => {
      const m = makePerson({ shirt: this.look?.uniform || '#3f8f4a', apron: true, ...p.look }); m.position.set(p.at[0], 0, p.at[1]); m.rotation.y = p.face || 0;
      const lab = textSprite(p.name, { size: 26, scale: 0.75 }); lab.position.set(0, 1.35, 0); m.add(lab);
      this.staffLayer.add(m);
    });
  }
  // 依目前排班擺出店員：收銀的站櫃台後面，其他人在貨架旁補貨
  placeStaff(team) {
    const st = this.store; const counters = st.fixtures.filter(f => FIXTURES[f.type].isCounter);
    const list = [];
    team.forEach((p, i) => {
      if (i < counters.length) {
        const c = counters[i]; const pos = fixtureWorldPos(c); const [dx, dz] = DIRS[c.rot];
        list.push({ ...p, at: [pos.x - dx * 0.85, pos.z - dz * 0.85], face: rotY(c.rot) });
      } else {
        const others = st.fixtures.filter(f => !FIXTURES[f.type].isCounter); const f = others[(i * 3) % Math.max(1, others.length)];
        if (!f) return; const a = accessCells(f)[0]; list.push({ ...p, at: [a[0] + 0.5, a[1] + 0.5], face: rotY((f.rot + 2) % 4) });
      }
    });
    this.showStaff(list);
  }
  showHeat(counts) {
    clearLayer(this.heat); this.wake(); if (!counts) return;
    const max = Math.max(1, ...Object.values(counts));
    for (const [k, v] of Object.entries(counts)) {
      const [x, z] = k.split(',').map(Number); const a = v / max;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.96), new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(0.15 - a * 0.15, 0.95, 0.5), transparent: true, opacity: 0.15 + a * 0.55, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(x + 0.5, 0.015, z + 0.5); this.heat.add(m);
    }
  }

  // ===== 擺設模式 =====
  setTool(tool) { // null | {kind:'place', type, rot} | {kind:'move', fid, type, rot} | {kind:'select'}
    this.tool = tool;
    if (this.ghost) { this.root.remove(this.ghost); disposeTree(this.ghost); this.ghost = null; this.wake(); }
    if (tool && (tool.kind === 'place' || tool.kind === 'move')) {
      const g = fixtureModel(tool.type); g.traverse(o => { if (o.material) { o.material = o.material.clone(); o.material.userData = {}; o.material.transparent = true; o.material.opacity = 0.55; } });
      g.visible = false; this.ghost = g; this.root.add(g); this._showGhost();
    }
  }
  _cellAt(ev) {
    const r = this.canvas.getBoundingClientRect();
    this.mouse.set((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1);
    this.ray.setFromCamera(this.mouse, this.camera);
    const pt = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), pt)) return null;
    return { x: Math.floor(pt.x), z: Math.floor(pt.z), px: pt.x, pz: pt.z };
  }
  _moveGhost(e) {
    if (this.mode !== 'store' || !this.ghost || !this.tool) return false;
    const c = this._cellAt(e); if (!c) return false;
    const [fw, fd] = fixtureSize(this.tool);
    const x = Math.round(c.px - fw / 2), z = Math.round(c.pz - fd / 2);
    this.tool.x = x; this.tool.z = z; this._showGhost(); return true;
  }
  _showGhost() {
    const t = this.tool; if (!this.ghost || !t || t.x == null) return;
    const p = fixtureWorldPos({ type: t.type, x: t.x, z: t.z, rot: t.rot });
    this.ghost.position.set(p.x, 0.02, p.z); this.ghost.rotation.y = rotY(t.rot); this.ghost.visible = true;
    const err = this.handlers.validate ? this.handlers.validate(t) : null;
    this.ghost.traverse(o => { if (o.material && o.material.color) o.material.emissive?.set(err ? '#aa0000' : '#00aa33'); });
    this.ghostErr = err; this.wake();
  }
  _bindPointer() {
    let down = null; let fingers = 0;
    const up = () => { fingers = Math.max(0, fingers - 1); }; window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
    this.canvas.addEventListener('pointerdown', (e) => { down = ++fingers > 1 || e.button > 0 && this.mode === 'map' ? null : [e.clientX, e.clientY]; this.fly = null; this.lastPointer = e.pointerType; });
    this.canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this._moveGhost(e); });
    this.canvas.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; down = null;
      const r = this.canvas.getBoundingClientRect();
      this.mouse.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
      this.ray.setFromCamera(this.mouse, this.camera);
      if (this.mode === 'map') {
        const site = this.map.pickSite(e.clientX - r.left, e.clientY - r.top); if (site) return this.handlers.lot?.(site.lot.id);
        const p = this.map.pick(this.ray); if (p) this.handlers.spot?.(p.x, p.z);
        return;
      }
      if (this.mode === 'city') {
        const hit = this.ray.intersectObjects(this.lotMeshes || [], false)[0];
        const anyHit = hit || this.ray.intersectObjects(this.root.children, true).find(h => { let o = h.object; while (o && o.parent !== this.root) o = o.parent; return o; });
        let lotId = hit?.object.userData.lotId;
        if (!lotId && anyHit) { const SP = 3.2; const p = anyHit.point; const lx = Math.round(p.x / SP), ly = Math.round(p.z / SP); lotId = lotIdOf(this.cityId || HOME_CITY, lx, ly); }
        if (lotId && this.handlers.lot) this.handlers.lot(lotId);
        return;
      }
      if (this.mode !== 'store') return;
      if (this.tool && (this.tool.kind === 'place' || this.tool.kind === 'move')) {
        if (!this._moveGhost(e)) return;
        // 觸控沒有「滑過去預覽」：第一下先把預覽放到手指的位置，再按「放這裡」確認
        if (e.pointerType !== 'mouse') { if (this.handlers.preview) this.handlers.preview(this.tool, this.ghostErr); return; }
        if (this.handlers.place) this.handlers.place(this.tool); return;
      }
      const hits = this.ray.intersectObjects(this.fixLayer.children, true);
      const fid = hits[0]?.object.userData.fid;
      if (this.handlers.pickFixture) this.handlers.pickFixture(fid || null);
    });
  }

  // ===== 營業動畫 =====
  play(replay, { speed = () => 1, onTick, onShift, onDone }) {
    const st = this.store; const custs = replay.customers;
    this.agentLayer.clear(); this.wake();
    const look = (c) => { const T = CUSTOMER_TYPES[c.type]; return { shirt: T.color, hair: ['#2b1d14', '#1a1a1a', '#6b3f22', '#b9813a', '#9a9a9a'][Math.floor(c.t0 * 7) % 5], skin: ['#f6d3b0', '#efc39b', '#e2ae84'][Math.floor(c.t0 * 13) % 3], female: Math.floor(c.t0 * 3) % 2 === 0 }; };
    const counters = st.fixtures.filter(f => FIXTURES[f.type].isCounter);
    const qDir = counters.map(c => DIRS[c.rot]);
    let t = 0, last = performance.now(), shift = -1, snapI = 0;
    const active = new Map();
    const lerpPath = (path, tt) => {
      if (tt <= path[0][0]) return [path[0][1], path[0][2]];
      for (let i = 1; i < path.length; i++) if (path[i][0] >= tt) {
        const a = path[i - 1], b = path[i]; const k = (tt - a[0]) / Math.max(1e-6, b[0] - a[0]);
        return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
      }
      const l = path[path.length - 1]; return [l[1], l[2]];
    };
    const at = (x, z) => [x + (Number.isInteger(x) ? 0.5 : 0), z + (Number.isInteger(z) ? 0.5 : 0)];
    this.anim = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const sp = speed(); if (sp === 'skip') t = 1440; else t += dt * 25 * sp;
      const sh = t < 480 ? 0 : t < 960 ? 1 : 2;
      if (sh !== shift) { shift = sh; this.placeStaff(replay.sched[sh]); onShift && onShift(sh); }
      while (snapI < replay.snapshots.length - 1 && replay.snapshots[snapI + 1].t <= t) { snapI++; this.updateStock(replay.snapshots[snapI].stock); }
      // 排隊中的人：同一台收銀機依到達先後排
      const waiting = {};
      for (const c of custs) {
        if (c.t0 > t) break;
        if (c.t1 != null && c.t1 < t) { if (active.has(c)) { this.agentLayer.remove(active.get(c)); active.delete(c); } continue; }
        if (!active.has(c)) {
          const m = makePerson(look(c)); m.position.set(c.path[0][1] + 0.5, 0, c.path[0][2] + 0.5);
          active.set(c, m); this.agentLayer.add(m);
        }
        if (c.arrive != null && t >= c.arrive && t < c.end) (waiting[c.register] ||= []).push(c);
      }
      for (const [c, m] of active) {
        let x, z, moving = true;
        if (c.arrive == null || t < c.arrive) [x, z] = lerpPath(c.path, t);
        else if (t < c.end) {
          const q = waiting[c.register] || []; const rank = q.indexOf(c); const ac = replay.counterAcc[c.register] || replay.counterAcc[0];
          const d = qDir[c.register] || [0, 1];
          [x, z] = [ac[0] + 0.5 + d[0] * rank * 0.75, ac[1] + 0.5 + d[1] * rank * 0.75]; moving = false;
        } else [x, z] = lerpPath(c.leave, t);
        [x, z] = at(x, z);
        const px = m.position.x, pz = m.position.z;
        m.position.set(x, 0, z);
        const vx = x - px, vz = z - pz;
        if (Math.abs(vx) + Math.abs(vz) > 0.001) m.rotation.y = Math.atan2(vx, vz);
        else if (!moving) { const d = qDir[c.register] || [0, 1]; m.rotation.y = Math.atan2(-d[0], -d[1]); }
        const sw = moving && (Math.abs(vx) + Math.abs(vz) > 0.001) ? Math.sin(t * 9) * 0.06 : 0;
        m.userData.l1.position.z = sw; m.userData.l2.position.z = -sw;
        // 表情
        const e = c.emotes.filter(em => em[0] <= t && t - em[0] < 2.2).pop();
        if (e && m.userData.emo !== e[1]) { if (m.userData.emoS) m.remove(m.userData.emoS); const s = emojiSprite(e[1]); s.position.y = 1.45; m.add(s); m.userData.emoS = s; m.userData.emo = e[1]; }
        else if (!e && m.userData.emoS) { m.remove(m.userData.emoS); m.userData.emoS = null; m.userData.emo = null; }
      }
      onTick && onTick(t);
      if (t >= 1440) {
        for (const m of active.values()) this.agentLayer.remove(m);
        this.anim = null; this.updateStock(null); onDone && onDone();
      }
    };
  }
  _frame(now) {
    this._pace(now);
    if (this.anim) { this.anim(now); this._dirty = this._sceneDirty = true; }
    if (this.fly) this.fly(now);
    this.controls.update(); // 鏡頭還在動（含慣性滑動）會發 change 事件 → wake
    if (!this._dirty) { this._looping = false; this._last = 0; this._slow = null; return; }
    if (this._sceneDirty) this.renderer.shadowMap.needsUpdate = true;
    this._dirty = this._sceneDirty = false;
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame((t) => this._frame(t));
  }
}

export { heatFromReplay, entryCells } from './grid.js';
