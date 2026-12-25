// 六都地圖：「風格化但真實」。每個城市是 8 × 6 的格子（北在上、西在左），
// 每格是一種既有地段（學區／商辦／車站夜市／工地／高級住宅／一般住宅／郊區公路），
// 再標上真實的行政區名；地標附真實經緯度，測試會檢查格子的相對位置跟真實地理一致。
// 只 import data.js，不碰 DOM、不用全域亂數（亂數由外面傳進來），可以直接用 node 測試。
//
// 為什麼不用 MapLibre／真實圖磚：那要幾百 KB 的函式庫加上線上圖磚，離線（PWA）就破圖，
// 而且經營遊戲需要的是「一格一個地段」的抽象地圖。這裡借用 waiting-room 的做法
// （真實地標座標、縣市輪廓），但只保留一份手寫的簡化台灣輪廓和各城市的格子表。
import { DISTRICTS } from './data.js';

// 格子字母：同 data.js 的 CITY_KEY；~＝海／港口（不能開店），#＝別的城市（新北中間的台北市）
export const CELL_KEY = { S: 'school', H: 'housing', L: 'luxury', W: 'site', O: 'office', T: 'station', U: 'suburb' };
export const WATER = '~', OTHER = '#';

// rentMul／trafficMul：這個城市的租金、人流係數；boost：地方特色（這個城市的店才有的商品加成，保守）
// unlock：品牌等級 lv、至少要有幾家店 stores、解鎖費用 cost（另外要留 UNLOCK_RESERVE 現金周轉）
// areas：行政區代號 → 名稱；grid／area：每列 8 格（由北到南）
// landmarks：[名稱, 格 x, 格 y, 緯度, 經度, 種類]（種類決定 3D 小模型）
export const CITIES = {
  tpe: {
    name: '台北市', short: '台北', lat: 25.04, lng: 121.54, rentMul: 1, trafficMul: 1, boost: null,
    start: { lat: 25.0418, lng: 121.5435 }, // 開場鏡頭：忠孝復興、大安一帶
    unlock: null, feature: '首都：商辦、夜市、捷運站密集，租金最貴、人潮也最多。',
    roads: ['中山北路', '忠孝東路', '信義路', '仁愛路', '民生東路', '南京東路', '承德路', '羅斯福路'],
    areas: { a: '北投', b: '士林', c: '內湖', d: '大同', e: '中山', f: '松山', g: '南港', h: '萬華', i: '中正', j: '大安', k: '信義', l: '文山' },
    grid: ['HLLUUHUU', 'HSTLTOWH', 'HHOOHTWO', 'TTTLOOLW', 'HSHLLOHU', 'HHSSSHSU'],
    area: ['aabbbccc', 'abbefccc', 'ddeeffgg', 'hhijfkkg', 'hiijjkkg', 'hijjjlll'],
    landmarks: [
      ['北投溫泉', 1, 0, 25.137, 121.507, 'spring'], ['士林夜市', 2, 1, 25.088, 121.524, 'market'],
      ['松山機場', 4, 1, 25.069, 121.552, 'airport'], ['內湖科技園區', 5, 1, 25.079, 121.575, 'office'],
      ['中山站商圈', 3, 2, 25.053, 121.520, 'office'], ['南港展覽館', 7, 2, 25.056, 121.617, 'office'],
      ['西門町', 1, 3, 25.042, 121.508, 'market'], ['台北車站', 2, 3, 25.048, 121.517, 'station'],
      ['大安森林公園', 3, 4, 25.030, 121.536, 'park'], ['台北 101', 5, 4, 25.034, 121.565, 'tower'],
      ['台大公館', 3, 5, 25.017, 121.540, 'campus'], ['木柵動物園', 5, 5, 24.998, 121.581, 'park'],
    ],
    // 3D 地圖上的河：西邊的淡水河
    rivers: [{ side: 'west' }],
  },
  ntp: {
    name: '新北市', short: '新北', lat: 25.01, lng: 121.46, rentMul: 0.85, trafficMul: 0.95, boost: { coffee: 1.1, rice: 1.1 },
    unlock: { lv: 2, stores: 1, cost: 300000 }, feature: '環繞台北的通勤大城：早上的咖啡、飯糰賣得特別好。中間灰色那塊是台北市。',
    roads: ['中山路', '文化路', '中正路', '民族路', '中華路', '自強路', '永和路', '北新路'],
    areas: { a: '淡水', b: '萬里', c: '八里', d: '五股', e: '蘆洲', f: '三重', g: '汐止', h: '林口', i: '泰山', j: '新莊', k: '板橋', l: '樹林', m: '中和', n: '永和', o: '新店', p: '深坑', q: '石碇', r: '三峽', s: '土城' },
    grid: ['~TSH###U', 'UWHH###U', 'WHOT###O', 'HTHH###H', 'WHTHTOUU', 'SWHHSLHU'],
    area: ['~aaa###b', 'cdef###g', 'hijf###g', 'jjjk###g', 'lkkmnopq', 'rssmoooq'],
    landmarks: [
      ['淡水老街', 1, 0, 25.170, 121.440, 'market'], ['蘆洲湧蓮寺', 2, 1, 25.087, 121.473, 'temple'],
      ['三重商圈', 3, 2, 25.063, 121.490, 'market'], ['汐止遠雄 U-TOWN', 7, 2, 25.059, 121.661, 'office'],
      ['新莊老街', 1, 3, 25.036, 121.450, 'temple'], ['板橋車站', 2, 4, 25.014, 121.463, 'station'],
      ['中和環球購物中心', 3, 4, 24.999, 121.499, 'office'], ['永和樂華夜市', 4, 4, 25.010, 121.510, 'market'],
      ['土城工業區', 1, 5, 24.977, 121.445, 'factory'], ['新店碧潭', 5, 5, 24.957, 121.537, 'park'],
    ],
    rivers: [],
  },
  tyn: {
    name: '桃園市', short: '桃園', lat: 24.99, lng: 121.30, rentMul: 0.75, trafficMul: 0.9, boost: { energy: 1.15, bento: 1.1 },
    unlock: { lv: 3, stores: 2, cost: 500000 }, feature: '機場、高鐵與工業區：旅客和工人多，能量飲、便當是主力。西北邊是海。',
    roads: ['中正路', '中山路', '中華路', '環中東路', '介壽路', '南崁路', '高鐵南路', '文化路'],
    areas: { a: '大園', b: '蘆竹', c: '龜山', d: '觀音', e: '新屋', f: '中壢', g: '桃園', h: '楊梅', i: '平鎮', j: '八德', k: '大溪', l: '龍潭', m: '復興' },
    grid: ['~~~TUUUU', '~WUHHHHS', 'UUWTLTWU', 'UHSTSOOH', 'UHHHHHUU', 'UHHUTUUU'],
    area: ['~~~aabcc', '~daabbcc', 'edffggcc', 'ehfffggg', 'hhiijjkk', 'hlllkkmm'],
    landmarks: [
      ['桃園國際機場', 3, 0, 25.077, 121.232, 'airport'], ['南崁商圈', 5, 1, 25.045, 121.290, 'market'],
      ['高鐵桃園站（青埔）', 3, 2, 25.013, 121.215, 'station'], ['桃園火車站', 5, 2, 24.989, 121.314, 'station'],
      ['龜山工業區', 6, 2, 24.993, 121.338, 'factory'], ['中壢車站', 3, 3, 24.954, 121.225, 'station'],
      ['平鎮新勢公園', 3, 4, 24.928, 121.212, 'park'], ['八德大湳商圈', 5, 4, 24.928, 121.285, 'market'],
      ['楊梅車站', 1, 4, 24.914, 121.146, 'station'], ['龍潭大池', 3, 5, 24.864, 121.216, 'park'],
    ],
    rivers: [],
  },
  txg: {
    name: '台中市', short: '台中', lat: 24.15, lng: 120.67, rentMul: 0.8, trafficMul: 0.95, boost: { tea: 1.2 },
    unlock: { lv: 3, stores: 2, cost: 600000 }, feature: '手搖飲之都：冰綠茶特別好賣。西邊靠海是沙鹿、龍井，北邊是豐原。',
    roads: ['台灣大道', '文心路', '中港路', '五權路', '崇德路', '公益路', '河南路', '大雅路'],
    areas: { a: '清水', b: '神岡', c: '潭子', d: '豐原', e: '新社', f: '沙鹿', g: '大雅', h: '北屯', i: '龍井', j: '西屯', k: '太平', l: '大肚', m: '南屯', n: '西區', o: '北區', p: '東區', q: '烏日', r: '南區', s: '中區', t: '大里', u: '霧峰' },
    grid: ['~HUWWHTU', '~SOHWHHU', '~USTHHUU', 'WUSOLSHH', 'UHTHSTHU', 'UWHHWHWU'],
    area: ['~abbccde', '~fgghhce', '~ijjjhhk', 'ilmjnopk', 'llqmrspk', 'lqqrtttu'],
    landmarks: [
      ['豐原廟東夜市', 6, 0, 24.255, 120.721, 'market'], ['靜宜大學（沙鹿）', 1, 1, 24.226, 120.578, 'campus'],
      ['逢甲夜市', 3, 2, 24.179, 120.6455, 'market'], ['北屯崇德商圈', 5, 2, 24.182, 120.687, 'market'],
      ['台中市政府（七期）', 3, 3, 24.1617, 120.6469, 'tower'], ['草悟道（西區）', 4, 3, 24.150, 120.664, 'park'],
      ['一中街（北區）', 5, 3, 24.149, 120.685, 'campus'], ['高鐵台中站', 2, 4, 24.112, 120.616, 'station'],
      ['南屯老街', 3, 4, 24.135, 120.645, 'temple'], ['台中車站（中區）', 5, 4, 24.137, 120.686, 'station'],
      ['大里中興路商圈', 5, 5, 24.099, 120.678, 'market'],
    ],
    rivers: [],
  },
  tnn: {
    name: '台南市', short: '台南', lat: 22.99, lng: 120.21, rentMul: 0.7, trafficMul: 0.88, boost: { dessert: 1.2, milk: 1.1 },
    unlock: { lv: 4, stores: 3, cost: 800000 }, feature: '美食古都：甜點、鮮奶特別受歡迎。西邊是海，安平在海岸邊；新營在最北邊。',
    roads: ['中正路', '民族路', '海安路', '府前路', '東門路', '中華路', '小東路', '永大路'],
    areas: { a: '北門', b: '學甲', c: '鹽水', d: '柳營', e: '新營', f: '將軍', g: '佳里', h: '麻豆', i: '官田', j: '善化', k: '大內', l: '七股', m: '西港', n: '安定', o: '新市', p: '安南', q: '北區', r: '永康', s: '安平', t: '中西區', u: '東區', v: '新化', w: '南區', x: '仁德', y: '歸仁', z: '關廟' },
    grid: ['~UUHUHHT', '~UHHUOWU', '~UHWHHOT', '~UHWTHSW', '~LOTSHHU', '~~HWUWTU'],
    area: ['~abccdee', '~fghijjk', '~lmnnooo', '~pppqrrr', '~sttuuuv', '~~wwxxyz'],
    landmarks: [
      ['新營車站', 7, 0, 23.307, 120.317, 'station'], ['南部科學園區（善化）', 5, 1, 23.105, 120.275, 'office'],
      ['新市車站', 7, 2, 23.067, 120.290, 'station'], ['花園夜市（北區）', 4, 3, 23.011, 120.210, 'market'],
      ['永康車站', 5, 3, 23.038, 120.253, 'station'], ['安平古堡', 1, 4, 23.0015, 120.1606, 'temple'],
      ['赤崁樓（中西區）', 3, 4, 22.9976, 120.2027, 'temple'], ['成功大學（東區）', 4, 4, 22.9969, 120.2196, 'campus'],
      ['奇美博物館（仁德）', 4, 5, 22.934, 120.226, 'park'], ['高鐵台南站（歸仁）', 6, 5, 22.925, 120.285, 'station'],
    ],
    rivers: [],
  },
  khh: {
    name: '高雄市', short: '高雄', lat: 22.63, lng: 120.30, rentMul: 0.8, trafficMul: 0.95, boost: { beer: 1.2, water: 1.1 },
    unlock: { lv: 4, stores: 3, cost: 900000 }, feature: '熱情港都：啤酒、礦泉水賣得好。西邊是海和高雄港，旗津在港外的沙洲上。',
    roads: ['中山路', '中正路', '博愛路', '民族路', '自由路', '四維路', '五福路', '七賢路'],
    areas: { a: '楠梓', b: '仁武', c: '大社', d: '大樹', e: '左營', f: '鳥松', g: '鼓山', h: '三民', i: '鳳山', j: '大寮', k: '新興', l: '苓雅', m: '旗津', n: '前鎮', o: '小港', p: '林園' },
    grid: ['~UWSHWUU', '~HHTOHUU', '~ULTHHSU', '~STTOHHW', '~T~OLHHU', '~~~OWTWU'],
    area: ['~aaaabcd', '~eeeebfd', '~gghhfij', '~ggkliij', '~m~llnjj', '~~~nnoop'],
    landmarks: [
      ['高雄大學（楠梓）', 3, 0, 22.733, 120.287, 'campus'], ['高鐵左營站', 3, 1, 22.687, 120.307, 'station'],
      ['高雄車站（三民）', 3, 2, 22.639, 120.302, 'station'], ['中山大學（西子灣）', 1, 3, 22.627, 120.266, 'campus'],
      ['駁二藝術特區', 2, 3, 22.620, 120.282, 'port'], ['美麗島站（新興）', 3, 3, 22.631, 120.302, 'station'],
      ['鳳山車站', 5, 3, 22.627, 120.357, 'station'], ['旗津老街', 1, 4, 22.611, 120.268, 'market'],
      ['85 大樓（苓雅）', 3, 4, 22.612, 120.300, 'tower'], ['夢時代（前鎮）', 3, 5, 22.595, 120.307, 'office'],
      ['小港機場', 5, 5, 22.577, 120.350, 'airport'],
    ],
    rivers: [],
  },
};
export const CITY_IDS = Object.keys(CITIES);
export const HOME_CITY = 'tpe';
export const GRID_W = 8, GRID_H = 6;
export const UNLOCK_RESERVE = 200000; // 解鎖後至少還要留這麼多現金，避免一解鎖就周轉不靈

// 地標表 → 物件
export const landmarksOf = (cid) => CITIES[cid].landmarks.map(([name, x, y, lat, lng, kind]) => ({ name, x, y, lat, lng, kind }));
export const cellType = (cid, x, y) => CITIES[cid].grid[y]?.[x];
export const areaAt = (cid, x, y) => CITIES[cid].areas[CITIES[cid].area[y]?.[x]] || null;
export const landmarkAt = (cid, x, y) => landmarksOf(cid).find(l => l.x === x && l.y === y) || null;
export const isLand = (ch) => !!CELL_KEY[ch];
// 台北沿用舊的編號（x-y），舊存檔的店面、對手的位置都不用改；其他城市加上城市代號
export const lotIdOf = (cid, x, y) => cid === HOME_CITY ? `${x}-${y}` : `${cid}-${x}-${y}`;
// 各行政區在地圖上的中心（3D 標區名用）
export function areaCenters(cid) {
  const acc = {};
  CITIES[cid].area.forEach((row, y) => [...row].forEach((ch, x) => {
    const name = CITIES[cid].areas[ch]; if (!name || !isLand(cellType(cid, x, y))) return;
    const a = (acc[name] ||= { name, x: 0, y: 0, n: 0 }); a.x += x; a.y += y; a.n++;
  }));
  return Object.values(acc).map(a => ({ name: a.name, x: a.x / a.n, y: a.y / a.n, n: a.n }));
}

// 產生一個城市的地塊。r＝亂數 () => [0,1)。台北在開新遊戲時用遊戲的亂數，呼叫次數跟舊版一樣（每格 5 次）
export function makeCityLots(cid, r) {
  const C = CITIES[cid]; const lots = [];
  const rnd = (a, b) => a + r() * (b - a); const rint = (a, b) => Math.floor(rnd(a, b + 1));
  C.grid.forEach((row, y) => [...row].forEach((ch, x) => {
    if (!isLand(ch)) return;
    const district = CELL_KEY[ch]; const D = DISTRICTS[district]; const lm = landmarkAt(cid, x, y);
    const k = lm ? 1.08 : 1; // 地標旁人潮多一點、租金也貴一點
    const traffic = Math.round(rnd(D.traffic[0], D.traffic[1]) * C.trafficMul * k / 10) * 10;
    const rent = Math.max(1000, Math.round(traffic * D.rentPer * rnd(0.9, 1.1) * (C.rentMul / C.trafficMul) * (lm ? 1.06 : 1) / 1000) * 1000);
    const w = D.size[0] + rint(-1, 1), d = D.size[1] + rint(-1, 0);
    const area = areaAt(cid, x, y);
    lots.push({ id: lotIdOf(cid, x, y), x, y, district, traffic, rent, w, d, name: `${area}區 ${C.roads[(x + y * 3) % C.roads.length]} ${x * 12 + rint(1, 9)} 號`, city: cid, area, landmark: lm ? lm.name : null });
  }));
  return lots;
}

// 舊存檔的台北地塊：位置、地段、人潮、租金、店名都不動，只補上城市、行政區與地標
export function tagHomeLot(l) {
  if (!l.city) l.city = HOME_CITY;
  if (l.area === undefined) l.area = areaAt(HOME_CITY, l.x, l.y) || CITIES[HOME_CITY].name;
  if (l.landmark === undefined) l.landmark = landmarkAt(HOME_CITY, l.x, l.y)?.name || null;
  return l;
}

// 解鎖條件：回傳 { ok, need: [還差什麼…] }。level＝目前品牌等級
export function unlockCheck(s, cid, level) {
  const C = CITIES[cid]; const need = [];
  if (!C) return { ok: false, need: ['沒有這個城市'] };
  if (s.cities.unlocked.includes(cid)) return { ok: false, done: true, need: ['已經解鎖'] };
  const U = C.unlock;
  if (level < U.lv) need.push(`品牌等級 Lv ${U.lv}（目前 Lv ${level}）`);
  if (s.stores.length < U.stores) need.push(`至少 ${U.stores} 家店（目前 ${s.stores.length} 家）`);
  if (s.cash < U.cost + UNLOCK_RESERVE) need.push(`現金 $${(U.cost + UNLOCK_RESERVE).toLocaleString('en-US')}（解鎖 $${U.cost.toLocaleString('en-US')}＋周轉金 $${UNLOCK_RESERVE.toLocaleString('en-US')}）`);
  return { ok: !need.length, need };
}

// ---------- 台灣概覽：手寫的簡化輪廓（經度, 緯度），順時針從富貴角開始 ----------
export const TAIWAN_OUTLINE = [
  [121.54, 25.30], [121.75, 25.15], [122.0, 25.01], [121.85, 24.85], [121.86, 24.59], [121.70, 24.30], [121.62, 24.0],
  [121.50, 23.60], [121.40, 23.20], [121.15, 22.75], [120.95, 22.40], [120.85, 21.90], [120.70, 21.95], [120.62, 22.30],
  [120.42, 22.48], [120.28, 22.60], [120.15, 22.95], [120.10, 23.10], [120.15, 23.50], [120.25, 23.80], [120.45, 24.20],
  [120.68, 24.55], [120.90, 24.85], [121.05, 25.05], [121.40, 25.18],
];
// 經緯度 → 概覽圖座標（等距圓柱投影，經度依緯度縮一點）
export function overviewXY(lng, lat, w = 200, h = 300) {
  const x0 = 119.95, x1 = 122.1, y0 = 25.45, y1 = 21.8;
  return [Math.round((lng - x0) / (x1 - x0) * w * 10) / 10, Math.round((y0 - lat) / (y0 - y1) * h * 10) / 10];
}

// ---------- 真實地圖上的位置 ----------
// 格子 → 經緯度：用這個城市的地標（格子座標＋真實經緯度）做最小平方的仿射近似，再往最近的地標靠一半（店開在市區，不要落在山上）
const GRID_FIT = {};
function gridFit(cid) {
  if (GRID_FIT[cid]) return GRID_FIT[cid];
  const L = landmarksOf(cid); const n = L.length; const avg = (f) => L.reduce((a, l) => a + f(l), 0) / n;
  const mx = avg(l => l.x), my = avg(l => l.y); let xx = 0, xy = 0, yy = 0;
  L.forEach(l => { xx += (l.x - mx) ** 2; xy += (l.x - mx) * (l.y - my); yy += (l.y - my) ** 2; });
  const det = xx * yy - xy * xy;
  const fit = (f) => { const m = avg(f); let a = 0, b = 0; L.forEach(l => { a += (l.x - mx) * (f(l) - m); b += (l.y - my) * (f(l) - m); }); const p = (a * yy - b * xy) / det, q = (b * xx - a * xy) / det; return (x, y) => m + p * (x - mx) + q * (y - my); };
  return GRID_FIT[cid] = { L, lat: fit(l => l.lat), lng: fit(l => l.lng) };
}
export function lotGeo(l) {
  if (l.real) return { lat: l.lat, lng: l.lng };
  const F = gridFit(l.city || HOME_CITY); const on = F.L.find(m => m.x === l.x && m.y === l.y); if (on) return { lat: on.lat, lng: on.lng };
  const d2 = (m) => (m.x - l.x) ** 2 + (m.y - l.y) ** 2; const m = F.L.reduce((a, b) => d2(b) < d2(a) ? b : a);
  return { lat: (F.lat(l.x, l.y) + m.lat) / 2, lng: (F.lng(l.x, l.y) + m.lng) / 2 };
}
// 兩塊地的距離，單位是「商圈」：<= 1 會互搶客人。不同城市永遠不算相鄰。
// 真實地圖上選的地用實際距離（一個商圈 300 公尺）；兩塊都是舊的格子地塊時照舊用格子距離
export const TRADE_AREA = 300;
export function lotDist(a, b) {
  if ((a.city || HOME_CITY) !== (b.city || HOME_CITY)) return Infinity;
  if (!a.real && !b.real) return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  const p = lotGeo(a), q = lotGeo(b); const c = Math.cos((p.lat + q.lat) / 2 * Math.PI / 180);
  return Math.hypot((p.lng - q.lng) * c * 111320, (p.lat - q.lat) * 111320) / TRADE_AREA;
}
// 簡易地圖用：真實地圖上的地塊 → 最近的格子（一定在 8 × 6 裡、而且是陸地）
export function nearestCell(l) {
  if (!l.real) return { x: l.x, y: l.y };
  const cid = l.city || HOME_CITY; const c = Math.cos(l.lat * Math.PI / 180); let best = null, bd = Infinity;
  CITIES[cid].grid.forEach((row, y) => [...row].forEach((ch, x) => { if (!isLand(ch)) return; const g = lotGeo({ x, y, city: cid }); const d = ((g.lng - l.lng) * c) ** 2 + (g.lat - l.lat) ** 2; if (d < bd) { bd = d; best = { x, y }; } }));
  return best;
}
