// 介面與遊戲流程
import * as G from './sim.js';
import { CUSTOMER_TYPES, PRODUCTS, PROD, FIXTURES, CAT_NAMES, DISTRICTS, TRAITS, SHIFTS, MIN_WAGE, WEATHER, DIFFICULTY, RIVAL_NAME, TIER_MULT, ACHIEVEMENTS, QUEST_TEMPLATES,
  COINS, DECOR, DECOR_RULES, SIGN_COLORS, UNIFORMS, LEVEL_BONUS,
  SERVICES, SERVICE_RULES, SPECIALTIES, JOB_ADS, MANAGER_RULES, RETIRE_WEEKS, DISTRICT_TITLES, DISTRICT_TITLE_RULES, STAMP_RULES, CHALLENGE_GOALS, CHALLENGE_RULES, TUTORIAL, COIN_EXCHANGE, BUYOUT_RULES, PROMOS, PROMO_RULES, RIVAL_MOVES, RIVAL_RULES } from './data.js';
import { ATTRIBUTION } from './tiles.js';
import { CITIES, CITY_IDS, HOME_CITY, landmarksOf, nearestCell, TAIWAN_OUTLINE, UNLOCK_RESERVE, overviewXY } from './cities.js';
import { World, heatFromReplay } from './render3d.js';
import { nearbyLots } from './geo.js';
import { serialize, parseSave, loadSave, corruptKeys } from './save.js';
import * as M from './meta.js';
import * as SL from './slots.js';
import * as CH from './challenge.js';
import * as SND from './sound.js';
import { lineChart, bindChart } from './chart.js';
import { personCard } from './person.js';

const QUALITY = 'xiangkou-3d-quality';
let S = null;
const ui = { view: 'city', sel: 0, lot: null, tab: 'fixture', tool: null, fix: null, running: false, speed: 1, heat: false, diff: 'mom', replays: {}, sheet: false, mobile: false, bannerOff: -1,
  slot: 0, main: null, spot: null, simpleMap: false, mapState: null, influence: false, crowd: false, picks: [], slotsOpen: false, bookTab: 'goods', staffView: 'team' };
const $ = (q) => document.querySelector(q);
const esc = (t) => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => (n < 0 ? '-$' : '$') + G.fmt(Math.abs(n));
const pips = (n) => Array.from({ length: 5 }, (_, i) => `<span class="pip ${i < n ? 'on' : ''}"></span>`).join('');
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
const MOOD = { happy: '😄 很滿意', ok: '🙂 還可以', pricey: '💸 嫌貴', out: '😞 缺貨', angry: '💢 排太久', none: '😐 沒想要的' };

// 存檔：一般遊戲寫到目前的存檔槽；每週挑戰寫到自己的 key（不碰主存檔）
function save() {
  try { if (S.challenge) localStorage.setItem(CH.CH_KEY, serialize(S)); else SL.writeSlot(localStorage, ui.slot, serialize(S)); } catch (e) { /* 沒有 localStorage 也能玩 */ }
}
// 每營業一週自動備份一次（最近 3 份；挑戰不備份）
function autoBackup() { if (S.challenge) return; try { SL.backup(localStorage, ui.slot, serialize(S)); } catch (e) { /* 存不下就算了 */ } }
const inChallenge = () => !!S?.challenge;
// 挑戰中不動用簽到存下來的裝飾點（meta），只能用這局自己的
const metaFor = () => inChallenge() ? null : META;
// 每日簽到（獨立的 meta 存檔，跟著真實日期）
const memStore = { getItem: () => null, setItem() {} };
const metaStorage = () => { try { return localStorage; } catch (e) { return memStore; } };
const META = M.loadMeta(metaStorage());
function metaSave() { M.saveMeta(metaStorage(), META); }
function metaTrack(event, n = 1) {
  const done = M.track(META, M.dateKey(), event, n); metaSave();
  done.forEach(T => toast(`📅 每日任務「${T.name}」完成，到簽到領裝飾點`));
}
// 真實日期的氛圍（現實 12 月～1/7）：只換外觀（燈飾、配色），經營數字只看遊戲內的月份
const REAL = G.realSeason();
document.body.classList.toggle('winter', REAL.winter);
// 教學還沒做完、也還沒開過張：簽到、挑戰、節慶這些先收起來，等玩過一輪再出現
const rookie = () => !!S && !S.challenge && !S.tutorial.done && S.day === 0;
function seasonNotice() {
  if (rookie()) return;
  if (!M.seasonNotice(META, REAL.key)) return; metaSave();
  modal('❄️ 冬季氛圍', `<p>現實世界現在是 <b>${REAL.label}</b>，店門口和城市裡的店都掛上了燈串。</p>
    <p class="hint">這只是外觀，跟著<b>真實日期</b>；冬至、聖誕、跨年的<b>商品加成、人流、季節任務</b>只看<b>遊戲內的月份與週次</b>（12 月第 3 週冬至、第 4 週聖誕、1 月第 1 週跨年）。</p>`);
}
// 招牌色（隨品牌等級或自選）、制服色、冬季燈飾交給 3D
function applyLook() { if (S && W3) W3.setLook({ sign: G.signColor(S), uniform: G.uniformColor(S), winter: REAL.winter }); }
// 介面的配色跟著玩家的招牌走；招牌色太亮時壓深一點，白字才看得清楚（對比至少 4.5）
function applyBrand(sc = S ? G.signColor(S) : SIGN_COLORS.green) {
  const rgb = [1, 3, 5].map(i => parseInt(sc.main.slice(i, i + 2), 16)); const lum = (c) => c.reduce((a, v, i) => a + [0.2126, 0.7152, 0.0722][i] * ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), 0);
  const mul = (k) => rgb.map(v => v * k); let k = 1; while (k > 0.3 && 1.05 / (lum(mul(k)) + 0.05) < 4.5) k -= 0.03;
  const css = (c) => `rgb(${c.map(Math.round).join(',')})`; const R = document.documentElement.style;
  R.setProperty('--brand', css(mul(k))); R.setProperty('--brand-deep', css(mul(k * 0.78))); R.setProperty('--brand-ink', css(mul(k * 0.85))); R.setProperty('--brand-soft', css(rgb.map(v => 255 - (255 - v) * 0.11))); R.setProperty('--accent', sc.accent);
  document.querySelector('meta[name="theme-color"]').content = css(mul(k));
}
const seasonText = (p) => p.season ? `${p.season.join('、')} 月` : '';
function load() { try { ui.slot = SL.activeSlot(localStorage); return loadSave(localStorage, Date.now(), SL.SLOT_KEYS[ui.slot]); } catch (e) { return { status: 'none' }; } }
function corruptList() { try { return corruptKeys(localStorage); } catch (e) { return []; } }
function download(name, text) { downloadBlob(name, new Blob([text], { type: 'application/json' })); }
function downloadBlob(name, blob) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// 訊息排成一疊（最多三則），連著來也不會互相蓋住
function toast(m) {
  let box = $('#toasts'); if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('role', 'status'); document.body.appendChild(box); }
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = m; box.appendChild(d); while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => { d.style.opacity = 0; setTimeout(() => d.remove(), 350); }, 1900);
}
function act(err, ok) { if (err) toast('⚠️ ' + err); else if (ok) toast(ok); refresh(); save(); }
const store = () => S.stores[ui.sel] || S.stores[0];

function modal(title, html, buttons = [{ t: '好', primary: true }]) {
  return new Promise(res => {
    const m = $('#modal'); m.classList.remove('opening');
    m.innerHTML = `<div class="win" role="dialog" aria-modal="true"><div class="title">${title}</div><div class="body">${html}</div><div class="foot"></div></div>`;
    buttons.forEach((b, i) => { const el = document.createElement('button'); el.textContent = b.t; if (b.primary) el.className = 'primary'; el.onclick = () => { m.classList.remove('show'); res(i); }; m.querySelector('.foot').appendChild(el); });
    m.classList.add('show'); m.querySelector('.foot button:last-child')?.focus();
  });
}

// ================= 手機排版 =================
// 窄螢幕（直向）或矮螢幕（橫向）都算手機：管理面板改成可收合，觸控擺設要多按一下確認
const MQ = matchMedia('(max-width: 760px), (max-height: 520px)');
const TOUCH = matchMedia('(pointer: coarse)').matches;
ui.mobile = MQ.matches;
function layout() {
  document.body.classList.toggle('mobile', ui.mobile); document.body.classList.toggle('in-city', ui.view === 'city' && !!S);
  document.body.classList.toggle('sheet-open', !ui.mobile || ui.sheet);
  const stage = $('#stage'); stage.style.top = $('#hdr').offsetHeight + 'px';
  document.body.classList.toggle('land', ui.mobile && stage.clientWidth > stage.clientHeight);
  document.body.classList.toggle('tools-on', !$('#tools').classList.contains('hidden'));
  stage.style.setProperty('--bh', $('#bottom').offsetHeight + 'px');
  if (!W3) return;
  // 量出各面板蓋住畫面的範圍，讓 3D 鏡頭對準沒被擋住的地方
  const R = stage.getBoundingClientRect(); const I = { l: 0, r: 0, t: 0, b: 0 };
  ['#tools', '#side', '#bottom', '#banner'].forEach(q => {
    const el = $(q); if (!el || el.classList.contains('hidden')) return;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    const tall = r.height > R.height * 0.55, wide = r.width > R.width * 0.55;
    const cx = (r.left + r.right) / 2 - R.left, cy = (r.top + r.bottom) / 2 - R.top;
    if (tall && !wide) { if (cx < R.width / 2) I.l = Math.max(I.l, r.right - R.left); else I.r = Math.max(I.r, R.right - r.left); }
    else if (wide && !tall) { if (cy < R.height / 2) I.t = Math.max(I.t, r.bottom - R.top); else I.b = Math.max(I.b, R.bottom - r.top); }
  });
  const bn = $('#banner'); if ($('#mapbar')) $('#mapbar').style.top = (bn && !bn.classList.contains('hidden') && bn.offsetHeight ? bn.offsetTop + bn.offsetHeight + 6 : 8) + 'px';
  W3.setInsets(I);
}
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('header')) document.body.classList.remove('menu-open'); });
MQ.addEventListener('change', () => { ui.mobile = MQ.matches; if (S) refresh(); else layout(); });
window.addEventListener('resize', () => layout());

// ================= 3D =================
let W3;
function initWorld() {
  W3 = new World($('#view'));
  try { W3.setQuality(localStorage.getItem(QUALITY) === 'low' ? 'low' : 'high'); } catch (e) { W3.setQuality('high'); }
  $('#loading').remove();
  W3.handlers.lot = (id) => {
    ui.lot = id; ui.spot = null; ui.sheet = true; showCity();
    const l = G.lotById(S, id); if (ui.mobile && l && ui.simpleMap) { const c = nearestCell(l); W3.focus(c.x * 3.2, c.y * 3.2); }
  };
  // 真實地圖：點街上任何一點 → 算出那裡的地段；拉太遠時先飛近
  W3.handlers.spot = async (x, z) => {
    const map = W3.map; if (ui.running) return;
    if (map.isFar()) { W3.flyTo(x, z, 110); return toast('🔍 靠近一點再選位置'); }
    const turn = ui.spotTurn = (ui.spotTurn || 0) + 1; const r = await map.spot(x, z);
    if (turn !== ui.spotTurn || W3.map !== map || ui.view !== 'city' || ui.simpleMap) return;
    if (r.err) { toast('⚠️ ' + r.err); return; }
    ui.spot = { ...r, map }; ui.lot = null; ui.sheet = true; showCity(); W3.flyTo(r.at.x, r.at.z);
  };
  W3.handlers.mapStatus = (st) => {
    const was = ui.mapState; ui.mapState = st; renderMapBar();
    if (st.bad && !st.any && !st.busy && !(was?.bad && !was.any)) toast('⚠️ 真實地圖載入失敗，可以重試或先用簡易地圖');
  };
  W3.handlers.person = (w) => idlePerson(w);
  W3.handlers.preview = () => renderTools();
  W3.handlers.validate = (tool) => G.canPlace(store(), tool.type, tool.x, tool.z, tool.rot, tool.kind === 'move' ? tool.fid : undefined);
  W3.handlers.place = (tool) => {
    const st = store();
    if (tool.kind === 'move') {
      const err = G.moveFixture(st, tool.fid, tool.x, tool.z, tool.rot);
      if (err) return toast('⚠️ ' + err);
      ui.fix = tool.fid; setTool(null); return act(null, '移好了');
    }
    const err = G.placeFixture(S, st, tool.type, tool.x, tool.z, tool.rot);
    if (err) return toast('⚠️ ' + err);
    ui.fix = st.fixtures[st.fixtures.length - 1].id; ui.tab = 'fixture';
    save(); redrawStore(); refresh();
  };
  W3.handlers.pickFixture = (fid) => { if (ui.running) return; ui.fix = fid; if (fid) { ui.tab = 'fixture'; ui.sheet = true; } W3.selected = fid; redrawStore(); refresh(); };
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (ui.running && !$('#modal').classList.contains('show')) { if (e.key === ' ') { e.preventDefault(); setPause(!ui.paused); } const v = { 1: 1, 2: 3, 3: 10 }[e.key]; if (v) document.querySelector(`[data-speed="${v}"]`)?.click(); }
    if ((e.key === 'r' || e.key === 'R') && ui.tool) { ui.tool.rot = (ui.tool.rot + 1) % 4; W3.setTool(ui.tool); }
    if (e.key === 'Escape') { setTool(null); refresh(); }
  });
}
function setTool(t) { ui.tool = t; W3.setTool(t); }
function showCity() { ui.view = 'city'; setTool(null); refresh(); applyLook(); 
  if (ui.spot && ui.spot.lot.city !== S.cities.current) ui.spot = null;
  if (ui.simpleMap) { ui.spot = null; W3.setInfluence(ui.influence ? G.influence(S, S.cities.current).cells : null); W3.showCity(S, ui.lot); } else W3.showMap(S, { ghost: ui.spot?.lot, areas: ui.influence }); W3.map?.setCrowd(!!ui.crowd && !ui.simpleMap);
  renderMapBar(); layout();
}
// 地圖角落的控制列：載入狀態、縮放、切換真實／簡易地圖、資料來源（授權規定要標示）
function renderMapBar() {
  let el = $('#mapbar'); if (!el) { el = document.createElement('div'); el.id = 'mapbar'; $('#stage').appendChild(el); }
  el.classList.toggle('hidden', !S || ui.view !== 'city'); if (!S || ui.view !== 'city') return;
  const st = ui.mapState || {}; const real = !ui.simpleMap;
  el.innerHTML = `<div class="mapbtns">${real ? `<div class="zoom"><button id="zin" aria-label="拉近">＋</button><button id="zout" aria-label="拉遠">－</button></div><button id="zall">全市</button><button id="heatmap" class="${ui.crowd ? 'on' : ''}" aria-pressed="${!!ui.crowd}">人潮</button>` : ''}<button id="mapmode">${real ? '簡易地圖' : '真實地圖'}</button></div>
    ${real && ui.crowd ? `<div class="heatkey">${W3.map?.isFar() ? '拉近一點才看得到街邊人潮' : '人少 <i></i> 人多'}</div>` : ''}
    ${real && st.busy ? '<div class="mapst">載入街道中…</div>' : ''}${real && st.bad && !st.busy ? '<div class="mapst bad">⚠️ 有些街道載不到 <button class="small" id="mapretry">重試</button></div>' : ''}
    ${real ? `<div class="attrib">${ATTRIBUTION}</div>` : ''}`;
  $('#mapmode').onclick = () => { if (ui.running) return; ui.simpleMap = !ui.simpleMap; ui.lot = null; ui.spot = null; showCity(); };
  if (!real) return;
  const zoom = (k) => { const t = W3.controls.target; W3.flyTo(t.x, t.z, Math.max(12, Math.min(2100, W3.map.dist() * k))); };
  $('#heatmap').onclick = () => { ui.crowd = !ui.crowd; W3.map.setCrowd(ui.crowd); if (ui.crowd && W3.map.isFar()) { const t = W3.controls.target; W3.flyTo(t.x, t.z, 110); } renderMapBar(); };
  $('#zin').onclick = () => zoom(0.55); $('#zout').onclick = () => zoom(1.8);
  $('#zall').onclick = () => { const [x, z] = W3.map.P.toWorld(CITIES[S.cities.current].lat, CITIES[S.cities.current].lng); W3.flyTo(x, z, 1500); };
  if ($('#mapretry')) $('#mapretry').onclick = () => { W3.map.tiles.forEach(t => { if (t.err) t.err = -1e9; }); W3.map.update(); };
}
function showStore() {
  if (!S.stores.length) return showCity();
  if (ui.view !== 'store') ui.sheet = false;
  ui.view = 'store'; renderMapBar(); W3.selected = ui.fix; refresh(); applyLook(); W3.showStore(S, store()); redrawStore();
  const team = store().schedule[0].map(id => S.staff.find(p => p.id === id)).filter(Boolean);
  W3.placeStaff(team.map(p => ({ id: p.id, name: p.name, look: p.look })));
  refresh();
}
function redrawStore() {
  if (ui.view !== 'store') return;
  const chk = G.checkLayout(store()); W3.selected = ui.fix; W3.renderFixtures(chk.bad);
  const rp = ui.replays[store().id]; W3.showHeat(ui.heat && rp ? heatFromReplay(rp, store().d) : null);
}

// ================= 標題 =================
// 標題背景：夜裡的公寓天際線（窗戶亮不亮固定，每次看都一樣）
function skyline() {
  let h = 7; const rnd = () => (h = (h * 16807) % 2147483647) / 2147483647; let far = '', near = '', win = '';
  for (let x = -10; x < 1200;) { const w = 34 + rnd() * 50, t = 210 + rnd() * 120; far += `M${x | 0} 500V${t | 0}h${w | 0}V500z`; x += w + 2; }
  far += 'M742 500V190l8-16h34l8 16v-28l-7-14h-36l-7 14v-28l7-14h-20l3-34h2v-30h3v30h2l3 34z';
  for (let x = -10; x < 1200;) {
    const w = 70 + rnd() * 70, t = 300 + rnd() * 90; near += `M${x | 0} 500V${t | 0}h${w | 0}V500z`;
    if (rnd() > 0.4) near += `M${(x + w * 0.6) | 0} ${t | 0}v-20h18v20z`; // 頂樓水塔
    for (let y = t + 14; y < 490; y += 24) for (let q = x + 10; q < x + w - 14; q += 21) if (rnd() > 0.66) win += `M${q | 0} ${y | 0}h11v13h-11z`;
    x += w + 3;
  }
  return `<svg class="skyline" viewBox="0 0 1200 500" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path d="${far}" fill="#24345f"/><path d="${near}" fill="#121d3a"/><path d="${win}" fill="#ffd98a"/></svg>`;
}
function title() {
  const saved = load(); const has = saved.state || null; const bad = corruptList();
  applyBrand(has ? G.signColor(has) : undefined);
  $('#modal').innerHTML = `${skyline()}<div class="shopfront"><div class="fascia"><span class="h24">24H</span><h1>巷口便利王</h1></div>
    <div class="glass"><p class="lead">在真實的城市裡找地方，蓋一家你自己的便利商店。</p>
    <div class="start">${has ? `<button class="primary" id="cont">繼續經營「${esc(has.brand)}」<br><small>${G.dateText(has)}・${money(has.cash)}</small></button>` : ''}</div>
    <div class="namebox"><label for="brand">招牌要寫什麼？</label><input id="brand" maxlength="8" value="晴天便利"></div>
    <div class="diffs">${Object.entries(DIFFICULTY).map(([k, d]) => `<button data-d="${k}" class="${k === ui.diff ? 'on' : ''}">${d.name}<br><small>資金 ${G.fmt(d.cash)}</small></button>`).join('')}</div>
    <div class="start"><button class="${has ? '' : 'primary'}" id="new">${has ? '開新遊戲' : '開店去'}（槽 ${ui.slot + 1}）</button></div>
    ${saved.status === 'corrupt' ? `<p class="neg">⚠ 上次的存檔讀不出來：${esc(saved.error)}。${saved.backedUp ? '損毀的檔案已經保留備份，可以放心開新遊戲。' : '<b>備份失敗，開新遊戲會蓋掉它，請先下載損毀檔。</b>'}</p>` : ''}
    <details ${ui.slotsOpen ? 'open' : ''} id="slots"><summary>存檔槽與備份</summary>
    <div class="row">${has ? '<button class="small" id="export">匯出存檔</button>' : ''}<button class="small" id="import">匯入存檔</button><input type="file" id="importFile" accept=".json,application/json" hidden>${saved.status === 'corrupt' || bad.length ? '<button class="small" id="getBad">下載損毀檔</button>' : ''}</div>
    ${slotsHtml()}</details>
    <details><summary>怎麼玩</summary><p>選地段、自己擺貨架、挑店員，跟${RIVAL_NAME}拚生意。每個營業日代表一週，四週一個月；<b>連續兩個月大虧或三個月虧損就破產</b>。</p>
    <p class="hint">${TOUCH ? '店裡：單指拖曳旋轉視角，雙指捏合縮放。擺貨架時先點地板預覽，再按「✔ 放這裡」。地圖：單指拖曳移動，雙指縮放旋轉。' : '店裡：左鍵拖曳旋轉、右鍵平移、滾輪縮放，擺設時按 R 旋轉。地圖：左鍵拖曳移動、右鍵旋轉。'}</p></details>
  </div></div>`;
  $('#slots').ontoggle = (e) => { ui.slotsOpen = e.target.open; };
  $('#modal').classList.add('opening');
  $('#modal').classList.add('show');
  document.querySelectorAll('.diffs button').forEach(b => b.onclick = () => { ui.diff = b.dataset.d; document.querySelectorAll('.diffs button').forEach(x => x.classList.toggle('on', x === b)); });
  bindSlots();
  $('#new').onclick = async () => {
    const brand = $('#brand').value.trim() || '晴天便利';
    if (has && await modal('開新遊戲', `槽 ${ui.slot + 1} 現在是「${esc(has.brand)}」（${G.dateText(has)}），開新遊戲會蓋掉它。<br><span class="hint">要保留的話先按「複製到…」存到別的槽；最近 3 次營業的自動備份也還在。</span>`, [{ t: '取消' }, { t: '蓋掉並開新遊戲', primary: true }]) !== 1) return title();
    G.seed((Date.now() ^ (Math.random() * 2 ** 31)) >>> 0);
    S = G.newGame(brand, ui.diff); ui.sel = 0; ui.lot = null; ui.spot = null; ui.picks = []; ui.replays = {};
    $('#modal').classList.remove('show'); save(); showCity();
    modal('阿福伯', `<p>少年仔，我是在<b>台北</b>住了四十年的<b>阿福伯</b>。在地圖上<b>點一條街邊</b>，我幫你看看那裡是什麼樣的客人。</p><p class="hint">藍色招牌的是${RIVAL_NAME}，別開在它隔壁。</p>`, [{ t: '去找地方', primary: true }]);
  };
  if (has) { $('#cont').onclick = () => resume(has); $('#export').onclick = () => download(`巷口便利王-${has.year}年${has.month}月第${has.week}週.json`, serialize(has)); }
  if ($('#getBad')) $('#getBad').onclick = () => download('巷口便利王-損毀存檔.json', saved.status === 'corrupt' ? saved.raw : localStorage.getItem(bad[bad.length - 1]));
  $('#import').onclick = () => $('#importFile').click();
  $('#importFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importSave(f, !!has); };
}
// ---------- 存檔槽（3 槽＋自動備份） ----------
const when = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function slotsHtml() {
  let list = [], baks = []; try { list = SL.listSlots(localStorage); baks = SL.listBackups(localStorage); } catch (e) { return ''; }
  const row = (x) => `<div class="card slotcard ${x.i === ui.slot ? 'curslot' : ''}"><b>槽 ${x.i + 1}</b>${x.i === ui.slot ? ' <span class="tag">使用中</span>' : ''}
    ${x.empty ? '<span class="hint">空的</span>' : x.corrupt ? `<span class="neg">讀不出來：${esc(x.error)}</span>` : `${esc(x.brand)}・${x.date}・${money(x.cash)}・${x.stores} 家店${x.cities > 1 ? `・${x.cities} 城` : ''}`}<br>
    ${x.i === ui.slot ? '' : `<button class="small" data-slotuse="${x.i}">切換到這槽</button>`}
    ${x.ok ? `<select data-slotcopy="${x.i}" aria-label="把槽 ${x.i + 1} 複製到"><option value="">複製到…</option>${list.filter(y => y.i !== x.i).map(y => `<option value="${y.i}">槽 ${y.i + 1}${y.empty ? '（空）' : '（會覆蓋）'}</option>`).join('')}</select>` : ''}
    ${x.empty ? '' : `<button class="small danger" data-slotdel="${x.i}">刪除</button>`}</div>`;
  return `<h4>存檔槽（存在這台裝置，沒有雲端）</h4>${list.map(row).join('')}
    ${baks.length ? `<h4>自動備份（每營業一週備份一次，留最近 ${SL.BACKUP_N} 份）</h4>${baks.map(b => `<div class="row">${when(b.at)}・槽 ${b.slot + 1}・${b.ok ? `${esc(b.brand)} ${b.date}` : '<span class="neg">壞掉</span>'} ${b.ok ? `<button class="small" data-bakrestore="${b.k}">還原到槽 ${ui.slot + 1}</button>` : ''}</div>`).join('')}` : ''}`;
}
function bindSlots() {
  const m = $('#modal');
  m.querySelectorAll('[data-slotuse]').forEach(b => b.onclick = () => { SL.setActive(localStorage, +b.dataset.slotuse); title(); });
  m.querySelectorAll('[data-slotcopy]').forEach(sel => sel.onchange = async () => {
    const from = +sel.dataset.slotcopy, to = +sel.value; if (sel.value === '') return;
    const dst = SL.slotInfo(localStorage, to);
    if (!dst.empty && await modal('複製存檔', `槽 ${to + 1} 已經有存檔，確定要用槽 ${from + 1} 覆蓋嗎？`, [{ t: '取消' }, { t: '覆蓋', primary: true }]) !== 1) return title();
    const e = SL.copySlot(localStorage, from, to); toast(e ? '⚠️ ' + e : `已複製到槽 ${to + 1}`); title();
  });
  m.querySelectorAll('[data-slotdel]').forEach(b => b.onclick = async () => {
    const i = +b.dataset.slotdel;
    if (await modal('刪除存檔', `確定刪除槽 ${i + 1} 的存檔？<br><span class="hint">刪了就沒了（自動備份如果還在，可以從備份還原）。</span>`, [{ t: '取消' }, { t: '刪除', primary: true }]) === 1) { SL.deleteSlot(localStorage, i); toast(`槽 ${i + 1} 已刪除`); }
    title();
  });
  m.querySelectorAll('[data-bakrestore]').forEach(b => b.onclick = async () => {
    const cur = SL.slotInfo(localStorage, ui.slot);
    if (!cur.empty && await modal('從備份還原', `會用這份備份覆蓋槽 ${ui.slot + 1} 目前的存檔，確定嗎？`, [{ t: '取消' }, { t: '還原', primary: true }]) !== 1) return title();
    const e = SL.restoreBackup(localStorage, +b.dataset.bakrestore, ui.slot); toast(e ? '⚠️ ' + e : '已從備份還原'); title();
  });
}
function resume(state) { S = state; G.ensureQuests(S); $('#modal').classList.remove('show'); ui.sel = 0; ui.lot = null; ui.spot = null; ui.fix = null; ui.replays = {}; S.stores.length ? showStore() : showCity(); seasonNotice(); if (!$('#modal').classList.contains('show')) eventModal(); }
async function importSave(file, overwrite) {
  let r; try { r = parseSave(await file.text()); } catch (e) { r = { ok: false, error: '檔案讀不出來' }; }
  if (!r.ok) { toast('⚠️ 匯入失敗：' + r.error); return; } // 匯入失敗不影響原本的進度
  if (overwrite && await modal('匯入存檔', `要用「${esc(r.state.brand)}」（${G.dateText(r.state)}）取代目前的進度嗎？`, [{ t: '取消' }, { t: '取代', primary: true }]) !== 1) return title();
  resume(r.state); save(); toast('存檔匯入完成');
}

// ================= 主介面 =================
function refresh() {
  if (!S) return;
  applyBrand(); document.body.classList.remove('menu-open');
  $('#hdr').innerHTML = headerHtml(); bindHeader();
  renderTools(); renderSide(); renderBottom(); renderBanner(); renderGuide(); layout();
}
function headerHtml() {
  const now = ui.running && ui.today; const W = WEATHER[now ? now.weather : S.weather]; const fs = now ? [] : G.activeFestivals(S); const B = G.brandLevelInfo(S); const C = CITIES[S.cities.current];
  const wx = `${W.icon} ${W.name}${fs.map(f => `・${f.icon}${f.name}`).join('')}`; const signed = META.last === M.dateKey();
  const pick = S.stores.length > 1 || (S.stores.length && !ui.mobile) ? `<select id="pickStore" aria-label="選擇店面">${S.stores.map((st, i) => `<option value="${i}" ${i === ui.sel ? 'selected' : ''}>${esc(G.storeName(S, st))}</option>`).join('')}</select>` : '';
  const daily = S.challenge || rookie() ? '' : `<button id="daily" title="每日簽到與每日任務（只給裝飾點）">📅 簽到${signed ? '' : ' <i class="dot"></i>'} 🔥${M.streakNow(META, M.dateKey())}</button>`;
  return `<div class="logo">${esc(S.brand)}</div>
    <div class="when">${now ? now.date : G.dateText(S)}<small>${wx}</small></div>
    <div class="cash ${S.cash < 0 ? 'low' : ''}" title="現金">${money(S.cash)}</div>
    <div class="stat" title="品牌經驗 ${B.xp}${B.max ? '' : `／下一級 ${B.next}`}">Lv ${B.lv} ${B.title}<small>${S.stores.length} 家店・${S.staff.length} 位店員</small></div>
    ${S.lossStreak ? '<div class="stat warnst">上月虧損</div>' : ''}
    ${S.challenge ? `<div class="stat chal">🏁「${CHALLENGE_GOALS[S.challenge.goal].name}」第 ${Math.min(S.challenge.weeks, CH.weeksPlayed(S) + 1)}/${S.challenge.weeks} 週・${chScore(S.challenge.goal, S.challenge.best)}</div>` : ''}
    <div class="sp"></div>
    <div class="seg"><button id="toCity" class="${ui.view === 'city' ? 'on' : ''}" title="目前城市：${C.name}">地圖</button>${S.stores.length ? `<button id="toStore" class="${ui.view === 'store' ? 'on' : ''}">店內</button>` : ''}</div>
    ${ui.mobile ? '' : pick + daily}
    <button id="menu" aria-label="更多功能" aria-expanded="false">☰${ui.mobile && daily && !signed ? ' <i class="dot"></i>' : ''}</button>
    <div class="more"><div class="stat">${ui.mobile ? `<b>${esc(S.brand)}</b>・` : ''}Lv ${B.lv} ${B.title}<br>${S.stores.length} 家店・${S.staff.length} 位店員<br>${wx}</div>
    ${ui.mobile ? pick + daily : ''}${S.challenge ? '<button id="chQuit" title="放棄這次挑戰，回主存檔">🏳️ 結束挑戰</button>' : rookie() ? '' : `<button id="chal" title="每週挑戰：照真實週次，大家同一個題目，成績記在本機排行榜">🏁 挑戰</button><button id="shop" title="裝飾商店：用裝飾點、雪花幣、福袋券換裝飾與外觀">🛍️ 裝飾</button><button id="overview2" title="台灣概覽：切換或解鎖城市">🗺️ 換城市</button>`}
    <button id="settings" title="音樂、音效、畫質">⚙️ 設定</button><button id="share" title="下載一張經營成績分享圖（PNG）">📸 分享</button><button id="help">說明</button><button id="home">回標題</button></div>`;
}
function bindHeader() {
  $('#menu').onclick = (e) => { e.stopPropagation(); $('#menu').setAttribute('aria-expanded', document.body.classList.toggle('menu-open')); };
  $('#toCity').onclick = () => !ui.running && showCity();
  if ($('#toStore')) $('#toStore').onclick = () => !ui.running && showStore();
  if ($('#pickStore')) { $('#pickStore').onchange = (e) => { if (ui.running) return; ui.sel = +e.target.value; ui.fix = null; showStore(); }; }
  $('#settings').onclick = settingsModal;
  $('#help').onclick = help;
  $('#share').onclick = shareImage;
  if ($('#overview2')) $('#overview2').onclick = () => !ui.running && overviewModal();
  if ($('#daily')) $('#daily').onclick = dailyModal;
  if ($('#shop')) $('#shop').onclick = () => !ui.running && shopModal();
  if ($('#chal')) $('#chal').onclick = () => !ui.running && challengeModal();
  if ($('#chQuit')) $('#chQuit').onclick = async () => {
    if (ui.running) return;
    const i = await modal('結束挑戰', '要現在結算這次挑戰嗎？成績照目前最好的那週算，然後回到主存檔。<br><span class="hint">還沒結束的話也可以先回主存檔，挑戰進度會保留，從「🏁 挑戰」繼續。</span>', [{ t: '取消' }, { t: '先回主存檔' }, { t: '結算', primary: true }]);
    if (i === 2) finishChallenge(); else if (i === 1) leaveChallenge();
  };
  $('#home').onclick = async () => { if (ui.running) return; if (S.challenge) { leaveChallenge(); return; } if (await modal('回標題', '進度已自動存檔。', [{ t: '取消' }, { t: '回標題', primary: true }])) title(); };
}

// 設定：營業中也能開（會先暫停）
async function settingsModal() {
  document.body.classList.remove('menu-open'); const was = ui.paused; if (ui.running) setPause(true);
  const vol = (k, name) => `<label class="setrow"><span>${name}</span><input type="range" min="0" max="100" step="5" value="${Math.round(SND.volume(k) * 100)}" data-vol="${k}"><b>${Math.round(SND.volume(k) * 100)}</b></label>`;
  const done = modal('⚙️ 設定', `${vol('music', '🎵 音樂')}${vol('sfx', '🔔 音效')}
    <div class="setrow"><span>🖥️ 畫質</span><span class="seg2">${[['high', '高'], ['low', '省電']].map(([k, n]) => `<button class="small ${W3.quality === k ? 'on' : ''}" data-q="${k}">${n}</button>`).join('')}</span></div>
    <p class="hint">省電：關掉影子和路上的人車、降低解析度，舊手機比較順，也比較不會發燙。</p>
    <p class="hint">鍵盤：空白鍵暫停，1、2、3 切換速度，R 旋轉設備，Esc 取消。</p>`, [{ t: '好', primary: true }]);
  $('#modal').querySelectorAll('[data-vol]').forEach(x => x.oninput = () => { SND.setVolume(x.dataset.vol, x.value / 100); x.nextElementSibling.textContent = x.value; if (x.dataset.vol === 'sfx') SND.play('pay'); });
  $('#modal').querySelectorAll('[data-q]').forEach(x => x.onclick = () => { W3.setQuality(x.dataset.q); try { localStorage.setItem(QUALITY, W3.quality); } catch (e) { /* 記不住就算了 */ } $('#modal').querySelectorAll('[data-q]').forEach(y => y.classList.toggle('on', y === x)); if (!ui.running && S && ui.view === 'store') showStore(); });
  await done; if (ui.running) setPause(!!was);
}

// ---------- 左側：擺設工具 ----------
function toolButton(k) {
  const F = FIXTURES[k];
  const tip = F.service ? `${F.w}×${F.d} 格・${SERVICES[k].desc}${F.fixed ? '・廠商合約：只能移動不能拆' : ''}` : `${F.w}×${F.d} 格，${F.slots} 個陳列位`;
  return `<button class="fx ${F.service ? 'svc' : ''} ${ui.tool?.kind === 'place' && ui.tool.type === k ? 'on' : ''}" data-tool="${k}" title="${tip}">${F.name}<small>${G.fmt(F.cost / 1000)}k</small></button>`;
}
// 正在擺設備時的操作列
function placingBar() {
  // 依最後一次在 3D 畫面上用的是手指／觸控筆還是滑鼠決定（觸控筆電兩種都有）
  const touchTool = W3.lastPointer ? W3.lastPointer !== 'mouse' : TOUCH;
  return `<div class="toolbar">${touchTool
      ? `<span class="hint">${ui.tool.x == null ? '點地板選位置' : W3.ghostErr ? `<span class="neg">${esc(W3.ghostErr)}</span>` : '綠色＝可以放'}</span>
         <button class="small" id="rot">↻ 旋轉</button><button class="small" id="cancelTool">✕ 取消</button>${ui.tool.x != null ? `<button class="small green" id="placeHere" ${W3.ghostErr ? 'disabled' : ''}>✔ 放這裡</button>` : ''}`
      : `<span class="hint">在地板上點一下放置，按 <b>R</b> 旋轉，Esc 取消。</span><button class="small" id="rot">↻ 旋轉</button>`}</div>`;
}
function renderTools() {
  const el = $('#tools');
  if (ui.view !== 'store' || ui.running || (ui.mobile && ui.sheet && ui.tab !== 'fixture')) { el.classList.add('hidden'); return; } // 手機上看別的分頁時收起來，把畫面讓給店面
  el.classList.remove('hidden');
  const st = store(); const chk = G.checkLayout(st);
  el.innerHTML = `<div class="fxwrap"><h4>店面擺設</h4>
    <div class="fxlist"><button class="fx ${!ui.tool ? 'on' : ''}" data-tool="">👆 選取</button>
    ${Object.keys(FIXTURES).filter(k => !FIXTURES[k].service).map(toolButton).join('')}</div>
    <h4>服務設施 <span class="hint">帶來額外客人，每家店每種一台</span></h4>
    <div class="fxlist">${Object.keys(FIXTURES).filter(k => FIXTURES[k].service).map(toolButton).join('')}</div></div>
    ${ui.tool ? placingBar() : ''}
    <div class="row"><button class="small" id="tpl">套用建議配置</button>${S.stores.length > 1 ? '<button class="small" id="copyLay">照別家店擺</button>' : ''}<button class="small ${ui.heat ? 'on' : ''}" id="heat">動線熱度</button></div>
    ${chk.ok ? '<div class="ok">✔ 配置沒問題，可以營業</div>' : chk.problems.map(p => `<div class="warn">⚠ ${esc(p)}</div>`).join('')}
    <div class="hint" style="margin-top:6px">店面 ${st.w}×${st.d} 格・門在前方</div>`;
  bindTools(el, st);
}
function bindTools(el, st) {
  el.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { const k = b.dataset.tool; setTool(k ? { kind: 'place', type: k, rot: 0 } : null); if (k && ui.mobile) ui.sheet = false; refresh(); });
  if ($('#rot')) $('#rot').onclick = () => { ui.tool.rot = (ui.tool.rot + 1) % 4; W3.setTool(ui.tool); renderTools(); };
  if ($('#cancelTool')) $('#cancelTool').onclick = () => { setTool(null); refresh(); };
  if ($('#placeHere')) $('#placeHere').onclick = () => { W3.handlers.place(ui.tool); renderTools(); };
  $('#tpl').onclick = () => applyTemplate(st);
  if ($('#copyLay')) $('#copyLay').onclick = async () => {
    const list = S.stores.filter(o => o !== st && o.fixtures.length); if (!list.length) return toast('別家店也還是空的');
    const i = await modal('照別家店擺', `<p>選一家店，把它的設備、商品和售價搬過來。</p>${st.fixtures.length ? '<p class="hint">這家店目前的設備會全額退費。</p>' : ''}<div class="row"><select id="layFrom" aria-label="照哪家店擺">${list.map(o => `<option value="${o.id}">${esc(G.storeName(S, o))}（${o.w}×${o.d} 格）</option>`).join('')}</select></div>`, [{ t: '取消' }, { t: '照著擺', primary: true }]);
    if (i === 1) copyFrom(S.stores.find(o => o.id === $('#layFrom').value));
  };
  $('#heat').onclick = () => { if (!ui.replays[st.id]) return toast('營業過一天才有動線資料'); ui.heat = !ui.heat; redrawStore(); refresh(); };
}

// ---------- 右側面板 ----------
function renderSide() {
  const el = $('#side');
  const grip = `<button class="grip" id="sheetToggle" aria-expanded="${ui.sheet}">${ui.sheet ? '▾ 收起' : '▴ 展開'}</button>`;
  if (ui.view === 'city') {
    el.innerHTML = `<div class="tabs citybar"><span class="tabname">${ui.lot || ui.spot ? '地段資訊' : `${CITIES[S.cities.current].name}`}</span>${grip}</div><div class="body">${cityPanel()}</div>`;
    bindCity(); bindGrip(); return;
  }
  const tabs = [['fixture', '陳列', '🧃'], ['stock', '進貨', '🚚'], ['price', '價格', '🏷️'], ['staff', '員工', '🧑‍💼'], ['report', '報表', '🧾'], ['quest', '任務', '🎯'], ['look', '店面', '🏪'], ['book', '圖鑑', '📖']];
  el.innerHTML = `<div class="tabs">${tabs.map(([k, n, ic]) => `<button data-t="${k}" class="${ui.tab === k && (ui.sheet || !ui.mobile) ? 'on' : ''}"><i aria-hidden="true">${ic}</i>${n}</button>`).join('')}${grip}</div><div class="body" id="sideBody"></div>`;
  el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
    ui.tab = b.dataset.t; if (ui.tab === 'quest' || ui.tab === 'book') metaTrack('tab:' + ui.tab);
    if (ui.tab === 'report' && S.day > 0 && !S.tutorial.seen.includes('report')) { G.tutorialSeen(S, 'report'); save(); return refresh(); }
    if (ui.mobile && ui.sheet && b.classList.contains('on')) { ui.sheet = false; return refresh(); } // 再點一次同一個分頁＝收起
    if (ui.mobile) { ui.sheet = true; return refresh(); } renderSide();
  });
  bindGrip();
  const body = $('#sideBody'); const st0 = body.scrollTop;
  body.innerHTML = { fixture: fixturePanel, stock: stockPanel, price: pricePanel, staff: staffPanel, report: reportPanel, quest: questPanel, look: lookPanel, book: bookPanel }[ui.tab]();
  bindSide(body); body.scrollTop = st0;
}

function bindGrip() { $('#sheetToggle').onclick = () => { ui.sheet = !ui.sheet; refresh(); }; }
function mixBar(mix) {
  return `<div class="mix">${Object.entries(mix).map(([k, v]) => `<div style="width:${v * 100}%;background:${CUSTOMER_TYPES[k].color}" title="${CUSTOMER_TYPES[k].name} ${Math.round(v * 100)}%"></div>`).join('')}</div>
    <div class="legend">${Object.entries(mix).map(([k, v]) => `<span><i style="background:${CUSTOMER_TYPES[k].color}"></i>${CUSTOMER_TYPES[k].name} ${Math.round(v * 100)}%</span>`).join('')}</div>`;
}
function districtList() {
  return `<h4>地段種類</h4>${Object.values(DISTRICTS).map(D => `<div class="card"><b>${D.icon} ${D.name}</b>　<span class="hint">店面約 ${D.size[0]}×${D.size[1]} 格</span><br>${D.desc}${mixBar(D.mix)}</div>`).join('')}`;
}
function peakChart(D) {
  const h = Array(24).fill(0);
  Object.entries(D.mix).forEach(([k, v]) => CUSTOMER_TYPES[k].hours.forEach((x, i) => h[i] += x * v));
  const mx = Math.max(...h);
  return `<div class="chart" aria-label="每小時客流">${h.map((x, i) => `<div title="${i} 點" style="height:${x / mx * 100}%;background:${i >= 22 || i < 6 ? 'var(--night-2)' : 'var(--price-deep)'}"></div>`).join('')}</div><div class="hint">0 點 ─ 每小時客流 ─ 23 點（深色是大夜班時段）</div>`;
}
function lotAction(l, cost) {
  const mine = S.stores.find(st => st.lotId === l.id); const riv = S.rival.stores.find(x => x.lotId === l.id);
  if (mine) return `<button class="primary" data-go="${S.stores.indexOf(mine)}">進去看看我的店</button>`;
  if (riv) return rivalBox(l, riv);
  const b = G.buyoutFor(S, l.id);
  const buy = b ? `<div class="box buyout">🤝 <b>${RIVAL_NAME}的舊店面</b>：可以收購接手（還剩 ${b.until - S.day + 1} 週）<br><span class="hint">含整套設備（直接可以營業）、老客人還記得這裡，口碑從 ${BUYOUT_RULES.rep} 開始。</span><br>
    <button class="green" id="buyout" ${S.cash < b.price ? 'disabled' : ''}>收購接手（${money(b.price)}）</button></div>` : '';
  return buy + `<button class="primary" id="open">在這裡開${S.stores.length ? '分店' : '總店'}（${money(cost)}）</button><div class="hint" style="flex-basis:100%;order:9">費用＝裝潢 ${G.fmt(250000)}＋兩個月押金。店是空的，要自己擺貨架和櫃台。</div>`;
}
function lotCard(l, why = null) {
  const r = G.lotReport(S, l); const D = r.D; const C = CITIES[l.city] || CITIES[HOME_CITY];
  const spot = ui.spot?.lot === l ? ui.spot : null; const kept = spot && ui.picks.some(p => p.lot.id === l.id);
  return `<div class="lothead"><div><h3>${D.icon} ${esc(l.name)}</h3><div class="hint">${C.name}${esc(l.area || '')}${l.area && !/區$/.test(l.area) ? '區' : ''}・${D.name}${l.landmark ? `・${esc(l.landmark)}旁（人潮多一點、租金也貴一點）` : ''}</div></div>
    <div class="rent"><small>月租</small><b>${money(l.rent)}</b></div></div>
    <div class="lotnums"><div>每日人潮<b>${G.fmt(l.traffic)}</b></div><div>店面大小<b>${l.w}×${l.d} 格</b></div><div>阿福伯評價<b class="stars">${stars(r.stars)}</b></div></div>
    <div class="lotact">${lotAction(l, r.cost)}${spot ? `<button id="keep" ${kept ? 'disabled' : ''}>${kept ? '已在比較表' : '＋ 比較'}</button>` : ''}</div>
    ${compareTable()}
    <p>阿福伯：「${r.line}${D.desc}」</p>${r.warn.length ? `<p class="neg">⚠ ${r.warn.join('；')}</p>` : ''}
    ${why ? `<h4>周邊環境</h4><ul class="why">${why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    <h4>客群組成</h4>${mixBar(D.mix)}${peakChart(D)}`;
}
// 候選地點比較表：最多 3 個，點名字就飛過去看
const PICKS = 3;
function compareTable() {
  const P = ui.picks.filter(p => p.lot.city === S.cities.current && p.map === W3.map && !S.lots.some(l => l.id === p.lot.id)); ui.picks = P; if (!P.length) return '';
  const R = P.map(p => G.lotReport(S, p.lot)); const per = P.map(p => p.lot.traffic / (p.lot.rent / 1000));
  const row = (name, vals, show, best) => { const b = best && P.length > 1 ? best(...vals) : null; return `<tr><td class="l">${name}</td>${vals.map((v, i) => `<td class="${b != null && v === b ? 'best' : ''}">${show(v, i)}</td>`).join('')}</tr>`; };
  return `<h4>比較候選地點</h4><table class="grid compare"><tr><th class="l"></th>${P.map((p, i) => `<th><button class="small ${ui.spot?.lot.id === p.lot.id ? 'on' : ''}" data-pick="${i}">${'ABC'[i]}</button></th>`).join('')}</tr>
    ${row('在哪裡', P, p => esc(p.lot.name))}${row('地段', P, p => DISTRICTS[p.lot.district].name)}
    ${row('每日人潮', P.map(p => p.lot.traffic), v => G.fmt(v), Math.max)}${row('月租', P.map(p => p.lot.rent), v => money(v), Math.min)}
    ${row('人潮／千元租', per.map(v => +v.toFixed(1)), v => v, Math.max)}${row('附近超商', P.map(p => p.lot.conv), v => `${v} 家`, Math.min)}${row('評價', R.map(x => x.stars), v => stars(v), Math.max)}
    <tr><td class="l"></td>${P.map((p, i) => `<td><button class="small" data-unpick="${i}" aria-label="移除 ${'ABC'[i]}">✕</button></td>`).join('')}</tr></table>`;
}
// 對手的店：生意好不好、離關門還多遠、這週能出什麼招
const RIVAL_STATE = { good: ['生意不錯', 'neg'], ok: ['生意普通', ''], bad: ['生意吃緊', 'pos'] };
function rivalBox(l, r) {
  const I = G.rivalInfo(S, r), [txt, cls] = RIVAL_STATE[I.state];
  const why = !I.near.length ? '附近沒有你的店，搶不到它的客人。在 300 公尺內開一家，就能跟它搶。' : I.state === 'bad' ? `照這樣再 ${I.left} 個月底它就會關門，舊店面可以讓你收購。` : `它的客源佔比 ${Math.round(I.share * 100)}%，壓到 40% 以下、連續 ${RIVAL_RULES.close} 個月，它就會關門。`;
  const block = Object.keys(RIVAL_MOVES).map(k => G.rivalMoveBlock(S, l.id, k)); const same = block[0] && block.every(b => b === block[0]) ? block[0] : '';
  return `<div class="box rivalbox"><b>🐳 這裡是${RIVAL_NAME}</b>　<b class="${cls}">${txt}</b>${I.hit ? ' <span class="tag">客人正被你拉走</span>' : ''}<br>口碑 ${r.rep | 0}・售價約行情的 ${Math.round(r.price * 100)}%・跟你搶客的店 ${I.near.length} 家<br><span class="hint">${why}</span>
    ${I.near.length ? `<h4>這週出一招</h4>${Object.entries(RIVAL_MOVES).map(([k, M], i) => `<div class="card promo ${block[i] ? 'locked' : ''}"><div><b>${M.icon} ${M.name}</b><br><span class="hint">${M.desc}</span></div><button class="small" data-move="${k}" ${block[i] ? 'disabled' : ''}>${money(M.cost)}</button></div>`).join('')}
    <p class="hint">${same ? `⏳ ${same}。` : ''}每週只能出一招，對手有時會回敬。</p>` : ''}</div>`;
}
function rivalList() {
  const here = S.rival.stores.map(x => G.lotById(S, x.lotId)).filter(l => l && l.city === S.cities.current);
  return `<h4>${RIVAL_NAME}（這個城市 ${here.length} 家、全台 ${S.rival.stores.length} 家）</h4>${here.map(l => { const I = G.rivalInfo(S, S.rival.stores.find(r => r.lotId === l.id)); return `<button class="rowbtn" data-rival="${l.id}"><span>🐳 ${esc(l.area || '')}・${DISTRICTS[l.district].name}</span><span class="hint ${RIVAL_STATE[I.state][1]}">${I.near.length ? RIVAL_STATE[I.state][0] : '離你的店很遠'}</span></button>`; }).join('') || '<div class="hint">這裡沒有店</div>'}`;
}
function cityPanel() {
  const l = ui.lot && G.lotById(S, ui.lot);
  if (!ui.simpleMap && ui.spot) return lotCard(ui.spot.lot, ui.spot.why) + rivalList() + cityHead();
  if (!ui.simpleMap && l) return lotCard(l) + rivalList() + cityHead();
  const intro = cityHead() + (ui.simpleMap ? `<p class="hint">點地圖上的地塊看看。每塊地標了真實的行政區，📍是地標；每種地段的客人組成、尖峰時段和想買的東西都不一樣。</p>`
    : `<p><b>👆 這是真實的${CITIES[S.cities.current].name}街道，點任何一條街邊就能蓋店。</b></p><p class="hint">地段、人潮、租金照那裡真正的環境算：附近的車站、學校、大樓、商店和已經有的超商。單指（左鍵）拖曳移動，雙指（右鍵）旋轉。</p>
    <h4>帶我去</h4><div class="row goto">${landmarksOf(S.cities.current).map((m, i) => `<button class="small" data-mark="${i}">${esc(m.name)}</button>`).join('')}</div>`);
  return intro + (ui.simpleMap ? '' : compareTable()) + (l ? lotCard(l) + rivalList() : (S.stores.length ? rivalList() : '') + districtList());
}
// 目前城市的資訊、切換按鈕
function cityHead() {
  const cid = S.cities.current; const C = CITIES[cid];
  const rv = S.rival.stores.filter(r => G.lotById(S, r.lotId)?.city === cid).length;
  return `<div class="box cityhead"><b>📍 ${C.name}</b>　<span class="hint">我的店 ${G.storesIn(S, cid).length} 家・${RIVAL_NAME} ${rv} 家</span><br>
    <span class="hint">${C.feature}${C.boost ? `　地方特色：${Object.entries(C.boost).map(([k, v]) => `${PROD[k].name} ×${v}`).join('、')}` : ''}${C.rentMul !== 1 ? `　租金約台北的 ${Math.round(C.rentMul * 100)}%` : ''}</span>
    ${influenceLine(cid)}
    <div class="row">${S.challenge ? '' : '<button class="small" id="overview">台灣概覽・切換城市</button>'}${S.cities.unlocked.filter(c => c !== cid).map(c => `<button class="small" data-city="${c}">→ ${CITIES[c].short}（${G.storesIn(S, c).length}）</button>`).join('')}</div></div>`;
}
// 影響力：自己的店與相鄰格子罩得到的範圍（只算目前這個城市）
function influenceLine(cid) {
  const I = G.influence(S, cid);
  return `<div class="row"><button class="small ${ui.influence ? 'on' : ''}" id="infl">影響力圖層</button>
    <span class="hint">${ui.influence ? '<i class="sw" style="background:#4fc05a"></i>我的 <i class="sw" style="background:#3a7ad8"></i>大鯨 <i class="sw" style="background:#e8a33a"></i>互搶　' : ''}罩住 ${I.mine + I.both}/${I.total} 塊地（大鯨 ${I.rival + I.both}，互搶 ${I.both}）・影響力 ${Math.round(I.share * 100)}%</span></div>`;
}
function bindCity() {
  if ($('#keep')) $('#keep').onclick = () => { if (ui.picks.length >= PICKS) return toast(`比較表最多放 ${PICKS} 個，先拿掉一個`); ui.picks.push(ui.spot); renderSide(); toast(ui.picks.length > 1 ? '放進比較表了' : '放進比較表了，再找一個地方比比看'); };
  document.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { const p = ui.picks[+b.dataset.pick]; ui.spot = p; ui.lot = null; showCity(); W3.flyTo(p.at.x, p.at.z); });
  document.querySelectorAll('[data-unpick]').forEach(b => b.onclick = () => { ui.picks.splice(+b.dataset.unpick, 1); renderSide(); });
  const o = $('#open');
  if (o) o.onclick = async () => {
    const first = !S.stores.length;
    let err;
    if (ui.spot) { const { lot, maps, map } = ui.spot; err = G.openStoreAt(S, lot, nearbyLots(maps, map.P, lot)); if (!err) { ui.lot = lot.id; ui.spot = null; } } else err = G.openStore(S, ui.lot);
    if (err) return act(err);
    ui.sel = S.stores.length - 1; ui.fix = null; ui.tab = 'fixture'; save(); showStore();
    if (first && !S.tutorial.done) return; // 教學會一步一步帶
    if (!first && S.stores[0].fixtures.length) {
      if (await modal('分店開張', `<p>要照<b>${esc(G.storeName(S, S.stores[0]))}</b>的樣子準備好嗎？</p><p class="hint">會買一樣的設備、擺一樣的商品、訂一樣的價格，順便把三班排好。店面大小不同時，放不下的會略過；之後都能再改。</p>`, [{ t: '自己來' }, { t: '照總店準備', primary: true }]) === 1) { copyFrom(S.stores[0]); autoStaff(store()); showStore(); }
      return;
    }
    await modal(first ? '開店囉！' : '分店開張', `<p>現在是空店面。接下來：</p><ol>
      <li>左邊工具列放<b>收銀櫃台</b>和各種貨架，或按「套用建議配置」。<b>熱食台和咖啡機要緊貼櫃台</b>。</li>
      <li>點一下貨架，在右邊<b>陳列</b>決定每一格放什麼。視線高度那層比較好賣；櫃台旁邊適合放口香糖、巧克力這類順手買的東西；把飲料櫃放在最裡面，客人會一路經過其他貨架。</li>
      <li>到<b>員工</b>錄取人、排早中晚三班。</li>
      <li><b>進貨</b>按「一鍵補貨」。</li>
      <li>按下方 <b>▶ 開始營業</b>。</li></ol>`);
  };
  document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { ui.sel = +b.dataset.go; showStore(); });
  document.querySelectorAll('[data-rival]').forEach(b => b.onclick = () => { if (ui.running) return; W3.handlers.lot(b.dataset.rival); $('#side .body').scrollTop = 0; const l = G.lotById(S, b.dataset.rival); if (!ui.simpleMap && W3.map) { const s = W3.map.sites.find(s => s.lot.id === l.id); if (s) W3.flyTo(...(s.at || [s.x, s.z]), 60); } });
  document.querySelectorAll('[data-move]').forEach(b => b.onclick = () => { const r = G.rivalMove(S, ui.lot, b.dataset.move); if (r.err) return toast('⚠️ ' + r.err); SND.play(r.ok ? 'buy' : 'bad'); save(); showCity(); toast(r.text); });
  document.querySelectorAll('[data-mark]').forEach(b => b.onclick = () => { const m = landmarksOf(S.cities.current)[+b.dataset.mark]; if (ui.mobile) { ui.sheet = false; refresh(); } W3.flyTo(...W3.map.P.toWorld(m.lat, m.lng), 80); });
  if ($('#overview')) $('#overview').onclick = overviewModal;
  if ($('#buyout')) $('#buyout').onclick = async () => {
    const b = G.buyoutFor(S, ui.lot); if (!b) return;
    if (await modal('收購舊店', `花 ${money(b.price)} 接手${RIVAL_NAME}的舊店面？設備免費沿用，還要自己排班、進貨。`, [{ t: '取消' }, { t: '收購', primary: true }]) !== 1) return;
    const e = G.buyoutStore(S, ui.lot); if (e) return act(e);
    ui.sel = S.stores.length - 1; ui.fix = null; save(); showStore(); toast('🤝 收購完成！記得排班和進貨');
  };
  if ($('#infl')) $('#infl').onclick = () => { ui.influence = !ui.influence; showCity(); };
  document.querySelectorAll('[data-city]').forEach(b => b.onclick = () => goCity(b.dataset.city));
}
function goCity(cid) { const e = G.switchCity(S, cid); if (e) return toast('⚠️ ' + e); ui.lot = null; ui.spot = null; save(); showCity(); }

// ---------- 台灣概覽：六都的南北相對位置、解鎖條件、每城店數 ----------
// 標籤位置：台北／新北／桃園擠在北部，各自往不同方向放
const OV_LABEL = { tpe: [9, -3, 'start'], ntp: [9, 13, 'start'], tyn: [-9, 2, 'end'], txg: [-9, 4, 'end'], tnn: [9, 2, 'start'], khh: [9, 6, 'start'] };
function overviewSvg() {
  const W = 200, H = 300; const outline = TAIWAN_OUTLINE.map(([lng, lat]) => overviewXY(lng, lat, W, H).join(',')).join(' ');
  const dots = CITY_IDS.map(cid => {
    const C = CITIES[cid]; const [x, y] = overviewXY(C.lng, C.lat, W, H); const un = S.cities.unlocked.includes(cid); const cur = S.cities.current === cid;
    const [dx, dy, anchor] = OV_LABEL[cid] || [9, 4, 'start'];
    return `<g class="odot ${un ? 'un' : 'lock'} ${cur ? 'cur' : ''}"><circle cx="${x}" cy="${y}" r="${cur ? 6.5 : 4.5}"/><text x="${x + dx}" y="${y + dy}" text-anchor="${anchor}">${C.short}${un ? `・${G.storesIn(S, cid).length} 店` : ' 🔒'}</text></g>`;
  }).join('');
  return `<svg class="taiwan" viewBox="-30 -18 260 330" role="img" aria-label="台灣六都位置概覽"><polygon points="${outline}"/><text x="196" y="-4" class="n">▲北</text><text x="-26" y="300" class="sea">台灣海峽</text>${dots}</svg>`;
}
function cityCard(cid) {
  const C = CITIES[cid]; const un = S.cities.unlocked.includes(cid); const cur = S.cities.current === cid; const U = C.unlock;
  const chk = un ? null : G.unlockCheck(S, cid, G.brandLevel(S));
  return `<div class="card ${cur ? 'curcity' : ''}"><b>${C.name}</b> ${un ? `<span class="tag">我的店 ${G.storesIn(S, cid).length} 家</span>` : '<span class="tag">🔒 未解鎖</span>'}<br>
    <span class="hint">${C.feature}</span><br>
    ${un ? (cur ? '<span class="pos">📍 目前在這裡</span>' : `<button class="small primary" data-gocity="${cid}">前往${C.short}</button>`)
      : `<span class="hint">解鎖條件：品牌 Lv ${U.lv}、至少 ${U.stores} 家店、解鎖費 ${money(U.cost)}（另要留周轉金 ${money(UNLOCK_RESERVE)}）</span><br>
        ${chk.ok ? `<button class="small green" data-unlock="${cid}">解鎖${C.short}（${money(U.cost)}）</button>` : `<span class="neg">還差：${esc(chk.need.join('；'))}</span>`}`}</div>`;
}
function overviewModal() {
  modal('🇹🇼 台灣概覽', `<div class="overview">${overviewSvg()}<div class="olist">${CITY_IDS.map(cityCard).join('')}</div></div>
    <p class="hint">由北到南：台北、新北、桃園、台中、台南、高雄。每個城市有自己的地塊和${RIVAL_NAME}；倉庫、員工、現金全台共用。解鎖費跟開店一樣是投資，不算進月報虧損。</p>`, [{ t: '關閉', primary: true }]);
  const close = () => $('#modal').classList.remove('show');
  $('#modal').querySelectorAll('[data-gocity]').forEach(b => b.onclick = () => { close(); goCity(b.dataset.gocity); });
  $('#modal').querySelectorAll('[data-unlock]').forEach(b => b.onclick = () => {
    const cid = b.dataset.unlock; const e = G.unlockCity(S, cid); close();
    if (e) return toast('⚠️ ' + e);
    ui.lot = null; ui.spot = null; save(); showCity(); toast(`🗺️ 進軍${CITIES[cid].name}！`);
  });
}

// 陳列
// 沒選設備時：擺放教學＋各設備業績
function fixtureSummary(st) {
  const R = st.last;
  const rows = st.fixtures.filter(x => !FIXTURES[x.type].isCounter).map(x => { const fs = R?.fixSales?.[x.id]; return { x, rev: fs?.rev || 0, n: fs?.n || 0, imp: fs?.imp || 0 }; }).sort((a, b) => b.rev - a.rev);
  return `<h3>陳列</h3><p class="hint">在 3D 畫面點一下貨架，就能決定上面擺什麼。</p>
    <div class="box"><b>擺放的學問</b><br>
    ・<b>視線高度</b>那層（上層）順手購買率 ×${TIER_MULT.eye}，下層 ×${TIER_MULT.low}。<br>
    ・<b>櫃台旁</b>：口香糖、巧克力、電池、雨傘這類「結帳順手拿」的東西，購買率大幅提高。<br>
    ・<b>門口附近</b>：路過的人比較多。<br>
    ・客人會照走道走，<b>熱門商品放裡面</b>，會帶著客人經過更多貨架。<br>
    ・熱食台、咖啡機要<b>緊貼櫃台</b>。</div>
    ${R ? `<h4>上週各設備業績（${money(R.rev)}／天）</h4><table class="grid"><tr><th class="l">設備</th><th>件數</th><th>營收</th><th>順手買</th></tr>${rows.map(r => `<tr><td class="l"><button class="small" data-fix="${r.x.id}">${FIXTURES[r.x.type].name}</button> <span class="hint">${r.x.slots.filter(Boolean).map(p => PROD[p].name).join('、')}</span></td><td>${r.n}</td><td>${money(r.rev)}</td><td>${r.n ? Math.round(r.imp / r.n * 100) : 0}%</td></tr>`).join('')}</table>` : ''}`;
}
function fixtureTags(st, f) {
  const F = FIXTURES[f.type]; const near = G.counterNear(st, f);
  const tags = [];
  if (F.isCounter) tags.push('收銀台');
  if (near && !F.isCounter) tags.push('緊貼櫃台');
  const ac = G.accessCells(f)[0];
  const door = G.entryCells(st)[0];
  if (Math.abs(ac[0] - door[0]) + Math.abs(ac[1] - door[1]) <= 3) tags.push('靠近門口');
  if (F.needCounter && !near) tags.push('⚠ 沒貼櫃台，不能賣');
  return tags;
}
function slotOptions(F, cur) {
  // 過季的季節商品不能新擺上去（已經擺著的照樣顯示）
  return `<option value="">（空著）</option>` + PRODUCTS.filter(p => F.cats.includes(p.cat) && (G.inSeason(p.id, S.month) || p.id === cur))
    .map(p => `<option value="${p.id}" ${p.id === cur ? 'selected' : ''}>${p.name}（${p.cost}→${p.ref}）${p.season ? (G.inSeason(p.id, S.month) ? '🎐季節限定' : '・過季') : ''}</option>`).join('');
}
function slotRow(f, i) {
  const F = FIXTURES[f.type]; const pid = f.slots[i];
  return `<div class="slot"><div><b>${F.tiers[i] === 'eye' ? '👀 視線層' : '⬇ 下層'}</b><br><span class="hint">第 ${i + 1} 格</span></div>
      <div><select data-slot="${i}" aria-label="第 ${i + 1} 格商品">${slotOptions(F, pid)}</select><br>${pid ? `<span class="bar"><i style="width:${Math.min(100, f.stock[i] / F.cap * 100)}%"></i></span> <span class="hint">架上 ${f.stock[i]}／${F.cap}　倉庫 ${S.warehouse[pid]}</span>` : ''}</div></div>`;
}
function fixturePanel() {
  const st = store(); const f = st.fixtures.find(x => x.id === ui.fix);
  if (!f) return fixtureSummary(st);
  const F = FIXTURES[f.type];
  const fs = st.last?.fixSales?.[f.id];
  return `<h3>${F.name}</h3><div>${fixtureTags(st, f).map(t => `<span class="tag">${t}</span>`).join('')}</div>
    ${fs ? `<p>上週：賣出 ${fs.n} 件、${money(fs.rev)}，其中 ${Math.round(fs.imp / fs.n * 100)}% 是順手買的。</p>` : ''}
    ${F.isCounter ? `<p class="hint">一台櫃台＝一台收銀機。同一班有幾個店員，就能開幾台。客人排太久會把東西放回去走掉。</p>` : F.service ? serviceInfo(st, f) :
    `<div>${f.slots.map((pid, i) => slotRow(f, i)).join('')}</div>`}
    <div class="row"><button data-fx="rot">↻ 旋轉</button><button data-fx="move">✥ 移動</button>${F.fixed ? '<button disabled title="廠商合約設備">🔒 合約設備不能拆</button>' : `<button class="danger" data-fx="sell">賣掉（回收 ${G.fmt(F.cost * 0.6)}）</button>`}<button data-fx="close">完成</button></div>`;
}

// 服務設施的說明：效果、上限、上週帶來幾位客人
function serviceInfo(st, f) {
  const S2 = SERVICES[f.type]; const sb = G.serviceBonus(st); const on = sb.list.some(x => x.id === f.id);
  const types = Object.entries(S2.byType).map(([k, v]) => `${CUSTOMER_TYPES[k].name} +${Math.round((v + (S2.traffic || 0)) * 100)}%`).join('、');
  return `<p>${S2.desc}</p><div class="kv"><div>客人加成</div><div>${S2.traffic ? `全部客群 +${(S2.traffic * 100).toFixed(1)}%；` : ''}${types}</div>
    ${S2.rep ? `<div>口碑</div><div>每週 +${S2.rep}</div>` : ''}<div>狀態</div><div>${on ? '<span class="pos">運作中</span>' : '<span class="neg">客人走不到，沒有效果</span>'}</div>
    ${st.last ? `<div>上週</div><div>${G.fmt(st.last.svcUse || 0)} 位客人特地來用服務設施（一天）</div>` : ''}</div>
    <p class="hint">同一個客群的加成合計最多 +${SERVICE_RULES.cap * 100}%。多來的客人會走去用設施，路上經過的貨架可能被順手買。${FIXTURES[f.type].fixed ? '這是廠商合約設備：可以移動，不能賣掉，套用建議配置也不會拆。' : ''}</p>`;
}

// 進貨
function stockRow(p, on) {
  const sug = on ? G.suggest(S, p.id) : 0;
  const off = !G.inSeason(p.id, S.month);
  if (off) return `<tr class="off"><td class="l">${p.name} <span class="tag">過季</span></td><td>${p.cost}</td><td>${S.warehouse[p.id]}</td><td>${S.lastSold?.[p.id] ?? '-'}</td><td>-</td><td class="l"><span class="hint">${seasonText(p)}才進得到貨</span></td></tr>`;
  return `<tr class="${on ? '' : 'off'}"><td class="l">${p.name}${p.perish ? ' 🥚' : p.dayEnd ? ' 🔥' : ''}${p.season ? ` <span class="tag" title="當季：${seasonText(p)}">🎐季節限定</span>` : ''}</td><td>${p.cost}</td><td>${S.warehouse[p.id]}</td><td>${S.lastSold?.[p.id] ?? '-'}</td><td class="${S.lastMissed?.[p.id] ? 'neg' : ''}">${S.lastMissed?.[p.id] || '-'}</td>
    <td class="l">${on ? `<button class="small" data-buy="${p.id}" data-q="20">+20</button> <button class="small" data-buy="${p.id}" data-q="100">+100</button>${sug ? ` <button class="small green" data-buy="${p.id}" data-q="${sug}">補${sug}</button>` : ''}` : '<span class="hint">沒陳列</span>'}</td></tr>`;
}
// 過季又沒擺、倉庫也沒有的季節商品就不列出來
const stockVisible = (p, sold) => G.inSeason(p.id, S.month) || sold.has(p.id) || S.warehouse[p.id] > 0;
function stockPanel() {
  const sold = G.soldEverywhere(S); const used = G.whUsed(S);
  const cats = [...new Set(PRODUCTS.map(p => p.cat))];
  return `${seasonStockBox()}<h3>📦 共用倉庫</h3>
    <div class="row">${G.fmt(used)} / ${G.fmt(S.whCap)} <span class="bar" style="width:140px"><i style="width:${used / S.whCap * 100}%"></i></span><button class="small" id="whup">擴建 +3000（${G.fmt(G.whUpCost(S))}）</button></div>
    <div class="row"><button class="primary" id="auto">🚚 一鍵補貨</button><label class="check"><input type="checkbox" id="autoStock" ${S.autoStock ? 'checked' : ''}> 每週開門前自動補貨</label></div><div class="row"><span class="hint">所有分店共用。建議量 ≈ 上次賣量＋缺貨，並考慮天氣節慶。鮮食每天會壞 35%，熱食打烊就丟。</span></div>
    <table class="grid"><tr><th class="l">商品</th><th>進價</th><th>倉庫</th><th>上次賣</th><th>缺貨</th><th class="l">進貨</th></tr>
    ${cats.map(c => `<tr><td class="l" colspan="6"><span class="chip">${CAT_NAMES[c]}</span></td></tr>` + PRODUCTS.filter(p => p.cat === c && stockVisible(p, sold)).map(p => stockRow(p, sold.has(p.id))).join('')).join('')}</table>
    <p class="hint">🎐 季節商品只有當季進得到貨，擺在架上會吸引客人特地來買；過季商品不顯示，除非架上或倉庫還有。</p>`;
}

// 當季限定商品的進貨入口：只有當季才出現（過季整塊不顯示）；節慶週標出加成
function seasonStockBox() {
  const list = PRODUCTS.filter(p => p.season && G.inSeason(p.id, S.month)); if (!list.length) return '';
  const fb = {}; G.activeFestivals(S).forEach(f => { for (const k in f.boost) fb[k] = (fb[k] || 1) * f.boost[k]; });
  const shown = G.soldEverywhere(S);
  return `<div class="box season"><b>🎐 當季限定進貨（遊戲 ${S.month} 月）</b>
    ${list.map(p => `<div class="row">${p.name} <span class="hint">進價 ${p.cost}・倉庫 ${S.warehouse[p.id]}</span>${fb[p.id] > 1 ? ` <span class="tag">${G.activeFestivals(S).filter(f => f.boost[p.id]).map(f => f.icon).join('')} ×${+fb[p.id].toFixed(2)}</span>` : ''}${shown.has(p.id) ? '' : ' <span class="hint">（還沒擺上架）</span>'}
      <button class="small" data-buy="${p.id}" data-q="20">+20</button><button class="small" data-buy="${p.id}" data-q="100">+100</button></div>`).join('')}
    <div class="hint">進了貨還要到「陳列」選一格擺上去才賣得掉。過季就進不到貨，這一區也會收起來。</div></div>`;
}

// 價格
function priceRow(st, p, on) {
  const face = (r) => r <= 1.0 ? '😄' : r <= 1.15 ? '🙂' : r <= 1.3 ? '🤔' : '😠';
  const pr = st.prices[p.id]; const r = pr / p.ref;
  return `<tr class="${on ? '' : 'off'}"><td class="l">${p.name}${p.season ? ' 🎐' : ''}</td><td>${p.cost}</td><td>${p.ref}</td>
      <td><input type="number" data-price="${p.id}" value="${pr}" min="1" style="width:62px" aria-label="${p.name}售價"></td><td class="${pr - p.cost < p.cost * 0.15 ? 'neg' : ''}">${Math.round((pr - p.cost) / pr * 100)}%</td><td>${face(r)}</td></tr>`;
}
function pricePanel() {
  const st = store(); const shown = new Set(st.fixtures.flatMap(f => f.slots).filter(Boolean));
  return `<h3>🏷️ ${esc(G.storeName(S, st))} 售價</h3>
    <p class="hint">每家店分開定價。學生、住戶對價錢很敏感；高收入住戶不太在意。整體越便宜，來的人越多。</p>
    <div class="row">整體價格指數 <b>${Math.round(G.priceIndex(st) * 100)}%</b><button class="small" data-all="1">全部＝行情</button><button class="small" data-all="1.1">＋10%</button><button class="small" data-all="1.2">＋20%</button>${S.stores.length > 1 ? '<button class="small" id="copyPrice">套用到所有店</button>' : ''}</div>
    <table class="grid"><tr><th class="l">商品</th><th>進價</th><th>行情</th><th>售價</th><th>毛利</th><th></th></tr>
    ${PRODUCTS.filter(p => !p.season || G.inSeason(p.id, S.month) || shown.has(p.id)).map(p => priceRow(st, p, shown.has(p.id))).join('')}</table>`;
}

// 員工
// 員工卡：稀有度（外框顏色）、年資、專長、店長徽章
function cardHead(p) {
  const r = G.rarity(p); const sp = G.specialty(p); const sn = G.seniority(p);
  return `<span class="rar r-${r.id}" title="稀有度＝能力總和＋個性分 ${G.rarityScore(p)}">${r.name}</span> <b class="n">${esc(p.name)}</b> ${p.trait ? `<span class="tag" title="${TRAITS[p.trait].desc}">${TRAITS[p.trait].name}</span>` : ''}
    <span class="tag" title="${sp.desc}">⭐ ${sp.name}</span> <span class="tag" title="有排班的週數">🗓️ ${sn.name}・${sn.weeks} 週</span>`;
}
function staffActions(p) {
  const st = store(); const mgrHere = st.manager === p.id; const why = G.promoteBlockers(S, st, p.id);
  const promoteBtn = mgrHere ? `<button class="small" data-demote="1">卸任店長</button>`
    : G.isManager(S, p.id) ? '' : `<button class="small" data-promote="${p.id}" ${why.length ? `disabled title="${esc(why.join('；'))}"` : ''}>👔 晉升${esc(G.storeName(S, st).split('（')[0])}店長</button>`;
  const retireBtn = G.canRetire(p) ? `<button class="small" data-retire="${p.id}">🎖️ 光榮退休</button>` : '';
  return promoteBtn + retireBtn;
}
function staffCard(p, extra = '') {
  const st = G.staffStore(S, p.id);
  const shifts = st ? st.schedule.map((sh, i) => sh.includes(p.id) ? SHIFTS[i].name : null).filter(Boolean).join('＋') : '';
  const moodFace = p.mood >= 70 ? '😊' : p.mood >= 45 ? '🙂' : p.mood >= 25 ? '😟' : '😫';
  const mgr = S.stores.find(x => x.manager === p.id);
  return `<div class="card staff r-${G.rarity(p).id}">${cardHead(p)} ${mgr ? `<span class="tag mgr">👔 ${esc(G.storeName(S, mgr).split('（')[0])}店長</span>` : ''} ${st ? `<span class="hint">${esc(G.storeName(S, st).split('（')[0])}・${shifts}</span>` : extra ? '' : '<span class="hint">還沒排班</span>'}${!extra && p.mood < G.MOOD_WARN ? ' <span class="tag neg">⚠ 快離職了</span>' : ''}<br>
    體力 ${pips(p.sta)}　速度 ${pips(p.spd)}<br>親和 ${pips(p.fri)}　細心 ${pips(p.care)}<br>
    ${extra ? '' : `心情 ${moodFace} <span class="bar mood"><i style="width:${p.mood}%;background-position:${-p.mood * 2}px 0"></i></span> ${p.mood | 0}${p.lastMoodDelta ? `<span class="${p.lastMoodDelta < 0 ? 'neg' : 'pos'}">（${p.lastMoodDelta > 0 ? '+' : ''}${p.lastMoodDelta.toFixed(1)}）</span>` : ''}<br>`}
    時薪 ${extra ? `期望 $${p.expect}` : `<input type="number" data-wage="${p.id}" value="${p.wage}" min="${MIN_WAGE}" style="width:60px" aria-label="時薪"> <span class="hint">期望 $${p.expect}</span>`}
    ${extra || `<div class="row">${['sta', 'spd', 'fri', 'care'].map(k => `<button class="small" data-train="${p.id}" data-k="${k}" ${p.trained === S.day || p[k] >= 5 ? 'disabled' : ''}>${{ sta: '體力', spd: '速度', fri: '親和', care: '細心' }[k]}+1 ${G.fmt(G.trainCost(p, k) / 1000)}k</button>`).join('')}<button class="small" data-bonus="${p.id}">發獎金 5k</button>${staffActions(p)}<button class="small danger" data-fire="${p.id}">解雇</button></div>`}</div>`;
}
function shiftCard(st, ids, i) {
  return `<div><b>${SHIFTS[i].name}</b> <span class="hint">${String(SHIFTS[i].from).padStart(2, '0')}–${String(SHIFTS[i].to % 24).padStart(2, '0')}</span><br>${ids.map(id => S.staff.find(p => p.id === id)).filter(Boolean).map(p => `<button class="small" data-unshift="${i}" data-p="${p.id}" title="移出這班">${esc(p.name)} ✕</button>`).join(' ') || '<span class="neg">沒人（會關店）</span>'}
    <br><select data-shift="${i}" aria-label="${SHIFTS[i].name}加人"><option value="">＋ 加人</option>${S.staff.filter(p => !ids.includes(p.id)).map(p => { const o = G.staffStore(S, p.id); return `<option value="${p.id}" ${o && o !== st ? 'disabled' : ''}>${esc(p.name)} 速${p.spd}體${p.sta}${o && o !== st ? '（別家）' : ''}</option>`; }).join('')}</select>
    ${st.last ? `<div class="hint">上次 ${st.last.shiftCust[i]} 位客人</div>` : ''}</div>`;
}
function staffPanel() {
  const st = store();
  const sh = st.schedule.map((ids, i) => shiftCard(st, ids, i)).join('');
  return `<h3>👥 ${esc(G.storeName(S, st))} 排班</h3>
    <div class="shiftgrid">${sh}</div>
    ${st.schedule.some(x => !x.length) ? '<div class="row"><button class="primary" id="autoStaff">幫我排班</button><span class="hint">空的班次先排有空的員工，不夠就錄取應徵者裡最好的。</span></div>' : ''}
    <p class="hint">一班最多 3 人；人數決定能開幾台收銀機，也決定補貨速度。同一個人排兩班會很累、心情大跌。心情太差、薪水低於期望，或被對手挖角，店員都可能離職。</p>
    ${managerBox(st)}
    <div class="subtabs">${[['team', `員工（${S.staff.length}）`], ['hire', `應徵者（${S.candidates.length}）`], ['hall', `🏛️ 名人堂（${S.hallOfFame.length}）`], ['departed', `📜 離職（${S.departed.length}）`]].map(([k, n]) => `<button class="small ${ui.staffView === k ? 'on' : ''}" data-sv="${k}">${n}</button>`).join('')}</div>
    ${{ team: () => S.staff.map(p => staffCard(p)).join('') || '<p class="hint">還沒有員工。</p>', hire: hirePanel, hall: hallPanel, departed: departedPanel }[ui.staffView]()}`;
}
function managerBox(st) {
  const m = G.managerOf(S, st); const R = MANAGER_RULES;
  const raw = st.manager && S.staff.find(p => p.id === st.manager);
  return `<div class="box"><b>👔 店長</b>　${m ? `${esc(m.name)}（口碑每週 +${R.rep}、同店同事心情每週 +${R.teamMood}）` : raw ? `${esc(raw.name)} <span class="neg">沒排在這家店，加成暫停</span>` : '<span class="hint">還沒有店長</span>'}<br>
    <span class="hint">條件：排在這家店、年資 ${R.weeks} 週以上、平均能力 ${R.level} 以上、心情 ${R.mood} 以上。每家店最多一位，一個人只能管一家；晉升後期望時薪 +${R.expect}。年資滿 ${RETIRE_WEEKS} 週可以光榮退休進名人堂（品牌點數 +2）。</span></div>`;
}
function hirePanel() {
  return `<div class="row">${Object.entries(JOB_ADS).map(([k, A]) => `<button class="small ${k === 'gold' ? 'gold' : ''}" data-jobad="${k}" title="${A.desc}">${k === 'gold' ? '🏅' : '📰'} ${A.name}（${G.fmt(A.cost / 1000)}k）</button>`).join('')}</div>
    <p class="hint">普通刊登：${JOB_ADS.normal.desc}。金牌獵才：${JOB_ADS.gold.desc}。稀有度只看能力和個性，沒有抽卡也沒有付費。</p>
    ${S.candidates.map(p => staffCard(p, `<div class="row"><button class="small green" data-hire="${p.id}">錄取</button></div>`)).join('') || '<p class="hint">這個月沒人來應徵。</p>'}`;
}
const statLine = (d) => d.sta == null ? '<span class="hint">（舊紀錄沒有能力資料）</span>' : `體力 ${pips(d.sta)} 速度 ${pips(d.spd)} 親和 ${pips(d.fri)} 細心 ${pips(d.care)}`;
const rareTag = (id) => { const r = { common: '普通', rare: '優秀', legend: '傳奇' }[id]; return r ? `<span class="rar r-${id}">${r}</span> ` : ''; };
function hallPanel() {
  return `<p class="hint">年資滿 ${RETIRE_WEEKS} 週的員工可以在卡片上按「光榮退休」，名字會永遠留在這裡。</p>
    ${S.hallOfFame.map(h => `<div class="card staff r-${h.rarity || 'common'}">${rareTag(h.rarity)}🎖️ <b>${esc(h.name)}</b>${h.manager ? ' <span class="tag mgr">👔 前店長</span>' : ''}${h.spec ? ` <span class="tag">⭐ ${SPECIALTIES[h.spec].name}</span>` : ''}${h.trait ? ` <span class="tag">${TRAITS[h.trait].name}</span>` : ''}<br>
      ${h.weeks != null ? `年資 ${h.weeks} 週・${h.day != null ? `${G.dayLabel(h.day)} 退休` : ''}<br>` : ''}${statLine(h)}</div>`).join('') || '<p class="hint">名人堂還是空的。</p>'}`;
}
function departedPanel() {
  return `<p class="hint">離開的員工會留在這裡（最多 30 筆），可以回看當時的能力。</p>
    ${S.departed.map(d => `<div class="card">${rareTag(d.rarity)}<b>${esc(d.name)}</b> <span class="tag">${G.DEPART_WHY[d.why]}</span>${d.trait ? ` <span class="tag">${TRAITS[d.trait].name}</span>` : ''} <span class="hint">${G.dayLabel(d.day)}・待了 ${d.weeks ?? d.days} 週</span><br>${statLine(d)}</div>`).join('') || '<p class="hint">還沒有人離開。</p>'}`;
}

// 報表：收銀機印出來的發票
const receipt = (title, sub, html) => `<div class="receipt-wrap"><div class="receipt"><div class="rhead"><b>${title}</b><span class="hint">${sub}</span></div>${html}<div class="barcode" aria-hidden="true"></div></div></div>`;
function ledgerBox() {
  const L = S.ledger;
  const rent = S.stores.reduce((a, x) => a + G.lotById(S, x.lotId).rent, 0);
  const est = L.rev - L.cogs - L.wages - L.spoil - L.train - L.other - rent;
  return receipt(esc(S.brand), `本月到目前（第 ${S.week} 週）`, `<div class="kv"><div>營業額</div><div>${money(L.rev)}</div><div>商品成本</div><div>-${money(L.cogs)}</div><div>薪水</div><div>-${money(L.wages)}</div><div>報廢</div><div>-${money(L.spoil)}</div><div>訓練與其他</div><div>-${money(L.train + L.other)}</div><div>房租（月底）</div><div>-${money(rent)}</div><div class="total"><b>預估本月</b></div><div class="total"><b class="${est < 0 ? 'neg' : 'pos'}">${money(est)}</b></div></div>`);
}
function profitChart() {
  const H = S.history.slice(-18); if (!H.length) return '';
  const mx = Math.max(1, ...H.map(h => Math.abs(h.profit)));
  return `<div class="chart">${H.map(h => `<div title="${h.label} ${money(h.profit)}" style="height:${Math.abs(h.profit) / mx * 100}%;background:${h.profit < 0 ? 'var(--neg)' : 'var(--brand)'}"></div>`).join('')}</div><div class="hint">每月盈虧</div>`;
}
function lastDayBox(st) {
  const R = st.last; if (!R) return '<p class="hint">還沒營業過。</p>';
  return `<h4>${esc(G.storeName(S, st))} 上次營業（一天）</h4>
    <div class="kv"><div>來客</div><div>${R.cust}（關店流失 ${R.closed}）</div><div>結帳人數</div><div>${R.served}</div><div>營收</div><div>${money(R.rev)}</div><div>客單價</div><div>${money(R.served ? R.rev / R.served : 0)}</div><div>順手買比例</div><div>${R.items ? Math.round(R.impulse / R.items * 100) : 0}%</div><div>平均排隊</div><div>${R.waits ? (R.waitSum / R.waits).toFixed(1) : 0} 分</div><div>口碑</div><div>${st.rep.toFixed(0)}（${R.repDelta >= 0 ? '+' : ''}${R.repDelta.toFixed(1)}）</div></div>
    <h4>客人反應</h4>${Object.entries(R.mood).map(([k, v]) => `<span class="tag">${MOOD[k]} ${v}</span>`).join('')}
    <h4>客群</h4>${Object.entries(R.byType).map(([k, v]) => `<span class="tag" style="border-color:${CUSTOMER_TYPES[k].color}">${CUSTOMER_TYPES[k].name} ${v}</span>`).join('')}
    ${Object.keys(R.notSold).length ? `<h4>客人想買但你沒賣</h4><div>${Object.entries(R.notSold).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `<span class="tag">${PROD[k].name} ${v}</span>`).join('')}</div>` : ''}`;
}
// 分店總覽：每家店一列，問題直接點過去處理
function branchBox() {
  const all = S.stores.map((st, i) => ({ st, i, bad: G.storeIssues(S, st) })); if (all.length < 2) return '';
  return `<h3>🏪 分店總覽</h3>${all.map(({ st, i, bad }) => { const R = st.last; const prev = R ? st.rep - R.repDelta : st.rep;
    return `<div class="card branch ${bad.length ? 'bad' : ''}"><div class="bhead"><button class="small" data-branch="${i}" data-btab="fixture"><b>${esc(G.storeName(S, st))}</b></button><span class="hint">${R ? `營收 ${money(R.rev)}／天・` : ''}${st.star ? `${starLine((G.reviewStore(S, st) || { stars: st.star }).stars)} ` : ''}口碑 ${st.rep.toFixed(0)}${R && Math.round(st.rep) !== Math.round(prev) ? (st.rep > prev ? ' ▲' : ' ▼') : ''}</span></div>
      <div class="row">${bad.length ? bad.map(b => `<button class="small warnbtn" data-branch="${i}" data-btab="${b.tab}">⚠ ${b.text}</button>`).join('') : '<span class="pos">✔ 沒問題</span>'}</div></div>`; }).join('')}`;
}
// 店鋪評鑑：五項分數，最低的那項直接給建議和按鈕
const starLine = (n) => `<span class="stars" aria-label="${n} 顆星">${stars(n)}</span>`;
function reviewBox(st) {
  const r = G.reviewStore(S, st); if (!r) return ''; const worst = r.items.reduce((a, b) => b.v < a.v ? b : a);
  return `<div class="box review"><div class="revhead"><b>${esc(G.storeName(S, st).split('（')[0])}評鑑</b>${starLine(r.stars)}</div>
    ${r.items.map(x => `<div class="revrow"><span>${x.icon} ${x.name}</span><span class="bar"><i style="width:${x.v}%"></i></span><b>${Math.round(x.v)}</b></div>`).join('')}
    <div class="revtip">${r.next == null ? '五顆星！整條街最好的便利商店。' : `<b>再 ${Math.max(1, Math.ceil(r.next - r.score))} 分就有 ${r.stars + 1} 顆星。</b>最弱的是${worst.name}：${worst.tip}。 <button class="small" data-revgo="${worst.tab}">去處理</button>`}</div></div>`;
}
const TREND = { rev: ['營業額', money], profit: ['淨利', money], cust: ['每天來客', (v) => `${G.fmt(v)} 人`], rep: ['平均口碑', (v) => v.toFixed(0)] };
function trendBox() {
  if (S.trend.length < 2) return ''; const k = ui.trend || 'rev', [name, f] = TREND[k];
  return `<h4>每週走勢</h4><div class="subtabs">${Object.entries(TREND).map(([q, [n]]) => `<button class="small ${q === k ? 'on' : ''}" data-trend="${q}">${n}</button>`).join('')}</div>${lineChart(S.trend.map(t => ({ label: G.dayLabel(t.d), v: t[k] })), { name, format: f })}`;
}
function reportPanel() {
  return `${reviewBox(store())}${branchBox()}${trendBox()}${ledgerBox()}
    ${profitChart()}
    ${lastDayBox(store())}
    <h4>事件</h4><div class="hint" style="line-height:1.7">${S.log.slice(0, 20).map(esc).join('<br>') || '—'}</div>`;
}

// 任務
function questCard(q) {
  const T = QUEST_TEMPLATES[q.tpl]; const left = q.end - S.day + 1; const cap = T.kind === 'cap';
  const show = (v) => T.money ? money(v) : G.fmt(v);
  return `<div class="card"><b>${esc(G.questTitle(q))}</b> <span class="tag">${left <= 1 ? '本週結算' : `剩 ${left} 週`}</span><br>${esc(G.questText(q))}<br>
    <span class="bar ${cap ? 'cap' : ''}" style="width:160px"><i style="width:${G.questRatio(q) * 100}%"></i></span> ${show(q.prog)}／${show(q.target)}${cap ? '（上限）' : ''}<br>
    <span class="hint">獎勵：${G.rewardText(q)}</span></div>`;
}
function dailyBox() {
  const today = M.dateKey(); M.rollover(META, today);
  const ts = META.tasks.map(M.taskInfo);
  return `<div class="box"><b>📅 每日簽到</b>　連續 <b>${M.streakNow(META, today)}</b> 天・最高 ${META.best} 天・裝飾點 ${META.decor}<br>
    ${ts.map(t => `${t.claimed ? '✅' : t.done ? '🎁' : '⬜'} ${t.name}（${t.n}/${t.goal}）`).join('　')}<div class="row"><button class="small" id="dailyOpen">${META.last === today ? '查看每日任務' : '簽到'}</button></div></div>`;
}
function questPanel() {
  G.ensureQuests(S);
  const Q = S.quests;
  return `<h3>🎯 任務</h3><p class="hint">每週 3 個週任務、每月 1 個月任務，目標依店數和上週表現調整。完成給現金或口碑，還有裝飾點（這局 ${S.decor.points} 點＋簽到 ${META.decor} 點）。</p>
    <h4>本週任務</h4>${Q.week.map(questCard).join('') || '<p class="hint">開店後就會有任務。</p>'}
    <h4>本月任務</h4>${Q.month.map(questCard).join('') || '<p class="hint">—</p>'}
    <h4>🎊 季節任務</h4>${Q.event.map(questCard).join('') || `<p class="hint">節慶週（冬至、聖誕、跨年、春節、元宵）會多出季節任務。${(() => { const n = G.nextFestival(S); return n ? `下一個節慶：${n.f.icon}${n.f.name}（${n.month} 月第 ${n.week} 週，還有 ${n.weeksAway} 週）。` : ''; })()}</p>`}
    <div class="box">${coinLine()}　<button class="small" id="toLook">去兌換</button><br><span class="hint">季節代幣只能換店面裝飾、招牌色、制服色，不能換現金。</span></div>
    ${dailyBox()}
    <h4>最近紀錄（完成 ${S.totals.questsDone}・失敗 ${S.totals.questsFailed}）</h4><div class="hint" style="line-height:1.7">${Q.log.map(x => `${x.ok ? '✅' : '❌'} ${G.dayLabel(x.day)} ${esc(x.t)}`).join('<br>') || '—'}</div>`;
}
// 店面：等級、錢包（裝飾點兩池＋季節代幣）、裝飾、招牌色、制服色
const coinLine = () => Object.entries(COINS).map(([k, c]) => `${c.icon} ${c.name} <b>${S.seasonCoins[k] || 0}</b>`).join('　');
const lvBar = (I) => `<span class="bar" style="width:140px"><i style="width:${I.ratio * 100}%"></i></span> ${I.max ? '已滿級' : `${G.fmt(I.xp)}／${G.fmt(I.next)} → 「${I.nextTitle}」`}`;
function costButtons(attr, item, disabled) {
  const pts = G.pointsTotal(S, metaFor()); const out = [];
  if (item.pts) out.push(`<button class="small" ${attr} data-how="pts" ${disabled || pts < item.pts ? 'disabled' : ''}>${item.pts} 裝飾點</button>`);
  if (item.coin) for (const [k, n] of Object.entries(item.coin)) out.push(`<button class="small" ${attr} data-how="coin" ${disabled || (S.seasonCoins[k] || 0) < n ? 'disabled' : ''}>${COINS[k].icon}${n}</button>`);
  return out.join(' ');
}
function lookRow(kind, id, L) {
  const on = kind === 'sign' ? S.look.sign === id : S.look.uniform === id; const got = G.lookUnlocked(S, kind, id);
  const sw = kind === 'sign' ? `<i class="sw" style="background:linear-gradient(${L.main} 60%, ${L.accent} 60%)"></i>` : `<i class="sw" style="background:${L.color}"></i>`;
  const act = on ? '<span class="tag">使用中</span>' : got ? `<button class="small" data-lookset="${kind}:${id}">使用</button>`
    : L.lv ? `<span class="hint">品牌 Lv ${L.lv} 解鎖</span>` : costButtons(`data-lookbuy="${kind}:${id}"`, L);
  return `<div class="row">${sw} ${L.name} ${act}</div>`;
}
function lookPanel() {
  const st = store(); const SL = G.storeLevelInfo(st); const B = G.brandLevelInfo(S); const db = G.decorBonus(st);
  const nextLooks = [...Object.values(SIGN_COLORS).map(c => ['招牌', c]), ...Object.values(UNIFORMS).map(c => ['制服', c])].filter(([, c]) => c.lv && c.lv > B.lv).sort((a, b) => a[1].lv - b[1].lv);
  const nl = nextLooks.length ? nextLooks.filter(([, c]) => c.lv === nextLooks[0][1].lv) : [];
  const full = st.decor.length >= DECOR_RULES.max;
  return `<h3>🏪 ${esc(G.storeName(S, st))}</h3>
    <div class="box"><b>店面等級 Lv ${SL.lv}「${SL.title}」</b><br>${lvBar(SL)}<br>
      <span class="hint">經驗＝這家店累計營收每 5 萬 1 點＋每營業一週 1 點＋口碑超過 50 的部分 ×0.5。人流加成 +${(G.levelTrafficBonus(S, st) * 100).toFixed(2)}%（每級 +${LEVEL_BONUS.store * 100}%，最多 +${LEVEL_BONUS.storeCap * 100}%）</span></div>
    <div class="box"><b>品牌等級 Lv ${B.lv}「${B.title}」</b><br>${lvBar(B)}<br>
      <span class="hint">經驗＝成就點數＋最多店數 ×10＋全品牌累計營收每 50 萬 1 點。品牌等級決定能進軍哪些城市、解鎖招牌色與制服色。</span>
      ${nl.length ? `<br>⬆️ 升到 Lv ${nl[0][1].lv} 解鎖：${nl.map(([k, c]) => `${k}「${c.name}」`).join('、')}` : ''}</div>
    <h4>💳 錢包</h4><div class="box">🎨 裝飾點 <b>${G.pointsTotal(S, metaFor())}</b>（這局任務 ${S.decor.points}＋每日簽到 ${META.decor}）<br>
      <span class="hint">花裝飾點時先扣這局任務給的，不夠再扣簽到存下來的（簽到點數開新遊戲也還在）。</span><br>${coinLine()}<br>
      <span class="hint">季節代幣從節慶週的季節任務拿到，只能換裝飾與外觀。</span></div>
    <h4>🎄 店面裝飾（${st.decor.length}/${DECOR_RULES.max}）</h4>
    <p class="hint">擺在門口，不佔貨架格子；活動結束也會一直留著。每週口碑 +${db.rep.toFixed(2)}（上限 +${DECOR_RULES.repCap}）、人流 +${(db.traffic * 100).toFixed(1)}%（上限 +${DECOR_RULES.trafficCap * 100}%）。</p>
    ${st.decor.map(id => `<div class="row">${DECOR[id].icon} ${DECOR[id].name} <button class="small" data-undecor="${id}">收起來</button></div>`).join('') || '<p class="hint">還沒有擺裝飾。</p>'}
    <table class="grid"><tr><th class="l">裝飾</th><th>效果</th><th class="l">換取</th></tr>
    ${Object.entries(DECOR).map(([id, D]) => `<tr><td class="l">${D.icon} ${D.name}${D.season ? ` <span class="tag">${D.season === 'winter' ? '冬季' : '新春'}</span>` : ''}</td><td>口碑 +${D.rep}/週<br>人流 +${(D.traffic * 100).toFixed(1)}%</td>
      <td class="l">${st.decor.includes(id) ? '<span class="hint">已擺</span>' : costButtons(`data-decor="${id}"`, D, full)}</td></tr>`).join('')}</table>
    <h4>🪧 招牌顏色（全品牌）</h4>
    <div class="row"><i class="sw" style="background:linear-gradient(${G.signColor(S).main} 60%, ${G.signColor(S).accent} 60%)"></i> ${S.look.sign === 'auto' ? '<span class="tag">使用中</span> 自動：隨品牌等級換成最高級的顏色' : '<button class="small" data-lookset="sign:auto">改回自動（隨品牌等級）</button>'}</div>
    ${Object.entries(SIGN_COLORS).map(([id, L]) => lookRow('sign', id, L)).join('')}
    <h4>👕 制服顏色</h4>${Object.entries(UNIFORMS).map(([id, L]) => lookRow('uniform', id, L)).join('')}`;
}
function bindLook(b, st) {
  const done = (e, ok) => { metaSave(); act(e, ok); if (!e) rebuild3d(); };
  b.querySelectorAll('[data-decor]').forEach(x => x.onclick = () => { const D = DECOR[x.dataset.decor]; done(G.buyDecor(S, st, x.dataset.decor, x.dataset.how, metaFor()), `${D.icon} ${D.name}擺好了`); });
  b.querySelectorAll('[data-undecor]').forEach(x => x.onclick = () => done(G.removeDecor(st, x.dataset.undecor), '收起來了'));
  b.querySelectorAll('[data-lookbuy]').forEach(x => x.onclick = () => { const [k, id] = x.dataset.lookbuy.split(':'); done(G.buyLook(S, k, id, x.dataset.how, metaFor()), '換好了！'); });
  b.querySelectorAll('[data-lookset]').forEach(x => x.onclick = () => { const [k, id] = x.dataset.lookset.split(':'); done(G.setLook(S, k, id), '換好了！'); });
}
// 外觀變了：重畫 3D（店內要重擺店員）
function rebuild3d() { if (ui.running) return; if (ui.view === 'store') showStore(); else showCity(); }

// ---------- 活動 banner：進行中的節慶（遊戲內週次）、即將到來的節慶、真實日期的冬季氛圍 ----------
function renderBanner() {
  const el = $('#banner'); if (!el) return;
  const B = G.bannerInfo(S); const rows = [];
  const go = S.stores.length ? '<button class="small" data-bn="stock">去進貨</button> <button class="small" data-bn="quest">季節任務</button>' : '';
  B.active.forEach(f => rows.push(`<div><b>${f.icon} ${f.name}週</b>${f.traffic !== 1 ? `・人流 ×${f.traffic}` : ''}・熱賣 ${f.items.slice(0, 4).map(i => `${i.name}×${i.x}${i.seasonal ? (i.buyable ? '🎐' : '') : ''}`).join('、')}${f.coin ? `・季節任務送 ${f.coin.icon}${f.coin.name}` : ''} ${go}</div>`));
  if (!B.active.length && B.next && B.next.weeksAway <= 2) rows.push(`<div>⏳ 下個活動：${B.next.f.icon} <b>${B.next.f.name}</b>（遊戲 ${B.next.month} 月第 ${B.next.week} 週，還有 ${B.next.weeksAway} 週）— 先備好季節商品 ${S.stores.length ? '<button class="small" data-bn="stock">去進貨</button>' : ''}</div>`);
  if (REAL.winter) rows.push(`<div class="hint">❄️ ${REAL.label}・現實日期的冬季燈飾只是外觀；節慶加成看遊戲內月份</div>`);
  const off = ui.bannerOff === S.day || ui.running || rookie();
  el.classList.toggle('hidden', !rows.length || off);
  el.innerHTML = rows.join('') + '<button class="small x" id="bnClose" aria-label="收起活動資訊">✕</button>';
  el.querySelectorAll('[data-bn]').forEach(b => b.onclick = () => { ui.tab = b.dataset.bn; ui.sheet = true; if (ui.view !== 'store') showStore(); else refresh(); });
  $('#bnClose').onclick = () => { ui.bannerOff = S.day; refresh(); };
}

// ---------- 分享圖：canvas 畫一張 PNG 下載 ----------
function starStaff() {
  return S.staff.slice().sort((a, b) => (b.career?.xp || 0) - (a.career?.xp || 0) || b.mood - a.mood)[0] || null;
}
function shareImage() {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1080; const g = c.getContext('2d');
  const sc = G.signColor(S); const B = G.brandLevelInfo(S); const F = 'GoRound,"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif';
  g.fillStyle = '#f1f4f2'; g.fillRect(0, 0, 1080, 1080);
  g.fillStyle = sc.main; g.fillRect(0, 0, 1080, 190); g.fillStyle = sc.accent; g.fillRect(0, 190, 1080, 18);
  g.fillStyle = '#fff'; g.font = `900 76px ${F}`; g.textBaseline = 'middle'; g.fillText(S.brand, 60, 85);
  g.font = `bold 34px ${F}`; g.fillText(`品牌 Lv ${B.lv}「${B.title}」`, 60, 155);
  // 3D 畫面截圖（renderer 有保留繪圖緩衝）
  try {
    const v = W3.canvas; const w = 960, h = 380; const r = Math.max(w / v.width, h / v.height); const sw = w / r, sh = h / r;
    g.save(); g.beginPath(); g.roundRect(60, 240, w, h, 24); g.clip(); g.drawImage(v, (v.width - sw) / 2, (v.height - sh) / 2, sw, sh, 60, 240, w, h); g.restore();
  } catch (e) { /* 截不到圖就只畫數字 */ }
  const last = S.history[S.history.length - 1]; const star = starStaff();
  const rep = S.stores.length ? S.stores.reduce((a, x) => a + x.rep, 0) / S.stores.length : 0;
  const cities = S.cities.unlocked.filter(cid => G.storesIn(S, cid).length).map(cid => CITIES[cid].short);
  const stats = [
    ['🏪 店數', `${S.stores.length} 家${cities.length ? `（${cities.join('・')}）` : ''}`],
    ['💬 平均口碑', S.stores.length ? `${rep.toFixed(0)} 分` : '—'],
    ['📅 月獲利', last ? `${money(last.profit)}（${last.label}）` : '還沒結算'],
    ['🌟 明星員工', star ? `${star.name}（年資 ${star.career?.weeks || 0} 週${star.trait ? '・' + TRAITS[star.trait].name : ''}）` : '—'],
    ['⭐ 品牌等級', `Lv ${B.lv} ${B.title}`],
  ];
  stats.forEach(([k, v], i) => {
    const y = 680 + i * 66; g.fillStyle = i % 2 ? '#fff' : '#e6ece8'; g.fillRect(60, y - 30, 960, 60);
    g.fillStyle = '#55655e'; g.font = `bold 32px ${F}`; g.fillText(k, 84, y);
    g.fillStyle = '#15231e'; g.font = `bold 34px ${F}`; g.textAlign = 'right'; g.fillText(v, 996, y); g.textAlign = 'left';
  });
  g.fillStyle = '#55655e'; g.font = `26px ${F}`; g.fillText(`巷口便利王 3D・${G.dateText(S)}`, 60, 1045);
  c.toBlob(b => { if (!b) return toast('⚠️ 這個瀏覽器做不出圖片'); downloadBlob(`巷口便利王-${S.brand}-${S.year}年${S.month}月.png`, b); toast('📸 分享圖下載好了'); }, 'image/png');
}

// 圖鑑與成就
function bookPanel() {
  const c = S.collection; const cats = G.catProgress(S); const st = G.achStats(S);
  const titles = G.allTitles(S);
  const catBox = (k) => `<tr><td class="l" colspan="5"><span class="chip">${k.name}</span> ${k.sold}/${k.total}${k.done ? ` <span class="tag">🏅 ${k.title}</span>` : ` <span class="hint">全部賣過得「${k.title}」</span>`}</td></tr>`
    + PRODUCTS.filter(p => p.cat === k.cat).map(p => { const e = c[p.id]; return `<tr class="${e.sold ? '' : 'off'}"><td class="l">${e.sold ? '' : '❔ '}${p.name}${p.season ? ' 🎐' : ''}</td><td>${G.fmt(e.sold)}</td><td>${G.fmt(e.best)}</td><td class="${e.out ? 'neg' : ''}">${e.out ? G.fmt(e.out) : '-'}</td><td>${e.first >= 0 ? G.dayLabel(e.first) : '-'}</td></tr>`; }).join('');
  const ach = (a) => { const got = S.achievements[a.id] != null; const v = Math.min(st[a.stat], a.goal);
    return `<div class="card">${got ? '🏆' : '⬜'} <b>${a.name}</b> <span class="hint">${a.desc}</span>${got ? ` <span class="tag">${G.dayLabel(S.achievements[a.id])} 達成</span>` : ''}<br>
      ${got ? '' : `<span class="bar" style="width:120px"><i style="width:${v / a.goal * 100}%"></i></span> ${G.fmt(v)}／${G.fmt(a.goal)}　`}<span class="hint">稱號「${a.title}」・品牌點數 +${a.bp}</span></div>`; };
  const tabs = `<div class="subtabs">${[['goods', '📦 商品'], ['ach', '🏆 成就'], ['stamps', `🔖 集章冊（${G.stampCount(S)}/${(G.stampCells(S).length * 3)}）`], ['titles', `👑 稱號（${titles.length}）`]].map(([k, n]) => `<button class="small ${ui.bookTab === k ? 'on' : ''}" data-bt="${k}">${n}</button>`).join('')}</div>`;
  if (ui.bookTab === 'stamps') return `<h3>📖 圖鑑</h3>${tabs}${stampPanel()}`;
  if (ui.bookTab === 'titles') return `<h3>📖 圖鑑</h3>${tabs}${titlePanel(titles)}`;
  if (ui.bookTab === 'ach') return `<h3>📖 圖鑑</h3>${tabs}<h4>成就（${ACHIEVEMENTS.filter(a => S.achievements[a.id] != null).length}/${ACHIEVEMENTS.length}）</h4>${ACHIEVEMENTS.map(ach).join('')}`;
  return `<h3>📖 圖鑑</h3>${tabs}
    <div class="kv"><div>品牌等級</div><div>Lv ${G.brandLevel(S)} ${G.brandLevelInfo(S).title}（成就點數 ${S.brandPoints}）</div><div>裝飾點</div><div>${G.pointsTotal(S, metaFor())}（任務 ${S.decor.points}＋簽到 ${META.decor}）</div>
    ${S.stores.map(x => `<div>${esc(G.storeName(S, x).split('（')[0])}</div><div>Lv ${G.storeLevel(x)} ${G.storeLevelInfo(x).title}・累計 ${money(x.life.rev)}</div>`).join('')}</div>
    <h4>商品圖鑑（${cats.reduce((a, k) => a + k.sold, 0)}/${PRODUCTS.length}）</h4>
    <table class="grid"><tr><th class="l">商品</th><th>累計賣出</th><th>最佳週</th><th>缺貨</th><th>首次上架</th></tr>${cats.map(catBox).join('')}</table>
    <p class="hint">數量都換算成整週。🎐 是季節商品，只有當季能進貨。</p>`;
}
// 集章冊：7 種客群＋7 種地段，每格 3 章
function stampPanel() {
  const cells = G.stampCells(S); const R = STAMP_RULES;
  const cell = (c) => `<div class="stamp ${c.lv ? 'got' : ''}" title="${c.next != null ? `下一章：${c.kind === 'type' ? `累計接待 ${G.fmt(c.next)} 位` : `經營 ${c.next} 店週`}` : '已蓋滿'}">
    <div class="sname">${esc(c.name)}</div><div class="smarks">${Array.from({ length: c.max }, (_, i) => i < c.lv ? '🔴' : '⚪').join('')}</div>
    <div class="hint">${c.kind === 'type' ? `${G.fmt(c.v)} 位` : `${c.v} 店週`}</div></div>`;
  return `<p class="hint">客群章：累計接待人數 ${R.type.map(G.fmt).join('／')} 位；地段章：在這種地段經營 ${R.site.join('／')} 店週（一家店營業一週＝1）。每一格都有章得「${R.rewards[0].title}」（品牌點數 +${R.rewards[0].bp}），全部蓋滿得「${R.rewards[1].title}」（+${R.rewards[1].bp}）。</p>
    <h4>👥 客群（${cells.filter(c => c.kind === 'type').reduce((a, c) => a + c.lv, 0)}/21）</h4><div class="stampbook">${cells.filter(c => c.kind === 'type').map(cell).join('')}</div>
    <h4>🏙️ 地段（${cells.filter(c => c.kind === 'site').reduce((a, c) => a + c.lv, 0)}/21）</h4><div class="stampbook">${cells.filter(c => c.kind === 'site').map(cell).join('')}</div>
    <p>${G.stampTitles(S).map(t => `<span class="tag">📕 ${t}</span>`).join('') || '<span class="hint">還沒集滿。</span>'}</p>`;
}
// 稱號：成就、分類、地段王、集章冊
function titlePanel(titles) {
  const sh = G.districtShare(S);
  const rows = Object.entries(DISTRICT_TITLES).map(([d, name]) => {
    const t = S.districtTitles[d] || 0; const o = sh[d]; const nx = DISTRICT_TITLE_RULES[t + 1];
    return `<tr><td class="l">${DISTRICTS[d].icon} ${DISTRICTS[d].name}</td><td>${o.mine}／${o.rival}</td><td>${Math.round(o.share * 100)}%</td><td class="l">${t ? `<span class="tag">👑 ${G.districtTitleName(d, t)}</span>` : ''}${nx ? ` <span class="hint">下一級：${nx.stores} 家、市佔 ${nx.share * 100}%</span>` : ''}</td></tr>`;
  }).join('');
  return `<h4>全部稱號（${titles.length}）</h4><div>${titles.map(t => `<span class="tag">${esc(t)}</span>`).join('') || '<span class="hint">還沒有稱號。</span>'}</div>
    <h4>👑 地段王</h4><p class="hint">同一種地段（全台已解鎖的城市一起算）：我的店至少 ${DISTRICT_TITLE_RULES[1].stores} 家、市佔（我／我＋${RIVAL_NAME}）${DISTRICT_TITLE_RULES[1].share * 100}% 以上得「學區王」這類稱號；${DISTRICT_TITLE_RULES[2].stores} 家、${DISTRICT_TITLE_RULES[2].share * 100}% 以上得「全台」稱號。拿到就保留。</p>
    <table class="grid"><tr><th class="l">地段</th><th>我／大鯨</th><th>市佔</th><th class="l">稱號</th></tr>${rows}</table>`;
}

// ---------- 裝飾商店（沒有付款、沒有付費；代幣只能換外觀） ----------
function shopModal() {
  const st = store(); const P = G.pointsTotal(S, metaFor()); const cat = G.shopCatalog(S);
  const rowOf = (x) => {
    const I = x.item; let actHtml;
    if (x.kind === 'decor') actHtml = !st ? '<span class="hint">先開店</span>' : st.decor.includes(x.id) ? '<span class="hint">這家店已擺</span>' : costButtons(`data-sdecor="${x.id}"`, I, st.decor.length >= DECOR_RULES.max);
    else actHtml = x.owned ? '<span class="hint">已擁有</span>' : x.lockLv ? `<span class="hint">品牌 Lv ${x.lockLv} 免費解鎖</span>` : costButtons(`data-slook="${x.kind}:${x.id}"`, I);
    const eff = x.kind === 'decor' ? `口碑 +${I.rep}/週・人流 +${(I.traffic * 100).toFixed(1)}%` : '外觀';
    return `<tr><td class="l">${x.icon} ${esc(x.name)}${I.season ? ` <span class="tag">${I.season === 'winter' ? '冬季' : '新春'}</span>` : ''}</td><td class="l hint">${eff}</td><td class="l">${actHtml}</td></tr>`;
  };
  const ex = Object.entries(COIN_EXCHANGE).map(([k, rate]) => `<div class="row">${COINS[k].icon} ${COINS[k].name} ${S.seasonCoins[k] || 0} 枚　1 枚 → ${rate} 裝飾點 <button class="small" data-exch="${k}" data-n="1" ${(S.seasonCoins[k] || 0) < 1 ? 'disabled' : ''}>換 1 枚</button><button class="small" data-exch="${k}" data-n="${S.seasonCoins[k] || 0}" ${(S.seasonCoins[k] || 0) < 2 ? 'disabled' : ''}>全部換</button></div>`).join('');
  modal('🛍️ 裝飾商店', `<div class="box">🎨 裝飾點 <b>${P}</b>${inChallenge() ? '（挑戰中只能用這局的點數）' : `（這局任務 ${S.decor.points}＋每日簽到 ${META.decor}）`}　${coinLine()}</div>
    ${st ? `<p class="hint">裝飾會擺在「${esc(G.storeName(S, st))}」門口（${st.decor.length}/${DECOR_RULES.max}）；要擺別家店，先在上方切換店面。招牌色、制服色是全品牌共用。</p>` : ''}
    <table class="grid"><tr><th class="l">商品</th><th class="l">效果</th><th class="l">換取</th></tr>${cat.map(rowOf).join('')}</table>
    <h4>🔁 代幣兌換</h4>${ex}<p class="hint">季節代幣從節慶週的季節任務拿到；換成裝飾點後一樣只能買外觀，不能換現金或能力。</p>
    <div class="box soon">💎 加值商店 <span class="tag">即將推出</span><br><span class="hint">目前沒有任何付費功能，也沒有付款後端；所有東西都只能用遊戲裡拿到的點數換。</span></div>`, [{ t: '關閉', primary: true }]).then(() => refresh());
  const m = $('#modal'); const again = (e, ok) => { metaSave(); if (e) toast('⚠️ ' + e); else { toast(ok); save(); rebuild3d(); } shopModal(); };
  m.querySelectorAll('[data-sdecor]').forEach(x => x.onclick = () => { const D = DECOR[x.dataset.sdecor]; again(G.buyDecor(S, st, x.dataset.sdecor, x.dataset.how, metaFor()), `${D.icon} ${D.name}擺好了`); });
  m.querySelectorAll('[data-slook]').forEach(x => x.onclick = () => { const [k, id] = x.dataset.slook.split(':'); again(G.buyLook(S, k, id, x.dataset.how, metaFor()), '換好了！'); });
  m.querySelectorAll('[data-exch]').forEach(x => x.onclick = () => again(G.exchangeCoins(S, x.dataset.exch, +x.dataset.n), `裝飾點 +${+x.dataset.n * COIN_EXCHANGE[x.dataset.exch]}`));
}

// ---------- 每週挑戰（真實週次、固定 seed、本地排行榜；不碰主存檔，只給裝飾點） ----------
const chScore = (goal, v) => goal === 'rev' ? money(v) : goal === 'served' ? `${G.fmt(v)} 人` : `${G.fmt(v)} 分`;
function savedChallenge() {
  let raw = null; try { raw = localStorage.getItem(CH.CH_KEY); } catch (e) { return null; }
  if (raw == null) return null; const r = parseSave(raw);
  return r.ok && r.state.challenge?.goal ? r.state : null;
}
function reseed() { G.seed((Date.now() ^ (Math.random() * 2 ** 31)) >>> 0); }
function challengeModal() {
  const key = CH.weekKey(); const spec = CH.challengeSpec(key); const G0 = CHALLENGE_GOALS[spec.goal];
  const board = CH.loadBoard(localStorage); const w = board.weeks[key];
  const prev = savedChallenge(); const cont = prev && prev.challenge.id === key ? prev : null;
  const preview = CH.newChallenge(spec); reseed(); // 只是拿來看門檻與地塊，主遊戲的亂數重新播種
  const lot = G.lotById(preview, preview.stores[0].lotId); const tiers = preview.challenge.tiers;
  const past = Object.entries(board.weeks).filter(([k]) => k !== key).sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, 5);
  modal('🏁 每週挑戰', `<p><b>${key}</b>（照真實週次，每週一換題；同一週大家的題目、地塊、應徵者都一樣）</p>
    <div class="box"><b>${G0.name}</b>：${G0.text}<br>地點：台北 ${esc(lot.area || '')}・${DISTRICTS[lot.district].icon}${DISTRICTS[lot.district].name}（每日人潮約 ${G.fmt(lot.traffic)}）・玩 ${spec.weeks} 週<br>
      已經幫你開好店、擺好設備、排好 6 個人、進好貨，剩下看你調整。<br>
      🥉 ${chScore(spec.goal, tiers[0])}　🥈 ${chScore(spec.goal, tiers[1])}　🥇 ${chScore(spec.goal, tiers[2])}<br>
      <span class="hint">獎勵只有裝飾點：銅 +${CHALLENGE_RULES.rewards[0]}、銀 +${CHALLENGE_RULES.rewards[1]}、金 +${CHALLENGE_RULES.rewards[2]}（每週每級只發一次，重玩刷不到）。挑戰是獨立的一局，不影響主存檔的現金與進度。</span></div>
    <h4>本週排行榜（本機）</h4>${w ? `<table class="grid"><tr><th>#</th><th class="l">品牌</th><th>成績</th><th class="l">時間</th></tr>${w.runs.map((r, i) => `<tr><td>${i + 1}</td><td class="l">${esc(r.brand)}</td><td>${chScore(w.goal, r.score)}</td><td class="l hint">${when(r.at)}</td></tr>`).join('')}</table>` : '<p class="hint">這週還沒有紀錄。</p>'}
    ${past.length ? `<h4>前幾週最佳</h4>${past.map(([k, x]) => `<div>${k}・${CHALLENGE_GOALS[x.goal].name}：${chScore(x.goal, x.best)}${x.paid ? ` ${'🥉🥈🥇'.slice(0, x.paid * 2)}` : ''}</div>`).join('')}` : ''}
    ${prev && !cont ? '<p class="hint">上一週沒玩完的挑戰已經過期，開始新挑戰會清掉它。</p>' : ''}`,
  [{ t: '關閉' }, { t: cont ? `繼續挑戰（第 ${CH.weeksPlayed(cont) + 1} 週）` : '開始挑戰', primary: true }]).then(i => {
    if (i !== 1) return;
    startChallenge(cont || CH.newChallenge(spec));
  });
}
function startChallenge(state) {
  save(); ui.main = S; S = state; save();
  ui.sel = 0; ui.lot = null; ui.spot = null; ui.fix = null; ui.replays = {}; ui.tab = 'fixture';
  showStore(); toast('🏁 挑戰開始！主存檔已經存好了');
}
// 先回主存檔（挑戰進度留在 CH_KEY，可以繼續）
function leaveChallenge() {
  if (!ui.main) return;
  save(); S = ui.main; ui.main = null; reseed();
  ui.sel = 0; ui.lot = null; ui.spot = null; ui.fix = null; ui.replays = {};
  S.stores.length ? showStore() : showCity(); toast('回到主存檔');
}
async function finishChallenge() {
  const C = S.challenge; const brand = ui.main?.brand || S.brand;
  const board = CH.loadBoard(localStorage); const r = CH.recordRun(board, C, brand); CH.saveBoard(localStorage, board);
  if (r.decor) { META.decor += r.decor; metaSave(); }
  try { localStorage.removeItem(CH.CH_KEY); } catch (e) { /* 忽略 */ }
  const main = ui.main; S = main; ui.main = null; reseed();
  ui.sel = 0; ui.lot = null; ui.spot = null; ui.fix = null; ui.replays = {};
  if (S) { S.stores.length ? showStore() : showCity(); } else title();
  await modal('🏁 挑戰結算', `<p>${CHALLENGE_GOALS[C.goal].name}：<b style="font-size:20px">${chScore(C.goal, r.score)}</b> ${['', '🥉 銅牌', '🥈 銀牌', '🥇 金牌'][r.tier]}</p>
    <p>${r.best ? '🎉 本週新紀錄！' : ''}本機排行第 ${r.rank} 名。${r.decor ? `裝飾點 +${r.decor}（已存進簽到的裝飾點，跨存檔都能用）` : '這週這個等級的獎勵已經領過了。'}</p>
    <p class="hint">挑戰是獨立的一局，主存檔的現金與進度都沒變。</p>`);
  refresh();
}

// ---------- 新手教學：阿福伯一步一步帶（可跳過） ----------
// 不想一格一格來的人，阿福伯可以代勞；之後都還能改
const GUIDE_DO = {
  fixture: ['幫我擺好', () => { if (ui.view !== 'store') showStore(); applyTemplate(); }],
  staff: ['幫我排班', () => { autoStaff(store()); if (ui.view === 'store') showStore(); }],
  stock: ['幫我進貨', () => autoBuyNow()],
};
async function applyTemplate(st = store()) {
  if (st.fixtures.length && await modal('套用建議配置', '會把目前的設備全部退掉（全額退費），換成阿福伯建議的配置。', [{ t: '取消' }, { t: '套用', primary: true }]) !== 1) return;
  const r = G.applyTemplate(S, st); ui.fix = null; save(); redrawStore(); act(null, r.ok ? '擺好了！記得排班和進貨' : '擺好了，但還有問題要處理');
}
function autoBuyNow() { const r = G.autoBuy(S); if (r.spent) { metaTrack('buy'); SND.play('buy'); } act(r.msg, r.spent ? `🚚 進貨花了 ${money(r.spent)}` : '目前不用補貨'); }
function renderGuide() {
  let el = $('#guide');
  if (!el) { el = document.createElement('div'); el.id = 'guide'; el.className = 'float'; $('#stage').appendChild(el); }
  if (!S || S.challenge) { el.classList.add('hidden'); return; }
  const got = G.tutorialAdvance(S);
  if (got.length) { save(); const pts = got.reduce((a, g) => a + g.reward, 0); toast(got.some(g => g.done) ? `👴 阿福伯：出師了！教學完成，裝飾點 +${pts}` : `👴 阿福伯：做得好！（${got.map(g => g.title).filter(Boolean).join('、')}）裝飾點 +${pts}`); }
  const step = G.tutorialStep(S);
  if (!step || ui.running) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  el.innerHTML = `<div class="who">👴 阿福伯 <span class="hint">教學 ${S.tutorial.step + 1}/${TUTORIAL.length}・${step.title}</span></div><div>${esc(step.line)}</div>
    <div class="row">${GUIDE_DO[step.id] ? `<button class="small primary" id="tutDo">${GUIDE_DO[step.id][0]}</button>` : ''}<span class="sp"></span><button class="small" id="tutSkip">跳過教學</button></div>`;
  if ($('#tutDo')) $('#tutDo').onclick = () => GUIDE_DO[step.id][1]();
  $('#tutSkip').onclick = async () => { if (await modal('跳過教學', '之後不會再出現（也不會補發教學獎勵）。確定跳過嗎？', [{ t: '取消' }, { t: '跳過', primary: true }]) === 1) { G.skipTutorial(S); save(); } refresh(); };
}

// 每日簽到視窗（真實日期）
function dailyModal() {
  const today = M.dateKey(); M.rollover(META, today); metaSave();
  const signed = META.last === today; const next = M.checkInReward(signed ? META.streak : M.streakNow(META, today) + 1);
  modal('📅 每日簽到', `<p>連續簽到 <b>${M.streakNow(META, today)}</b> 天（最高 ${META.best} 天，共 ${META.total} 天）・累積裝飾點 <b>${META.decor}</b></p>
    <div class="row"><button class="primary" id="checkIn" ${signed ? 'disabled' : ''}>${signed ? '今天已簽到' : `簽到 +${next} 裝飾點`}</button><span class="hint">連續簽到每天多 1 點（最多 +7）；斷一天就重新算。</span></div>
    <h4>今日任務（每天換一組）</h4>
    ${META.tasks.map(M.taskInfo).map(t => `<div class="card">${t.claimed ? '✅' : t.done ? '🎁' : '⬜'} <b>${t.name}</b>　${t.n}/${t.goal}　<span class="hint">裝飾點 +${t.decor}</span>
      ${t.done && !t.claimed ? `<button class="small green" data-claim="${t.id}">領取</button>` : ''}</div>`).join('')}
    <p class="hint">簽到與每日任務只給裝飾點（之後可以用來佈置店面），沒有現金，也不會因為沒上線而累積收益。</p>`, [{ t: '關閉', primary: true }]).then(() => refresh());
  $('#checkIn').onclick = () => { const r = M.checkIn(META, today); metaSave(); toast(r.ok ? `簽到成功！連續 ${r.streak} 天，裝飾點 +${r.decor}` : '⚠️ ' + r.error); dailyModal(); };
  $('#modal').querySelectorAll('[data-claim]').forEach(b => b.onclick = () => { const r = M.claimTask(META, today, b.dataset.claim); metaSave(); toast(r.ok ? `裝飾點 +${r.decor}` : '⚠️ ' + r.error); dailyModal(); });
}

// 各面板的按鈕；沒顯示的面板自然選不到東西
function bindSide(b) { const st = store(); bindFixture(b, st); bindStock(b); bindPrice(b, st); bindStaff(b, st); bindLook(b, st); bindReport(b);
  b.querySelectorAll('[data-bt]').forEach(x => x.onclick = () => { ui.bookTab = x.dataset.bt; renderSide(); }); if ($('#dailyOpen')) $('#dailyOpen').onclick = dailyModal; b.querySelectorAll('[data-branch]').forEach(x => x.onclick = () => { ui.sel = +x.dataset.branch; ui.fix = null; ui.tab = x.dataset.btab; if (ui.tab === 'staff') ui.staffView = 'team'; showStore(); ui.sheet = true; refresh(); $('#sideBody').scrollTop = 0; }); if ($('#toLook')) $('#toLook').onclick = () => { ui.tab = 'look'; renderSide(); }; }
function bindReport(b) {
  bindChart(b); b.querySelectorAll('[data-trend]').forEach(x => x.onclick = () => { ui.trend = x.dataset.trend; renderSide(); });
  b.querySelectorAll('[data-revgo]').forEach(x => x.onclick = () => { ui.tab = x.dataset.revgo; if (ui.tab === 'staff') ui.staffView = 'team'; refresh(); $('#sideBody').scrollTop = 0; });
}
function bindFixture(b, st) {
  b.querySelectorAll('[data-slot]').forEach(s => s.onchange = () => { G.setSlot(S, st, ui.fix, +s.dataset.slot, s.value); save(); redrawStore(); refresh(); });
  b.querySelectorAll('[data-fix]').forEach(x => x.onclick = () => { ui.fix = x.dataset.fix; redrawStore(); refresh(); });
  b.querySelectorAll('[data-fx]').forEach(x => x.onclick = () => {
    const f = st.fixtures.find(q => q.id === ui.fix); if (!f) return;
    const a = x.dataset.fx;
    if (a === 'rot') { for (let k = 1; k <= 3; k++) { const r = (f.rot + k) % 4; if (!G.moveFixture(st, f.id, f.x, f.z, r)) { save(); redrawStore(); return refresh(); } } toast('⚠️ 這裡轉不過去'); }
    if (a === 'move') { setTool({ kind: 'move', fid: f.id, type: f.type, rot: f.rot }); if (ui.mobile) ui.sheet = false; toast('在地板上點新位置'); refresh(); }
    if (a === 'sell') { const e = G.sellFixture(S, st, f.id); if (e) return toast('⚠️ ' + e); ui.fix = null; save(); redrawStore(); refresh(); }
    if (a === 'close') { ui.fix = null; redrawStore(); refresh(); }
  });
}
function bindStock(b) {
  b.querySelectorAll('[data-buy]').forEach(x => x.onclick = () => { const e = G.buy(S, x.dataset.buy, +x.dataset.q); if (!e) metaTrack('buy'); act(e); });
  if ($('#auto')) $('#auto').onclick = autoBuyNow;
  if ($('#autoStock')) $('#autoStock').onchange = (e) => { S.autoStock = e.target.checked; act(null, S.autoStock ? '🚚 之後開門前會自動補貨' : '自動補貨關掉了'); };
  if ($('#whup')) $('#whup').onclick = () => act(G.upgradeWarehouse(S), '倉庫擴建完成');
}
function bindPrice(b, st) {
  b.querySelectorAll('[data-price]').forEach(i => i.onchange = () => { const p = PROD[i.dataset.price]; st.prices[p.id] = G.clamp(Math.round(+i.value || p.ref), 1, p.ref * 3); metaTrack('price'); G.tutorialSeen(S, 'price'); act(); });
  b.querySelectorAll('[data-all]').forEach(x => x.onclick = () => { PRODUCTS.forEach(p => st.prices[p.id] = Math.round(p.ref * +x.dataset.all)); metaTrack('price'); G.tutorialSeen(S, 'price'); act(); });
  if ($('#copyPrice')) $('#copyPrice').onclick = () => { S.stores.forEach(o => o.prices = { ...st.prices }); act(null, '已套用到所有店'); };
}
function bindStaff(b, st) {
  const staffAct = (e, ok) => { if (!e) metaTrack('staff'); act(e, ok); };
  if ($('#autoStaff')) $('#autoStaff').onclick = () => { autoStaff(st); rebuild3d(); };
  b.querySelectorAll('[data-shift]').forEach(s => s.onchange = () => { if (s.value) staffAct(G.toggleShift(S, st, +s.dataset.shift, s.value)); });
  b.querySelectorAll('[data-unshift]').forEach(x => x.onclick = () => staffAct(G.toggleShift(S, st, +x.dataset.unshift, x.dataset.p)));
  b.querySelectorAll('[data-wage]').forEach(i => i.onchange = () => { const p = S.staff.find(q => q.id === i.dataset.wage); p.wage = Math.max(MIN_WAGE, Math.round(+i.value || p.wage)); staffAct(null, `${p.name} 時薪調成 $${p.wage}`); });
  b.querySelectorAll('[data-train]').forEach(x => x.onclick = () => act(G.train(S, x.dataset.train, x.dataset.k), '訓練完成'));
  b.querySelectorAll('[data-bonus]').forEach(x => x.onclick = () => act(G.bonus(S, x.dataset.bonus), '店員很開心！'));
  b.querySelectorAll('[data-fire]').forEach(x => x.onclick = async () => { const p = S.staff.find(q => q.id === x.dataset.fire); if (await modal('解雇', `確定請 ${esc(p.name)} 走路？`, [{ t: '取消' }, { t: '解雇', primary: true }])) { G.fireStaff(S, p.id); act(); } });
  b.querySelectorAll('[data-hire]').forEach(x => x.onclick = () => act(G.hire(S, x.dataset.hire), '錄取了，記得排班'));
  b.querySelectorAll('[data-jobad]').forEach(x => x.onclick = () => act(G.jobAd(S, x.dataset.jobad), x.dataset.jobad === 'gold' ? '🏅 獵才公司介紹了兩位好手' : '新的應徵者來了'));
  b.querySelectorAll('[data-sv]').forEach(x => x.onclick = () => { ui.staffView = x.dataset.sv; renderSide(); });
  b.querySelectorAll('[data-promote]').forEach(x => x.onclick = () => staffAct(G.promote(S, st, x.dataset.promote), '👔 晉升店長！'));
  b.querySelectorAll('[data-demote]').forEach(x => x.onclick = () => staffAct(G.demote(S, st), '已卸任店長'));
  b.querySelectorAll('[data-retire]').forEach(x => x.onclick = async () => {
    const p = S.staff.find(q => q.id === x.dataset.retire);
    if (await modal('光榮退休', `${esc(p.name)} 在這裡做了 ${p.career.weeks} 週，要讓他光榮退休、進名人堂嗎？<br><span class="hint">退休後就不能再排班了。品牌點數 +2。</span>`, [{ t: '取消' }, { t: '光榮退休', primary: true }]) === 1) act(G.retire(S, p.id), `🎖️ ${p.name} 光榮退休，進了名人堂`);
  });
}

function copyFrom(from) {
  const r = G.copyLayout(S, from, store()); ui.fix = null; save(); redrawStore();
  act(null, `擺好了 ${r.put} 件設備${r.skip ? `，有 ${r.skip} 件放不下或錢不夠` : ''}${r.ok ? '' : '，還有問題要處理'}`);
}
function autoStaff(st) {
  const r = G.autoStaff(S, st); metaTrack('staff');
  act(r.left ? `還有 ${r.left} 班沒人，去「應徵者」刊登徵才` : null, r.hired ? `錄取了 ${r.hired} 個人，三班都排好了` : '三班都排好了');
}

// ---------- 宣傳活動 ----------
function promoModal() {
  const cur = S.promo?.id;
  const card = ([id, A]) => {
    const why = G.promoBlock(S, id), locked = S.stores.length < A.stores, tired = !G.promoFresh(S, id);
    return `<div class="card promo ${cur === id ? 'on' : ''} ${locked ? 'locked' : ''}"><div><b>${A.icon} ${A.name}</b>${tired ? ' <span class="tag">最近辦過，效果剩一半</span>' : ''}<br><span class="hint">${A.desc}</span></div>
      ${cur === id ? '<button class="small" data-promo="">取消</button>' : `<button class="small" data-promo="${id}" ${why ? 'disabled' : ''}>${locked ? why : money(G.promoCost(S, id))}</button>`}</div>`;
  };
  modal('📣 這週要辦什麼活動？', `<p class="hint">一次辦一檔，只管下一個營業週，所有分店一起辦。店越多，能辦的越多。同一檔 ${PROMO_RULES.tired} 週內再辦，效果剩一半。</p>${Object.entries(PROMOS).map(card).join('')}`, [{ t: '好', primary: true }]).then(() => refresh());
  $('#modal').querySelectorAll('[data-promo]').forEach(b => b.onclick = () => {
    if (b.dataset.promo) { const e = G.startPromo(S, b.dataset.promo); if (e) return toast('⚠️ ' + e); SND.play('buy'); } else G.cancelPromo(S);
    save(); promoModal();
  });
}

// ---------- 下方：營業 ----------
// 開門前的提醒
function openingWarnings() {
  const warns = [];
  S.stores.forEach(st => {
    const chk = G.checkLayout(st); if (!chk.ok) warns.push(`${G.storeName(S, st).split('（')[0]}：${chk.problems[0]}`);
    const empty = st.schedule.map((sh, i) => sh.length ? null : SHIFTS[i].name).filter(Boolean);
    if (empty.length) warns.push(`${G.storeName(S, st).split('（')[0]}：${empty.join('、')}沒人`);
  });
  if (G.whUsed(S) === 0 && !S.autoStock && S.stores.every(st => st.fixtures.every(f => f.stock.every(n => !n)))) warns.push('倉庫是空的，記得進貨');
  return warns;
}
function renderBottom() {
  const el = $('#bottom');
  if (!S.stores.length) { el.innerHTML = `<div class="info">👆 在地圖上找一條街，點一下就能蓋店。</div>`; return; }
  const warns = openingWarnings();
  el.innerHTML = `<div class="clock" id="clock">06:00</div>
    <button class="primary go" id="go" ${ui.running || S.gameOver ? 'disabled' : ''}>${ui.running ? '營業中…' : '▶ 開始營業'}</button>
    ${ui.running ? '' : `<span class="prep"><button class="small ${S.promo ? 'on' : ''}" id="promo">📣 ${S.promo ? PROMOS[S.promo.id].name : '辦活動'}</button><button class="small ${S.autoStock ? 'on' : ''}" id="autoTog" aria-pressed="${S.autoStock}">🚚 自動補貨${S.autoStock ? '開' : '關'}</button></span>`}
    <span class="speeds ${ui.running ? '' : 'hidden'}"><button class="small ${ui.paused ? 'on' : ''}" id="pause" aria-label="暫停" aria-pressed="${!!ui.paused}">⏸</button>${[1, 3, 10].map(v => `<button class="small ${ui.speed === v ? 'on' : ''}" data-speed="${v}">${v}x</button>`).join('')}<button class="small" data-speed="skip">跳過</button></span>
    <div class="info" id="live">${warns.length ? warns.slice(0, 3).map(w => `<span class="neg">⚠ ${esc(w)}</span>`).join('<br>') : `<span class="pos">準備好了，開門吧！</span>${ui.running ? '' : G.eventNote(S).map(t => `<br>${esc(t)}`).join('')}`}</div>`;
  $('#go').onclick = startDay;
  if ($('#pause')) $('#pause').onclick = () => setPause(!ui.paused);
  if ($('#promo')) $('#promo').onclick = promoModal;
  if ($('#autoTog')) $('#autoTog').onclick = () => { S.autoStock = !S.autoStock; act(null, S.autoStock ? '🚚 之後開門前會自動補貨' : '自動補貨關掉了'); };
  el.querySelectorAll('[data-speed]').forEach(b => b.onclick = () => { setPause(false); ui.speed = b.dataset.speed === 'skip' ? 'skip' : +b.dataset.speed; if (ui.speed !== 'skip') el.querySelectorAll('[data-speed]').forEach(x => x.classList.toggle('on', x === b)); });
}

function setPause(v) { ui.paused = v; const b = $('#pause'); if (b) { b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); } const g = $('#go'); if (g && ui.running) g.textContent = v ? '暫停中' : '營業中…'; }
async function startDay() {
  if (ui.running) return;
  const bad = S.stores.filter(st => !G.checkLayout(st).ok || st.schedule.some(sh => !sh.length));
  if (bad.length && await modal('出發前確認', `<p>有店還沒準備好：</p><ul>${bad.map(st => `<li>${esc(G.storeName(S, st))}</li>`).join('')}</ul><p class="hint">沒排班的時段會關門，配置有問題的設備不會賣東西。</p>`, [{ t: '回去處理' }, { t: '照樣開門', primary: true }]) !== 1) return;
  setTool(null);
  const lv0 = G.brandLevel(S);
  const auto = G.autoRestock(S); if (auto?.spent) metaTrack('buy');
  const { report, month, replays } = G.simulateDay(S); report.auto = auto;
  if (S.challenge) CH.updateScore(S, report);
  ui.replays = replays; save(); autoBackup(); metaTrack('week');
  if (ui.view !== 'store') showStore();
  ui.running = true; ui.today = report; ui.paused = false; if (ui.mobile) ui.sheet = false; if (ui.speed === 'skip') ui.speed = 1; refresh();
  const st = store(); const rp = replays[st.id]; const R = report.stores.find(r => r.id === st.id);
  applyLook(); W3.showStore(S, st, { weather: report.weather }); W3.renderFixtures([]); W3.updateStock(rp.snapshots[0].stock);
  const who = ui.who = personCard({ $, esc, replay: rp, staff: (id) => S.staff.find(p => p.id === id), pick: (c) => W3.pickPerson(c), money, G }); W3.handlers.person = who.show;
  SND.play('open'); const heard = { in: 0, out: 0 }; // 客人進門、結帳各響一聲（太密的由 sound.js 擋掉）
  const enters = rp.customers.map(c => c.t0), pays = rp.customers.filter(c => c.end != null).sort((a, b) => a.end - b.end);
  await new Promise(res => W3.play(rp, {
    speed: () => ui.paused ? 0 : ui.speed,
    onShift: (sh) => { $('#live').innerHTML = `🕒 ${SHIFTS[sh].name}：${rp.sched[sh].map(p => esc(p.name)).join('、') || '<span class="neg">沒人，鐵門拉下來</span>'}`; },
    onTick: (t) => {
      SND.setMood(t < 720 ? 'day' : 'night'); who.tick(t);
      if (t < 1440) { while (enters[heard.in] <= t) { heard.in++; SND.play('door'); } while (pays[heard.out]?.end <= t) SND.play(pays[heard.out++].angry ? 'angry' : 'pay'); }
      const h = Math.floor(t / 60 + 6) % 24, m = Math.floor(t % 60);
      $('#clock').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      const done = rp.customers.filter(c => c.end != null && c.end <= t && !c.angry);
      const rev = done.reduce((a, c) => a + c.bought.reduce((b, x) => b + x.price, 0), 0);
      const inStore = rp.customers.filter(c => c.t0 <= t && (c.t1 == null || c.t1 > t)).length;
      const live = $('#live'); if (live && !live.dataset.k) { live.dataset.k = 1; }
      const lv = $('#livestat') || (() => { const d = document.createElement('div'); d.id = 'livestat'; d.className = 'live'; $('#live').after(d); setTimeout(layout, 0); return d; })(); // 收銀台變高了，抽屜要跟著往上移
      lv.innerHTML = `店內 <b>${inStore}</b> 人　結帳 <b>${done.length}</b>　營收 <b>${money(rev)}</b>`;
    },
    onDone: res,
  }));
  who.close(); W3.handlers.person = idlePerson; SND.setMood('day'); ui.paused = false;
  ui.running = false; ui.speed = ui.speed === 'skip' ? 1 : ui.speed;
  showStore();
  await dayReport(report, R, lv0);
  if (month) await monthReport(month);
  if (S.challenge) { if (CH.challengeOver(S)) await finishChallenge(); else refresh(); return; }
  if (S.gameOver) {
    await modal('破產了……', `<p style="font-size:17px">${esc(S.brand)} 撐了 ${S.history.length} 個月，最多開到 ${Math.max(1, ...S.history.map(h => h.stores))} 家店。</p><p>下次一定更好！</p>`, [{ t: '再來一次', primary: true }]);
    try { SL.deleteSlot(localStorage, ui.slot); } catch (e) { /* 忽略 */ }
    return title();
  }
  refresh(); await eventModal();
}
// 平常點店員：打開員工分頁
function idlePerson(w) { if (!w?.staff) return; ui.tab = 'staff'; ui.staffView = 'team'; ui.sheet = true; refresh(); }
// 突發事件：先講清楚每個選項會怎樣，選完再告訴你結果
async function eventModal() {
  const ev = G.pendingEvent(S); if (!ev || ui.running) return; SND.play('door');
  const done = modal(`${ev.icon} ${ev.title}`, `<div class="evwho">${esc(ev.who)}<span class="hint">・${esc(G.storeName(S, ev.st))}</span></div><p class="evtext">${esc(ev.text)}</p>
    <div class="evopts">${ev.options.map((o, i) => `<button data-ev="${i}" ${o.why ? 'disabled' : ''}><b>${esc(o.t)}</b>${o.cost ? `<span class="price">${money(o.cost)}</span>` : ''}<small>${esc(o.why ? `${o.why}・${o.note}` : o.note)}</small></button>`).join('')}</div>`, []);
  $('#modal').querySelector('.evopts button:not(:disabled)')?.focus();
  $('#modal').querySelectorAll('[data-ev]').forEach(b => b.onclick = async () => {
    const r = G.resolveEvent(S, ev, +b.dataset.ev); if (r.error) return toast('⚠️ ' + r.error); save(); SND.play('buy');
    await modal(`${ev.icon} ${ev.title}`, `<p class="evtext">${esc(r.text)}</p>${G.eventNote(S).map(t => `<p class="hint">${esc(t)}</p>`).join('')}`, [{ t: '好', primary: true }]); refresh();
  });
  return done;
}

// 升級提示：品牌升級時順便列出這次解鎖的招牌色、制服色、可以進軍的城市
function levelUpHtml(r, lv0) {
  if (!r.levelUps?.length) return '';
  const lv = G.brandLevel(S); const looks = [...Object.values(SIGN_COLORS).map(c => ['招牌', c]), ...Object.values(UNIFORMS).map(c => ['制服', c])].filter(([, c]) => c.lv > lv0 && c.lv <= lv);
  const cities = CITY_IDS.filter(cid => CITIES[cid].unlock && CITIES[cid].unlock.lv > lv0 && CITIES[cid].unlock.lv <= lv);
  return `<div class="box levelup">${r.levelUps.map(u => `<div><b>${esc(u.text)}</b></div>`).join('')}
    ${looks.length ? `<div>🎨 解鎖：${looks.map(([k, c]) => `${k}「${c.name}」`).join('、')}${S.look.sign === 'auto' ? '（招牌設成自動的話已經換上新顏色）' : ''}</div>` : ''}
    ${cities.length ? `<div>🗺️ 品牌等級夠了：${cities.map(c => CITIES[c].name).join('、')}（還要看店數與現金，到 🇹🇼 台灣概覽看）</div>` : ''}</div>`;
}
// 報告裡的問題直接附一顆按鈕：按了就關掉報告、打開該去的分頁
const fixBtn = (tab, label, view = '') => `<button class="small" data-fixit="${tab}" data-view="${view}">${label}</button>`;
function bindFixits() {
  const m = $('#modal'), foot = () => m.querySelector('.foot button:last-child').click();
  m.querySelectorAll('[data-fixit]').forEach(b => b.onclick = () => { ui.tab = b.dataset.fixit; ui.sheet = true; if (b.dataset.view) ui.staffView = b.dataset.view; foot(); });
  if ($('#fixAuto')) $('#fixAuto').onclick = () => { S.autoStock = true; save(); toast('🚚 之後開門前會自動補貨'); $('#fixAuto').remove(); };
}
async function dayReport(r, R, lv0 = G.brandLevel(S)) {
  SND.play(r.profit < 0 ? 'bad' : 'good');
  const tot = { cust: 0, served: 0 }; const mood = {};
  r.stores.forEach(s => { tot.cust += s.cust; tot.served += s.served; Object.entries(s.mood).forEach(([k, v]) => mood[k] = (mood[k] || 0) + v); });
  const top = Object.entries(S.lastSold).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${PROD[k].name} ${v}`).join('、');
  const miss = Object.entries(S.lastMissed).filter(e => e[1] >= 5).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${PROD[k].name}（${v}）`).join('、');
  const want = {}; r.stores.forEach(s => { for (const k in s.notSold) want[k] = (want[k] || 0) + s.notSold[k]; });
  const wish = Object.entries(want).filter(([k, v]) => v >= 8 && G.inSeason(k, S.month)).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${PROD[k].name}（${v}）`).join('、');
  const done = modal(`${r.date} 營業報告`, `${receipt(esc(S.brand), '收銀日報・一天代表一週', `<div class="kv">
    <div>天氣</div><div>${WEATHER[r.weather].icon} ${WEATHER[r.weather].name}${r.fest ? `・🎊${r.fest}` : ''}</div>
    ${r.promo ? `<div>宣傳活動</div><div>${PROMOS[r.promo].icon} ${PROMOS[r.promo].name}</div>` : ''}${r.auto?.spent ? `<div>開門前自動補貨</div><div>${money(r.auto.spent)}${r.auto.msg ? `（${r.auto.msg}，沒補完）` : ''}</div>` : ''}
    <div>一天來客／結帳</div><div>${G.fmt(tot.cust)}／${G.fmt(tot.served)}</div>
    <div>本週營業額（×7 天）</div><div>${money(r.rev)}</div><div>商品成本</div><div>-${money(r.cogs)}</div><div>薪水</div><div>-${money(r.wages)}</div><div>報廢</div><div>-${money(r.spoil)}</div>
    <div class="total"><b>本週淨利（不含房租）</b></div><div class="total"><b class="${r.profit < 0 ? 'neg' : 'pos'}">${money(r.profit)}</b></div></div>`)}
    <h4>客人反應</h4>${Object.entries(mood).map(([k, v]) => `<span class="tag">${MOOD[k]} ${v}</span>`).join('')}
    ${r.stores.length > 1 ? `<table class="grid" style="margin-top:8px"><tr><th class="l">店</th><th>來客</th><th>營收/天</th><th>口碑</th></tr>${r.stores.map(s => `<tr><td class="l">${esc(s.name)}</td><td>${s.cust}</td><td>${money(s.rev)}</td><td class="${s.repDelta < 0 ? 'neg' : 'pos'}">${s.repDelta >= 0 ? '+' : ''}${s.repDelta.toFixed(1)}</td></tr>`).join('')}</table>` : ''}
    <p>🔥 熱賣：${top || '—'}</p>${miss ? `<p class="neg">📭 缺貨：${miss}（多進貨、多一格陳列，或請細心的人補貨）<br>${S.autoStock ? '' : '<button class="small" id="fixAuto">🚚 以後自動補貨</button> '}${fixBtn('stock', '去進貨')}</p>` : ''}
    ${R && R.mood.angry > R.cust * 0.08 ? '<p class="neg">💢 很多人排太久走掉了：多一台櫃台、多排一個人，或找速度快的店員。<br>' + fixBtn('staff', '去排班', 'team') + '</p>' : ''}
    ${wish ? `<p>🙋 客人想買但你沒賣：${wish}<br>${fixBtn('fixture', '去改陳列')}</p>` : ''}
    ${(r.stars || []).map(x => `<div class="box levelup">⭐ <b>${esc(x.name.split('（')[0])}拿到 ${x.stars} 顆星評鑑</b>，裝飾點 +${x.decor}</div>`).join('')}${levelUpHtml(r, lv0)}
    ${r.events.filter(e => !r.levelUps?.some(u => u.text === e)).map(e => `<p>${esc(e)}</p>`).join('')}${r.events.some(e => /心情很差|辭呈|不做了|挖走/.test(e)) ? `<p>${fixBtn('staff', '去看員工', 'team')}</p>` : ''}`, [{ t: '下一週', primary: true }]);
  bindFixits(); await done;
}
// 月報：這個月的錢少在哪裡（來客／缺貨／排隊／報廢）
function causeTable(c) {
  const diff = c.traffic.prev == null ? '' : c.traffic.n - c.traffic.prev;
  const rows = [
    ['👣 來客', `${G.fmt(c.traffic.n)} 人${diff === '' ? '' : `（比上月 ${diff >= 0 ? '+' : ''}${G.fmt(diff)}）`}${c.traffic.closed ? `，沒人顧店流失 ${G.fmt(c.traffic.closed)}` : ''}`, c.traffic.lost],
    ['📭 缺貨', `想買卻沒貨 ${G.fmt(c.out.n)} 次`, c.out.lost],
    ['💢 排隊', `等太久走掉 ${G.fmt(c.queue.n)} 人`, c.queue.lost],
    ['🗑️ 報廢', `佔營業額 ${(c.spoil.rate * 100).toFixed(1)}%`, c.spoil.lost],
  ];
  const worst = Math.max(...rows.map(r => r[2]));
  return `<h4>這個月的錢少在哪裡</h4><table class="grid"><tr><th class="l">成因</th><th class="l">狀況</th><th>約少賺</th></tr>${rows.map(([n, d, v]) => `<tr><td class="l">${n}${v && v === worst ? ' <span class="tag">最嚴重</span>' : ''}</td><td class="l">${d}</td><td class="${v ? 'neg' : ''}">${v ? money(-v) : '—'}</td></tr>`).join('')}</table><p class="hint">來客、缺貨、排隊是估計少做的營業額，報廢是實際賠掉的成本。</p>`;
}
async function monthReport(m) {
  await modal(`${m.label}結算`, `${receipt(esc(S.brand), '月結單', `<div class="kv"><div>營業額</div><div>${money(m.rev)}</div><div>商品成本</div><div>-${money(m.cogs)}</div><div>薪水</div><div>-${money(m.wages)}</div><div>房租</div><div>-${money(m.rent)}</div><div>報廢</div><div>-${money(m.spoil)}</div><div>訓練與其他</div><div>-${money(m.train + m.other)}</div>
    <div>月底現金</div><div>${money(m.cash)}</div><div class="total"><b>本月盈虧</b></div><div class="total"><b class="${m.profit < 0 ? 'neg' : 'pos'}">${money(m.profit)}</b></div></div>`)}
    ${causeTable(m.causes)}${m.events.map(e => `<p>${esc(e)}</p>`).join('')}<p class="hint">新的應徵者來了。</p>`, [{ t: '繼續', primary: true }]);
}

function help() {
  modal('遊戲說明', `<div style="line-height:1.75">
    <b>時間</b>：每次營業是一天，代表一週；四週一個月，月底付房租。<b>連續兩個月虧損就破產</b>（虧不到營業額 15% 又付得出房租的話多給一個月）；現金透支 15 萬以內銀行通融一個月，還不出來也會破產。<br>
    <b>選址</b>：工地旁、學區、商辦區、高級住宅區、一般住宅、郊區公路、車站夜市，客群組成和尖峰時段都不同。<br>
    <b>擺設</b>：店面是格子，自己放櫃台、貨架、冷藏櫃、熱食台、咖啡機……客人照走道走，被擋住的貨架賣不出去。<br>
    <b>陳列</b>：視線高度那層比較好賣；櫃台旁適合放順手買的小東西；路過的貨架會被順手拿。打開「動線熱度」看客人都走哪裡。<br>
    <b>員工</b>：體力（連班、大夜）、速度（結帳）、親和（口碑、客人耐心）、細心（補貨），還有各自的個性。薪水低、太累、店裡口碑差會讓心情變差，心情太差就會離職（會先預警一週）。<br>
    <b>排隊</b>：一台櫃台一台收銀機，同時段有幾個店員就開幾台；上班族最沒耐心。<br>
    <b>進貨</b>：所有店共用一個倉庫。鮮食會壞、熱食打烊就丟。🎐 季節商品只有當季進得到貨，擺出來會吸引客人特地來買。<br>
    <b>自動補貨</b>：打開之後每週開門前自動補到建議量；月底那週會先把房租留下來。<br>
    <b>宣傳活動</b>：開門前可以辦一檔活動，從發傳單到電視廣告，分店越多能辦的越多；同一檔連著辦效果會變差。<br>
    <b>跟${RIVAL_NAME}過招</b>：在地圖上點它的店，看得到生意好不好、離關門還多遠；你的店在附近的話，每週可以出一招，它有時會回敬。<br>
    <b>突發事件</b>：每隔一兩週會遇上一件事，選項都會先寫會怎樣；「下週」的效果只管下一次營業。<br>
    <b>評鑑</b>：每家店 1 到 5 顆星，看結帳速度、貨色、價格、店員、環境五項；報表最上面會告訴你差在哪裡。<br>
    <b>看客人</b>：營業中點一位客人，看他想買什麼、現在在想什麼；先按 ⏸ 暫停再點比較好點。<br>
    <b>分店</b>：開分店時可以照總店擺好、排好班；報表最上面有分店總覽，哪家店有問題點了就過去。<br>
    <b>任務</b>：每週 3 個週任務、每月 1 個月任務，完成拿現金或口碑、裝飾點。<br>
    <b>圖鑑與成就</b>：記錄每種商品的累計銷量、最佳週、缺貨次數；一個分類全部賣過、達成成就都有稱號，成就另給品牌點數。<br>
    <b>每日簽到</b>：照真實日期，每天簽到和完成小任務拿裝飾點（不給現金）。裝飾點有兩池：這局任務給的、簽到存下來的（跨存檔），介面顯示合計，花的時候先扣這局的。<br>
    <b>節慶</b>：依<b>遊戲內</b>的月份週次觸發：12 月第 3 週冬至（湯圓、薑母茶）、第 4 週聖誕（聖誕蛋糕、熱可可、交換禮物小物）、1 月第 1 週跨年（福袋、氣泡飲、宵夜組合）……節慶週有季節任務，給 ❄️雪花幣／🧧福袋券，只能換裝飾、招牌色、制服色。現實 12 月會換上冬季燈飾，那只是外觀。<br>
    <b>店面</b>：聖誕樹、燈串、春聯、燈籠等裝飾擺在門口，不佔貨架，每週口碑與人流有小小加成（有上限），活動結束照樣保留。<br>
    <b>等級</b>：店面等級看累計營收、經營週數、口碑；品牌等級看店數、總營收、成就點數。升級解鎖招牌色、稱號和一點點人流加成。<br>
    <b>六都</b>：從台北起步，品牌等級、店數、現金夠了就能進軍新北、桃園、台中、台南、高雄；每個城市有真實行政區、地標、自己的租金人流和${RIVAL_NAME}。<br>
    <b>分享</b>：上方選單的 📸 分享會下載一張經營成績圖（PNG）。<br>
    <b>服務設施</b>：ATM、包裹櫃、座位區、事務機讓特定客群多來一點（同一客群最多 +${SERVICE_RULES.cap * 100}%），每店每種一台；ATM、包裹櫃是合約設備，只能移動不能拆。<br>
    <b>員工生涯</b>：年資、專長、稀有度（只看能力和個性，沒有抽卡）。金牌獵才比較貴但人比較好；符合條件可以升店長（每店一位）；年資滿 ${RETIRE_WEEKS} 週可以光榮退休進名人堂；離職的人可以在「離職」分頁回看。<br>
    <b>版圖</b>：同一種地段店多、市佔高就有「學區王」「夜市王」之類的稱號；${RIVAL_NAME}關門後 ${BUYOUT_RULES.weeks} 週內可以收購它的舊店；城市地圖的「影響力圖層」看誰罩住哪些地。<br>
    <b>集章冊</b>：在「圖鑑」分頁，7 種客群＋7 種地段，每格 3 章，集滿有稱號和品牌點數。<br>
    <b>每週挑戰</b>：上方選單的 🏁，照真實週次大家同一題，獨立的一局，不影響主存檔，只給裝飾點。<br>
    <b>存檔</b>：標題畫面有 3 個存檔槽和最近 3 份自動備份（本機，沒有雲端）。<br>
    <b>目標</b>：6 家店、現金 500 萬。</div>`);
}

// ================= 啟動 =================
try {
  initWorld();
  title();
  // 招牌和名牌是畫在 canvas 上的，字型晚到的話要重畫一次
  document.fonts?.load('800 20px GoRound').then(() => { W3.redrawSigns(); if (S) rebuild3d(); }).catch(() => {});
} catch (e) {
  $('#loading') && ($('#loading').textContent = '這台電腦的瀏覽器無法顯示 3D 畫面（需要 WebGL）。');
  console.error(e);
}
window.__game = { get S() { return S; }, get W3() { return W3; }, ui, G, refresh, showStore, showCity };
