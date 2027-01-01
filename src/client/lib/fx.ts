import { store } from './store';

/** Every sound is synthesised, so there is nothing to download. */
export type Sound = 'tap' | 'lock' | 'pop' | 'whoosh' | 'land' | 'boom' | 'flip' | 'crash' | 'drum' | 'ta' | 'tick' | 'win';

let audio: AudioContext | null = null;
let muted = store.get('muted') === '1';

export const isMuted = (): boolean => muted;
export function setMuted(next: boolean): void {
  muted = next;
  store.set('muted', next ? '1' : '0');
}

/** Phones only allow sound after a touch, so this runs on the first one. */
export function unlockAudio(): void {
  const start = () => {
    try {
      audio ??= new AudioContext();
      void audio.resume();
    } catch { /* no audio here */ }
  };
  addEventListener('pointerdown', start);
  addEventListener('keydown', start);
}

interface Tone { from: number; to?: number; length: number; type?: OscillatorType; volume?: number; delay?: number }

function tone(ctx: AudioContext, t: Tone) {
  const at = ctx.currentTime + (t.delay ?? 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = t.type ?? 'triangle';
  osc.frequency.setValueAtTime(t.from, at);
  if (t.to) osc.frequency.exponentialRampToValueAtTime(t.to, at + t.length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(t.volume ?? 0.2, at + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + t.length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + t.length + 0.02);
}

function noise(ctx: AudioContext, length: number, cutoff: number, volume: number, delay = 0) {
  const at = ctx.currentTime + delay;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const src = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  src.buffer = buffer;
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  gain.gain.value = volume;
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(at);
}

const PLAY: Record<Sound, (c: AudioContext, step: number) => void> = {
  tap: (c) => tone(c, { from: 420, to: 560, length: 0.06, volume: 0.1 }),
  lock: (c) => { tone(c, { from: 380, length: 0.07 }); tone(c, { from: 620, length: 0.12, delay: 0.07 }); },
  // Each card pops a little higher than the last, so the pile builds.
  pop: (c, step) => tone(c, { from: 300 * 1.09 ** step, to: 460 * 1.09 ** step, length: 0.09, type: 'sine', volume: 0.25 }),
  whoosh: (c) => noise(c, 0.35, 900, 0.25),
  land: (c, step) => { tone(c, { from: 220 * 1.12 ** step, to: 150, length: 0.16, type: 'sine', volume: 0.35 }); noise(c, 0.08, 1200, 0.15); },
  boom: (c) => {
    tone(c, { from: 160, to: 42, length: 0.55, type: 'sine', volume: 0.6 });
    noise(c, 0.3, 700, 0.35);
    [392, 494, 587, 784].forEach((f, i) => tone(c, { from: f, length: 0.35, delay: 0.1 + i * 0.05, volume: 0.13 }));
  },
  flip: (c, step) => { noise(c, 0.07, 3000, 0.18); tone(c, { from: 330 * 1.06 ** step, length: 0.12, delay: 0.05, volume: 0.15 }); },
  crash: (c) => {
    noise(c, 0.5, 5000, 0.5);
    tone(c, { from: 240, to: 50, length: 0.4, type: 'sawtooth', volume: 0.22 });
  },
  drum: (c) => { for (let i = 0; i < 9; i++) noise(c, 0.05, 420, 0.25 + i * 0.03, i * 0.06); },
  ta: (c) => [523, 659, 784].forEach((f) => tone(c, { from: f, length: 0.4, volume: 0.12 })),
  tick: (c) => tone(c, { from: 880, length: 0.04, type: 'square', volume: 0.05 }),
  win: (c) => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(c, { from: f, length: 0.25, delay: i * 0.11, volume: 0.16 })),
};

const BUZZ: Partial<Record<Sound, number | number[]>> = { lock: 15, land: 15, boom: [30, 30, 60], crash: [40, 30, 40], ta: 25, win: [20, 40, 20, 40, 60] };

export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function play(sound: Sound, step = 0): void {
  if (muted) return;
  const buzz = BUZZ[sound];
  if (buzz !== undefined && !reducedMotion() && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(buzz);
  if (audio?.state === 'running') PLAY[sound](audio, step);
}
