// Measuring rendered sound for the tests of plan T28: a sinusoid fitted to a signal, and the
// instantaneous frequency read from zero crossings.
//
// The one thing to know before changing anything: this file is not named *.test.ts on purpose,
// so importing it registers no tests twice (AGENTS.md, T13's gotcha).

/** Least-squares amplitude of a sinusoid at frequency f (cycles per sample) in x, and the residual's RMS. */
export function projectTone(x: ArrayLike<number>, f: number): { amp: number; residual: number } {
  let cc = 0;
  let ss = 0;
  let cs = 0;
  let xc = 0;
  let xs = 0;
  for (let i = 0; i < x.length; i++) {
    const c = Math.cos(2 * Math.PI * f * i);
    const s = Math.sin(2 * Math.PI * f * i);
    cc += c * c;
    ss += s * s;
    cs += c * s;
    xc += x[i]! * c;
    xs += x[i]! * s;
  }
  const det = cc * ss - cs * cs;
  const a = (xc * ss - xs * cs) / det;
  const b = (xs * cc - xc * cs) / det;
  let r = 0;
  for (let i = 0; i < x.length; i++) {
    const e = x[i]! - a * Math.cos(2 * Math.PI * f * i) - b * Math.sin(2 * Math.PI * f * i);
    r += e * e;
  }
  return { amp: Math.hypot(a, b), residual: Math.sqrt(r / x.length) };
}

/** The frequency (cycles per sample) near `guess` whose sinusoid leaves the least residual, by a scan and a golden-section search. */
export function fitTone(x: ArrayLike<number>, guess: number, span = 0.02): { f: number; amp: number; residual: number } {
  // A coarse scan at a tenth of the main lobe's width first, so the search cannot settle on a side lobe.
  const stepF = 0.1 / x.length;
  let best = guess;
  let bestA = -Infinity;
  for (let f = guess * (1 - span); f <= guess * (1 + span); f += stepF) {
    const a = -projectTone(x, f).residual;
    if (a > bestA) {
      bestA = a;
      best = f;
    }
  }
  let lo = best - stepF;
  let hi = best + stepF;
  const g = (Math.sqrt(5) - 1) / 2;
  let c = hi - g * (hi - lo);
  let d = lo + g * (hi - lo);
  let fc = -projectTone(x, c).residual;
  let fd = -projectTone(x, d).residual;
  for (let it = 0; it < 60; it++) {
    if (fc > fd) {
      hi = d;
      d = c;
      fd = fc;
      c = hi - g * (hi - lo);
      fc = -projectTone(x, c).residual;
    } else {
      lo = c;
      c = d;
      fc = fd;
      d = lo + g * (hi - lo);
      fd = -projectTone(x, d).residual;
    }
  }
  const f = (lo + hi) / 2;
  return { f, ...projectTone(x, f) };
}

/** Upward zero crossings, located by a straight line between the samples either side, in samples. */
export function upCrossings(x: ArrayLike<number>, from = 0, to = x.length): number[] {
  const out: number[] = [];
  for (let i = Math.max(1, from); i < to; i++) {
    const a = x[i - 1]!;
    const b = x[i]!;
    if (a < 0 && b >= 0) out.push(i - 1 + a / (a - b));
  }
  return out;
}

/** Instantaneous frequency (hertz) from successive upward zero crossings: one point per cycle, at the cycle's middle (seconds). */
export function zeroCrossingFrequency(x: ArrayLike<number>, rate: number, from = 0, to = x.length): { t: number; f: number }[] {
  const z = upCrossings(x, from, to);
  const out: { t: number; f: number }[] = [];
  for (let i = 1; i < z.length; i++) out.push({ t: (z[i]! + z[i - 1]!) / 2 / rate, f: rate / (z[i]! - z[i - 1]!) });
  return out;
}
