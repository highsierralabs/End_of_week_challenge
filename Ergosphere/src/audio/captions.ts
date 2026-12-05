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

/** Seconds of playing a scene's wave must stay below the hearing floor before it is called too weak (Rev 3). */
export const WEAK_HOLD_S = 2;

/** An amplification in words: "about 4.6 x 10^20 times". */
export function gainWords(gain: number): string {
  if (!(gain > 0) || !Number.isFinite(gain)) return 'by an unknown factor';
  const p = Math.floor(Math.log10(gain));
  let m = Math.round((gain / Math.pow(10, p)) * 10) / 10;
  let e = p;
  if (m >= 10) {
    m /= 10;
    e += 1;
  }
  return e < 3 ? `about ${Math.round(gain)} times` : `about ${m.toFixed(1)} x 10^${e} times`;
}

/**
 * Rev 5: the (3,3) voice is captioned once it is a tenth of the main wave's strength (-20 dB): a
 * tone a fifth above a louder one is then plainly heard as a second voice.
 */
export const OVERTONE_SAY = 0.1;

/** Rev 5: the caption for an unequal pair's harmonics, strengths as amplitude ratios to the main wave. */
export function overtoneWords(overtone: number, lowVoice: number): string {
  const pct = (r: number): number => Math.max(5, Math.round((100 * r) / 5) * 5);
  const low = lowVoice >= OVERTONE_SAY ? ` A third voice, an octave below the main one, is the (2,1) wave, about ${pct(lowVoice)} percent as strong.` : '';
  return `Chirp: a second voice a fifth above the main one, at one and a half times its pitch, is the overtone an unequal pair sends out, now about ${pct(overtone)} percent as strong.${low}`;
}

export class Captioner {
  private announcedShift: number | null = null;
  private pendingShift: number | null = null;
  private pendingSince = 0;
  private toldWeak = false;
  private toldOvertone = false;
  private lastShiftCaption = -1e9;
  /** Rev 3: the loudest strain heard in this scene, and when the scene's playing began. */
  private loudest = 0;
  private playingSince: number | null = null;

  /** A new scene: tell again what is worth telling. */
  reset(): void {
    this.announcedShift = null;
    this.pendingShift = null;
    this.toldWeak = false;
    this.toldOvertone = false;
    this.loudest = 0;
    this.playingSince = null;
  }

  /** The caption when sound comes on. */
  started(chirpOn: boolean, ambientOn: boolean): string {
    const parts = ['Sound on.'];
    if (chirpOn) parts.push('The chirp is the gravitational-wave signal of this scene, made audible.');
    if (ambientOn) parts.push('The low bed under it is illustration: space is silent.');
    return parts.join(' ');
  }

  /**
   * A report from the engine at wall time `now` (seconds); returns a caption or null.
   *
   * Rev 3: "too weak to hear" speaks of the scene's wave, not of the moment. It is said only
   * when nothing the scene sent in its first `WEAK_HOLD_S` of playing reached the hearing floor;
   * before, the ringdown dying away after GW150914's merger (strain 6e-26 a moment after a peak
   * of 1.7e-21 on the wave panel, same observer) set it off. The first pitch caption says by how
   * much the strain is made louder.
   */
  status(s: SoundStatus, warp: number, now: number): string | null {
    if (s.state !== 'playing') return null;
    if (this.playingSince === null) this.playingSince = now;
    if (s.strain > this.loudest && Number.isFinite(s.strain)) this.loudest = s.strain;
    if (!this.toldWeak && this.loudest > 0 && this.loudest < STRAIN_FLOOR / 100 && now - this.playingSince >= WEAK_HOLD_S) {
      this.toldWeak = true;
      return `Chirp: the waves here are far too weak to hear (strain about ${this.loudest.toExponential(0)}), so it is nearly silent.`;
    }
    // Nothing to say about the pitch of a wave too weak to be heard.
    if (s.heardHz <= 0 || this.loudest < STRAIN_FLOOR / 100) return null;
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
      if (!first) return `Chirp: now ${shiftPhrase(s.shift, warp)}, ${heard}.`;
      const made = s.gain > 0 && s.strain > 0 ? ` Made audible: a strain of about ${s.strain.toExponential(0)}, amplified ${gainWords(s.gain)} before your volume.` : '';
      return `Chirp: ${shiftPhrase(s.shift, warp)}, ${heard}.${made}`;
    }
    // Rev 5: an unequal pair's overtone, once a scene, once it is strong enough to hear.
    if (!this.toldOvertone && this.announcedShift !== null && (s.overtone ?? 0) >= OVERTONE_SAY) {
      this.toldOvertone = true;
      return overtoneWords(s.overtone ?? 0, s.lowVoice ?? 0);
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
