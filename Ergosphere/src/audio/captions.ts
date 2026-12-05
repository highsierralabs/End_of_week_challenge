// The captions of the sound (plan T28, architecture.md section 8): everything the sound tells
// the visitor is also said in words, through `AppServices.caption`, so nothing is sound-only.
// Pure: the controller calls it with the engine's reports and the simulation's events.
//
// The one thing to know before changing anything: captions are for changes the visitor could
// otherwise only hear (the sound starting, the pitch shift changing, a merger coming, the
// ringdown, a wave too weak to hear). They are rate-limited, so a shift that settles over a few
// reports raises one caption, not five.
import { STRAIN_FLOOR } from './chirp';
import { type SoundStatus } from './protocol';

/** Seconds a change of the shift must hold before it is captioned, and the least time between two shift captions (the first is said at once). */
const SHIFT_QUIET_S = 1.2;

/** 2^k in words: exact up to a million, then "about 4.3 billion". */
export function factorWords(k: number): string {
  const n = Math.pow(2, Math.abs(k));
  if (n < 1e6) return n.toLocaleString('en-US');
  const scales: [number, string][] = [[1e15, 'quadrillion'], [1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million']];
  for (const [v, name] of scales) {
    if (n >= v && n < v * 1000) return `about ${(n / v).toPrecision(2).replace(/\.0$/, '')} ${name}`;
  }
  return `about ${n.toExponential(1)}`;
}

/** The pitch shift as a short phrase: "true pitch", "pitch raised 2^6 times (64 times)". */
export function shiftPhrase(shift: number, warp: number): string {
  if (shift === 0) return Math.abs(warp - 1) < 1e-9 ? 'true pitch' : 'pitch as the warp gives it, not shifted';
  const dir = shift > 0 ? 'raised' : 'lowered';
  return `pitch ${dir} 2^${Math.abs(shift)} times (${factorWords(shift)} times)`;
}

/** Seconds in a visitor's words: "about 3 s", "about 2 minutes". */
export function aboutSeconds(s: number): string {
  if (!(s >= 0) || !Number.isFinite(s)) return 'some time';
  if (s < 1) return 'less than a second';
  if (s < 90) return `about ${Math.round(s)} s`;
  if (s < 5400) return `about ${Math.round(s / 60)} minutes`;
  return `about ${Math.round(s / 3600)} hours`;
}

export class Captioner {
  private announcedShift: number | null = null;
  private pendingShift: number | null = null;
  private pendingSince = 0;
  private toldWeak = false;
  private lastShiftCaption = -1e9;

  /** A new scene: tell again what is worth telling. */
  reset(): void {
    this.announcedShift = null;
    this.pendingShift = null;
    this.toldWeak = false;
  }

  /** The caption when sound comes on. */
  started(chirpOn: boolean, ambientOn: boolean): string {
    const parts = ['Sound on.'];
    if (chirpOn) parts.push('The chirp is the gravitational-wave signal of this scene, made audible.');
    if (ambientOn) parts.push('The low bed under it is illustration: space is silent.');
    return parts.join(' ');
  }

  /** A report from the engine at wall time `now` (seconds); returns a caption or null. */
  status(s: SoundStatus, warp: number, now: number): string | null {
    if (s.state !== 'playing') return null;
    if (!this.toldWeak && s.strain > 0 && s.strain < STRAIN_FLOOR / 100) {
      this.toldWeak = true;
      return `Chirp: the waves here are far too weak to hear (strain about ${s.strain.toExponential(0)}), so it is nearly silent.`;
    }
    if (s.heardHz <= 0) return null;
    const first = this.announcedShift === null;
    if (s.shift !== this.pendingShift) {
      this.pendingShift = s.shift;
      this.pendingSince = now;
      // The first shift is said at once; a change waits to see that it holds.
      if (!first) return null;
    }
    if (s.shift !== this.announcedShift && (first || (now - this.pendingSince >= SHIFT_QUIET_S && now - this.lastShiftCaption >= SHIFT_QUIET_S))) {
      this.announcedShift = s.shift;
      this.lastShiftCaption = now;
      const heard = `heard at about ${Math.round(s.outHz)} Hz`;
      return first ? `Chirp: ${shiftPhrase(s.shift, warp)}, ${heard}.` : `Chirp: now ${shiftPhrase(s.shift, warp)}, ${heard}.`;
    }
    return null;
  }

  /** A merger has begun; `wallSeconds` until its peak at the present warp. */
  mergerStart(wallSeconds: number): string {
    return `Chirp: the merger peaks in ${aboutSeconds(wallSeconds)}. The rise in pitch and loudness is the wave's own.`;
  }

  remnant(): string {
    return 'Chirp: the new hole rings down, and the sound fades away.';
  }
}
