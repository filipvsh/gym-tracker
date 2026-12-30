// Pausen-Timer mit festem Endzeitpunkt: stimmt auch, wenn das Handy zwischendurch gesperrt war.
let ctx = null, lock = null;
export function unlockAudio() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'transient';
    ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== 'running') ctx.resume();
  } catch {}
}
export function beep() {
  try { if (!ctx) return; if (ctx.state !== 'running') ctx.resume();
    [0, 0.22, 0.44].forEach((t, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), s = ctx.currentTime + t; o.frequency.value = i === 2 ? 1175 : 880; g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.5, s + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.18); o.connect(g).connect(ctx.destination); o.start(s); o.stop(s + 0.2); });
  } catch {}
  try { navigator.vibrate && navigator.vibrate([120, 80, 120]); } catch {}
}
// Bildschirm anlassen, solange eine Session läuft.
export async function keepAwake(on) {
  try {
    if (on && !lock && document.visibilityState === 'visible' && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); }
    if (!on && lock) { const l = lock; lock = null; await l.release(); }
  } catch { lock = null; }
}
