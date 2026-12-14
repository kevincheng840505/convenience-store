// 節慶與季節氛圍（純函式，只 import data.js）
// ・遊戲內節慶：依「遊戲內的月份＋第幾週」精確觸發，經濟加成只看這個
// ・真實日期氛圍：現實世界 12 月（到 1/7）換上冬季裝飾與活動 UI，只是外觀，不影響任何數字
import { FESTIVALS, PROD, COINS, inSeason } from './data.js';

const weeksOf = (f) => Array.isArray(f.w) ? f.w : [f.w];
export const FEST = Object.fromEntries(FESTIVALS.map(f => [f.id, f]));
export const festivalsAt = (month, week) => FESTIVALS.filter(f => f.m === month && weeksOf(f).includes(week));
export const activeFestivals = (s) => festivalsAt(s.month, s.week);

// 幾個節慶疊在同一週：商品加成相乘、人流相乘
export function festivalBoost(list) {
  const boost = {}; let traffic = 1;
  list.forEach(f => { traffic *= f.traffic || 1; for (const k in f.boost) boost[k] = (boost[k] || 1) * f.boost[k]; });
  return { boost, traffic };
}

// 下一個節慶（不含這週）：{ f, month, week, weeksAway }
export function nextFestival(s) {
  let m = s.month, w = s.week;
  for (let i = 1; i <= 48; i++) {
    w++; if (w > 4) { w = 1; m = m % 12 + 1; }
    const list = festivalsAt(m, w); if (list.length) return { f: list[0], month: m, week: w, weeksAway: i };
  }
  return null;
}

// 活動 banner：進行中的節慶、加成商品（季節商品標出能不能進貨）、季節任務給什麼代幣、下一個活動
export function bannerInfo(s) {
  const active = activeFestivals(s).map(f => ({
    id: f.id, name: f.name, icon: f.icon, traffic: f.traffic || 1, coin: f.coin ? COINS[f.coin] : null,
    items: Object.entries(f.boost).sort((a, b) => b[1] - a[1]).map(([id, x]) => ({ id, name: PROD[id].name, x, seasonal: !!PROD[id].season, buyable: inSeason(id, s.month) })),
  }));
  return { active, next: nextFestival(s) };
}

// 真實日期的氛圍（只換外觀）。key 用來在 meta 存檔記「這一季的氛圍提示看過了沒」
export function realSeason(date = new Date()) {
  const m = date.getMonth() + 1, d = date.getDate(), y = date.getFullYear();
  if (m === 12) return { winter: true, key: `winter-${y}`, label: d >= 24 ? '聖誕快樂' : '12 月冬季' };
  if (m === 1 && d <= 7) return { winter: true, key: `winter-${y - 1}`, label: '新年快樂' };
  return { winter: false, key: null, label: '' };
}
