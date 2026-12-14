// 平衡測試 harness：固定 seed 讓機器人玩很多局，量破產率、存活月數、競爭店曲線等數據
// 用法：node tests/balance-harness.js [--games 30] [--months 12] [--diff monkey|mom|doctor] [--bot novice|sloppy|steady]
//       SIM=/別的路徑/sim.js node tests/balance-harness.js …   （拿舊版本來比較）
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { PROD, FIXTURES } from '../src/data.js';
import { CITIES, CITY_IDS, HOME_CITY } from '../src/cities.js';

const G = await import(process.env.SIM ? pathToFileURL(resolve(process.env.SIM)).href : '../src/sim.js');

// ---------- 機器人 ----------
// novice：隨便挑地、每班只排一個人、薪水不調、心情不管
// sloppy：隨便挑地、每班一個人、兩週才進一次貨、售價一律加 15%（新手常犯的錯）
// steady：挑評價最高的地、每班兩個人、薪水跟上期望、心情差就發獎金、有錢就開分店（最多 3 家）
// expand：steady＋最多 6 家、條件夠就付錢解鎖新城市（優先在新城市開店）、每家店裝 ATM 與包裹櫃、符合條件就升店長
const BOTS = {
  novice: { perShift: 1, pickLot: (s, lots) => G.pick(lots) },
  sloppy: { perShift: 1, lazy: true, markup: 1.15, pickLot: (s, lots) => G.pick(lots) },
  steady: { perShift: 2, care: true, maxStores: 3, pickLot: (s, lots) => lots.slice().sort((a, b) => G.lotReport(s, b).stars - G.lotReport(s, a).stars || a.rent - b.rent)[0] },
  expand: { perShift: 2, care: true, maxStores: 6, expand: true, services: ['atm', 'parcel'], managers: true, pickLot: (s, lots) => lots.slice().sort((a, b) => G.lotReport(s, b).stars - G.lotReport(s, a).stars || a.rent - b.rent)[0] },
};
function openOne(s, bot, city = null) {
  const free = s.lots.filter(l => (!city || l.city === city) && !s.stores.some(x => x.lotId === l.id) && !s.rival.stores.some(x => x.lotId === l.id));
  if (!free.length || G.openStore(s, bot.pickLot(s, free).id)) return false;
  G.applyTemplate(s, s.stores[s.stores.length - 1]); return true;
}
// 在店裡找一個不會擋到別的設備的位置擺服務設施
function placeService(s, st, type) {
  if (st.fixtures.some(f => f.type === type)) return;
  for (let z = 0; z < st.d; z++) for (let x = 0; x < st.w; x++) for (let r = 0; r < 4; r++) {
    if (G.canPlace(st, type, x, z, r)) continue;
    const before = G.checkLayout(st).bad.length;
    if (G.placeFixture(s, st, type, x, z, r)) return;
    if (G.checkLayout(st).bad.length === before) return;
    st.fixtures.pop(); s.cash += FIXTURES[type].cost; // 會擋路：撤掉（全額退，只是試位置）
  }
}
function manage(s, bot, log) {
  if (bot.expand && s.stores.length < bot.maxStores) {
    const cid = CITY_IDS.find(c => c !== HOME_CITY && G.unlockCheck(s, c, G.brandLevel(s)).ok);
    if (cid && s.cash > CITIES[cid].unlock.cost + 1000000) { const c0 = s.cash; if (!G.unlockCity(s, cid)) { log.unlockSpend += c0 - s.cash; log.unlocked.push([cid, Math.floor(s.day / 4) + 1]); openOne(s, bot, cid); } }
  }
  if (bot.maxStores > s.stores.length && s.cash > 1600000) openOne(s, bot);
  if (bot.services && s.cash > 400000) s.stores.forEach(st => bot.services.forEach(t => placeService(s, st, t)));
  if (bot.managers) s.stores.forEach(st => { if (!st.manager) { const p = s.staff.find(x => !G.isManager(s, x.id) && !G.promoteBlockers(s, st, x.id).length); if (p) G.promote(s, st, p.id); } });
  if (bot.care) s.staff.forEach(p => { if (p.wage < p.expect) p.wage = p.expect; if (p.mood < 30 && s.cash > 100000) G.bonus(s, p.id); });
  for (const st of s.stores) for (let sh = 0; sh < 3; sh++) {
    while (st.schedule[sh].length < bot.perShift) {
      const ok = (p) => !(sh === 2 && p.trait === 'student');
      let p = s.staff.find(x => !G.staffStore(s, x.id) && ok(x));
      if (!p) {
        const c = s.candidates.filter(ok).sort((a, b) => G.staffLevel(b) - G.staffLevel(a))[0];
        if (c && !G.hire(s, c.id)) p = c;
        else if (s.cash > 60000 && !G.jobAd(s)) continue;
      }
      if (!p || G.toggleShift(s, st, sh, p.id)) break;
    }
  }
  if (bot.markup) for (const st of s.stores) for (const id in st.prices) st.prices[id] = Math.round(PROD[id].ref * bot.markup);
  if (!bot.lazy || s.day % 2 === 0) G.autoBuy(s);
}

// ---------- 玩一局 ----------
export function playGame({ seed, diff = 'mom', bot = 'steady', months = 12 }) {
  const B = BOTS[bot];
  G.seed(seed * 7919 + 17);
  const s = G.newGame('機器人', diff);
  const log = { seed, bankruptAt: null, why: null, profits: [], rivals: [s.rival.stores.length], rivalOpens: [], quits: 0, suddenQuits: 0, unwarned: 0, graces: 0, quitKind: { 辭呈: 0, 家裡有事: 0, 挖走: 0 }, cust: 0, closed: 0, out: 0, angry: 0, pricey: 0, rev: 0, spoil: 0, state: s,
    unlockSpend: 0, unlocked: [], rent: 0, rentNew: 0, revNew: 0, levelBonus: 0, levelWeeks: 0, svc: 0 };
  openOne(s, B);
  for (let w = 0; w < months * 4 && !s.gameOver; w++) {
    manage(s, B, log);
    const mood = new Map(s.staff.map(p => [p.id, [p.mood, p.warned]])); const riv = new Set(s.rival.stores.map(r => r.lotId));
    const { report, month } = G.simulateDay(s);
    report.stores.forEach(r => { log.cust += r.cust; log.closed += r.closed; log.out += r.mood.out; log.angry += r.mood.angry; log.pricey += r.mood.pricey; });
    log.rev += report.rev; log.spoil += report.spoil;
    report.stores.forEach(r => { log.svc += r.svcUse || 0; const st = s.stores.find(x => x.id === r.id); if (st && G.lotById(s, st.lotId).city !== HOME_CITY) log.revNew += r.rev * G.WEEK; });
    s.stores.forEach(st => { log.levelBonus += G.levelTrafficBonus(s, st); log.levelWeeks++; });
    for (const [id, [m, warned]] of mood) if (!s.staff.some(p => p.id === id)) { log.quits++; if (m >= 20) log.suddenQuits++; if (!warned) log.unwarned++; }
    log.graces += (month?.events || []).filter(e => /銀行(再給|只通融)/.test(e)).length;
    report.events.forEach(e => { for (const k in log.quitKind) if (e.includes(k)) log.quitKind[k]++; });
    if (month) {
      log.rent += month.rent; log.rentNew += s.stores.reduce((a, st) => { const l = G.lotById(s, st.lotId); return a + (l.city !== HOME_CITY ? l.rent : 0); }, 0);
      log.profits.push(month.profit); log.rivals.push(s.rival.stores.length);
      const opened = s.rival.stores.filter(r => !riv.has(r.lotId)).length; if (opened) log.rivalOpens.push(log.profits.length);
      if (s.gameOver) { log.bankruptAt = log.profits.length; log.why = s.cash < 0 ? '現金' : '虧損'; log.endCash = Math.round(s.cash); log.endLoss = +(-month.profit / Math.max(1, month.rev)).toFixed(3); }
    }
  }
  // 留存獎勵（任務、季節任務、等級）：看這一局拿到多少
  Object.assign(log, { questCash: s.totals.questCash, questsDone: s.totals.questsDone, questsFailed: s.totals.questsFailed, decorPts: s.decor.points,
    coins: Object.values(s.seasonCoins).reduce((a, b) => a + b, 0), brandLv: G.brandLevel(s), maxStoreLv: Math.max(0, ...s.stores.map(G.storeLevel)), stores: s.stores.length,
    titles: G.allTitles(s).length, endCash: log.endCash ?? Math.round(s.cash) });
  return log;
}

// ---------- 彙整 ----------
const avg = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const median = (a) => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
const quart = (a) => a.length ? [0, 0.25, 0.5, 0.75, 1].map(q => a[Math.min(a.length - 1, Math.floor(q * a.length))]).join(' | ') : '—';
export function measure({ games = 30, months = 12, diff = 'mom', bot = 'steady', onGame } = {}) {
  const L = []; for (let i = 0; i < games; i++) { const g = playGame({ seed: i, diff, bot, months }); delete g.state; L.push(g); onGame?.(g); }
  const sum = (k) => L.reduce((a, g) => a + g[k], 0);
  const gaps = L.flatMap(g => g.rivalOpens.slice(1).map((m, i) => m - g.rivalOpens[i]));
  return {
    diff, bot, games, months,
    firstMonthBankrupt: L.filter(g => g.bankruptAt === 1).length / games,
    bankrupt: L.filter(g => g.bankruptAt).length / games,
    byCash: L.filter(g => g.why === '現金').length, byLoss: L.filter(g => g.why === '虧損').length,
    survival: avg(L.map(g => g.bankruptAt ? g.bankruptAt : months)),
    bankruptMonths: L.map(g => g.bankruptAt).filter(Boolean).sort((a, b) => a - b),
    month1: median(L.map(g => g.profits[0] ?? 0)), lossMonths: avg(L.flatMap(g => g.profits.map(p => p < 0 ? 1 : 0))),
    rivalCurve: Array.from({ length: months + 1 }, (_, m) => avg(L.map(g => g.rivals[m]).filter(v => v != null))),
    rivalMaxSeen: Math.max(...L.flatMap(g => g.rivals)), rivalBackToBack: gaps.length ? gaps.filter(g => g <= 1).length / gaps.length : 0,
    quits: sum('quits') / games, suddenQuits: sum('quits') ? sum('suddenQuits') / sum('quits') : 0,
    unwarned: sum('quits') ? sum('unwarned') / sum('quits') : 0, graces: sum('graces') / games,
    quitKind: Object.fromEntries(Object.keys(L[0].quitKind).map(k => [k, L.reduce((a, g) => a + g.quitKind[k], 0)])),
    endCash: L.filter(g => g.bankruptAt).map(g => g.endCash).sort((a, b) => a - b), endLoss: L.filter(g => g.bankruptAt).map(g => g.endLoss).sort((a, b) => a - b),
    closed: sum('closed') / sum('cust'), out: sum('out') / sum('cust'), angry: sum('angry') / sum('cust'), pricey: sum('pricey') / sum('cust'), spoilRate: sum('spoil') / sum('rev'),
    // 第 3 階段：留存獎勵佔營收、等級人流加成、六都解鎖成本與新城市租金
    questCashRate: sum('questCash') / sum('rev'), questCash: sum('questCash') / games, questsDone: sum('questsDone') / games, questsFailed: sum('questsFailed') / games,
    decorPts: sum('decorPts') / games, coins: sum('coins') / games, brandLv: avg(L.map(g => g.brandLv)), maxStoreLv: avg(L.map(g => g.maxStoreLv)),
    levelBonus: sum('levelWeeks') ? sum('levelBonus') / sum('levelWeeks') : 0, stores: avg(L.map(g => g.stores)), titles: avg(L.map(g => g.titles)),
    unlockGames: L.filter(g => g.unlocked.length).length, unlockSpend: sum('unlockSpend') / games, unlockMonth: avg(L.flatMap(g => g.unlocked.map(u => u[1]))),
    rentRate: sum('rent') / sum('rev'), rentNewRate: sum('revNew') ? sum('rentNew') / sum('revNew') : 0, svcPerWeek: sum('svc') / Math.max(1, L.reduce((a, g) => a + g.profits.length * 4, 0)),
    endCashMedian: median(L.map(g => g.endCash)),
  };
}
// 價格曲線：相鄰 0.01 之間斜率最大的突變
export function priceCurve() {
  const pts = [0.8, 0.85, 0.9, 1, 1.1, 1.2, 1.35, 1.5, 1.7, 1.8].map(r => [r, +G.buyProb(r).toFixed(3)]);
  let worst = 0, at = 0;
  for (let r = 0.8; r < 1.75; r += 0.005) {
    const d = Math.abs((G.buyProb(r + 0.01) - G.buyProb(r)) - (G.buyProb(r) - G.buyProb(r - 0.01))) / 0.01;
    if (d > worst) { worst = d; at = r; }
  }
  return { pts, worst, at };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
  const games = +arg('games', 30), months = +arg('months', 12);
  const pct = (x) => (x * 100).toFixed(1) + '%';
  for (const diff of arg('diff') ? [arg('diff')] : ['monkey', 'mom', 'doctor']) for (const bot of arg('bot') ? [arg('bot')] : ['novice', 'sloppy', 'steady', 'expand']) {
    const r = measure({ games, months, diff, bot });
    console.log(`\n【${diff}／${bot}】${games} 局 × ${months} 個月
  破產：首月 ${pct(r.firstMonthBankrupt)}、${months} 個月內 ${pct(r.bankrupt)}（現金見底 ${r.byCash}、連續虧損 ${r.byLoss}）　平均存活 ${r.survival.toFixed(1)} 月　破產月份 ${r.bankruptMonths.join(',') || '—'}
  首月盈虧中位數 ${Math.round(r.month1)}　虧損月比例 ${pct(r.lossMonths)}
  競爭店 ${r.rivalCurve.map(v => v.toFixed(1)).join(' → ')}（最多 ${r.rivalMaxSeen}）　連兩個月展店佔 ${pct(r.rivalBackToBack)}
  離職 ${r.quits.toFixed(1)} 人／局，離職前一週心情還 ≥20 的佔 ${pct(r.suddenQuits)}、事前沒預警的佔 ${pct(r.unwarned)}　${Object.entries(r.quitKind).map(e => e.join(' ')).join('、')}
  動用破產緩衝 ${r.graces.toFixed(2)} 次／局　破產當月：現金 四分位 ${quart(r.endCash)}　虧損／營收 四分位 ${quart(r.endLoss)}
  流失：沒人顧店 ${pct(r.closed)}、缺貨 ${pct(r.out)}、排隊 ${pct(r.angry)}、嫌貴 ${pct(r.pricey)}　報廢佔營收 ${pct(r.spoilRate)}
  留存獎勵：任務現金 ${Math.round(r.questCash)}／局（佔營收 ${pct(r.questCashRate)}）、完成 ${r.questsDone.toFixed(1)}・失敗 ${r.questsFailed.toFixed(1)} 個、裝飾點 ${r.decorPts.toFixed(0)}、季節代幣 ${r.coins.toFixed(1)}、稱號 ${r.titles.toFixed(1)} 個
  等級：品牌 Lv ${r.brandLv.toFixed(2)}、最高店面 Lv ${r.maxStoreLv.toFixed(2)}、平均等級人流加成 +${(r.levelBonus * 100).toFixed(2)}%　期末店數 ${r.stores.toFixed(2)}、期末現金中位數 ${Math.round(r.endCashMedian)}
  六都：${r.unlockGames}/${games} 局解鎖新城市（平均第 ${r.unlockMonth ? r.unlockMonth.toFixed(1) : '—'} 個月，解鎖費 ${Math.round(r.unlockSpend)}／局）　房租佔營收 ${pct(r.rentRate)}、新城市店房租佔其營收 ${pct(r.rentNewRate)}　服務設施帶客 ${r.svcPerWeek.toFixed(1)} 人／週（一天）`);
  }
  const c = priceCurve(); console.log('\n價格曲線', c.pts.map(p => p.join('→')).join('  '), `最大斜率突變 ${c.worst.toFixed(2)}（在 ${c.at.toFixed(2)}）`);
}
