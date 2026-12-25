// 音效與背景音樂：全部用 Web Audio 現場合成，沒有音檔。瀏覽器規定要等玩家碰過畫面才能出聲，第一次點擊時才建立
const KEY = 'xiangkou-3d-volume', OLD = 'xiangkou-3d-sound'; // OLD：以前只有開關
let ctx = null, out = null, song = null; const last = {}; const vol = { music: 0.5, sfx: 0.8 };
try { const v = JSON.parse(localStorage.getItem(KEY)); if (v) for (const k in vol) { if (v[k] >= 0 && v[k] <= 1) vol[k] = v[k]; } else if (localStorage.getItem(OLD) === 'off') vol.music = vol.sfx = 0; } catch (e) { /* 記不住就用預設 */ }
const on = () => vol.music > 0 || vol.sfx > 0;

function wake() {
  if (!on() || document.hidden) return;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try {
    if (!ctx) {
      ctx = new AC(); const c = ctx.createDynamicsCompressor(); c.connect(ctx.destination); out = ctx.createGain(); out.connect(c);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; song = ctx.createGain(); song.connect(lp); lp.connect(c); applyVol(); setInterval(band, 200);
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch (e) { ctx = null; }
}
function applyVol() { if (!ctx) return; out.gain.setTargetAtTime(vol.sfx * 0.62, ctx.currentTime, 0.03); song.gain.setTargetAtTime(vol.music * 0.5, ctx.currentTime, 0.08); }
// 一個音：頻率、開始（秒後）、長度、音量、波形；to＝滑到哪個頻率
function tone(f, at, len, vol, type = 'sine', to = 0, bus = out, soft = 0.008, abs = false) {
  const t = abs ? at : ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + soft); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g); g.connect(bus); o.start(t); o.stop(t + len + 0.02);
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
  if (!vol.sfx || !ctx || ctx.state !== 'running' || document.hidden) return;
  const S = SOUNDS[name], now = performance.now(); if (now - (last[name] ?? -1e9) < S.gap) return;
  last[name] = now; S.play();
}

// ---------- 背景音樂：一小段原創的和弦進行，旋律每次現編，所以不會一直重複同一句 ----------
// 白天輕快、晚上放慢而且沒有節奏組；開店營業時多一點拍子
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
const SONG = {
  day:   { bpm: 92, chords: [[53, 57, 60, 64], [50, 57, 60, 65], [55, 58, 62, 65], [48, 58, 64, 67], [57, 60, 64, 67], [50, 57, 60, 65], [55, 58, 62, 69], [48, 58, 62, 64]], beat: true },
  night: { bpm: 66, chords: [[50, 57, 60, 65], [55, 58, 62, 65], [48, 55, 59, 64], [57, 60, 64, 67], [53, 57, 60, 64], [52, 58, 60, 67], [50, 57, 62, 65], [57, 61, 64, 67]], beat: false },
};
const SCALE = [65, 67, 69, 72, 74, 77, 79]; // F 大調五聲音階
let mood = 'day', step = 0, next = 0, at7 = 3; // step＝八分音符
export function setMood(m) { if (SONG[m] && m !== mood) { mood = m; step = Math.ceil(step / 8) * 8; } }
function band() { // 每 0.2 秒看一次，把接下來半秒的音排好
  if (!vol.music || ctx.state !== 'running' || document.hidden) { next = 0; return; } if (!next || next < ctx.currentTime) next = ctx.currentTime + 0.1;
  while (next < ctx.currentTime + 0.55) {
    const S = SONG[mood], e = 30 / S.bpm, i = step % 8, C = S.chords[Math.floor(step / 8) % S.chords.length], t = next + (i % 2 ? e * 0.14 : 0); // 一點點搖擺
    if (i === 0) { C.forEach((n, k) => tone(hz(n), t + k * 0.012, e * 7.5, k ? 0.05 : 0.085, 'triangle', 0, song, 0.03, true)); tone(hz(C[0] - 12), t, e * 3, 0.16, 'sine', 0, song, 0.01, true); }
    if (i === 4) tone(hz(C[0] - 12 + (step % 16 > 8 ? 7 : 0)), t, e * 2.5, 0.12, 'sine', 0, song, 0.01, true);
    if ((i === 3 || i === 6) && S.beat) C.slice(1).forEach(n => tone(hz(n), t, e * 0.8, 0.03, 'triangle', 0, song, 0.01, true));
    if (S.beat && i % 2) tone(6200, t, 0.03, 0.012, 'square', 0, song, 0.002, true);
    if (Math.floor(step / 32) % 3 !== 2 && Math.random() < (i % 2 ? 0.3 : 0.5)) { at7 = Math.max(0, Math.min(6, at7 + Math.floor(Math.random() * 5) - 2)); const f = hz(SCALE[at7]); tone(f, t, e * 2.6, 0.06, 'sine', 0, song, 0.012, true); tone(f * 2, t, e, 0.014, 'sine', 0, song, 0.012, true); }
    step++; next += e;
  }
}
export const volume = (k) => vol[k];
export function setVolume(k, v) { vol[k] = Math.max(0, Math.min(1, v)); try { localStorage.setItem(KEY, JSON.stringify(vol)); } catch (e) { /* 忽略 */ } if (on()) { wake(); applyVol(); } else ctx?.suspend(); }

// iPhone 要在手指放開的事件裡才算「玩家碰過」；切到別的 App 時停掉，回來點一下就會恢復
['pointerup', 'touchend', 'keydown'].forEach(k => window.addEventListener(k, wake, { passive: true, capture: true }));
document.addEventListener('visibilitychange', () => { if (document.hidden) ctx?.suspend(); else wake(); });
document.addEventListener('click', (e) => { if (e.target.closest('button')) play('tap'); });
