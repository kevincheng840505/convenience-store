// 營業中點一位客人（或店員）：小卡片即時顯示他是誰、想買什麼、買了什麼、現在在想什麼
import { CUSTOMER_TYPES, PROD, SURNAMES, TRAITS } from './data.js';

const list = (ids) => [...new Set(ids)].map(p => PROD[p].name).join('、');
const CALL = { student: '同學', office: '上班族', worker: '師傅', rich: '貴客', resident: '鄰居', night: '夜貓', driver: '司機' };
export const custName = (c) => `${SURNAMES[Math.floor(c.t0 * 37) % SURNAMES.length]}${CALL[c.type]}`;
// t 這一刻客人的狀態：{ face, doing, say, got }
export function thought(c, t) {
  const got = c.angry && t >= c.end ? [] : c.bought.filter((b, i) => { const picks = c.emotes.filter(e => e[1] === '🛒' || e[1] === '✨'); return picks[i] && picks[i][0] <= t; });
  const out = (face, doing, say) => ({ face, doing, say, got });
  if (c.angry && t >= c.end) return out('💢', '氣得走了', '等這麼久，不買了！');
  const paid = c.end != null && t >= c.end; const last = c.emotes.filter(e => e[0] <= t).pop();
  if (paid) return out(c.mood === 'happy' ? '😄' : '🙂', '買完要走了', c.mood === 'happy' ? '又快又便宜，下次還來。' : c.outN ? `${list(c.wants.filter(w => !c.bought.some(b => b.pid === w)))}沒買到，有點可惜。` : (c.start - c.arrive) > 2 ? '東西不錯，就是排隊久了點。' : '還可以，價格稍微高一點。');
  if (c.arrive != null && t >= c.arrive) { const w = Math.min(t, c.start ?? t) - c.arrive; return t >= c.start ? out('🧾', '正在結帳', '麻煩你，不用袋子。') : out(w > CUSTOMER_TYPES[c.type].patience * 0.5 ? '😠' : '😐', `排隊中，等了 ${Math.max(1, Math.round(w))} 分鐘`, w > CUSTOMER_TYPES[c.type].patience * 0.5 ? '怎麼還沒輪到我……' : '前面還有人，等一下吧。'); }
  if (last && t - last[0] < 6) {
    if (last[1] === '😞') return out('😞', '找不到東西', '架上空空的，賣完了嗎？'); if (last[1] === '❓') return out('🤔', '看著價格卡猶豫', '這個有點貴，算了。'); if (last[1] === '💸') return out('💸', '空手離開', '太貴了，去別家看看。');
    if (last[1] === '✨') return out('✨', '順手多拿一樣', `啊，${PROD[got[got.length - 1]?.pid]?.name || '這個'}看起來不錯，也拿一個。`); if (last[1] === '🛒') return out('🛒', '拿到要買的了', `找到${PROD[got[got.length - 1]?.pid]?.name || '了'}了！`);
  }
  if (c.lack.length === c.wants.length) return out('😕', '到處看看', `這裡好像沒有賣${list(c.lack)}。`);
  return out('🚶', t - c.t0 < 1 ? '剛進門' : '在店裡逛', `我想買${list(c.wants)}。`);
}
export function personCard({ $, esc, staff, pick, money }) {
  let who = null, html = '';
  const el = () => { let e = $('#who'); if (!e) { e = document.createElement('div'); e.id = 'who'; e.className = 'float hidden'; $('#stage').appendChild(e); } return e; };
  const close = () => { who = null; html = ''; el().classList.add('hidden'); pick(null); };
  const draw = (t) => {
    let h;
    if (who.staff) { const p = staff(who.staff); if (!p) return close(); h = `<div class="wh"><b>${esc(p.name)}</b><span class="chip" style="background:var(--brand)">店員</span></div><div>心情 <span class="bar mood"><i style="width:${p.mood}%"></i></span> ${Math.round(p.mood)}　${p.trait ? TRAITS[p.trait].name : ''}</div><div class="say">${p.mood > 65 ? '「今天客人都很好，做起來很順。」' : p.mood > 40 ? '「還行，忙的時候多一個人會更好。」' : '「有點累了……老闆有在看嗎？」'}</div>`; }
    else { const c = who.cust, T = CUSTOMER_TYPES[c.type]; if (c.t1 != null && t > c.t1) return close(); const q = thought(c, t); h = `<div class="wh"><b>${custName(c)}</b><span class="chip" style="background:${T.color}">${T.name}</span></div><div>${q.face} ${q.doing}</div><div class="say">「${esc(q.say)}」</div><div class="hint">想買：${list(c.wants)}${q.got.length ? `<br>手上：${list(q.got.map(b => b.pid))}（${money(q.got.reduce((a, b) => a + b.price, 0))}）` : ''}</div>`; }
    if (h === html) return; html = h; el().innerHTML = `${h}<button class="x" aria-label="關閉">✕</button>`; el().querySelector('.x').onclick = close; el().classList.remove('hidden');
  };
  let now = 0;
  return { close, tick(t) { now = t; if (who) draw(t); }, show(w) { if (!w) { who = null; html = ''; el().classList.add('hidden'); return; } who = w; html = ''; pick(w.cust || null); draw(now); } };
}
