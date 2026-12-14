// 新手教學（第 3 階段）：開店→設備→排班→進貨→營業→報表→調價，依遊戲狀態自動偵測，阿福伯一步一步說
// s.tutorial = { step, done, seen: [] }。seen 記「玩家做過的介面動作」（打開報表、調價），偵測用
// 舊存檔升級時 done＝true（老玩家不擋）；任何時候都可以跳過。純函式，只 import data.js、grid.js
import { TUTORIAL, TUTORIAL_DONE_REWARD, PRODUCTS } from './data.js';
import { checkLayout } from './grid.js';

const first = (s) => s.stores[0];
const stocked = (s) => PRODUCTS.some(p => s.warehouse[p.id] > 0) || s.stores.some(st => st.fixtures.some(f => f.stock.some(n => n > 0)));
// 每一步「做到了沒」
const CHECK = {
  open: (s) => s.stores.length > 0,
  fixture: (s) => !!first(s) && checkLayout(first(s)).ok,
  staff: (s) => !!first(s) && first(s).schedule.every(sh => sh.length > 0),
  stock: (s) => stocked(s) || s.day > 0,
  run: (s) => s.day > 0,
  report: (s) => s.tutorial.seen.includes('report'),
  price: (s) => s.tutorial.seen.includes('price'),
};
export const tutorialStep = (s) => (s.tutorial.done ? null : TUTORIAL[s.tutorial.step] || null);
// 記下介面動作（最多 20 筆，不重複）
export function tutorialSeen(s, key) {
  const T = s.tutorial; if (T.seen.includes(key)) return;
  T.seen.push(key); if (T.seen.length > 20) T.seen.shift();
}
// 依狀態往前推（一次可以推好幾步，例如讀進來的存檔早就開過店了）。獎勵：每步裝飾點，全部完成再給一筆
// 回傳 [{ title, reward }]，最後一步完成時多一個 { done: true, reward }
export function tutorialAdvance(s) {
  const T = s.tutorial; const out = [];
  while (!T.done && TUTORIAL[T.step] && CHECK[TUTORIAL[T.step].id](s)) {
    const step = TUTORIAL[T.step]; s.decor.points += step.reward; out.push({ title: step.title, reward: step.reward });
    T.step++;
    if (T.step >= TUTORIAL.length) { T.done = true; s.decor.points += TUTORIAL_DONE_REWARD; out.push({ done: true, reward: TUTORIAL_DONE_REWARD }); }
  }
  return out;
}
// 跳過：之後不再出現，也不補發獎勵（不提供重來，避免重複領獎勵）
export function skipTutorial(s) { s.tutorial.done = true; }
