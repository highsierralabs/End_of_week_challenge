// The ambient bed (plan T28, architecture.md section 9): a quiet synthesized texture whose
// parameters follow the scene. It is illustration, not physics, and the notes say so: space is
// silent. Runs inside the AudioWorklet (through engine.ts) and in Node tests.
//
// The one thing to know before changing anything: targets arrive at frame rate and are smoothed
// here per sample (time constant 0.6 s), so the bed never steps; filters are re-tuned once per
// 128-sample block because tuning costs a tangent. `process` must not allocate, and each voice
// has a loop of its own so the JIT can inline the filters it calls.
//
// The four voices: a drone (three sine partials through a low-pass) whose pitch is the inner
// edge of the brightest disk's orbital frequency moved by whole octaves into 45 to 90 Hz, and
// whose brightness and loudness follow the disk's luminosity; a roar of band-passed noise that
// rises with the rate gas falls into a hole; a creak of sparse ticks through a narrow resonance,
// faster and louder as the ship's tidal stretch rises; and a wind of band-passed noise that
// brightens with the ship's speed.
import { Noise, Smoother, Svf } from './dsp/filters';

/** The bed's overall level: low, under the chirp. */
export const BED_GAIN = 0.12;
const SMOOTH_S = 0.6;

export class AmbientBed {
  private readonly fs: number;
  private readonly drone: Smoother;
  private readonly droneHz: Smoother;
  private readonly bright: Smoother;
  private readonly roar: Smoother;
  private readonly creak: Smoother;
  private readonly wind: Smoother;
  private target = { drone: 0, droneHz: 60, bright: 0, roar: 0, creak: 0, wind: 0 };
  /** Oscillator phases and the creak's tick clock, in cycles: [ph1, ph2, ph3, lfo, tick]. A typed array, so writing them allocates nothing (dsp/filters.ts says why). */
  private readonly ph = new Float64Array(5);
  private readonly lowL: Svf;
  private readonly lowR: Svf;
  private readonly roarL: Svf;
  private readonly roarR: Svf;
  private readonly rumbleL: Svf;
  private readonly rumbleR: Svf;
  private readonly creakF: Svf;
  private readonly windL: Svf;
  private readonly windR: Svf;
  private readonly nL: Noise;
  private readonly nR: Noise;
  private readonly nC: Noise;
  private readonly nW: Noise;
  private readonly nV: Noise;

  constructor(sampleRate: number, seed = 1) {
    this.fs = sampleRate;
    const s = (v: number): Smoother => new Smoother(v, SMOOTH_S, sampleRate);
    this.drone = s(0);
    this.droneHz = s(60);
    this.bright = s(0);
    this.roar = s(0);
    this.creak = s(0);
    this.wind = s(0);
    this.lowL = new Svf(sampleRate);
    this.lowR = new Svf(sampleRate);
    this.roarL = new Svf(sampleRate);
    this.roarR = new Svf(sampleRate);
    this.rumbleL = new Svf(sampleRate);
    this.rumbleR = new Svf(sampleRate);
    this.creakF = new Svf(sampleRate);
    this.windL = new Svf(sampleRate);
    this.windR = new Svf(sampleRate);
    this.rumbleL.set(110, 0.7);
    this.rumbleR.set(110, 0.7);
    this.nL = new Noise(seed * 2654435761);
    this.nR = new Noise(seed * 2246822519 + 7);
    this.nC = new Noise(seed * 3266489917 + 13);
    this.nW = new Noise(seed * 668265263 + 17);
    this.nV = new Noise(seed * 374761393 + 19);
  }

  setTargets(drone: number, droneHz: number, bright: number, roar: number, creak: number, wind: number): void {
    const c = (v: number): number => (Number.isFinite(v) ? Math.min(Math.max(v, 0), 1) : 0);
    this.target = { drone: c(drone), droneHz: Number.isFinite(droneHz) ? Math.min(Math.max(droneHz, 30), 120) : 60, bright: c(bright), roar: c(roar), creak: c(creak), wind: c(wind) };
  }

  /** True when every voice is silent and will stay so: the bed costs nothing then. */
  get quiet(): boolean {
    const t = this.target;
    return t.drone + t.roar + t.creak + t.wind === 0 && this.drone.value + this.roar.value + this.creak.value + this.wind.value < 1e-5;
  }

  /** Add the bed, at `level` (0 to 1), into the two outputs. */
  process(left: Float32Array, right: Float32Array, n: number, level: number): void {
    if (this.quiet || !(level > 0)) return;
    const t = this.target;
    const gain = BED_GAIN * level;
    // One loop per voice: each stays small enough for the JIT to inline its filters, so no number
    // is boxed per sample (measured in tests/audio/engine.slow.test.ts).
    this.droneVoice(left, right, n, gain, t.drone, t.droneHz, t.bright);
    this.roarVoice(left, right, n, gain, t.roar);
    this.creakVoice(left, right, n, gain, t.creak);
    this.windVoice(left, right, n, gain, t.wind);
  }

  private droneVoice(left: Float32Array, right: Float32Array, n: number, gain: number, target: number, targetHz: number, targetBright: number): void {
    if (target === 0 && this.drone.value < 1e-5) return;
    const b = this.bright.value;
    this.lowL.set(140 + 2200 * b * b, 0.8);
    this.lowR.set(150 + 2300 * b * b, 0.8);
    const k = 2 * Math.PI;
    const ph = this.ph;
    const inv = 1 / this.fs;
    for (let i = 0; i < n; i++) {
      const drone = this.drone.step(target);
      const f = this.droneHz.step(targetHz);
      this.bright.step(targetBright);
      let p1 = ph[0]! + f * inv;
      let p2 = ph[1]! + 2.004 * f * inv;
      let p3 = ph[2]! + 2.997 * f * inv;
      let lfo = ph[3]! + 0.05 * inv;
      if (p1 >= 1) p1 -= 1;
      if (p2 >= 1) p2 -= 1;
      if (p3 >= 1) p3 -= 1;
      if (lfo >= 1) lfo -= 1;
      ph[0] = p1;
      ph[1] = p2;
      ph[2] = p3;
      ph[3] = lfo;
      const d = 0.6 * Math.sin(k * p1) + 0.3 * Math.sin(k * p2) + 0.2 * Math.sin(k * p3) + 0.04 * this.nL.next();
      const d2 = 0.6 * Math.sin(k * p1 + 0.3) + 0.3 * Math.sin(k * p2 + 1.1) + 0.2 * Math.sin(k * p3 + 2.0) + 0.04 * this.nR.next();
      this.lowL.step(d);
      this.lowR.step(d2);
      const amp = 0.55 * gain * drone * (0.85 + 0.15 * Math.sin(k * lfo));
      left[i] = left[i]! + amp * this.lowL.lp;
      right[i] = right[i]! + amp * this.lowR.lp;
    }
  }

  private roarVoice(left: Float32Array, right: Float32Array, n: number, gain: number, target: number): void {
    if (target === 0 && this.roar.value < 1e-5) return;
    const r0 = this.roar.value;
    this.roarL.set(170 + 520 * r0, 0.9);
    this.roarR.set(190 + 540 * r0, 0.9);
    for (let i = 0; i < n; i++) {
      const roar = this.roar.step(target);
      const nl = this.nL.next();
      const nr = this.nR.next();
      this.roarL.step(nl);
      this.roarR.step(nr);
      this.rumbleL.step(nl);
      this.rumbleR.step(nr);
      const a = gain * roar * roar;
      left[i] = left[i]! + a * (0.9 * this.roarL.bp + 1.6 * this.rumbleL.lp);
      right[i] = right[i]! + a * (0.9 * this.roarR.bp + 1.6 * this.rumbleR.lp);
    }
  }

  private creakVoice(left: Float32Array, right: Float32Array, n: number, gain: number, target: number): void {
    if (target === 0 && this.creak.value < 1e-5) return;
    const ph = this.ph;
    const inv = 1 / this.fs;
    for (let i = 0; i < n; i++) {
      const creak = this.creak.step(target);
      // Ticks at 1.5 to 10 a second, each a little early or late, ringing a narrow resonance.
      let tick = ph[4]! + (1.5 + 8.5 * creak) * (1 + 0.6 * this.nC.next()) * inv;
      let impulse = 0;
      if (tick >= 1) {
        tick -= 1;
        impulse = 0.6 + 0.4 * Math.abs(this.nC.next());
        this.creakF.set(620 + 520 * Math.abs(this.nC.next()), 16);
      }
      ph[4] = tick;
      this.creakF.step(impulse);
      const c = gain * Math.pow(creak, 1.5) * 1.4 * this.creakF.bp;
      left[i] = left[i]! + c;
      right[i] = right[i]! + 0.7 * c;
    }
  }

  private windVoice(left: Float32Array, right: Float32Array, n: number, gain: number, target: number): void {
    if (target === 0 && this.wind.value < 1e-5) return;
    const w0 = this.wind.value;
    this.windL.set(260 + 2800 * w0, 1.3);
    this.windR.set(280 + 2900 * w0, 1.3);
    for (let i = 0; i < n; i++) {
      const wind = this.wind.step(target);
      this.windL.step(this.nW.next());
      this.windR.step(this.nV.next());
      const a = 0.5 * gain * wind;
      left[i] = left[i]! + a * this.windL.bp;
      right[i] = right[i]! + a * this.windR.bp;
    }
  }
}
