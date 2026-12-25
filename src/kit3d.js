// 3D 共用工具：材質與模型快取、方塊、合併零件
import * as THREE from 'three';

export const TAU = Math.PI * 2;
// 標了 shared 的材質／幾何／貼圖是整場共用的，清場時不能 dispose
export const shared = (o) => { o.userData.shared = true; return o; };
// 共用材質：同樣顏色與參數只建一份
const MATS = new Map();
export const matCache = (color, extra) => {
  const k = extra ? color + JSON.stringify(extra) : color;
  if (!MATS.has(k)) MATS.set(k, shared(new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.02, ...extra })));
  return MATS.get(k);
};
const SELECT_MAT = shared(new THREE.MeshBasicMaterial({ color: '#ff8a1a', side: THREE.DoubleSide }));
// 釋放一棵物件樹佔用的 GPU 資源（Sprite 的幾何是 three 內部共用的，不動）
export function disposeTree(root) {
  root.traverse(o => {
    if (o.geometry && !o.isSprite && !o.geometry.userData.shared) o.geometry.dispose();
    for (const m of [].concat(o.material || [])) {
      if (m.userData.shared) continue;
      Object.values(m).forEach(v => { if (v && v.isTexture && !v.userData.shared) v.dispose(); });
      m.dispose();
    }
  });
}
export function clearLayer(g) { disposeTree(g); g.clear(); }

export const BOX = shared(new THREE.BoxGeometry(1, 1, 1));
export const BULB = shared(new THREE.SphereGeometry(0.05, 6, 6));
// 只有夠大的東西才投影子，層板、窗戶、小裝飾不進陰影貼圖
export const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(BOX, m); o.scale.set(w, h, d); o.position.set(x, y, z); o.castShadow = h >= 0.3 && Math.max(w, d) >= 0.3; o.receiveShadow = true; return o; };

// ---------- 合併零件：一個模型裡同材質的方塊併成一個 Mesh，畫一次就好 ----------
// 手機的瓶頸是「一個畫面要下幾次繪製指令」。單色的零件把顏色寫進頂點，全部共用 PAINT 一個材質；
// 透明、發光、有貼圖的照材質各併一組。Sprite、多材質的 Mesh、標了 keep 的（會動的腳）原樣留著
export const PAINT = shared(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.02 }));
const isPlain = (m) => m.isMeshStandardMaterial && m.userData.shared && !m.transparent && !m.wireframe && m.roughness === 0.75 && m.metalness === 0.02 && m.emissive.getHex() === 0;
export function bake(root) {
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
export function cachedModel(key, build) {
  let m = MODELS.get(key);
  if (!m) {
    if (MODELS.size > 160) { MODELS.forEach(o => o.traverse(x => x.geometry?.userData.model && x.geometry.dispose())); MODELS.clear(); } // 還在畫面上的下次畫會自動重新上傳
    m = bake(build()); m.traverse(o => { if (o.geometry && !o.isSprite && !o.geometry.userData.shared) { shared(o.geometry); o.geometry.userData.model = true; } }); MODELS.set(key, m);
  }
  return m.clone();
}

export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// 有頂點顏色的小型幾何：把幾塊 [幾何, 顏色, 位移, 縮放, 旋轉] 併成一份。顏色給 null 的部分之後用「自己的顏色」（tag＝0），其他是固定色（tag＝1）
export function mergeParts(parts) {
  const P = [], N = [], C = [], T = [], I = []; const M = new THREE.Matrix4(), NM = new THREE.Matrix3(), v = new THREE.Vector3(), c = new THREE.Color();
  for (const [g, color, at = [0, 0, 0], sc = [1, 1, 1], rot = [0, 0, 0]] of parts) {
    M.compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...sc)); NM.getNormalMatrix(M);
    const base = P.length / 3, p = g.attributes.position, n = g.attributes.normal; c.set(color || '#ffffff');
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(M); P.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(NM).normalize(); N.push(v.x, v.y, v.z); C.push(c.r, c.g, c.b); T.push(color ? 1 : 0); }
    const k = g.index ? g.index.count : p.count; for (let i = 0; i < k; i++) I.push(base + (g.index ? g.index.getX(i) : i));
    if (!g.userData.shared) g.dispose();
  }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  o.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); o.setAttribute('tag', new THREE.Float32BufferAttribute(T, 1)); o.setIndex(I); return shared(o);
}
