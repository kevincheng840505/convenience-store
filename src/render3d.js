// 3D 畫面：城市地圖與店內（Three.js）
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { FIXTURES, PROD, DISTRICTS, CUSTOMER_TYPES, CITY_MAP } from './data.js';
import { footprint, accessCells, entryCells } from './sim.js';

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
// 只有夠大的東西才投影子，層板、窗戶、小裝飾不進陰影貼圖
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(BOX, m); o.scale.set(w, h, d); o.position.set(x, y, z); o.castShadow = h >= 0.3 && Math.max(w, d) >= 0.3; o.receiveShadow = true; return o; };

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const emojiCache = new Map();
function emojiSprite(e, scale = 0.55) {
  if (!emojiCache.has(e)) emojiCache.set(e, shared(new THREE.SpriteMaterial({ depthTest: false, map: shared(canvasTex(96, 96, (g) => {
    g.fillStyle = '#fff'; g.strokeStyle = '#5a3a14'; g.lineWidth = 5;
    g.beginPath(); g.roundRect(6, 6, 84, 70, 20); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(38, 74); g.lineTo(48, 90); g.lineTo(58, 74); g.fill();
    g.font = '46px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, 48, 43);
  })) })));
  const s = new THREE.Sprite(emojiCache.get(e));
  s.scale.set(scale, scale, scale); s.renderOrder = 10; return s;
}
function textSprite(text, { bg = 'rgba(255,255,255,.92)', fg = '#3a2a18', size = 34, scale = 0.9 } = {}) {
  const tmp = document.createElement('canvas').getContext('2d'); tmp.font = `bold ${size}px sans-serif`;
  const w = Math.ceil(tmp.measureText(text).width) + 24, h = size + 18;
  const t = canvasTex(w, h, (g) => { g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, h, 12); g.fill(); g.font = `bold ${size}px "Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif`; g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 2); });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false })); s.scale.set(scale * w / h * 0.32, scale * 0.32, 1); s.renderOrder = 9; return s;
}

// ---------- 人物 ----------
const GEO = {
  body: shared(new THREE.CapsuleGeometry(0.15, 0.22, 4, 10)), head: shared(new THREE.SphereGeometry(0.19, 16, 12)),
  hair: shared(new THREE.SphereGeometry(0.2, 16, 10, 0, TAU, 0, Math.PI * 0.55)), eye: shared(new THREE.SphereGeometry(0.025, 6, 6)), blush: shared(new THREE.SphereGeometry(0.03, 6, 6)),
};
export function makePerson({ shirt = '#4a8', skin = '#f6d3b0', hair = '#2b1d14', apron = false, female = false } = {}) {
  const g = new THREE.Group();
  const legs = new THREE.Group();
  const legM = matCache('#3a3530');
  const l1 = box(0.1, 0.28, 0.1, legM, -0.07, 0.14, 0); const l2 = box(0.1, 0.28, 0.1, legM, 0.07, 0.14, 0);
  legs.add(l1, l2); g.add(legs);
  const body = new THREE.Mesh(GEO.body, matCache(shirt)); body.position.y = 0.5; body.castShadow = true; g.add(body);
  if (apron) { const a = box(0.22, 0.24, 0.04, matCache('#f0731f'), 0, 0.46, 0.14); g.add(a); }
  const head = new THREE.Mesh(GEO.head, matCache(skin)); head.position.y = 0.88; head.castShadow = true; g.add(head);
  const hairM = matCache(hair);
  const cap = new THREE.Mesh(GEO.hair, hairM); cap.position.y = 0.9; cap.rotation.x = -0.25; g.add(cap);
  if (female) { const tail = box(0.16, 0.22, 0.08, hairM, 0, 0.8, -0.17); g.add(tail); }
  const eyeM = matCache('#1d1410');
  const e1 = new THREE.Mesh(GEO.eye, eyeM); e1.position.set(-0.07, 0.88, 0.175);
  const e2 = e1.clone(); e2.position.x = 0.07; g.add(e1, e2);
  const blush = matCache('#f3a0a0');
  const b1 = new THREE.Mesh(GEO.blush, blush); b1.position.set(-0.11, 0.83, 0.15); const b2 = b1.clone(); b2.position.x = 0.11; g.add(b1, b2);
  g.userData = { l1, l2 };
  return g;
}

// ---------- 陳列設備模型（本地座標：正面朝 +z，寬 F.w、深 F.d） ----------
function fixtureModel(type, f) {
  const F = FIXTURES[type]; const g = new THREE.Group();
  const W = F.w - 0.08, D = F.d - 0.12, H = F.h;
  const slots = []; // 每格商品擺放的位置 {x,y,z,w,h,d,cols,rows}
  const base = matCache(F.color);
  if (type === 'shelf') {
    g.add(box(W, 0.08, D, matCache('#b48a5a'), 0, 0.04, 0));
    g.add(box(W, H, 0.06, base, 0, H / 2, -D / 2 + 0.03));
    g.add(box(0.05, H, D, base, -W / 2, H / 2, 0), box(0.05, H, D, base, W / 2, H / 2, 0));
    [0.12, 0.75].forEach(y => g.add(box(W, 0.04, D, matCache('#d8bf92'), 0, y, 0)));
    g.add(box(W, 0.04, D, matCache('#d8bf92'), 0, H - 0.02, 0));
    slots.push({ x: -W / 4, y: 0.79, w: W / 2 - 0.1, h: 0.3 }, { x: W / 4, y: 0.79, w: W / 2 - 0.1, h: 0.3 }, { x: -W / 4, y: 0.16, w: W / 2 - 0.1, h: 0.3 }, { x: W / 4, y: 0.16, w: W / 2 - 0.1, h: 0.3 });
  } else if (type === 'fridge') {
    g.add(box(W, H, D, matCache('#e9f1f5'), 0, H / 2, -0.02));
    g.add(box(W - 0.1, H - 0.25, 0.02, matCache('#bfe8ff', { transparent: true, opacity: 0.25, roughness: 0.1 }), 0, H / 2, D / 2 + 0.02));
    g.add(box(W, 0.18, D + 0.02, matCache('#3f8f4a'), 0, H - 0.09, 0));
    const inner = new THREE.PointLight('#dff4ff', 0.6, 1.6); inner.position.set(0, H - 0.4, 0.2); inner.visible = !lowQuality; g.add(inner);
    [0.2, 0.95].forEach(y => g.add(box(W - 0.1, 0.03, D - 0.1, matCache('#cfd8dc'), 0, y, 0)));
    slots.push({ x: -W / 4, y: 0.98, w: W / 2 - 0.15, h: 0.34 }, { x: W / 4, y: 0.98, w: W / 2 - 0.15, h: 0.34 }, { x: -W / 4, y: 0.23, w: W / 2 - 0.15, h: 0.34 }, { x: W / 4, y: 0.23, w: W / 2 - 0.15, h: 0.34 });
  } else if (type === 'chiller') {
    g.add(box(W, 0.5, D, matCache('#e8eeea'), 0, 0.25, 0));
    g.add(box(W, H - 0.5, 0.1, base, 0, 0.5 + (H - 0.5) / 2, -D / 2 + 0.05));
    g.add(box(W, 0.1, D * 0.6, matCache('#3f8f4a'), 0, H - 0.05, -D * 0.2));
    g.add(box(W - 0.1, 0.03, D - 0.2, matCache('#dfe8e2'), 0, 0.92, -0.05));
    const third = (W - 0.15) / 3;
    [-1, 0, 1].forEach(i => slots.push({ x: i * third, y: 0.52, w: third - 0.08, h: 0.2, flat: true }));
  } else if (type === 'freezer') {
    g.add(box(W, H, D, matCache('#f2f6fa'), 0, H / 2, 0));
    g.add(box(W - 0.1, 0.02, D - 0.1, matCache('#cdeeff', { transparent: true, opacity: 0.35, roughness: 0.05 }), 0, H + 0.01, 0));
    slots.push({ x: -W / 4, y: H - 0.22, w: W / 2 - 0.12, h: 0.18, flat: true }, { x: W / 4, y: H - 0.22, w: W / 2 - 0.12, h: 0.18, flat: true });
  } else if (type === 'hot') {
    g.add(box(W, 0.9, D, matCache('#d9b48a'), 0, 0.45, 0));
    g.add(box(W - 0.1, 0.28, D - 0.15, matCache('#ffe6c0', { transparent: true, opacity: 0.35 }), 0, 1.05, 0));
    g.add(box(W, 0.06, D, matCache('#b8323a'), 0, 1.22, 0));
    slots.push({ x: -0.2, y: 0.92, w: 0.34, h: 0.12, flat: true }, { x: 0.2, y: 0.92, w: 0.34, h: 0.12, flat: true });
  } else if (type === 'rack') {
    g.add(box(W, 0.06, D, matCache('#8a6a4a'), 0, 0.03, 0));
    g.add(box(W, H, 0.05, base, 0, H / 2, -D / 2 + 0.05));
    [0.3, 0.75, 1.2].forEach(y => g.add(box(W, 0.03, 0.18, matCache('#a08868'), 0, y, -D / 2 + 0.15)));
    slots.push({ x: 0, y: 1.22, w: W - 0.15, h: 0.25, mag: true }, { x: 0, y: 0.77, w: W - 0.15, h: 0.25, mag: true }, { x: 0, y: 0.32, w: W - 0.15, h: 0.25, mag: true });
  } else if (type === 'coffee') {
    g.add(box(W, 0.9, D, matCache('#d9b48a'), 0, 0.45, 0));
    g.add(box(0.5, 0.55, 0.45, matCache('#3a2a24'), 0, 1.18, -0.05));
    g.add(box(0.18, 0.1, 0.12, matCache('#e0e0e0'), 0, 1.0, 0.2));
    g.add(box(0.5, 0.08, 0.46, matCache('#c0392b'), 0, 1.48, -0.05));
    slots.push({ x: 0.3, y: 0.9, w: 0.2, h: 0.12, flat: true });
  } else if (type === 'counter') {
    g.add(box(W, 1.0, D, matCache('#c08850'), 0, 0.5, 0));
    g.add(box(W + 0.04, 0.06, D + 0.04, matCache('#8a5a2a'), 0, 1.02, 0));
    g.add(box(0.35, 0.25, 0.3, matCache('#333'), -W / 4, 1.18, -0.05));
    g.add(box(0.3, 0.18, 0.03, matCache('#7fe08a', { emissive: '#3a8a3a', emissiveIntensity: 0.6 }), -W / 4, 1.38, -0.1));
    g.add(box(0.5, 0.05, 0.35, matCache('#efe6d6'), W / 4, 1.07, 0));
  }
  g.userData.slots = slots;
  return g;
}

// 每格畫幾個商品只看「庫存等級」；等級沒變就不重建。回傳有沒有動到畫面
function fillSlotMeshes(g, f) {
  const F = FIXTURES[f.type]; let changed = false;
  const cells = (g.userData.prodCells ||= []);
  g.userData.slots.forEach((sl, i) => {
    const pid = f.slots[i]; const fill = pid && F.cap ? Math.min(1, (f.stock?.[i] || 0) / F.cap) : 0;
    const cols = 3, rows = sl.flat ? 2 : 1;
    const n = Math.ceil(fill * cols * rows);
    const level = n ? pid + ':' + n : '';
    if ((cells[i]?.level || '') === level) return;
    changed = true;
    if (cells[i]) g.remove(cells[i].group); // 商品方塊的幾何與材質都是共用的，不必 dispose
    if (!n) { cells[i] = null; return; }
    const pg = new THREE.Group(); g.add(pg); cells[i] = { level, group: pg };
    const m = matCache(PROD[pid].color);
    for (let k = 0; k < n; k++) {
      const c = k % cols, r = Math.floor(k / cols);
      const bw = sl.w / cols - 0.02;
      const o = sl.mag ? box(bw, sl.h, 0.03, m, sl.x - sl.w / 2 + bw / 2 + c * (bw + 0.02), sl.y + sl.h / 2, -F.d / 2 + 0.2)
        : sl.flat ? box(bw, sl.h, 0.18, m, sl.x - sl.w / 2 + bw / 2 + c * (bw + 0.02), sl.y + sl.h / 2, -0.12 + r * 0.22)
          : box(bw, sl.h, 0.25, m, sl.x - sl.w / 2 + bw / 2 + c * (bw + 0.02), sl.y + sl.h / 2, 0.05);
      o.castShadow = false; o.userData.fid = f.id; pg.add(o);
    }
  });
  return changed;
}

function fixtureWorldPos(f) {
  const cells = footprint(f);
  const xs = cells.map(c => c[0]), zs = cells.map(c => c[1]);
  return { x: (Math.min(...xs) + Math.max(...xs) + 1) / 2, z: (Math.min(...zs) + Math.max(...zs) + 1) / 2 };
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
    this.hemi = new THREE.HemisphereLight('#fff6e8', '#8a7a68', 1.3); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff3dc', 2.2); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005; this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.mode = null; this.handlers = {}; this.tool = null; this.ghost = null;
    this.clockFn = null; this.anim = null;
    const ro = new ResizeObserver(() => this.resize()); ro.observe(canvas.parentElement);
    this.resize();
    this._bindPointer();
    this.controls.addEventListener('change', () => this.wake(false));
    canvas.addEventListener('webglcontextrestored', () => this.wake());
    this.wake();
  }
  // 要求重畫。平常沒動畫、鏡頭也沒動時整個迴圈是停的，改了畫面就要叫醒它；scene＝場景內容有變（要連陰影一起更新）
  wake(scene = true) {
    this._dirty = true; if (scene) this._sceneDirty = true;
    if (!this._looping) { this._looping = true; requestAnimationFrame((t) => this._frame(t)); }
  }
  // 畫質：low＝不畫陰影、不開冷藏櫃燈光、解析度 1 倍
  setQuality(q) {
    this.quality = q; lowQuality = q === 'low';
    this.sun.castShadow = !lowQuality;
    if (lowQuality && this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    this.scene.traverse(o => { if (o.isPointLight) o.visible = !lowQuality; });
    this.renderer.setPixelRatio(lowQuality ? 1 : Math.min(2, window.devicePixelRatio || 1));
    this.resize();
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
    if (this._size && this._size !== key && this.camBase) this._frame3d();
    this._size = key; this.wake(); // setSize 會清空畫布
  }
  // 把鏡頭平移到某一點（手機上選地塊時，讓那塊地留在抽屜上方看得到的地方）
  focus(x, z) {
    const d = new THREE.Vector3(x, 0, z).sub(this.controls.target);
    this.controls.target.add(d); this.camera.position.add(d); this.controls.update();
  }
  setInsets(i) { this.insets = i; this.resize(); }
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
    this.scene.remove(this.root); disposeTree(this.root);
    this.root = new THREE.Group(); this.scene.add(this.root); this.ghost = null; this.agents = null; this.anim = null; this.wake();
  }
  _setSun(cx, cz, span) {
    this.sun.position.set(cx + span * 0.6, span * 1.4, cz + span * 0.9); this.sun.target.position.set(cx, 0, cz);
    const c = this.sun.shadow.camera; c.left = -span; c.right = span; c.top = span; c.bottom = -span; c.near = 0.5; c.far = span * 4; c.updateProjectionMatrix();
  }

  // ===== 城市 =====
  showCity(s, selId) {
    // 只是換選取的地塊時，鏡頭留在原地，不要每點一下就跳回去
    const keepCam = this.mode === 'city' ? { t: this.controls.target.clone(), p: this.camera.position.clone() } : null;
    this.clear(); this.mode = 'city'; this.state = s;
    this.scene.background = new THREE.Color('#bfe3f2'); this.scene.fog = new THREE.Fog('#bfe3f2', 40, 90);
    const SP = 3.2; const H = CITY_MAP.length, W = CITY_MAP[0].length;
    const cx = (W - 1) * SP / 2, cz = (H - 1) * SP / 2;
    this.root.add(box(W * SP + 6, 0.1, H * SP + 6, matCache('#6a6e72'), cx, -0.05, cz));
    // 斑馬線點綴
    for (let x = 0; x < W - 1; x++) for (let z = 0; z < H; z++) this.root.add(box(0.08, 0.02, 0.9, matCache('#e8e2c8'), x * SP + SP / 2, 0.01, z * SP));
    this.lotMeshes = [];
    s.lots.forEach(l => {
      const D = DISTRICTS[l.district]; const x = l.x * SP, z = l.y * SP;
      const g = new THREE.Group(); g.position.set(x, 0, z);
      const tile = box(2.7, 0.14, 2.7, matCache(D.color), 0, 0.07, 0); tile.userData.lotId = l.id; g.add(tile); this.lotMeshes.push(tile);
      g.add(box(2.9, 0.06, 2.9, matCache('#d8d2c4'), 0, 0.03, 0));
      this._decorate(g, l.district, l);
      const mine = s.stores.find(st => st.lotId === l.id); const riv = s.rival.stores.find(r => r.lotId === l.id);
      if (mine || riv) {
        const shop = new THREE.Group(); shop.position.set(0, 0.14, 0.75);
        shop.add(box(1.5, 0.75, 0.9, matCache('#fffaf0'), 0, 0.375, 0));
        shop.add(box(1.55, 0.22, 0.95, matCache(mine ? '#3f8f4a' : '#2f6db5'), 0, 0.8, 0));
        shop.add(box(1.55, 0.06, 0.96, matCache(mine ? '#f0731f' : '#9fd0ff'), 0, 0.66, 0));
        shop.add(box(1.2, 0.4, 0.02, matCache('#bfe8ff', { emissive: '#bfe8ff', emissiveIntensity: 0.3 }), 0, 0.3, 0.46));
        const lab = textSprite(mine ? `${s.brand}` : '大鯨超商', { bg: mine ? '#3f8f4a' : '#2f6db5', fg: '#fff', size: 30, scale: 1.1 }); lab.position.set(0, 1.35, 0); shop.add(lab);
        g.add(shop);
      } else {
        const post = box(0.06, 0.7, 0.06, matCache('#8a6a4a'), 0.8, 0.45, 0.9); g.add(post);
        const sign = box(0.55, 0.3, 0.04, matCache('#fff3c0'), 0.8, 0.85, 0.9); g.add(sign);
      }
      if (l.id === selId) { const ring = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.75, 40), SELECT_MAT); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.2; g.add(ring); this.selRing = ring; }
      this.root.add(g);
    });
    this._setSun(cx, cz, 18);
    if (keepCam) { this.controls.target.copy(keepCam.t); this.camera.position.copy(keepCam.p); this.controls.update(); }
    else this._setCam(new THREE.Vector3(cx, 0, cz), new THREE.Vector3(cx + 4, 20, cz + 19), 8, 45);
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
    this.scene.background = new THREE.Color('#f3e3c4'); this.scene.fog = null;
    const W = st.w, D = st.d;
    // 地板
    const floorTex = canvasTex(W * 32, D * 32, (g) => { for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) { g.fillStyle = (x + z) % 2 ? '#efe7d8' : '#f9f4ea'; g.fillRect(x * 32, z * 32, 32, 32); } g.strokeStyle = 'rgba(0,0,0,.05)'; for (let x = 0; x <= W; x++) { g.beginPath(); g.moveTo(x * 32, 0); g.lineTo(x * 32, D * 32); g.stroke(); } });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.6 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(W / 2, 0, D / 2); floor.receiveShadow = true; this.root.add(floor); this.floor = floor;
    // 外面人行道
    this.root.add(box(W + 6, 0.05, 4, matCache('#c9bfae'), W / 2, -0.03, D + 2));
    this.root.add(box(W + 6, 0.05, 3, matCache('#6a6e72'), W / 2, -0.05, D + 5.5));
    // 牆
    const wallM = matCache('#fbf6ec'); const trim = matCache('#3f8f4a'); const orange = matCache('#f0731f');
    this.root.add(box(W + 0.3, 2.8, 0.15, wallM, W / 2, 1.4, -0.075));
    this.root.add(box(0.15, 2.8, D, wallM, -0.075, 1.4, D / 2), box(0.15, 2.8, D, wallM, W + 0.075, 1.4, D / 2));
    this.root.add(box(W + 0.3, 0.12, 0.17, trim, W / 2, 0.06, -0.06));
    this.root.add(box(0.17, 0.12, D, trim, -0.06, 0.06, D / 2), box(0.17, 0.12, D, trim, W + 0.06, 0.06, D / 2));
    // 前面：矮牆 + 玻璃，留門
    const glass = matCache('#cdeeff', { transparent: true, opacity: 0.18, roughness: 0.05 });
    for (let x = 0; x < W; x++) {
      if (x === st.door || x === st.door + 1) continue;
      this.root.add(box(1, 0.4, 0.12, matCache('#e8e0d0'), x + 0.5, 0.2, D + 0.06));
      const gl = box(1, 1.6, 0.04, glass, x + 0.5, 1.2, D + 0.06); gl.castShadow = false; this.root.add(gl);
    }
    this.root.add(box(0.1, 2.2, 0.16, matCache('#888'), st.door, 1.1, D + 0.06), box(0.1, 2.2, 0.16, matCache('#888'), st.door + 2, 1.1, D + 0.06));
    // 招牌（掛在前面上方）
    const signTex = canvasTex(1024, 128, (g, w, h) => { g.fillStyle = '#fffaf0'; g.fillRect(0, 0, w, h); g.fillStyle = '#3f8f4a'; g.fillRect(0, 0, w, 24); g.fillStyle = '#f0731f'; g.fillRect(0, h - 22, w, 22); g.font = 'bold 66px "Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif'; g.fillStyle = '#e8641a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s.brand + '　24H', w / 2, h / 2 + 2); });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(W - 0.4, 7), Math.min(W - 0.4, 7) / 8), new THREE.MeshStandardMaterial({ map: signTex }));
    sign.position.set(W / 2, 2.4, 0.02); this.root.add(sign);
    // 門口地墊與入口標示
    const mat2 = box(2, 0.02, 0.8, matCache('#b8463a'), st.door + 1, 0.01, D - 0.4); mat2.castShadow = false; this.root.add(mat2);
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
    const badSet = new Set(bad);
    st.fixtures.forEach(f => {
      const g = fixtureModel(f.type, f); const p = fixtureWorldPos(f);
      g.position.set(p.x, 0, p.z); g.rotation.y = rotY(f.rot);
      g.traverse(o => { o.userData.fid = f.id; });
      fillSlotMeshes(g, f); g.traverse(o => { o.userData.fid = f.id; });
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
      if (fillSlotMeshes(g, tmp)) this.wake();
    });
  }
  showStaff(list) { // list: [{name, look, at:[x,z], face}]
    clearLayer(this.staffLayer); this.wake();
    list.forEach(p => {
      const m = makePerson({ shirt: '#3f8f4a', apron: true, ...p.look }); m.position.set(p.at[0], 0, p.at[1]); m.rotation.y = p.face || 0;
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
        const c = counters[i]; const pos = fixtureWorldPos(c); const [dx, dz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][c.rot];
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
      const g = fixtureModel(tool.type, {}); g.traverse(o => { if (o.material) { o.material = o.material.clone(); o.material.userData = {}; o.material.transparent = true; o.material.opacity = 0.55; } });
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
    const F = FIXTURES[this.tool.type]; const odd = this.tool.rot % 2;
    const fw = odd ? F.d : F.w, fd = odd ? F.w : F.d;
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
    let down = null;
    this.canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; this.lastPointer = e.pointerType; });
    this.canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this._moveGhost(e); });
    this.canvas.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; down = null;
      const r = this.canvas.getBoundingClientRect();
      this.mouse.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
      this.ray.setFromCamera(this.mouse, this.camera);
      if (this.mode === 'city') {
        const hit = this.ray.intersectObjects(this.lotMeshes || [], false)[0];
        const anyHit = hit || this.ray.intersectObjects(this.root.children, true).find(h => { let o = h.object; while (o && o.parent !== this.root) o = o.parent; return o; });
        let lotId = hit?.object.userData.lotId;
        if (!lotId && anyHit) { const SP = 3.2; const p = anyHit.point; const lx = Math.round(p.x / SP), ly = Math.round(p.z / SP); lotId = `${lx}-${ly}`; }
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
    const qDir = counters.map(c => [[0, 1], [1, 0], [0, -1], [-1, 0]][c.rot]);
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
    if (this.anim) { this.anim(now); this._dirty = this._sceneDirty = true; }
    this.controls.update(); // 鏡頭還在動（含慣性滑動）會發 change 事件 → wake
    if (!this._dirty) { this._looping = false; return; }
    if (this._sceneDirty) this.renderer.shadowMap.needsUpdate = true;
    this._dirty = this._sceneDirty = false;
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame((t) => this._frame(t));
  }
}

export function heatFromReplay(replay, depth = 99) {
  const counts = {};
  replay.customers.forEach(c => { [...c.path, ...(c.leave || [])].forEach(p => { if (Number.isInteger(p[1]) && Number.isInteger(p[2]) && p[2] < depth && p[1] >= 0) { const k = p[1] + ',' + p[2]; counts[k] = (counts[k] || 0) + 1; } }); });
  return counts;
}
export { entryCells };
