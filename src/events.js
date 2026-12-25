// 突發事件：每隔一兩週店裡會遇上一件事，選一個處理方式。純邏輯，不碰 DOM
// 抽哪一件、結果好壞都由「品牌＋週次」算出來的亂數決定（不動營業用的亂數），重新讀檔也抽到同一件
// s.eventAt＝上次處理事件的週、s.eventLast＝{ 事件: 上次遇到的週 }、s.fx＝[{ id, traffic?, type?, boost?, k? }] 只影響下一次營業
import { PROD, PRODUCTS, CUSTOMER_TYPES } from './data.js';
import { mkRand, hashStr } from './progress.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = (n) => Math.round(n).toLocaleString('en-US');
export const EVENT_RULES = { chance: 0.6, again: 10, from: 2 }; // 每週遇到的機率；同一件至少隔幾週；第幾週之後才開始

const pay = (s, n) => { s.cash -= n; s.ledger.other += n; };
const earn = (s, n) => { s.cash += n; s.ledger.other -= n; };
// 倉庫的貨進貨時只付了現金、沒記成本，貨多了或少了都要在帳上補一筆，月底盈虧才對
const stock = (s, pid, n) => { s.warehouse[pid] += n; s.ledger.other -= n * PROD[pid].cost; };
const rep = (st, d) => { st.rep = clamp(st.rep + d, 0, 100); };
const mood = (p, d) => { p.mood = clamp(p.mood + d, 0, 100); };
const team = (s, st) => { const ids = new Set(st.schedule.flat()); return s.staff.filter(p => ids.has(p.id)); };
const stockOf = (s, pid) => s.warehouse[pid];
const effect = (s, fx) => { s.fx.push(fx); };

// options：t＝按鈕、note＝會怎樣（先講清楚，不玩猜謎）、cost＝要付多少、can＝不能選的原因、run＝做下去，回傳結果的一句話
export const EVENTS = {
  power: {
    icon: '🔌', title: '下週停電半天', who: '台電巡修人員', text: () => '「這條巷子要換變壓器，下週會停電半天。你們冰箱要自己想辦法喔。」',
    options: () => [
      { t: '租一台發電機', note: '照常營業', cost: 6000, run: () => '整條巷子只有你的店亮著，路過的人都進來吹冷氣。' },
      { t: '那半天就休息', note: '下週來客少兩成', run: (s) => { effect(s, { id: 'power', traffic: 0.8 }); return '貼了公告：停電那天只開半天。'; } },
    ],
  },
  group: {
    icon: '🍙', title: '公司團購訂單', who: '附近公司的總務', make: (s, r) => { const L = ['rice', 'sandwich', 'water', 'tea', 'cancoffee', 'cookie']; const pid = L[Math.floor(r() * L.length)]; return { pid, n: [80, 100, 120][Math.floor(r() * 3)] }; },
    text: (s, c) => `「我們要辦活動，可以訂 ${c.n} 份${PROD[c.pid].name}嗎？照定價買，明天就要。」`,
    options: (s, c) => { const P = PROD[c.pid], income = c.n * P.ref, rush = Math.round(c.n * P.cost * 1.25); return [
      { t: '從倉庫出貨', note: `收 $${fmt(income)}，倉庫少 ${c.n} 份（現有 ${fmt(stockOf(s, c.pid))}）`, can: () => stockOf(s, c.pid) < c.n ? '倉庫不夠' : null, run: (s) => { stock(s, c.pid, -c.n); earn(s, income); return `${c.n} 份${P.name}準時送到，總務說下次還找你。`; } },
      { t: '向廠商調急貨', note: `賺 $${fmt(income - rush)}，調貨比較貴`, run: (s) => { earn(s, income - rush); return '廠商半夜送來，貴了一點，不過訂單保住了。'; } },
      { t: '這次先不接', note: '沒有影響', run: () => '總務有點失望，去問別家了。' },
    ]; },
  },
  cat: {
    icon: '🐈', title: '門口來了一隻橘貓', who: '早班店員', text: () => '「牠連續三天都睡在我們門口的紙箱，客人都停下來拍照。要怎麼辦？」',
    options: () => [
      { t: '帶去看醫生，當店貓', note: '口碑 +4，下週學生多一點', cost: 5000, run: (s, c) => { rep(c.st, 4); effect(s, { id: 'cat', type: { student: 1.25, resident: 1.1 } }); return '取名叫「發票」。牠每天早上會坐在櫃台旁邊監督結帳。'; } },
      { t: '幫牠找一個家', note: '口碑 +1.5', run: (s, c) => { rep(c.st, 1.5); return '住巷尾的奶奶把牠領回去了，她現在每天來買鮮奶。'; } },
      { t: '請牠離開', note: '口碑 -1.5', run: (s, c) => { rep(c.st, -1.5); return '牠走了，有幾個小朋友看起來很難過。'; } },
    ],
  },
  vlogger: {
    icon: '📱', title: '美食頻道想來拍片', who: '頻道企劃', text: () => '「我們想做一集『巷口宵夜排行』，可以在你們店裡拍嗎？試吃的費用你們出。」',
    options: () => [
      { t: '全力配合', note: '七成機會大紅：下週來客多兩成五；不然口碑 -2', cost: 6000, run: (s, c, r) => { if (r() < 0.7) { effect(s, { id: 'vlogger', traffic: 1.25 }); rep(c.st, 2); return '影片一晚破十萬點閱，留言都在問這家店在哪裡！'; } rep(c.st, -2); return '他說關東煮「普普通通」，底下留言有點傷人。'; } },
      { t: '可以拍，但不招待', note: '下週來客多一成', run: (s) => { effect(s, { id: 'vlogger', traffic: 1.1 }); return '只出現了三十秒，還是有人照著影片找過來。'; } },
      { t: '婉拒', note: '沒有影響', run: () => '他們改去拍對面的豆漿店了。' },
    ],
  },
  refund: {
    icon: '😤', title: '客人堅持要退貨', who: '晚班店員', text: () => '「有位客人拿著吃了一半的便當說不新鮮，要我們全額退費還要賠償。後面排了一長串人……」',
    options: (s, c) => [
      { t: '退錢、誠心道歉', note: '口碑 +1', cost: 800, run: (s, c) => { rep(c.st, 1); return '後面排隊的客人小聲說：「這家店服務不錯。」'; } },
      { t: '調監視器講道理', note: '一半機會沒事、店員士氣提高；一半口碑 -2.5', run: (s, c, r) => { if (r() < 0.5) { team(s, c.st).forEach(p => mood(p, 6)); return '證據清清楚楚，他摸摸鼻子走了。店員覺得老闆很挺人。'; } rep(c.st, -2.5); return '他把事情寫上網，只寫了對自己有利的那一半。'; } },
    ],
  },
  inspect: {
    icon: '🧤', title: '衛生局要來抽查', who: '里長', text: () => '「我先跟你講喔，這幾天衛生局會來看你們熱食跟冰箱。」',
    options: (s, c) => { const t = team(s, c.st), care = t.length ? t.reduce((a, p) => a + p.care, 0) / t.length : 1, ok = clamp(0.25 + care * 0.15, 0.3, 0.95); return [
      { t: '請人來大掃除', note: '一定過關，口碑 +2', cost: 4500, run: (s, c) => { rep(c.st, 2); return '拿到「優」的貼紙，貼在門口亮晶晶的。'; } },
      { t: '平常就很乾淨，不用怕', note: `看店員細心度：過關機率約 ${Math.round(ok * 100)}%，沒過罰 $12,000`, run: (s, c, r) => { if (r() < ok) { rep(c.st, 2.5); return '稽查員翻了半天找不到毛病，還順便買了兩顆茶葉蛋。'; } pay(s, 12000); rep(c.st, -3); return '冰箱溫度紀錄沒寫，被開了一張單。'; } },
    ]; },
  },
  bulk: {
    icon: '📦', title: '廠商清倉價', who: '業務小林', make: (s, r) => { const L = PRODUCTS.filter(p => !p.season && !p.perish && !p.dayEnd && p.cat !== 'coffee'); return { pid: L[Math.floor(r() * L.length)].id }; },
    text: (s, c) => `「老闆，${PROD[c.pid].name}這批算你六折，今天就要出掉，要不要？」`,
    options: (s, c) => { const P = PROD[c.pid]; const room = s.whCap - Object.values(s.warehouse).reduce((a, b) => a + b, 0); const buy = (n) => ({ t: `買 ${n} 個`, note: `省 $${fmt(n * P.cost * 0.4)}，進倉庫`, cost: Math.round(n * P.cost * 0.6), can: () => room < n ? '倉庫放不下' : null, run: (s) => { stock(s, c.pid, n); return `${n} 個${P.name}搬進倉庫，業務笑得很開心，你也是。`; } });
      return [buy(200), buy(500), { t: '不用了', note: '沒有影響', run: () => '業務說那他去問大鯨超商。' }]; },
  },
  raise: {
    icon: '💬', title: '店員想跟你聊聊', when: (s, c) => !!c.p, who: (s, c) => c.p.name, make: (s, r, st) => { const t = team(s, st).sort((a, b) => a.mood - b.mood); return { p: t[0] || null }; },
    text: (s, c) => c.p.mood < 45 ? '「老闆，最近真的有點累……我在想還要不要做下去。」' : '「老闆，我家裡下個月開銷比較大，不知道能不能……」',
    options: (s, c) => [
      { t: '包一個紅包', note: `${c.p.name}心情 +20`, cost: 3000, run: () => { mood(c.p, 20); return `${c.p.name}愣了一下，說了三次謝謝。隔天提早半小時到。`; } },
      { t: '時薪加 10 元', note: '心情 +14，之後每週都要多付', run: () => { c.p.wage += 10; mood(c.p, 14); return `${c.p.name}：「我會好好做的！」`; } },
      { t: '請他再撐一下', note: '心情 -8', run: () => { mood(c.p, -8); return `${c.p.name}點點頭，沒有再說什麼。`; } },
    ],
  },
  temple: {
    icon: '🏮', title: '廟口要辦熱鬧', who: '廟公', text: () => '「下禮拜繞境會經過你們門口，要不要贊助飲料？店名會寫在紅布條上。」',
    options: () => [
      { t: '大方贊助', note: '下週來客多兩成，口碑 +1', cost: 9000, run: (s, c) => { effect(s, { id: 'temple', traffic: 1.2, boost: { water: 1.4, tea: 1.3, beer: 1.3 } }); rep(c.st, 1); return '紅布條上你的店名排第一個，鑼鼓聲從早響到晚。'; } },
      { t: '擺一箱水就好', note: '下週來客多 6%', cost: 1500, run: (s) => { effect(s, { id: 'temple', traffic: 1.06 }); return '抬轎的大哥們喝得一滴不剩。'; } },
      { t: '這次不參加', note: '沒有影響', run: () => '廟公說沒關係，明年再來問。' },
    ],
  },
  theft: {
    icon: '🕵️', title: '盤點對不起來', who: '大夜班店員', text: () => '「這禮拜巧克力少了一整排，監視器剛好照不到那個角落……」',
    options: () => [
      { t: '加裝監視器', note: '口碑 +1.5，大家都安心', cost: 7000, run: (s, c) => { rep(c.st, 1.5); team(s, c.st).forEach(p => mood(p, 4)); return '裝好第二天就抓到了：是一隻很會開抽屜的八哥。'; } },
      { t: '自己認賠', note: '損失 $3,500', run: (s) => { pay(s, 3500); return '你把巧克力換到櫃台旁邊，算是學費。'; } },
    ],
  },
  parcel: {
    icon: '📮', title: '包裹塞爆倉庫', who: '物流司機', text: () => '「購物節到了，你們這站的包裹是平常的三倍，放得下嗎？」',
    options: () => [
      { t: '請臨時工整理', note: '下週住戶和上班族變多', cost: 4000, run: (s, c) => { effect(s, { id: 'parcel', type: { resident: 1.25, office: 1.2 } }); return '領包裹的人順手帶走了飲料和零食。'; } },
      { t: '店員自己來', note: '下週人也會變多一點，但店員會累', run: (s, c) => { effect(s, { id: 'parcel', type: { resident: 1.15, office: 1.1 } }); team(s, c.st).forEach(p => mood(p, -6)); return '撐過去了，只是大家都在揉肩膀。'; } },
    ],
  },
  school: {
    icon: '🎒', title: '小學生校外教學', who: '三年級導師', text: () => '「想帶孩子來看便利商店怎麼運作，大概三十個人，可以嗎？」',
    options: () => [
      { t: '歡迎，每人送一份點心', note: '口碑 +3', cost: 2500, run: (s, c) => { rep(c.st, 3); return '隔天收到三十張卡片，其中一張畫你頭上有光。'; } },
      { t: '參觀可以，不要太久', note: '口碑 +1，店員會有點累', run: (s, c) => { rep(c.st, 1); team(s, c.st).forEach(p => mood(p, -3)); return '有人問：「為什麼晚上不關門？」店員想了很久。'; } },
      { t: '最近太忙了', note: '沒有影響', run: () => '老師說沒關係，改去參觀消防隊。' },
    ],
  },
};
const rngOf = (s, salt) => mkRand(hashStr(`${s.brand}|event|${s.day}|${salt}`));
// 這週有沒有事？有的話回傳 { id, icon, title, who, text, options: [{ t, note, cost, why }] }（why＝不能選的原因）
export function pendingEvent(s) {
  if (s.challenge || s.gameOver || !s.stores.length || !s.tutorial.done || s.day < EVENT_RULES.from || s.eventAt === s.day) return null;
  const r = rngOf(s, 'pick'); if (r() > EVENT_RULES.chance) return null;
  const open = s.stores.filter(st => st.last); if (!open.length) return null; const st = open[Math.floor(r() * open.length)];
  const pool = Object.keys(EVENTS).filter(id => s.eventLast[id] == null || s.day - s.eventLast[id] >= EVENT_RULES.again);
  while (pool.length) {
    const id = pool.splice(Math.floor(r() * pool.length), 1)[0], E = EVENTS[id]; const c = { st, ...(E.make ? E.make(s, r, st) : {}) }; if (E.when && !E.when(s, c)) continue;
    const options = E.options(s, c).map(o => ({ ...o, why: o.can?.() || (o.cost && s.cash < o.cost ? '資金不足' : null) }));
    return { id, icon: E.icon, title: E.title, who: typeof E.who === 'function' ? E.who(s, c) : E.who, text: E.text(s, c), st, c, options };
  }
  return null;
}
// 選第 i 個。回傳 { text } 或 { error }
export function resolveEvent(s, ev, i) {
  const o = ev.options[i]; if (!o) return { error: '沒有這個選項' }; if (s.eventAt === s.day) return { error: '這件事處理過了' }; if (o.why) return { error: o.why };
  if (o.cost) pay(s, o.cost);
  const text = o.run(s, ev.c, rngOf(s, 'result')); s.eventAt = s.day; s.eventLast[ev.id] = s.day; return { text };
}
// 事件帶來的效果（跟宣傳活動相乘）：traffic、mix(客群)、boost
export function eventEffect(s) {
  const out = { traffic: 1, type: {}, boost: {} };
  (s.fx || []).forEach(f => { out.traffic *= f.traffic || 1; for (const k in f.type || {}) out.type[k] = (out.type[k] || 1) * f.type[k]; for (const k in f.boost || {}) out.boost[k] = (out.boost[k] || 1) * f.boost[k]; }); return out;
}
export const eventNote = (s) => (s.fx || []).map(f => `${EVENTS[f.id].icon} ${EVENTS[f.id].title}${f.traffic ? `：這週來客 ${f.traffic > 1 ? '+' : ''}${Math.round((f.traffic - 1) * 100)}%` : f.type ? `：這週${Object.keys(f.type).map(k => CUSTOMER_TYPES[k].name).join('、')}變多` : ''}`);
export const endEvents = (s) => { s.fx = []; };
export const fxOk = (f) => typeof f?.id === 'string' && Object.hasOwn(EVENTS, f.id) && (f.traffic === undefined || (Number.isFinite(f.traffic) && f.traffic > 0 && f.traffic <= 2))
  && Object.entries(f.type || {}).every(([k, v]) => Object.hasOwn(CUSTOMER_TYPES, k) && v > 0 && v <= 2) && Object.entries(f.boost || {}).every(([k, v]) => Object.hasOwn(PROD, k) && v > 0 && v <= 3);
