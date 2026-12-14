// 介面與遊戲流程
import * as G from './sim.js';
import { CUSTOMER_TYPES, PRODUCTS, PROD, FIXTURES, CAT_NAMES, DISTRICTS, TRAITS, SHIFTS, MIN_WAGE, WEATHER, DIFFICULTY, RIVAL_NAME, TIER_MULT, ACHIEVEMENTS, QUEST_TEMPLATES } from './data.js';
import { World, heatFromReplay } from './render3d.js';
import { SAVE_KEY, serialize, parseSave, loadSave, corruptKeys } from './save.js';
import * as M from './meta.js';

const QUALITY = 'xiangkou-3d-quality';
let S = null;
const ui = { view: 'city', sel: 0, lot: null, tab: 'fixture', tool: null, fix: null, running: false, speed: 1, heat: false, diff: 'mom', replays: {}, sheet: false, mobile: false };
const $ = (q) => document.querySelector(q);
const esc = (t) => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => (n < 0 ? '-$' : '$') + G.fmt(Math.abs(n));
const pips = (n) => Array.from({ length: 5 }, (_, i) => `<span class="pip ${i < n ? 'on' : ''}"></span>`).join('');
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
const MOOD = { happy: '😄 很滿意', ok: '🙂 還可以', pricey: '💸 嫌貴', out: '😞 缺貨', angry: '💢 排太久', none: '😐 沒想要的' };

function save() { try { localStorage.setItem(SAVE_KEY, serialize(S)); } catch (e) { /* 沒有 localStorage 也能玩 */ } }
// 每日簽到（獨立的 meta 存檔，跟著真實日期）
const memStore = { getItem: () => null, setItem() {} };
const metaStorage = () => { try { return localStorage; } catch (e) { return memStore; } };
const META = M.loadMeta(metaStorage());
function metaSave() { M.saveMeta(metaStorage(), META); }
function metaTrack(event, n = 1) {
  const done = M.track(META, M.dateKey(), event, n); metaSave();
  done.forEach(T => toast(`📅 每日任務「${T.name}」完成，到簽到領裝飾點`));
}
const seasonText = (p) => p.season ? `${p.season.join('、')} 月` : '';
function load() { try { return loadSave(localStorage); } catch (e) { return { status: 'none' }; } }
function corruptList() { try { return corruptKeys(localStorage); } catch (e) { return []; } }
function download(name, text) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function toast(m) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = m; document.body.appendChild(d); setTimeout(() => { d.style.opacity = 0; setTimeout(() => d.remove(), 350); }, 1900); }
function act(err, ok) { if (err) toast('⚠️ ' + err); else if (ok) toast(ok); refresh(); save(); }
const store = () => S.stores[ui.sel] || S.stores[0];

function modal(title, html, buttons = [{ t: '好', primary: true }]) {
  return new Promise(res => {
    const m = $('#modal');
    m.innerHTML = `<div class="win" role="dialog" aria-modal="true"><div class="title">${title}</div><div class="body">${html}</div><div class="foot"></div></div>`;
    buttons.forEach((b, i) => { const el = document.createElement('button'); el.textContent = b.t; if (b.primary) el.className = 'primary'; el.onclick = () => { m.classList.remove('show'); res(i); }; m.querySelector('.foot').appendChild(el); });
    m.classList.add('show'); m.querySelector('.foot button:last-child').focus();
  });
}

// ================= 手機排版 =================
// 窄螢幕（直向）或矮螢幕（橫向）都算手機：管理面板改成可收合，觸控擺設要多按一下確認
const MQ = matchMedia('(max-width: 760px), (max-height: 520px)');
const TOUCH = matchMedia('(pointer: coarse)').matches;
ui.mobile = MQ.matches;
function layout() {
  document.body.classList.toggle('mobile', ui.mobile);
  document.body.classList.toggle('sheet-open', !ui.mobile || ui.sheet);
  const stage = $('#stage'); stage.style.top = $('#hdr').offsetHeight + 'px';
  document.body.classList.toggle('land', ui.mobile && stage.clientWidth > stage.clientHeight);
  document.body.classList.toggle('tools-on', !$('#tools').classList.contains('hidden'));
  stage.style.setProperty('--bh', $('#bottom').offsetHeight + 'px');
  if (!W3) return;
  // 量出各面板蓋住畫面的範圍，讓 3D 鏡頭對準沒被擋住的地方
  const R = stage.getBoundingClientRect(); const I = { l: 0, r: 0, t: 0, b: 0 };
  ['#tools', '#side', '#bottom'].forEach(q => {
    const el = $(q); if (!el || el.classList.contains('hidden')) return;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    const tall = r.height > R.height * 0.55, wide = r.width > R.width * 0.55;
    const cx = (r.left + r.right) / 2 - R.left, cy = (r.top + r.bottom) / 2 - R.top;
    if (tall && !wide) { if (cx < R.width / 2) I.l = Math.max(I.l, r.right - R.left); else I.r = Math.max(I.r, R.right - r.left); }
    else if (wide && !tall) { if (cy < R.height / 2) I.t = Math.max(I.t, r.bottom - R.top); else I.b = Math.max(I.b, R.bottom - r.top); }
  });
  W3.setInsets(I);
}
MQ.addEventListener('change', () => { ui.mobile = MQ.matches; if (S) refresh(); else layout(); });
window.addEventListener('resize', () => layout());

// ================= 3D =================
let W3;
function initWorld() {
  W3 = new World($('#view'));
  try { W3.setQuality(localStorage.getItem(QUALITY) === 'low' ? 'low' : 'high'); } catch (e) { W3.setQuality('high'); }
  $('#loading').remove();
  W3.handlers.lot = (id) => {
    ui.lot = id; ui.sheet = true; showCity();
    const l = G.lotById(S, id); if (ui.mobile && l) W3.focus(l.x * 3.2, l.y * 3.2);
  };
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
    if ((e.key === 'r' || e.key === 'R') && ui.tool) { ui.tool.rot = (ui.tool.rot + 1) % 4; W3.setTool(ui.tool); }
    if (e.key === 'Escape') { setTool(null); refresh(); }
  });
}
function setTool(t) { ui.tool = t; W3.setTool(t); }
function showCity() { ui.view = 'city'; setTool(null); refresh(); W3.showCity(S, ui.lot); }
function showStore() {
  if (!S.stores.length) return showCity();
  if (ui.view !== 'store') ui.sheet = false;
  ui.view = 'store'; W3.selected = ui.fix; refresh(); W3.showStore(S, store()); redrawStore();
  const team = store().schedule[0].map(id => S.staff.find(p => p.id === id)).filter(Boolean);
  W3.placeStaff(team.map(p => ({ name: p.name, look: p.look })));
  refresh();
}
function redrawStore() {
  if (ui.view !== 'store') return;
  const chk = G.checkLayout(store()); W3.selected = ui.fix; W3.renderFixtures(chk.bad);
  const rp = ui.replays[store().id]; W3.showHeat(ui.heat && rp ? heatFromReplay(rp, store().d) : null);
}

// ================= 標題 =================
function title() {
  const saved = load(); const has = saved.state || null; const bad = corruptList();
  $('#modal').innerHTML = `<div class="win"><div class="title">歡迎</div><div class="body titlebox">
    <h1>巷口便利王</h1>
    <p>選地段、自己擺貨架、挑店員、跟${RIVAL_NAME}拚生意。<br>每個營業日代表一週，四週一個月；<b>連續兩個月大虧或三個月虧損就破產</b>。</p>
    <div class="row" style="justify-content:center"><label for="brand">連鎖店名稱</label> <input id="brand" maxlength="8" value="晴天便利" style="font-size:16px;width:10em"></div>
    <div class="diffs">${Object.entries(DIFFICULTY).map(([k, d]) => `<button data-d="${k}" class="${k === ui.diff ? 'on' : ''}">${d.name}<br><small>起始資金 ${G.fmt(d.cash)}</small></button>`).join('')}</div>
    <p class="hint">${TOUCH ? '單指拖曳旋轉視角，雙指捏合縮放、拖曳平移。擺貨架時先點地板預覽，再按「✔ 放這裡」。' : '滑鼠左鍵拖曳旋轉、右鍵拖曳平移、滾輪縮放。擺設時按 R 旋轉。'}</p>
    ${saved.status === 'corrupt' ? `<p class="neg">⚠ 上次的存檔讀不出來：${esc(saved.error)}。${saved.backedUp ? '損毀的檔案已經保留備份，可以放心開新遊戲。' : '<b>備份失敗，開新遊戲會蓋掉它，請先下載損毀檔。</b>'}</p>` : ''}
    <div class="row" style="justify-content:center">${has ? '<button class="small" id="export">匯出存檔</button>' : ''}<button class="small" id="import">匯入存檔</button><input type="file" id="importFile" accept=".json,application/json" hidden>${saved.status === 'corrupt' || bad.length ? '<button class="small" id="getBad">下載損毀檔</button>' : ''}</div>
  </div><div class="foot">${has ? '<button id="cont">繼續上次</button>' : ''}<button class="primary" id="new">開新遊戲</button></div></div>`;
  $('#modal').classList.add('show');
  document.querySelectorAll('.diffs button').forEach(b => b.onclick = () => { ui.diff = b.dataset.d; document.querySelectorAll('.diffs button').forEach(x => x.classList.toggle('on', x === b)); });
  $('#new').onclick = () => {
    S = G.newGame($('#brand').value.trim() || '晴天便利', ui.diff); ui.sel = 0; ui.lot = null; ui.replays = {};
    $('#modal').classList.remove('show'); save(); showCity();
    modal('阿福伯', `<p>少年仔，我是在這城裡住了四十年的<b>阿福伯</b>。</p><p>先在地圖上<b>點一塊地</b>，我幫你看看那裡是什麼樣的客人。工地旁、學區、商辦區、高級住宅區、郊區……客人完全不一樣喔！</p><p class="hint">藍色招牌的是${RIVAL_NAME}，別開在它隔壁。</p>`);
  };
  if (has) { $('#cont').onclick = () => resume(has); $('#export').onclick = () => download(`巷口便利王-${has.year}年${has.month}月第${has.week}週.json`, serialize(has)); }
  if ($('#getBad')) $('#getBad').onclick = () => download('巷口便利王-損毀存檔.json', saved.status === 'corrupt' ? saved.raw : localStorage.getItem(bad[bad.length - 1]));
  $('#import').onclick = () => $('#importFile').click();
  $('#importFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importSave(f, !!has); };
}
function resume(state) { S = state; G.ensureQuests(S); $('#modal').classList.remove('show'); ui.sel = 0; ui.lot = null; ui.fix = null; ui.replays = {}; S.stores.length ? showStore() : showCity(); }
async function importSave(file, overwrite) {
  let r; try { r = parseSave(await file.text()); } catch (e) { r = { ok: false, error: '檔案讀不出來' }; }
  if (!r.ok) { toast('⚠️ 匯入失敗：' + r.error); return; } // 匯入失敗不影響原本的進度
  if (overwrite && await modal('匯入存檔', `要用「${esc(r.state.brand)}」（${G.dateText(r.state)}）取代目前的進度嗎？`, [{ t: '取消' }, { t: '取代', primary: true }]) !== 1) return title();
  resume(r.state); save(); toast('存檔匯入完成');
}

// ================= 主介面 =================
function refresh() {
  if (!S) return;
  $('#hdr').innerHTML = headerHtml(); bindHeader();
  renderTools(); renderSide(); renderBottom(); layout();
}
function headerHtml() {
  const W = WEATHER[S.weather]; const f = G.festival(S);
  return `<div class="logo">巷口便利王 <small>3D</small></div>
    <div class="stat">📅 ${G.dateText(S)}</div>
    <div class="stat wx">${W.icon} 本週${W.name}${f ? `・🎊${f.name}` : ''}</div>
    <div class="stat">💰 <b>${money(S.cash)}</b></div>
    <div class="stat">🏪 ${S.stores.length} 家・👥 ${S.staff.length} 人</div>
    ${S.lossStreak ? '<div class="stat">⚠️ 上月虧損</div>' : ''}
    <div class="sp"></div>
    <button id="daily" title="每日簽到與每日任務（只給裝飾點）">📅 簽到${META.last === M.dateKey() ? '' : ' <b class="neg">●</b>'} 🔥${M.streakNow(META, M.dateKey())}</button>
    <button id="toCity" class="${ui.view === 'city' ? 'on' : ''}">🗺️ 城市</button>
    ${S.stores.length ? `<select id="pickStore" aria-label="選擇店面">${S.stores.map((st, i) => `<option value="${i}" ${i === ui.sel ? 'selected' : ''}>${esc(G.storeName(S, st))}</option>`).join('')}</select><button id="toStore" class="${ui.view === 'store' ? 'on' : ''}">🏪 店內</button>` : ''}
    <button id="quality" title="低畫質：關閉陰影與櫃內燈光，舊電腦或手機比較順">畫質：${W3.quality === 'low' ? '低' : '高'}</button><button id="help">說明</button><button id="home">標題</button>`;
}
function bindHeader() {
  $('#toCity').onclick = () => !ui.running && showCity();
  if ($('#toStore')) { $('#toStore').onclick = () => !ui.running && showStore(); $('#pickStore').onchange = (e) => { if (ui.running) return; ui.sel = +e.target.value; ui.fix = null; showStore(); }; }
  $('#quality').onclick = () => {
    W3.setQuality(W3.quality === 'low' ? 'high' : 'low');
    try { localStorage.setItem(QUALITY, W3.quality); } catch (e) { /* 記不住就算了 */ }
    $('#quality').textContent = `畫質：${W3.quality === 'low' ? '低' : '高'}`;
  };
  $('#help').onclick = help;
  $('#daily').onclick = dailyModal;
  $('#home').onclick = async () => { if (!ui.running && await modal('回標題', '進度已自動存檔。', [{ t: '取消' }, { t: '回標題', primary: true }])) title(); };
}

// ---------- 左側：擺設工具 ----------
function toolButton(k) {
  const F = FIXTURES[k];
  return `<button class="fx ${ui.tool?.kind === 'place' && ui.tool.type === k ? 'on' : ''}" data-tool="${k}" title="${F.w}×${F.d} 格，${F.slots} 個陳列位">${F.name}<small>${G.fmt(F.cost / 1000)}k</small></button>`;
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
  if (ui.view !== 'store' || ui.running) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const st = store(); const chk = G.checkLayout(st);
  el.innerHTML = `<h4>🛠️ 店面擺設</h4>
    <div class="fxlist"><button class="fx ${!ui.tool ? 'on' : ''}" data-tool="">👆 選取</button>
    ${Object.keys(FIXTURES).map(toolButton).join('')}</div>
    ${ui.tool ? placingBar() : ''}
    <div class="row"><button class="small" id="tpl">套用建議配置</button><button class="small ${ui.heat ? 'on' : ''}" id="heat">動線熱度</button></div>
    ${chk.ok ? '<div class="ok">✔ 配置沒問題，可以營業</div>' : chk.problems.map(p => `<div class="warn">⚠ ${esc(p)}</div>`).join('')}
    <div class="hint" style="margin-top:6px">店面 ${st.w}×${st.d} 格・門在前方</div>`;
  bindTools(el, st);
}
function bindTools(el, st) {
  el.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { const k = b.dataset.tool; setTool(k ? { kind: 'place', type: k, rot: 0 } : null); if (k && ui.mobile) ui.sheet = false; refresh(); });
  if ($('#rot')) $('#rot').onclick = () => { ui.tool.rot = (ui.tool.rot + 1) % 4; W3.setTool(ui.tool); renderTools(); };
  if ($('#cancelTool')) $('#cancelTool').onclick = () => { setTool(null); refresh(); };
  if ($('#placeHere')) $('#placeHere').onclick = () => { W3.handlers.place(ui.tool); renderTools(); };
  $('#tpl').onclick = async () => {
    if (st.fixtures.length && await modal('套用建議配置', '會把目前的設備全部退掉（全額退費），換成阿福伯建議的配置。', [{ t: '取消' }, { t: '套用', primary: true }]) !== 1) return;
    const r = G.applyTemplate(S, st); ui.fix = null; save(); redrawStore(); act(null, r.ok ? '擺好了！記得排班和進貨' : '擺好了，但還有問題要處理');
  };
  $('#heat').onclick = () => { if (!ui.replays[st.id]) return toast('營業過一天才有動線資料'); ui.heat = !ui.heat; redrawStore(); refresh(); };
}

// ---------- 右側面板 ----------
function renderSide() {
  const el = $('#side');
  const grip = `<button class="grip" id="sheetToggle" aria-expanded="${ui.sheet}">${ui.sheet ? '▾ 收起' : '▴ 展開'}</button>`;
  if (ui.view === 'city') {
    el.innerHTML = `<div class="tabs citybar"><span class="tabname">${ui.lot ? '📍 地段資訊' : '🗺️ 城市地圖'}</span>${grip}</div><div class="body">${cityPanel()}</div>`;
    bindCity(); bindGrip(); return;
  }
  const tabs = [['fixture', '陳列'], ['stock', '進貨'], ['price', '價格'], ['staff', '員工'], ['report', '報表'], ['quest', '任務'], ['book', '圖鑑']];
  el.innerHTML = `<div class="tabs">${tabs.map(([k, n]) => `<button data-t="${k}" class="${ui.tab === k && (ui.sheet || !ui.mobile) ? 'on' : ''}">${n}</button>`).join('')}${grip}</div><div class="body" id="sideBody"></div>`;
  el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
    ui.tab = b.dataset.t; if (ui.tab === 'quest' || ui.tab === 'book') metaTrack('tab:' + ui.tab);
    if (ui.mobile && !ui.sheet) { ui.sheet = true; return refresh(); } renderSide();
  });
  bindGrip();
  const body = $('#sideBody'); const st0 = body.scrollTop;
  body.innerHTML = { fixture: fixturePanel, stock: stockPanel, price: pricePanel, staff: staffPanel, report: reportPanel, quest: questPanel, book: bookPanel }[ui.tab]();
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
  return `<div class="chart" aria-label="每小時客流">${h.map((x, i) => `<div title="${i} 點" style="height:${x / mx * 100}%;background:${i >= 22 || i < 6 ? '#3a3f8f' : '#f0a43a'}"></div>`).join('')}</div><div class="hint">0 點 ─ 每小時客流 ─ 23 點（深藍是大夜班時段）</div>`;
}
function lotAction(l, cost) {
  const mine = S.stores.find(st => st.lotId === l.id); const riv = S.rival.stores.find(x => x.lotId === l.id);
  if (mine) return `<button class="primary" data-go="${S.stores.indexOf(mine)}">進去看看我的店</button>`;
  if (riv) return `<p><b>這裡是${RIVAL_NAME}</b>（口碑 ${riv.rep | 0}）</p>`;
  return `<button class="primary" id="open">在這裡開${S.stores.length ? '分店' : '總店'}（${money(cost)}）</button><div class="hint">費用＝裝潢 ${G.fmt(250000)}＋兩個月押金。店是空的，要自己擺貨架和櫃台。</div>`;
}
function lotCard(l) {
  const r = G.lotReport(S, l); const D = r.D;
  return `<div class="box"><h3>${D.icon} ${esc(l.name)}</h3>
    <div class="kv"><div>地段</div><div>${D.name}</div><div>每日人潮</div><div>約 ${G.fmt(l.traffic)} 人</div><div>月租</div><div>${money(l.rent)}</div><div>店面大小</div><div>${l.w} × ${l.d} 格</div>
    <div>阿福伯評價</div><div class="stars">${stars(r.stars)}</div></div>
    <h4>客群組成</h4>${mixBar(D.mix)}${peakChart(D)}
    <p>💬 阿福伯：「${r.line}${D.desc}」</p>${r.warn.length ? `<p class="neg">⚠ ${r.warn.join('；')}</p>` : ''}
    ${lotAction(l, r.cost)}
    </div>`;
}
function rivalList() {
  return `<h4>${RIVAL_NAME}（${S.rival.stores.length} 家）</h4><div class="hint">${S.rival.stores.map(x => DISTRICTS[G.lotById(S, x.lotId).district].name).join('、') || '沒有店了'}</div>`;
}
function cityPanel() {
  const l = ui.lot && G.lotById(S, ui.lot);
  const intro = `<h3>🗺️ 城市地圖</h3><p class="hint">點地圖上的地塊看看。每種地段的客人組成、尖峰時段和想買的東西都不一樣。</p>`;
  return intro + (l ? lotCard(l) + rivalList() : districtList());
}
function bindCity() {
  const o = $('#open');
  if (o) o.onclick = async () => {
    const first = !S.stores.length;
    const err = G.openStore(S, ui.lot); if (err) return act(err);
    ui.sel = S.stores.length - 1; ui.fix = null; ui.tab = 'fixture'; save(); showStore();
    await modal(first ? '開店囉！' : '分店開張', `<p>現在是空店面。接下來：</p><ol>
      <li>左邊工具列放<b>收銀櫃台</b>和各種貨架，或按「套用建議配置」。<b>熱食台和咖啡機要緊貼櫃台</b>。</li>
      <li>點一下貨架，在右邊<b>陳列</b>決定每一格放什麼。視線高度那層比較好賣；櫃台旁邊適合放口香糖、巧克力這類順手買的東西；把飲料櫃放在最裡面，客人會一路經過其他貨架。</li>
      <li>到<b>員工</b>錄取人、排早中晚三班。</li>
      <li><b>進貨</b>按「一鍵補貨」。</li>
      <li>按下方 <b>▶ 開始營業</b>。</li></ol>`);
  };
  document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { ui.sel = +b.dataset.go; showStore(); });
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
    ${F.isCounter ? `<p class="hint">一台櫃台＝一台收銀機。同一班有幾個店員，就能開幾台。客人排太久會把東西放回去走掉。</p>` :
    `<div>${f.slots.map((pid, i) => slotRow(f, i)).join('')}</div>`}
    <div class="row"><button data-fx="rot">↻ 旋轉</button><button data-fx="move">✥ 移動</button><button class="danger" data-fx="sell">賣掉（回收 ${G.fmt(F.cost * 0.6)}）</button><button data-fx="close">完成</button></div>`;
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
  return `<h3>📦 共用倉庫</h3>
    <div class="row">${G.fmt(used)} / ${G.fmt(S.whCap)} <span class="bar" style="width:140px"><i style="width:${used / S.whCap * 100}%"></i></span><button class="small" id="whup">擴建 +3000（${G.fmt(G.whUpCost(S))}）</button></div>
    <div class="row"><button class="primary" id="auto">🚚 一鍵補貨</button><span class="hint">所有分店共用。建議量 ≈ 上次賣量＋缺貨，並考慮天氣節慶。鮮食每天會壞 35%，熱食打烊就丟。</span></div>
    <table class="grid"><tr><th class="l">商品</th><th>進價</th><th>倉庫</th><th>上次賣</th><th>缺貨</th><th class="l">進貨</th></tr>
    ${cats.map(c => `<tr><td class="l" colspan="6"><span class="chip">${CAT_NAMES[c]}</span></td></tr>` + PRODUCTS.filter(p => p.cat === c && stockVisible(p, sold)).map(p => stockRow(p, sold.has(p.id))).join('')).join('')}</table>
    <p class="hint">🎐 季節商品只有當季進得到貨，擺在架上會吸引客人特地來買；過季商品不顯示，除非架上或倉庫還有。</p>`;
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
function staffCard(p, extra = '') {
  const st = G.staffStore(S, p.id);
  const shifts = st ? st.schedule.map((sh, i) => sh.includes(p.id) ? SHIFTS[i].name : null).filter(Boolean).join('＋') : '';
  const moodFace = p.mood >= 70 ? '😊' : p.mood >= 45 ? '🙂' : p.mood >= 25 ? '😟' : '😫';
  return `<div class="card"><b class="n">${esc(p.name)}</b> ${p.trait ? `<span class="tag" title="${TRAITS[p.trait].desc}">${TRAITS[p.trait].name}</span>` : ''} ${st ? `<span class="hint">${esc(G.storeName(S, st).split('（')[0])}・${shifts}</span>` : '<span class="hint">還沒排班</span>'}${!extra && p.mood < G.MOOD_WARN ? ' <span class="tag neg">⚠ 快離職了</span>' : ''}<br>
    體力 ${pips(p.sta)}　速度 ${pips(p.spd)}<br>親和 ${pips(p.fri)}　細心 ${pips(p.care)}<br>
    ${extra ? '' : `心情 ${moodFace} <span class="bar mood"><i style="width:${p.mood}%;background-position:${-p.mood * 2}px 0"></i></span> ${p.mood | 0}${p.lastMoodDelta ? `<span class="${p.lastMoodDelta < 0 ? 'neg' : 'pos'}">（${p.lastMoodDelta > 0 ? '+' : ''}${p.lastMoodDelta.toFixed(1)}）</span>` : ''}<br>`}
    時薪 ${extra ? `期望 $${p.expect}` : `<input type="number" data-wage="${p.id}" value="${p.wage}" min="${MIN_WAGE}" style="width:60px" aria-label="時薪"> <span class="hint">期望 $${p.expect}</span>`}
    ${extra || `<div class="row">${['sta', 'spd', 'fri', 'care'].map(k => `<button class="small" data-train="${p.id}" data-k="${k}" ${p.trained === S.day || p[k] >= 5 ? 'disabled' : ''}>${{ sta: '體力', spd: '速度', fri: '親和', care: '細心' }[k]}+1 ${G.fmt(G.trainCost(p, k) / 1000)}k</button>`).join('')}<button class="small" data-bonus="${p.id}">發獎金 5k</button><button class="small danger" data-fire="${p.id}">解雇</button></div>`}</div>`;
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
    <p class="hint">一班最多 3 人；人數決定能開幾台收銀機，也決定補貨速度。同一個人排兩班會很累、心情大跌。心情太差、薪水低於期望，或被對手挖角，店員都可能離職。</p>
    <h4>全部員工（${S.staff.length}）</h4>${S.staff.map(p => staffCard(p)).join('') || '<p class="hint">還沒有員工。</p>'}
    <h4>應徵者 <button class="small" id="jobad">刊登徵人（8k）</button></h4>
    ${S.candidates.map(p => staffCard(p, `<div class="row"><button class="small green" data-hire="${p.id}">錄取</button></div>`)).join('') || '<p class="hint">這個月沒人來應徵。</p>'}`;
}

// 報表
function ledgerBox() {
  const L = S.ledger;
  const rent = S.stores.reduce((a, x) => a + G.lotById(S, x.lotId).rent, 0);
  const est = L.rev - L.cogs - L.wages - L.spoil - L.train - L.other - rent;
  return `<h3>📒 本月到目前（第 ${S.week} 週）</h3>
    <div class="kv"><div>營業額</div><div>${money(L.rev)}</div><div>商品成本</div><div>-${money(L.cogs)}</div><div>薪水</div><div>-${money(L.wages)}</div><div>報廢</div><div>-${money(L.spoil)}</div><div>訓練與其他</div><div>-${money(L.train + L.other)}</div><div>房租（月底）</div><div>-${money(rent)}</div><div><b>預估本月</b></div><div><b class="${est < 0 ? 'neg' : 'pos'}">${money(est)}</b></div></div>`;
}
function profitChart() {
  const H = S.history.slice(-18); if (!H.length) return '';
  const mx = Math.max(1, ...H.map(h => Math.abs(h.profit)));
  return `<div class="chart">${H.map(h => `<div title="${h.label} ${money(h.profit)}" style="height:${Math.abs(h.profit) / mx * 100}%;background:${h.profit < 0 ? '#e2604a' : '#6cc04a'}"></div>`).join('')}</div><div class="hint">每月盈虧</div>`;
}
function lastDayBox(st) {
  const R = st.last; if (!R) return '<p class="hint">還沒營業過。</p>';
  return `<h4>${esc(G.storeName(S, st))} 上次營業（一天）</h4>
    <div class="kv"><div>來客</div><div>${R.cust}（關店流失 ${R.closed}）</div><div>結帳人數</div><div>${R.served}</div><div>營收</div><div>${money(R.rev)}</div><div>客單價</div><div>${money(R.served ? R.rev / R.served : 0)}</div><div>順手買比例</div><div>${R.items ? Math.round(R.impulse / R.items * 100) : 0}%</div><div>平均排隊</div><div>${R.waits ? (R.waitSum / R.waits).toFixed(1) : 0} 分</div><div>口碑</div><div>${st.rep.toFixed(0)}（${R.repDelta >= 0 ? '+' : ''}${R.repDelta.toFixed(1)}）</div></div>
    <h4>客人反應</h4>${Object.entries(R.mood).map(([k, v]) => `<span class="tag">${MOOD[k]} ${v}</span>`).join('')}
    <h4>客群</h4>${Object.entries(R.byType).map(([k, v]) => `<span class="tag" style="border-color:${CUSTOMER_TYPES[k].color}">${CUSTOMER_TYPES[k].name} ${v}</span>`).join('')}
    ${Object.keys(R.notSold).length ? `<h4>客人想買但你沒賣</h4><div>${Object.entries(R.notSold).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `<span class="tag">${PROD[k].name} ${v}</span>`).join('')}</div>` : ''}`;
}
function reportPanel() {
  return `${ledgerBox()}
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
  return `<h3>🎯 任務</h3><p class="hint">每週 3 個週任務、每月 1 個月任務，目標依店數和上週表現調整。完成給現金或口碑，還有裝飾點（目前 ${S.decor.points} 點）。</p>
    <h4>本週任務</h4>${Q.week.map(questCard).join('') || '<p class="hint">開店後就會有任務。</p>'}
    <h4>本月任務</h4>${Q.month.map(questCard).join('') || '<p class="hint">—</p>'}
    ${dailyBox()}
    <h4>最近紀錄（完成 ${S.totals.questsDone}・失敗 ${S.totals.questsFailed}）</h4><div class="hint" style="line-height:1.7">${Q.log.map(x => `${x.ok ? '✅' : '❌'} ${G.dayLabel(x.day)} ${esc(x.t)}`).join('<br>') || '—'}</div>`;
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
  return `<h3>📖 圖鑑與成就</h3>
    <div class="kv"><div>品牌等級</div><div>Lv ${G.brandLevel(S)}（品牌點數 ${S.brandPoints}）</div><div>裝飾點</div><div>${S.decor.points}</div>
    ${S.stores.map(x => `<div>${esc(G.storeName(S, x).split('（')[0])}</div><div>Lv ${G.storeLevel(x)}・累計 ${money(x.life.rev)}</div>`).join('')}</div>
    <h4>稱號（${titles.length}）</h4><div>${titles.map(t => `<span class="tag">${esc(t)}</span>`).join('') || '<span class="hint">還沒有稱號。</span>'}</div>
    <h4>成就（${ACHIEVEMENTS.filter(a => S.achievements[a.id] != null).length}/${ACHIEVEMENTS.length}）</h4>${ACHIEVEMENTS.map(ach).join('')}
    <h4>商品圖鑑（${cats.reduce((a, k) => a + k.sold, 0)}/${PRODUCTS.length}）</h4>
    <table class="grid"><tr><th class="l">商品</th><th>累計賣出</th><th>最佳週</th><th>缺貨</th><th>首次上架</th></tr>${cats.map(catBox).join('')}</table>
    <p class="hint">數量都換算成整週。🎐 是季節商品，只有當季能進貨。</p>`;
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
function bindSide(b) { const st = store(); bindFixture(b, st); bindStock(b); bindPrice(b, st); bindStaff(b, st); if ($('#dailyOpen')) $('#dailyOpen').onclick = dailyModal; }
function bindFixture(b, st) {
  b.querySelectorAll('[data-slot]').forEach(s => s.onchange = () => { G.setSlot(S, st, ui.fix, +s.dataset.slot, s.value); save(); redrawStore(); refresh(); });
  b.querySelectorAll('[data-fix]').forEach(x => x.onclick = () => { ui.fix = x.dataset.fix; redrawStore(); refresh(); });
  b.querySelectorAll('[data-fx]').forEach(x => x.onclick = () => {
    const f = st.fixtures.find(q => q.id === ui.fix); if (!f) return;
    const a = x.dataset.fx;
    if (a === 'rot') { for (let k = 1; k <= 3; k++) { const r = (f.rot + k) % 4; if (!G.moveFixture(st, f.id, f.x, f.z, r)) { save(); redrawStore(); return refresh(); } } toast('⚠️ 這裡轉不過去'); }
    if (a === 'move') { setTool({ kind: 'move', fid: f.id, type: f.type, rot: f.rot }); if (ui.mobile) ui.sheet = false; toast('在地板上點新位置'); refresh(); }
    if (a === 'sell') { G.sellFixture(S, st, f.id); ui.fix = null; save(); redrawStore(); refresh(); }
    if (a === 'close') { ui.fix = null; redrawStore(); refresh(); }
  });
}
function bindStock(b) {
  b.querySelectorAll('[data-buy]').forEach(x => x.onclick = () => { const e = G.buy(S, x.dataset.buy, +x.dataset.q); if (!e) metaTrack('buy'); act(e); });
  if ($('#auto')) $('#auto').onclick = () => { const r = G.autoBuy(S); if (r.spent) metaTrack('buy'); act(r.msg, r.spent ? `🚚 進貨花了 ${money(r.spent)}` : '目前不用補貨'); };
  if ($('#whup')) $('#whup').onclick = () => act(G.upgradeWarehouse(S), '倉庫擴建完成');
}
function bindPrice(b, st) {
  b.querySelectorAll('[data-price]').forEach(i => i.onchange = () => { const p = PROD[i.dataset.price]; st.prices[p.id] = G.clamp(Math.round(+i.value || p.ref), 1, p.ref * 3); metaTrack('price'); act(); });
  b.querySelectorAll('[data-all]').forEach(x => x.onclick = () => { PRODUCTS.forEach(p => st.prices[p.id] = Math.round(p.ref * +x.dataset.all)); metaTrack('price'); act(); });
  if ($('#copyPrice')) $('#copyPrice').onclick = () => { S.stores.forEach(o => o.prices = { ...st.prices }); act(null, '已套用到所有店'); };
}
function bindStaff(b, st) {
  const staffAct = (e, ok) => { if (!e) metaTrack('staff'); act(e, ok); };
  b.querySelectorAll('[data-shift]').forEach(s => s.onchange = () => { if (s.value) staffAct(G.toggleShift(S, st, +s.dataset.shift, s.value)); });
  b.querySelectorAll('[data-unshift]').forEach(x => x.onclick = () => staffAct(G.toggleShift(S, st, +x.dataset.unshift, x.dataset.p)));
  b.querySelectorAll('[data-wage]').forEach(i => i.onchange = () => { const p = S.staff.find(q => q.id === i.dataset.wage); p.wage = Math.max(MIN_WAGE, Math.round(+i.value || p.wage)); staffAct(null, `${p.name} 時薪調成 $${p.wage}`); });
  b.querySelectorAll('[data-train]').forEach(x => x.onclick = () => act(G.train(S, x.dataset.train, x.dataset.k), '訓練完成'));
  b.querySelectorAll('[data-bonus]').forEach(x => x.onclick = () => act(G.bonus(S, x.dataset.bonus), '店員很開心！'));
  b.querySelectorAll('[data-fire]').forEach(x => x.onclick = async () => { const p = S.staff.find(q => q.id === x.dataset.fire); if (await modal('解雇', `確定請 ${esc(p.name)} 走路？`, [{ t: '取消' }, { t: '解雇', primary: true }])) { G.fireStaff(S, p.id); act(); } });
  b.querySelectorAll('[data-hire]').forEach(x => x.onclick = () => act(G.hire(S, x.dataset.hire), '錄取了，記得排班'));
  if ($('#jobad')) $('#jobad').onclick = () => act(G.jobAd(S), '新的應徵者來了');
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
  if (G.whUsed(S) === 0 && S.stores.every(st => st.fixtures.every(f => f.stock.every(n => !n)))) warns.push('倉庫是空的，記得進貨');
  return warns;
}
function renderBottom() {
  const el = $('#bottom');
  if (!S.stores.length) { el.innerHTML = `<div class="info">👆 先在城市地圖上選一塊地開店。</div>`; return; }
  const warns = openingWarnings();
  el.innerHTML = `<div class="clock" id="clock">06:00</div>
    <button class="primary go" id="go" ${ui.running || S.gameOver ? 'disabled' : ''}>${ui.running ? '營業中…' : '▶ 開始營業'}</button>
    <span>${[1, 3, 10].map(v => `<button class="small ${ui.speed === v ? 'on' : ''}" data-speed="${v}">${v}x</button>`).join(' ')} <button class="small" data-speed="skip">跳過</button></span>
    <div class="info" id="live">${warns.length ? warns.slice(0, 3).map(w => `<span class="neg">⚠ ${esc(w)}</span>`).join('<br>') : '<span class="pos">準備好了，開門吧！</span>'}</div>`;
  $('#go').onclick = startDay;
  el.querySelectorAll('[data-speed]').forEach(b => b.onclick = () => { ui.speed = b.dataset.speed === 'skip' ? 'skip' : +b.dataset.speed; if (ui.speed !== 'skip') el.querySelectorAll('[data-speed]').forEach(x => x.classList.toggle('on', x === b)); });
}

async function startDay() {
  if (ui.running) return;
  const bad = S.stores.filter(st => !G.checkLayout(st).ok || st.schedule.some(sh => !sh.length));
  if (bad.length && await modal('出發前確認', `<p>有店還沒準備好：</p><ul>${bad.map(st => `<li>${esc(G.storeName(S, st))}</li>`).join('')}</ul><p class="hint">沒排班的時段會關門，配置有問題的設備不會賣東西。</p>`, [{ t: '回去處理' }, { t: '照樣開門', primary: true }]) !== 1) return;
  setTool(null);
  const { report, month, replays } = G.simulateDay(S);
  ui.replays = replays; save(); metaTrack('week');
  if (ui.view !== 'store') showStore();
  ui.running = true; if (ui.mobile) ui.sheet = false; if (ui.speed === 'skip') ui.speed = 1; refresh();
  const st = store(); const rp = replays[st.id]; const R = report.stores.find(r => r.id === st.id);
  W3.showStore(S, st); W3.renderFixtures([]); W3.updateStock(rp.snapshots[0].stock);
  await new Promise(res => W3.play(rp, {
    speed: () => ui.speed,
    onShift: (sh) => { $('#live').innerHTML = `🕒 ${SHIFTS[sh].name}：${rp.sched[sh].map(p => esc(p.name)).join('、') || '<span class="neg">沒人，鐵門拉下來</span>'}`; },
    onTick: (t) => {
      const h = Math.floor(t / 60 + 6) % 24, m = Math.floor(t % 60);
      $('#clock').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      const done = rp.customers.filter(c => c.end != null && c.end <= t && !c.angry);
      const rev = done.reduce((a, c) => a + c.bought.reduce((b, x) => b + x.price, 0), 0);
      const inStore = rp.customers.filter(c => c.t0 <= t && (c.t1 == null || c.t1 > t)).length;
      const live = $('#live'); if (live && !live.dataset.k) { live.dataset.k = 1; }
      const lv = $('#livestat') || (() => { const d = document.createElement('div'); d.id = 'livestat'; d.className = 'live'; $('#live').after(d); return d; })();
      lv.innerHTML = `店內 <b>${inStore}</b> 人　結帳 <b>${done.length}</b>　營收 <b>${money(rev)}</b>`;
    },
    onDone: res,
  }));
  ui.running = false; ui.speed = ui.speed === 'skip' ? 1 : ui.speed;
  showStore();
  await dayReport(report, R);
  if (month) await monthReport(month);
  if (S.gameOver) {
    await modal('破產了……', `<p style="font-size:17px">${esc(S.brand)} 撐了 ${S.history.length} 個月，最多開到 ${Math.max(1, ...S.history.map(h => h.stores))} 家店。</p><p>下次一定更好！</p>`, [{ t: '再來一次', primary: true }]);
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* 忽略 */ }
    return title();
  }
  refresh();
}

async function dayReport(r, R) {
  const tot = { cust: 0, served: 0 }; const mood = {};
  r.stores.forEach(s => { tot.cust += s.cust; tot.served += s.served; Object.entries(s.mood).forEach(([k, v]) => mood[k] = (mood[k] || 0) + v); });
  const top = Object.entries(S.lastSold).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${PROD[k].name} ${v}`).join('、');
  const miss = Object.entries(S.lastMissed).filter(e => e[1] >= 5).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${PROD[k].name}（${v}）`).join('、');
  await modal(`📋 ${r.date} 營業報告`, `<div class="kv">
    <div>天氣</div><div>${WEATHER[r.weather].icon} ${WEATHER[r.weather].name}${r.fest ? `・🎊${r.fest}` : ''}</div>
    <div>一天來客／結帳</div><div>${G.fmt(tot.cust)}／${G.fmt(tot.served)}</div>
    <div>本週營業額（×7 天）</div><div>${money(r.rev)}</div><div>商品成本</div><div>-${money(r.cogs)}</div><div>薪水</div><div>-${money(r.wages)}</div><div>報廢</div><div>-${money(r.spoil)}</div>
    <div><b>本週淨利（不含房租）</b></div><div><b class="${r.profit < 0 ? 'neg' : 'pos'}">${money(r.profit)}</b></div></div>
    <h4>客人反應</h4>${Object.entries(mood).map(([k, v]) => `<span class="tag">${MOOD[k]} ${v}</span>`).join('')}
    ${r.stores.length > 1 ? `<table class="grid" style="margin-top:8px"><tr><th class="l">店</th><th>來客</th><th>營收/天</th><th>口碑</th></tr>${r.stores.map(s => `<tr><td class="l">${esc(s.name)}</td><td>${s.cust}</td><td>${money(s.rev)}</td><td class="${s.repDelta < 0 ? 'neg' : 'pos'}">${s.repDelta >= 0 ? '+' : ''}${s.repDelta.toFixed(1)}</td></tr>`).join('')}</table>` : ''}
    <p>🔥 熱賣：${top || '—'}</p>${miss ? `<p class="neg">📭 缺貨：${miss}（多進貨、多一格陳列，或請細心的人補貨）</p>` : ''}
    ${R && R.mood.angry > R.cust * 0.08 ? '<p class="neg">💢 很多人排太久走掉了：多一台櫃台、多排一個人，或找速度快的店員。</p>' : ''}
    ${r.events.map(e => `<p>${esc(e)}</p>`).join('')}`, [{ t: '下一週', primary: true }]);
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
  await modal(`📅 ${m.label}結算`, `<div class="kv"><div>營業額</div><div>${money(m.rev)}</div><div>商品成本</div><div>-${money(m.cogs)}</div><div>薪水</div><div>-${money(m.wages)}</div><div>房租</div><div>-${money(m.rent)}</div><div>報廢</div><div>-${money(m.spoil)}</div><div>訓練與其他</div><div>-${money(m.train + m.other)}</div>
    <div><b>本月盈虧</b></div><div><b class="${m.profit < 0 ? 'neg' : 'pos'}" style="font-size:18px">${money(m.profit)}</b></div><div>月底現金</div><div>${money(m.cash)}</div></div>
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
    <b>任務</b>：每週 3 個週任務、每月 1 個月任務，完成拿現金或口碑、裝飾點。<br>
    <b>圖鑑與成就</b>：記錄每種商品的累計銷量、最佳週、缺貨次數；一個分類全部賣過、達成成就都有稱號，成就另給品牌點數。<br>
    <b>每日簽到</b>：照真實日期，每天簽到和完成小任務拿裝飾點（不給現金）。<br>
    <b>目標</b>：6 家店、現金 500 萬。</div>`);
}

// ================= 啟動 =================
try {
  initWorld();
  title();
} catch (e) {
  $('#loading') && ($('#loading').textContent = '這台電腦的瀏覽器無法顯示 3D 畫面（需要 WebGL）。');
  console.error(e);
}
window.__game = { get S() { return S; }, get W3() { return W3; }, ui, G, refresh, showStore, showCity };
