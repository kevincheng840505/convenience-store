// 店面格子：設備佔地、取貨格、走道 BFS、配置檢查（純計算，sim 與 3D 畫面共用）
import { FIXTURES } from './data.js';

// rot 0：面向前門（+z），每 +1 轉 90 度
export const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]];
// 轉向後佔幾格 [寬, 深]
export function fixtureSize(f) { const F = FIXTURES[f.type]; return f.rot % 2 === 1 ? [F.d, F.w] : [F.w, F.d]; }
export function footprint(f) {
  const [fw, fd] = fixtureSize(f); const cells = [];
  for (let i = 0; i < fw; i++) for (let j = 0; j < fd; j++) cells.push([f.x + i, f.z + j]);
  return cells;
}
export function accessCells(f) {
  const [fw, fd] = fixtureSize(f); const out = [];
  if (f.rot === 0) for (let i = 0; i < fw; i++) out.push([f.x + i, f.z + fd]);
  if (f.rot === 2) for (let i = 0; i < fw; i++) out.push([f.x + i, f.z - 1]);
  if (f.rot === 1) for (let j = 0; j < fd; j++) out.push([f.x + fw, f.z + j]);
  if (f.rot === 3) for (let j = 0; j < fd; j++) out.push([f.x - 1, f.z + j]);
  return out;
}
export const entryCells = (st) => [[st.door, st.d - 1], [st.door + 1, st.d - 1]];
export const key = (x, z) => x + ',' + z;

export function occupancy(st, ignoreId) {
  const occ = new Map();
  st.fixtures.forEach(f => { if (f.id !== ignoreId) footprint(f).forEach(([x, z]) => occ.set(key(x, z), f.id)); });
  return occ;
}
export function canPlace(st, type, x, z, rot, ignoreId) {
  const f = { type, x, z, rot };
  const occ = occupancy(st, ignoreId);
  const ent = new Set(entryCells(st).map(c => key(...c)));
  for (const [cx, cz] of footprint(f)) {
    if (cx < 0 || cz < 0 || cx >= st.w || cz >= st.d) return '超出店面範圍';
    if (occ.has(key(cx, cz))) return '這裡已經有東西了';
    if (ent.has(key(cx, cz))) return '不能擋住大門';
  }
  const acc = accessCells(f).filter(([ax, az]) => ax >= 0 && az >= 0 && ax < st.w && az < st.d && !occ.has(key(ax, az)));
  if (!acc.length) return '正面被擋住了，客人拿不到';
  return null;
}

// BFS 走道
export function walkGrid(st) {
  const occ = occupancy(st);
  const ok = (x, z) => x >= 0 && z >= 0 && x < st.w && z < st.d && !occ.has(key(x, z));
  return { ok, occ };
}
export function bfs(st, from, grid = walkGrid(st)) {
  const dist = new Map(), prev = new Map(); const q = [from]; dist.set(key(...from), 0);
  for (let h = 0; h < q.length; h++) {
    const [x, z] = q[h]; const d0 = dist.get(key(x, z));
    for (const [dx, dz] of DIRS) {
      const nx = x + dx, nz = z + dz, k = key(nx, nz);
      if (!grid.ok(nx, nz) || dist.has(k)) continue;
      dist.set(k, d0 + 1); prev.set(k, [x, z]); q.push([nx, nz]);
    }
  }
  return { dist, prev };
}
export function pathFrom(b, from, to) {
  const out = []; let cur = to;
  while (cur && key(...cur) !== key(...from)) { out.push(cur); cur = b.prev.get(key(...cur)); }
  return out.reverse();
}

// 店面動線快取：擺設沒變就沿用同一份 BFS 結果（不會進存檔）
const NAV = new WeakMap();
const layoutSig = (st) => `${st.w}x${st.d}/${st.door}|` + st.fixtures.map(f => `${f.id}:${f.type}:${f.x},${f.z},${f.rot}`).join(';');
export function navOf(st) {
  const sig = layoutSig(st); const hit = NAV.get(st);
  if (hit && hit.sig === sig) return hit.nav;
  const grid = walkGrid(st); const entry = entryCells(st)[0];
  const cache = new Map(), acc = new Map();
  // 從某一格出發的 BFS
  const from = (c) => { const k = key(...c); if (!cache.has(k)) cache.set(k, bfs(st, c, grid)); return cache.get(k); };
  // 從某一格走到設備正面，最近的取貨格與距離
  const toFixture = (c, f) => {
    const k = key(...c) + '>' + f.id;
    if (!acc.has(k)) {
      const { dist } = from(c); let cell = null, d = 1e9;
      accessCells(f).forEach(a => { const n = dist.get(key(...a)); if (n != null && n < d) { d = n; cell = a; } });
      acc.set(k, { cell, d });
    }
    return acc.get(k);
  };
  // 從某一格走到大門：所有離店的人共用「從大門出發」的那一次 BFS，倒著走回去
  const toEntry = (c) => {
    const { dist, prev } = from(entry); if (!dist.has(key(...c))) return [entry];
    const out = []; for (let p = prev.get(key(...c)); p; p = prev.get(key(...p))) out.push(p);
    return out;
  };
  const nav = { grid, entry, from, toFixture, toEntry };
  NAV.set(st, { sig, nav }); return nav;
}

export function counterNear(st, f) {
  const counters = st.fixtures.filter(c => FIXTURES[c.type].isCounter);
  const cc = new Set(counters.flatMap(c => footprint(c).map(p => key(...p))));
  return footprint(f).some(([x, z]) => DIRS.some(([dx, dz]) => cc.has(key(x + dx, z + dz))));
}

export function checkLayout(st) {
  const problems = [];
  const nav = navOf(st); const b = nav.from(nav.entry);
  const reach = (f) => accessCells(f).some(c => b.dist.has(key(...c)));
  const counters = st.fixtures.filter(f => FIXTURES[f.type].isCounter);
  if (!counters.length) problems.push('還沒有收銀櫃台，沒辦法結帳');
  const bad = [];
  st.fixtures.forEach(f => {
    if (!reach(f)) { bad.push(f.id); problems.push(`${FIXTURES[f.type].name}被擋住了，客人走不到`); }
    else if (FIXTURES[f.type].needCounter && !counterNear(st, f)) { bad.push(f.id); problems.push(`${FIXTURES[f.type].name}要緊貼櫃台，店員才顧得到`); }
  });
  if (!st.fixtures.some(f => f.slots.some(Boolean))) problems.push('店裡沒有任何商品陳列');
  return { ok: !problems.length, problems, bad, dist: b.dist };
}

// 動線熱度：每一格被走過幾次；depth 以外（店外）與非整數位置不算
export function heatFromReplay(replay, depth = 99) {
  const counts = {};
  replay.customers.forEach(c => { [...c.path, ...(c.leave || [])].forEach(p => { if (Number.isInteger(p[1]) && Number.isInteger(p[2]) && p[2] < depth && p[1] >= 0) { const k = p[1] + ',' + p[2]; counts[k] = (counts[k] || 0) + 1; } }); });
  return counts;
}
