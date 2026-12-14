// 每週挑戰（第 3 階段）：照「真實週次」固定 seed，同一週大家拿到同一塊地、同一組應徵者、同一個目標。
// 是獨立的一局：進度存在 CH_KEY，成績存在本地排行榜 BOARD_KEY，都不碰主存檔，也不影響主存檔的經濟；只給裝飾點（進 meta）
import * as G from './sim.js';
import { CHALLENGE_GOALS, CHALLENGE_RULES, DISTRICTS } from './data.js';
import { SAVE_KEY } from './save.js';
import { mkRand, hashStr } from './progress.js';

export const CH_KEY = SAVE_KEY + '-challenge';
export const BOARD_KEY = SAVE_KEY + '-board';
export const BOARD_VERSION = 1;
const KEY = /^\d{4}-W\d{2}$/;

// ISO 週次（週一開始）：2026-W51 這種格式；用當地日期
export function weekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() + 4 - day);
  const y = d.getUTCFullYear(); const w = Math.ceil(((d - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}
// 這週的題目：目標、地段、seed 都由週次決定
export function challengeSpec(key) {
  const r = mkRand(hashStr('challenge|' + key));
  const goals = Object.keys(CHALLENGE_GOALS); const ds = Object.keys(DISTRICTS);
  return { key, goal: goals[Math.floor(r() * goals.length)], district: ds[Math.floor(r() * ds.length)], seed: Math.floor(r() * 2 ** 31), weeks: CHALLENGE_RULES.weeks };
}
const lotOf = (s) => s.lots.find(l => l.id === s.stores[0]?.lotId);
// 銅／銀／金門檻（實際數字，依這局那塊地的人潮換算）
export function tiersFor(goal, lot) {
  const t = CHALLENGE_GOALS[goal].tiers;
  return goal === 'rep' ? t.slice() : t.map(x => Math.round(x * lot.traffic / (goal === 'rev' ? 1000 : 1)) * (goal === 'rev' ? 1000 : 1));
}
// 開一局挑戰：台北、普通難度、指定地段第一塊沒被佔的地、套用建議配置、錄取 6 人排好班、先進一次貨
export function newChallenge(spec) {
  G.seed(spec.seed);
  const s = G.newGame('週挑戰', 'mom');
  const lot = s.lots.filter(l => l.district === spec.district && !s.rival.stores.some(r => r.lotId === l.id)).sort((a, b) => a.id < b.id ? -1 : 1)[0]
    || s.lots.find(l => !s.rival.stores.some(r => r.lotId === l.id));
  G.openStore(s, lot.id); const st = s.stores[0]; G.applyTemplate(s, st);
  const best = s.candidates.filter(p => p.trait !== 'student').sort((a, b) => G.staffLevel(b) - G.staffLevel(a) || (a.id < b.id ? -1 : 1)).slice(0, 6);
  best.forEach((p, i) => { G.hire(s, p.id); G.toggleShift(s, st, i % 3, p.id); });
  G.autoBuy(s);
  s.tutorial.done = true; // 挑戰不跑教學
  s.challenge = { id: spec.key, goal: spec.goal, weeks: spec.weeks, start: s.day, best: 0, tiers: tiersFor(spec.goal, lot) };
  return s;
}
// 剛營業完一週後更新成績（rev／served 取單週最高，rep 取目前口碑）
export function updateScore(s, report) {
  const C = s.challenge; if (!C) return 0;
  const v = C.goal === 'rev' ? Math.round(report.rev) : C.goal === 'served' ? Math.round(report.stores.reduce((a, r) => a + r.served, 0) * G.WEEK) : Math.round(s.stores[0]?.rep || 0);
  C.best = C.goal === 'rep' ? v : Math.max(C.best, v);
  return C.best;
}
export const weeksPlayed = (s) => s.day - s.challenge.start;
export const challengeOver = (s) => !!s.challenge && (weeksPlayed(s) >= s.challenge.weeks || s.gameOver);
export const tierOf = (C, score) => C.tiers.filter(t => score >= t).length; // 0～3

// ---------- 本地排行榜（另一個 key）：每週最佳成績、最近幾次紀錄、已經發過的獎勵 ----------
export const blankBoard = () => ({ v: BOARD_VERSION, weeks: {} });
export function validBoard(b) {
  if (!b || typeof b !== 'object' || b.v !== BOARD_VERSION || !b.weeks || typeof b.weeks !== 'object' || Array.isArray(b.weeks)) return false;
  return Object.entries(b.weeks).every(([k, w]) => KEY.test(k) && w && typeof w === 'object' && Object.hasOwn(CHALLENGE_GOALS, w.goal)
    && Number.isFinite(w.best) && Number.isInteger(w.paid) && w.paid >= 0 && w.paid <= 3 && Array.isArray(w.runs) && w.runs.length <= CHALLENGE_RULES.boardMax
    && w.runs.every(r => r && Number.isFinite(r.score) && Number.isFinite(r.at) && typeof r.brand === 'string' && r.brand.length <= 40));
}
export function loadBoard(storage) { try { const b = JSON.parse(storage.getItem(BOARD_KEY)); if (validBoard(b)) return b; } catch (e) { /* 當作沒有 */ } return blankBoard(); }
export function saveBoard(storage, b) { try { storage.setItem(BOARD_KEY, JSON.stringify(b)); return true; } catch (e) { return false; } }
// 記一次成績：回傳 { score, tier, best（是不是新紀錄）, decor（這次新發的裝飾點）, rank }
// 獎勵只發「這週第一次達到的等級」，重玩刷不到更多點數
export function recordRun(board, C, brand, now = Date.now()) {
  const w = (board.weeks[C.id] ??= { goal: C.goal, best: 0, paid: 0, runs: [] });
  const score = C.best; const tier = tierOf(C, score); const isBest = score > w.best || !w.runs.length;
  w.best = Math.max(w.best, score);
  w.runs.push({ score, at: now, brand: String(brand).slice(0, 40) });
  w.runs.sort((a, b) => b.score - a.score || a.at - b.at); w.runs.length = Math.min(w.runs.length, CHALLENGE_RULES.boardMax);
  const R = CHALLENGE_RULES.rewards; let decor = 0;
  for (let t = w.paid; t < tier; t++) decor += R[t];
  w.paid = Math.max(w.paid, tier);
  // 只留最近 keepWeeks 週
  const keys = Object.keys(board.weeks).sort(); while (keys.length > CHALLENGE_RULES.keepWeeks) delete board.weeks[keys.shift()];
  const rank = w.runs.findIndex(r => r.at === now && r.score === score) + 1;
  return { score, tier, best: isBest, decor, rank };
}
