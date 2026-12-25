// 店鋪評鑑：五個項目各 0～100 分，合起來是 1～5 顆星；每一項都說得出「再來要做什麼」。純函式
// 星星只給裝飾點（第一次拿到那顆星時），不影響人流，平衡不變
import { FIXTURES, DECOR_RULES } from './data.js';
import { checkLayout } from './grid.js';

const clamp = (v) => Math.max(0, Math.min(100, v));
export const STAR_AT = [0, 40, 56, 70, 84]; // 1～5 星的門檻
export const STAR_REWARD = [0, 0, 3, 6, 10, 20];
export const starOf = (score) => STAR_AT.filter(x => score >= x).length;

// 回傳 { score, stars, next, items: [{ id, name, icon, v, tip, tab }] }；還沒營業過回傳 null
export function reviewStore(s, st) {
  const R = st.last; if (!R || !R.cust) return null; const n = Math.max(1, R.cust - R.closed), M = R.mood;
  const team = s.staff.filter(p => st.schedule.some(sh => sh.includes(p.id))), avg = (f) => team.length ? team.reduce((a, p) => a + f(p), 0) / team.length : 0;
  const wait = R.waits ? R.waitSum / R.waits : 0, missing = Object.values(R.notSold || {}).reduce((a, b) => a + b, 0), kinds = new Set(st.fixtures.flatMap(f => f.slots).filter(Boolean)).size;
  const svc = new Set(st.fixtures.filter(f => FIXTURES[f.type].service).map(f => f.type)).size, chk = checkLayout(st);
  const items = [
    { id: 'speed', icon: '⏱️', name: '結帳速度', tab: 'staff', v: clamp(100 - wait * 14 - M.angry / n * 420 - R.closed / R.cust * 160), tip: R.closed > R.cust * 0.05 ? '有時段沒人顧店，把三班排滿' : M.angry > n * 0.03 ? '排隊太久：加一台櫃台，或同一班多排一個人' : '找速度快的店員，或訓練「速度」' },
    { id: 'goods', icon: '🥤', name: '貨色齊全', tab: 'stock', v: clamp(38 + kinds * 2.1 - (R.outN || M.out) / n * 260 - missing / n * 55), tip: (R.outN || M.out) > n * 0.05 ? '常常缺貨：打開自動補貨，或多放一格' : missing > n * 0.1 ? '有客人想買的東西你沒賣，看報表補上' : '多擺幾種商品，讓客人有得挑' },
    { id: 'price', icon: '🏷️', name: '價格公道', tab: 'price', v: clamp(94 - M.pricey / n * 330 + M.happy / n * 12), tip: '嫌貴的人不少，把毛利高的商品降一點' },
    { id: 'staff', icon: '🙂', name: '店員態度', tab: 'staff', v: clamp(avg(p => p.fri) * 11 + avg(p => p.mood) * 0.62), tip: avg(p => p.mood) < 55 ? '店員太累了：加薪、發獎金，或少排連班' : '訓練「親和」，或錄取笑容好的人' },
    { id: 'place', icon: '✨', name: '店面環境', tab: !chk.ok || svc < 2 ? 'fixture' : 'look', v: clamp((chk.ok ? 42 : 12) + st.decor.length / DECOR_RULES.max * 26 + svc * 8), tip: !chk.ok ? '擺設有問題，有貨架走不到' : svc < 2 ? '加 ATM、座位區這類服務設施' : '在門口擺幾件裝飾' },
  ];
  const score = items.reduce((a, x) => a + x.v, 0) / items.length, stars = starOf(score); return { score, stars, next: STAR_AT[stars] ?? null, items };
}
// 每週結算後更新每家店的最佳星等。回傳新聞：[{ st, stars, decor }]
export function recordStars(s) {
  const out = []; s.stores.forEach(st => { const r = reviewStore(s, st); if (!r) return; const best = st.star || 0; if (r.stars <= best) return; let decor = 0; for (let k = best + 1; k <= r.stars; k++) decor += STAR_REWARD[k]; st.star = r.stars; s.decor.points += decor; if (r.stars > 1) out.push({ st, stars: r.stars, decor }); }); return out;
}
// ---------- 走勢：每週一筆，留最近 26 週（半年多一點） ----------
export const TREND_MAX = 26;
export function recordTrend(s, report) {
  const n = Math.max(1, s.stores.length);
  s.trend.push({ d: s.day, rev: Math.round(report.rev), profit: Math.round(report.profit), cust: report.stores.reduce((a, r) => a + r.cust, 0), rep: Math.round(s.stores.reduce((a, st) => a + st.rep, 0) / n * 10) / 10 });
  if (s.trend.length > TREND_MAX) s.trend.splice(0, s.trend.length - TREND_MAX);
}
