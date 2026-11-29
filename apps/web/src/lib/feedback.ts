import { useSyncExternalStore } from 'react';

export type Sound = 'yes' | 'no' | 'turn' | 'win' | 'lose' | 'tick' | 'pop' | 'ready';

const MUTE_KEY = '7nos:muted';
let muted = false;
try {
  muted = localStorage.getItem(MUTE_KEY) === '1';
} catch {
  /* ignore */
}
const listeners = new Set<() => void>();
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** Browsers only allow audio after a user gesture. */
export function unlockAudio() {
  audio();
}

interface Note {
  f: number;
  at: number;
  dur: number;
  type?: OscillatorType;
  vol?: number;
}

const SOUNDS: Record<Sound, Note[]> = {
  yes: [{ f: 523, at: 0, dur: 0.12 }, { f: 784, at: 0.1, dur: 0.22 }],
  no: [{ f: 220, at: 0, dur: 0.16, type: 'sawtooth', vol: 0.12 }, { f: 147, at: 0.14, dur: 0.3, type: 'sawtooth', vol: 0.12 }],
  turn: [{ f: 660, at: 0, dur: 0.1, type: 'triangle' }, { f: 880, at: 0.12, dur: 0.18, type: 'triangle' }],
  win: [523, 659, 784, 1047].map((f, i) => ({ f, at: i * 0.11, dur: 0.22, type: 'triangle' as const })),
  lose: [392, 330, 262, 196].map((f, i) => ({ f, at: i * 0.14, dur: 0.26, type: 'sine' as const })),
  tick: [{ f: 1000, at: 0, dur: 0.04, type: 'square', vol: 0.05 }],
  pop: [{ f: 440, at: 0, dur: 0.05, vol: 0.08 }],
  ready: [{ f: 600, at: 0, dur: 0.07, type: 'triangle' }],
};

const VIBRATION: Partial<Record<Sound, number | number[]>> = {
  no: [80, 40, 120],
  yes: 40,
  turn: [40, 30, 40],
  win: [60, 40, 60, 40, 160],
  lose: [200],
};

export function play(sound: Sound) {
  if (muted) return;
  const v = VIBRATION[sound];
  if (v !== undefined && 'vibrate' in navigator) {
    try {
      navigator.vibrate(v);
    } catch {
      /* ignore */
    }
  }
  const c = audio();
  if (!c) return;
  const t0 = c.currentTime;
  for (const n of SOUNDS[sound]) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = n.type ?? 'sine';
    osc.frequency.value = n.f;
    const vol = n.vol ?? 0.18;
    gain.gain.setValueAtTime(0.0001, t0 + n.at);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + n.at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.dur);
    osc.connect(gain).connect(c.destination);
    osc.start(t0 + n.at);
    osc.stop(t0 + n.at + n.dur + 0.02);
  }
}

export function setMuted(value: boolean) {
  muted = value;
  try {
    localStorage.setItem(MUTE_KEY, value ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (!value) play('pop');
  listeners.forEach((l) => l());
}

export function useMuted(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => muted,
    () => false,
  );
}
