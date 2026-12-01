// Tiny sound effects made in the browser with Web Audio. No sound files to download.
// Muted state is remembered per browser. Every call is safe if audio is blocked.

type Sfx = 'tap' | 'collect' | 'upgrade' | 'zap' | 'boom' | 'win' | 'lose' | 'rank' | 'boot';

const KEY = 'nodehold.muted';
let ctx: AudioContext | null = null;
let muted = (() => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
})();

export function isMuted(): boolean {
  return muted;
}

export function setMuted(v: boolean): void {
  muted = v;
  try {
    localStorage.setItem(KEY, v ? '1' : '0');
  } catch {
    /* fine */
  }
}

function audio(): AudioContext | null {
  if (muted) return null;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(a: AudioContext, freq: number, start: number, dur: number, type: OscillatorType, vol: number, slideTo?: number) {
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, a.currentTime + start);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, a.currentTime + start + dur);
  g.gain.setValueAtTime(0.0001, a.currentTime + start);
  g.gain.exponentialRampToValueAtTime(vol, a.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + start + dur);
  o.connect(g).connect(a.destination);
  o.start(a.currentTime + start);
  o.stop(a.currentTime + start + dur + 0.02);
}

function noise(a: AudioContext, start: number, dur: number, vol: number) {
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource();
  const g = a.createGain();
  g.gain.value = vol;
  src.buffer = buf;
  src.connect(g).connect(a.destination);
  src.start(a.currentTime + start);
}

export function play(s: Sfx): void {
  const a = audio();
  if (!a) return;
  try {
    switch (s) {
      case 'tap':
        tone(a, 660, 0, 0.06, 'square', 0.05);
        break;
      case 'collect':
        tone(a, 880, 0, 0.08, 'triangle', 0.12);
        tone(a, 1320, 0.06, 0.1, 'triangle', 0.1);
        break;
      case 'upgrade':
        [523, 659, 784, 1047].forEach((f, i) => tone(a, f, i * 0.07, 0.14, 'triangle', 0.12));
        break;
      case 'zap':
        tone(a, 1400, 0, 0.12, 'sawtooth', 0.06, 200);
        break;
      case 'boom':
        noise(a, 0, 0.35, 0.25);
        tone(a, 120, 0, 0.3, 'sine', 0.25, 40);
        break;
      case 'win':
        [392, 523, 659, 784, 1047].forEach((f, i) => tone(a, f, i * 0.09, 0.2, 'square', 0.07));
        break;
      case 'lose':
        tone(a, 330, 0, 0.25, 'sawtooth', 0.06, 110);
        break;
      case 'rank':
        [523, 784, 1047, 1568].forEach((f, i) => tone(a, f, i * 0.1, 0.3, 'triangle', 0.13));
        noise(a, 0.35, 0.3, 0.06);
        break;
      case 'boot':
        tone(a, 55, 0, 1.4, 'sawtooth', 0.12, 440);
        tone(a, 110, 0.2, 1.2, 'sine', 0.15, 880);
        noise(a, 1.2, 0.5, 0.12);
        break;
    }
  } catch {
    /* audio is a bonus, never an error */
  }
}

/** A short vibration on phones that support it. */
export function buzz(ms = 20): void {
  try {
    if (!muted) navigator.vibrate?.(ms);
  } catch {
    /* fine */
  }
}
