// 每日簽到與每日小任務：跟著「真實日期」走，存在 localStorage 另一個 key，不進主存檔（重開新遊戲也不會歸零）
// 只給裝飾點；沒有現金、沒有離線收益。全部是純函式，storage 與日期由外面傳進來，可以直接用 node 測試
import { DAILY_TASKS, DAILY_RULES } from './data.js';
import { SAVE_KEY } from './save.js';
import { mkRand, hashStr } from './progress.js';

export const META_KEY = SAVE_KEY + '-meta';
export const META_VERSION = 1;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TASK = Object.fromEntries(DAILY_TASKS.map(t => [t.id, t]));

// 本地時間的日期字串 YYYY-MM-DD
export const dateKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// 前一天（用 UTC 算，不受夏令時間影響）
export function prevDay(key) {
  const [y, m, d] = key.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d - 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

// season：看過哪一季的「真實日期氛圍」說明（例如 winter-2026）。只跟真實日期有關，跟遊戲內月份、經濟加成完全無關，所以放在 meta 不進主存檔
export const blankMeta = () => ({ v: META_VERSION, last: null, streak: 0, best: 0, total: 0, decor: 0, day: null, tasks: [], season: null });

// 今天的任務：用日期當種子，同一天每個人、每次開都一樣；同一個 event 不會出兩個
export function dailyTasks(day) {
  const rng = mkRand(hashStr('daily|' + day)); const pool = DAILY_TASKS.slice(); const out = [];
  while (out.length < DAILY_RULES.tasks && pool.length) {
    const t = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    if (out.some(o => TASK[o.id].event === t.event)) continue;
    out.push({ id: t.id, n: 0, claimed: false });
  }
  return out;
}
// 換日：重抽今天的任務（簽到紀錄、連續天數、累積點數不動）
export function rollover(meta, today) {
  if (meta.day !== today) { meta.day = today; meta.tasks = dailyTasks(today); }
  return meta;
}
// 連續天數：昨天有簽才算連續；中斷超過一天就只剩今天
export function streakNow(meta, today) { return meta.last === today || meta.last === prevDay(today) ? meta.streak : 0; }
export const checkInReward = (streak) => DAILY_RULES.checkIn + Math.min(streak, DAILY_RULES.streakCap) * DAILY_RULES.streakBonus;

// 回傳 { ok, decor, streak } 或 { ok: false, error }
export function checkIn(meta, today) {
  rollover(meta, today);
  if (meta.last === today) return { ok: false, error: '今天已經簽到過了' };
  meta.streak = meta.last === prevDay(today) ? meta.streak + 1 : 1;
  meta.best = Math.max(meta.best, meta.streak); meta.total++; meta.last = today;
  const decor = checkInReward(meta.streak); meta.decor += decor;
  return { ok: true, decor, streak: meta.streak };
}
// 在遊戲裡做了某件事（event）：今天的任務有對應的就加進度。回傳剛好完成的任務
export function track(meta, today, event, n = 1) {
  rollover(meta, today); const done = [];
  meta.tasks.forEach(t => {
    const T = TASK[t.id]; if (T.event !== event || t.n >= T.goal) return;
    t.n = Math.min(T.goal, t.n + n); if (t.n >= T.goal) done.push(T);
  });
  return done;
}
export function claimTask(meta, today, id) {
  rollover(meta, today);
  const t = meta.tasks.find(x => x.id === id); if (!t) return { ok: false, error: '今天沒有這個任務' };
  const T = TASK[id];
  if (t.claimed) return { ok: false, error: '已經領過了' };
  if (t.n < T.goal) return { ok: false, error: '還沒完成' };
  t.claimed = true; meta.decor += T.decor; return { ok: true, decor: T.decor };
}
export const taskInfo = (t) => ({ ...TASK[t.id], n: t.n, claimed: t.claimed, done: t.n >= TASK[t.id].goal });

// ---------- 讀寫 ----------
const int = (v, a = 0) => Number.isInteger(v) && v >= a;
export function validMeta(m) {
  return !!m && typeof m === 'object' && m.v === META_VERSION && (m.last === null || (typeof m.last === 'string' && DAY.test(m.last)))
    && int(m.streak) && int(m.best) && int(m.total) && int(m.decor) && (m.day === null || (typeof m.day === 'string' && DAY.test(m.day)))
    && Array.isArray(m.tasks) && m.tasks.length <= DAILY_TASKS.length
    && m.tasks.every(t => t && Object.hasOwn(TASK, t.id) && int(t.n) && typeof t.claimed === 'boolean')
    && (m.season == null || (typeof m.season === 'string' && m.season.length <= 20)); // 舊的 meta 沒有 season，照樣有效
}
// 這一季的真實日期氛圍說明還沒看過嗎？看過就記下來（回傳要不要顯示）
export function seasonNotice(meta, key) {
  if (!key || meta.season === key) return false;
  meta.season = key; return true;
}
// 壞掉或沒有就從頭開始（meta 只是獎勵紀錄，不影響主存檔）
export function loadMeta(storage) {
  try { const m = JSON.parse(storage.getItem(META_KEY)); if (validMeta(m)) return m; } catch (e) { /* 當作沒有 */ }
  return blankMeta();
}
export function saveMeta(storage, meta) { try { storage.setItem(META_KEY, JSON.stringify(meta)); return true; } catch (e) { return false; } }
