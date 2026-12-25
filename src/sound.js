// 音效：全部用 Web Audio 現場合成，沒有音檔。瀏覽器規定要等玩家碰過畫面才能出聲，第一次點擊時才建立
const KEY = 'xiangkou-3d-sound';
let ctx = null, out = null, on = true; const last = {};
try { on = localStorage.getItem(KEY) !== 'off'; } catch (e) { /* 記不住就用預設 */ }

function wake() {
  if (!on || document.hidden) return;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try {
    if (!ctx) { ctx = new AC(); out = ctx.createGain(); out.gain.value = 0.5; const c = ctx.createDynamicsCompressor(); out.connect(c); c.connect(ctx.destination); }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch (e) { ctx = null; }
}
// 一個音：頻率、開始（秒後）、長度、音量、波形；to＝滑到哪個頻率
function tone(f, at, len, vol, type = 'sine', to = 0) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.02);
}
const bell = (f, at, len, vol) => { tone(f, at, len, vol); tone(f * 2.01, at, len * 0.5, vol * 0.25); };
// 每種聲音：gap＝至少隔幾毫秒才會再響（10 倍速時才不會吵成一片）
const SOUNDS = {
  tap: { gap: 60, play: () => tone(620, 0, 0.05, 0.08, 'triangle', 480) },
  door: { gap: 1600, play: () => { bell(784, 0, 0.5, 0.13); bell(587, 0.17, 0.7, 0.13); } },
  pay: { gap: 350, play: () => { tone(1480, 0, 0.07, 0.05, 'square'); bell(1976, 0.07, 0.22, 0.06); } },
  angry: { gap: 2500, play: () => tone(230, 0, 0.3, 0.1, 'triangle', 120) },
  buy: { gap: 150, play: () => { bell(988, 0, 0.12, 0.12); bell(1319, 0.08, 0.35, 0.12); } },
  open: { gap: 500, play: () => [523, 659, 784].forEach((f, i) => bell(f, i * 0.1, 0.45, 0.13)) },
  good: { gap: 500, play: () => [523, 659, 784, 1047].forEach((f, i) => bell(f, i * 0.11, 0.6, 0.14)) },
  bad: { gap: 500, play: () => [440, 392, 330].forEach((f, i) => tone(f, i * 0.16, 0.35, 0.12, 'triangle')) },
};
export function play(name) {
  if (!on || !ctx || ctx.state !== 'running' || document.hidden) return;
  const S = SOUNDS[name], now = performance.now(); if (now - (last[name] ?? -1e9) < S.gap) return;
  last[name] = now; S.play();
}
export const soundOn = () => on;
export function setSound(v) { on = v; try { localStorage.setItem(KEY, v ? 'on' : 'off'); } catch (e) { /* 忽略 */ } if (v) wake(); else ctx?.suspend(); }

// iPhone 要在手指放開的事件裡才算「玩家碰過」；切到別的 App 時停掉，回來點一下就會恢復
['pointerup', 'touchend', 'keydown'].forEach(k => window.addEventListener(k, wake, { passive: true, capture: true }));
document.addEventListener('visibilitychange', () => { if (document.hidden) ctx?.suspend(); else wake(); });
document.addEventListener('click', (e) => { if (e.target.closest('button')) play('tap'); });
