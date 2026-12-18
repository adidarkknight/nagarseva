const SOUND_KEY = 'nagarseva_sound_enabled';

let audioCtx: AudioContext | null = null;
let unlocked = false;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}

function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function unlockAudio(): void {
  if (unlocked) return;
  const ctx = getCtx();
  if (ctx) {
    unlocked = true;
  }
}

function buzz(ms: number | number[]): void {
  if (prefersReducedMotion()) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore
  }
}

function tone(freq: number, durationSec: number, type: OscillatorType = 'sine', gainVal = 0.06, delaySec = 0): void {
  if (!isSoundEnabled()) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(gainVal, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playTap(): void {
  tone(520, 0.045, 'triangle', 0.04);
  buzz(10);
}

export function playPop(): void {
  tone(380, 0.06, 'sine', 0.06, 0);
  tone(640, 0.08, 'sine', 0.06, 0.05);
  buzz(20);
}

export function playChime(): void {
  tone(523.25, 0.12, 'sine', 0.06, 0);
  tone(659.25, 0.12, 'sine', 0.06, 0.09);
  tone(783.99, 0.18, 'sine', 0.07, 0.18);
  buzz([20, 30, 20]);
}

export function playLevelUp(): void {
  tone(440, 0.09, 'triangle', 0.06, 0);
  tone(554.37, 0.09, 'triangle', 0.06, 0.08);
  tone(659.25, 0.1, 'triangle', 0.06, 0.16);
  tone(880, 0.22, 'triangle', 0.07, 0.24);
  buzz([25, 40, 35]);
}

export function playSosWarning(): void {
  tone(660, 0.14, 'sawtooth', 0.05, 0);
  tone(520, 0.16, 'sawtooth', 0.05, 0.16);
  buzz([60, 40, 60]);
}
