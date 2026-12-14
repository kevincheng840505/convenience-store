// 員工生涯（第 3 階段）：年資、專長、稀有度、店長、退休名人堂、離職名單的快照
// 純函式，只 import data.js，sim.js、save.js、main.js 都能用；不用全域亂數
import { SPECIALTIES, SENIORITY, TRAIT_SCORE, RARITY, MANAGER_RULES, RETIRE_WEEKS, HALL_MAX, TRAITS } from './data.js';

const STATS = ['spd', 'fri', 'care', 'sta']; // 同分時專長的優先順序
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const statSum = (p) => p.sta + p.spd + p.fri + p.care;
const level = (p) => statSum(p) / 4;
const scheduledAt = (st, pid) => st.schedule.some(sh => sh.includes(pid));
const storeOf = (s, pid) => s.stores.find(st => scheduledAt(st, pid));

// 專長：最高的能力
export function specialty(p) {
  let best = STATS[0]; STATS.forEach(k => { if (p[k] > p[best]) best = k; });
  return { key: best, ...SPECIALTIES[best] };
}
// 年資：有排班的週數 → 稱呼
export function seniority(p) {
  const w = p.career?.weeks || 0; let cur = SENIORITY[0];
  SENIORITY.forEach(x => { if (w >= x.weeks) cur = x; });
  return { weeks: w, name: cur.name };
}
// 稀有度：能力總和＋個性分
export const rarityScore = (p) => statSum(p) + (p.trait ? TRAIT_SCORE[p.trait] || 0 : 0);
export function rarity(p) { const sc = rarityScore(p); let r = RARITY[0]; RARITY.forEach(x => { if (sc >= x.min) r = x; }); return r; }

// ---------- 店長：每家店最多一位；人要排在這家店才有加成 ----------
export const managerId = (st) => st.manager || null;
export function managerOf(s, st) {
  const id = st.manager; if (!id) return null;
  const p = s.staff.find(x => x.id === id);
  return p && scheduledAt(st, p.id) ? p : null;
}
export const isManager = (s, pid) => s.stores.some(st => st.manager === pid);
// 不能晉升的原因（陣列，空的就可以）
export function promoteBlockers(s, st, pid) {
  const p = s.staff.find(x => x.id === pid); const R = MANAGER_RULES; const out = [];
  if (!p) return ['找不到這個人'];
  if (!st) return ['先選一家店'];
  if (st.manager && st.manager !== pid) out.push('這家店已經有店長了（先請他卸任）');
  if (st.manager === pid) out.push('已經是這家店的店長');
  if (s.stores.some(o => o !== st && o.manager === pid)) out.push('已經是別家店的店長');
  if (!scheduledAt(st, pid)) out.push('要先排在這家店');
  if ((p.career?.weeks || 0) < R.weeks) out.push(`年資要 ${R.weeks} 週（目前 ${p.career?.weeks || 0} 週）`);
  if (level(p) < R.level) out.push(`平均能力要 ${R.level}（目前 ${level(p).toFixed(2)}）`);
  if (p.mood < R.mood) out.push(`心情要 ${R.mood} 以上（目前 ${Math.round(p.mood)}）`);
  return out;
}
export function promote(s, st, pid) {
  const why = promoteBlockers(s, st, pid); if (why.length) return why[0];
  const p = s.staff.find(x => x.id === pid);
  st.manager = pid; p.expect += MANAGER_RULES.expect; p.mood = clamp(p.mood + 15, 0, 100);
  return null;
}
export function demote(s, st) {
  if (!st.manager) return '這家店沒有店長';
  const p = s.staff.find(x => x.id === st.manager);
  if (p) { p.expect = Math.max(1, p.expect - MANAGER_RULES.expect); p.mood = clamp(p.mood - 10, 0, 100); }
  st.manager = null; return null;
}
// 有人離開（離職、解雇、退休）：卸下店長
export function clearManager(s, pid) { s.stores.forEach(st => { if (st.manager === pid) st.manager = null; }); }
// 店長加成：每週口碑、同店同事的心情
export function managerRep(s, st) { return managerOf(s, st) ? MANAGER_RULES.rep : 0; }
export function managerMood(s, pid) {
  const st = storeOf(s, pid); if (!st) return 0;
  const m = managerOf(s, st); return m && m.id !== pid ? MANAGER_RULES.teamMood : 0;
}

// ---------- 退休與名人堂 ----------
export const canRetire = (p) => (p.career?.weeks || 0) >= RETIRE_WEEKS;
// 快照：離職名單、名人堂都存這份（之後還能回看能力與個性）
export function snapshot(p) {
  return { sta: p.sta, spd: p.spd, fri: p.fri, care: p.care, trait: p.trait || null, weeks: p.career?.weeks || 0, rarity: rarity(p).id };
}
export function hallEntry(s, p) {
  return { id: p.id, name: p.name, ...snapshot(p), spec: specialty(p).key, manager: isManager(s, p.id), joined: p.career?.joined ?? -1, day: s.day };
}
// 光榮退休：進名人堂（最多 HALL_MAX 筆，最舊的移出），品牌點數 +2。回傳錯誤字串或 null
export function retire(s, pid) {
  const p = s.staff.find(x => x.id === pid); if (!p) return '找不到這個人';
  if (!canRetire(p)) return `年資滿 ${RETIRE_WEEKS} 週才能退休（目前 ${p.career?.weeks || 0} 週）`;
  s.hallOfFame.unshift(hallEntry(s, p)); s.hallOfFame.length = Math.min(s.hallOfFame.length, HALL_MAX);
  clearManager(s, pid);
  s.stores.forEach(st => { st.schedule = st.schedule.map(sh => sh.filter(x => x !== pid)); });
  s.staff = s.staff.filter(x => x.id !== pid);
  s.brandPoints += 2;
  return null;
}
export const traitName = (t) => (t && TRAITS[t] ? TRAITS[t].name : '');
