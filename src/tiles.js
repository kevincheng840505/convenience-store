// 真實地圖圖磚的下載與快取。來源是 OpenFreeMap（免費、不用金鑰，資料來自 OpenStreetMap），
// 看過的圖磚存在瀏覽器的 Cache Storage，之後離線也看得到。只下載玩家看到的範圍，不預先抓整個城市。
const HOST = 'https://tiles.openfreemap.org/planet';
const CACHE = 'xk-map-tiles-v1'; // 名字不能用 sw.js 的 PREFIX 開頭，不然更新版本時會被清掉
const MAX_TILES = 240, PARALLEL = 4, TIMEOUT = 15000;
export const ATTRIBUTION = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

async function get(url) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), TIMEOUT);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok && r.status !== 404 && r.status !== 204) throw new Error('HTTP ' + r.status); return r; } finally { clearTimeout(t); }
}
let template = null;
// 圖磚網址每週換一次版本，要先從 TileJSON 查目前的網址；查不到就用「最新版」的固定網址
function tileUrl() {
  return template ||= get(HOST).then(r => r.json()).then(j => { const u = j.tiles?.[0]; if (typeof u !== 'string' || !u.startsWith('https://')) throw new Error('TileJSON'); return u; })
    .catch(() => { template = null; return HOST + '/latest/{z}/{x}/{y}.pbf'; });
}
const store = async () => { try { return typeof caches === 'undefined' ? null : await caches.open(CACHE); } catch (e) { return null; } };
let active = 0, puts = 0; const queue = [];
function pump() {
  while (active < PARALLEL && queue.length) { const j = queue.shift(); if (j.dead?.()) { j.no(new Error('不需要了')); continue; } active++; load(j).then(j.ok, j.no).finally(() => { active--; pump(); }); }
}
async function load({ z, x, y }) {
  const key = `https://map-tiles.invalid/${z}/${x}/${y}`; const c = await store();
  const hit = c && await c.match(key).catch(() => null); if (hit) return new Uint8Array(await hit.arrayBuffer());
  const url = (await tileUrl()).replace('{z}', z).replace('{x}', x).replace('{y}', y);
  const r = await get(url); if (r.status !== 200) return new Uint8Array(0);
  const buf = await r.arrayBuffer();
  if (c) { c.put(key, new Response(buf)).catch(() => {}); if (++puts % 40 === 1) trim(c); }
  return new Uint8Array(buf);
}
async function trim(c) { try { const k = await c.keys(); await Promise.all(k.slice(0, Math.max(0, k.length - MAX_TILES)).map(q => c.delete(q))); } catch (e) { /* 清不掉就算了 */ } }
// dead：輪到它下載時如果已經不需要（鏡頭移走了）就跳過
export const fetchTile = (z, x, y, dead) => new Promise((ok, no) => { queue.push({ z, x, y, dead, ok, no }); pump(); });
