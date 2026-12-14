// 版圖（第 3 階段）：地段稱號（學區王、夜市王……）、城市影響力、對手關門後的收購機會
// 純函式，只 import data.js 與 cities.js；收購開店的動作在 sim.js（要用到開店、擺設）
import { DISTRICTS, DISTRICT_TITLES, DISTRICT_TITLE_RULES, BUYOUT_RULES, OPEN_COST } from './data.js';
import { HOME_CITY } from './cities.js';

const lotOf = (s, id) => s.lots.find(l => l.id === id);
const cityOf = (l) => l?.city || HOME_CITY;
const cheb = (a, b) => cityOf(a) !== cityOf(b) ? Infinity : Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

// ---------- 地段稱號 ----------
// 每種地段：我的店數、大鯨店數、市佔（全台已解鎖城市）
export function districtShare(s) {
  const out = {};
  Object.keys(DISTRICTS).forEach(d => { out[d] = { mine: 0, rival: 0, share: 0 }; });
  s.stores.forEach(st => { const l = lotOf(s, st.lotId); if (l) out[l.district].mine++; });
  s.rival.stores.forEach(r => { const l = lotOf(s, r.lotId); if (l) out[l.district].rival++; });
  Object.values(out).forEach(o => { o.share = o.mine + o.rival ? o.mine / (o.mine + o.rival) : 0; });
  return out;
}
// 現在條件夠到哪一級（0＝還沒有）
export function districtTier(o) {
  let t = 0;
  DISTRICT_TITLE_RULES.forEach((R, i) => { if (R && o.mine >= R.stores && o.share >= R.share) t = i; });
  return t;
}
export const districtTitleName = (d, tier) => tier ? DISTRICT_TITLE_RULES[tier].prefix + DISTRICT_TITLES[d] : '';
// 檢查並發放：拿到的等級只升不降（之後市佔掉了稱號也保留），回傳訊息
export function checkDistrictTitles(s) {
  const ev = []; const sh = districtShare(s);
  Object.keys(DISTRICTS).forEach(d => {
    const now = districtTier(sh[d]); const had = s.districtTitles[d] || 0;
    if (now <= had) return;
    for (let t = had + 1; t <= now; t++) s.brandPoints += DISTRICT_TITLE_RULES[t].bp;
    s.districtTitles[d] = now;
    ev.push(`👑 ${DISTRICTS[d].name}的店有 ${sh[d].mine} 家、市佔 ${Math.round(sh[d].share * 100)}%，獲得稱號「${districtTitleName(d, now)}」`);
  });
  return ev;
}
export const districtTitleList = (s) => Object.entries(s.districtTitles || {}).filter(([, t]) => t > 0).map(([d, t]) => districtTitleName(d, t));

// ---------- 城市影響力：每塊地被誰的店罩著（自己那格與相鄰 8 格） ----------
// 只看這個城市的地塊；回傳 { cells: { lotId: 'mine'|'rival'|'both'|null }, mine, rival, both, share }
export function influence(s, cid) {
  const lots = s.lots.filter(l => cityOf(l) === cid);
  const mineL = s.stores.map(st => lotOf(s, st.lotId)).filter(l => l && cityOf(l) === cid);
  const rivL = s.rival.stores.map(r => lotOf(s, r.lotId)).filter(l => l && cityOf(l) === cid);
  const cells = {}; let mine = 0, rival = 0, both = 0;
  lots.forEach(l => {
    const m = mineL.some(x => cheb(x, l) <= 1), r = rivL.some(x => cheb(x, l) <= 1);
    cells[l.id] = m && r ? 'both' : m ? 'mine' : r ? 'rival' : null;
    if (m && r) both++; else if (m) mine++; else if (r) rival++;
  });
  const covered = mine + rival + both;
  return { cells, mine, rival, both, total: lots.length, share: covered ? (mine + both / 2) / covered : 0, stores: mineL.length, rivals: rivL.length };
}

// ---------- 收購對手關門的店 ----------
export const buyoutPrice = (lot) => Math.round((OPEN_COST + lot.rent * 2 + BUYOUT_RULES.extra) / 1000) * 1000;
// 對手關門：記下收購機會（day＝關門那週）
export function addBuyout(s, lot, day) {
  if (!lot) return;
  s.buyouts = s.buyouts.filter(b => b.lotId !== lot.id);
  s.buyouts.push({ lotId: lot.id, until: day + BUYOUT_RULES.weeks, price: buyoutPrice(lot) });
  if (s.buyouts.length > BUYOUT_RULES.max) s.buyouts.splice(0, s.buyouts.length - BUYOUT_RULES.max);
}
export const buyoutFor = (s, lotId) => s.buyouts.find(b => b.lotId === lotId && b.until >= s.day) || null;
// 過期或那塊地已經有人開店了就拿掉
export function pruneBuyouts(s) {
  s.buyouts = s.buyouts.filter(b => b.until >= s.day && !s.stores.some(st => st.lotId === b.lotId) && !s.rival.stores.some(r => r.lotId === b.lotId) && lotOf(s, b.lotId));
}
