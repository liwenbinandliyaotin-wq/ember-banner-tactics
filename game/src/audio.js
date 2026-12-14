// Ember Banner — tiny WebAudio bleeps. No audio assets; every sound is a
// short oscillator envelope. Created lazily on first user gesture.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function tone(freq, dur, type = 'sine', gain = 0.08, slideTo = null, delay = 0) {
  if (muted) return;
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  } catch { /* audio is decoration; never break the game for it */ }
}

export const sfx = {
  select: () => tone(660, 0.07, 'triangle', 0.05),
  move: () => tone(330, 0.12, 'sine', 0.05, 440),
  hit: () => { tone(180, 0.16, 'square', 0.07, 70); tone(90, 0.2, 'sine', 0.1, 50); },
  miss: () => tone(900, 0.14, 'sine', 0.04, 1400),
  counter: () => tone(240, 0.14, 'square', 0.06, 110),
  death: () => tone(320, 0.45, 'sawtooth', 0.06, 55),
  heal: () => { tone(523, 0.16, 'sine', 0.06); tone(784, 0.22, 'sine', 0.06, null, 0.1); },
  blast: () => { tone(120, 0.4, 'sawtooth', 0.1, 40); tone(60, 0.5, 'sine', 0.12, 30); },
  stun: () => tone(1100, 0.2, 'triangle', 0.06, 700),
  turn: () => { tone(440, 0.12, 'triangle', 0.06); tone(587, 0.16, 'triangle', 0.06, null, 0.1); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.08, null, i * 0.13)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.34, 'triangle', 0.08, null, i * 0.16)),
  error: () => tone(160, 0.12, 'square', 0.05),
};
