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
  if (v) stopMusic();
  else startMusic();
  try {
    localStorage.setItem(KEY, v ? '1' : '0');
  } catch {
    /* fine */
  }
}

let bus: AudioNode | null = null;

/** Everything plays through one bus: a soft compressor plus a short echo, so sounds feel like one world. */
function out(a: AudioContext): AudioNode {
  if (bus) return bus;
  const input = a.createGain();
  const comp = a.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.ratio.value = 3;
  const delay = a.createDelay(1);
  delay.delayTime.value = 0.16;
  const fb = a.createGain();
  fb.gain.value = 0.22;
  const wet = a.createGain();
  wet.gain.value = 0.18;
  const tone = a.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 3200;
  input.connect(comp);
  input.connect(delay);
  delay.connect(tone).connect(fb).connect(delay);
  tone.connect(wet).connect(comp);
  comp.connect(a.destination);
  bus = input;
  return bus;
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
  o.connect(g).connect(out(a));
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
  src.connect(g).connect(out(a));
  src.start(a.currentTime + start);
}

export function play(s: Sfx): void {
  const a = audio();
  if (!a) return;
  try {
    switch (s) {
      case 'tap':
        tone(a, 740, 0, 0.05, 'triangle', 0.06);
        tone(a, 1480, 0, 0.03, 'sine', 0.025);
        break;
      case 'collect':
        tone(a, 880, 0, 0.08, 'triangle', 0.12);
        tone(a, 1320, 0.06, 0.1, 'triangle', 0.1);
        break;
      case 'upgrade':
        [523, 659, 784, 1047].forEach((f, i) => tone(a, f, i * 0.07, 0.14, 'triangle', 0.12));
        break;
      case 'zap':
        tone(a, 1400, 0, 0.12, 'sawtooth', 0.05, 200);
        tone(a, 2100, 0.01, 0.08, 'square', 0.02, 600);
        break;
      case 'boom':
        noise(a, 0, 0.35, 0.25);
        tone(a, 120, 0, 0.3, 'sine', 0.25, 40);
        break;
      case 'win':
        [392, 523, 659, 784, 1047].forEach((f, i) => tone(a, f, i * 0.09, 0.22, 'square', 0.06));
        [196, 262].forEach((f, i) => tone(a, f, 0.36 + i * 0.02, 0.6, 'triangle', 0.08));
        noise(a, 0.4, 0.4, 0.04);
        break;
      case 'lose':
        tone(a, 330, 0, 0.25, 'sawtooth', 0.05, 110);
        tone(a, 220, 0.18, 0.45, 'triangle', 0.07, 82);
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

// ---------- Music: a quiet, original ambient loop made on the fly (no files) ----------

const MUSIC_KEY = 'nodehold.music';
let musicOn = (() => {
  try {
    return localStorage.getItem(MUSIC_KEY) !== '0';
  } catch {
    return true;
  }
})();
let musicTimer: number | null = null;
let musicStep = 0;
let musicGain: GainNode | null = null;

export function isMusicOn(): boolean {
  return musicOn;
}

/** Minor-pentatonic arpeggio over a slow 4-chord loop. */
const CHORDS = [
  [220, 261.63, 329.63],
  [174.61, 220, 261.63],
  [196, 246.94, 293.66],
  [164.81, 207.65, 246.94],
];
const ARP = [0, 2, 1, 2, 0, 1, 2, 1];

function musicTick() {
  const a = audio();
  if (!a || !musicGain) return;
  const chord = CHORDS[Math.floor(musicStep / 16) % CHORDS.length] as number[];
  const t = a.currentTime + 0.05;
  const note = (freq: number, start: number, dur: number, type: OscillatorType, vol: number) => {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t + start);
    g.gain.exponentialRampToValueAtTime(vol, t + start + Math.min(0.4, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
    o.connect(g).connect(musicGain as GainNode);
    o.start(t + start);
    o.stop(t + start + dur + 0.05);
  };
  if (musicStep % 16 === 0) chord.forEach((f) => note(f / 2, 0, 5.6, 'sine', 0.05));
  if (musicStep % 2 === 0) note((chord[ARP[(musicStep / 2) % ARP.length] as number] as number) * 2, 0, 0.5, 'triangle', 0.025);
  musicStep++;
}

/** Start the loop (after any tap: browsers only allow sound after the player touches the page). */
export function startMusic(): void {
  if (!musicOn || muted || musicTimer !== null) return;
  const a = audio();
  if (!a) return;
  musicGain = a.createGain();
  musicGain.gain.value = 0.6;
  musicGain.connect(out(a));
  musicTimer = window.setInterval(musicTick, 350);
}

export function stopMusic(): void {
  if (musicTimer !== null) window.clearInterval(musicTimer);
  musicTimer = null;
  try {
    musicGain?.disconnect();
  } catch {
    /* fine */
  }
  musicGain = null;
}

export function setMusicOn(v: boolean): void {
  musicOn = v;
  try {
    localStorage.setItem(MUSIC_KEY, v ? '1' : '0');
  } catch {
    /* fine */
  }
  if (v) startMusic();
  else stopMusic();
}

/** A short vibration on phones that support it. */
export function buzz(ms = 20): void {
  try {
    if (!muted) navigator.vibrate?.(ms);
  } catch {
    /* fine */
  }
}

// Music starts with the first tap and pauses while the game is in the background.
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => startMusic(), { once: true });
  document.addEventListener('visibilitychange', () => (document.hidden ? stopMusic() : startMusic()));
}
