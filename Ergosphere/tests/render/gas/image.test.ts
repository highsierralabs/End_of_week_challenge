// The gas is moved to its first lensed image by T02's `lensmapApparent` (its GLSL chunk in the
// shader). This checks, for the configurations the gas meets (in front of and behind the hole,
// camera near and far), that map against light rays integrated exactly in the Schwarzschild
// metric: the orbit of a photon of impact parameter b obeys (du/dphi)^2 = 1/b^2 - u^2 (1 - 2Mu),
// u = 1/r (Misner, Thorne and Wheeler 1973, eq. 25.58 in units G = c = 1), integrated here by
// quadrature with the turning point's square-root singularity taken out by u = u_p - x^2.
import { describe, expect, it } from 'vitest';
import { lensmapApparent } from '../../../src/physics/kerr/lensmap';

const M = 1;
const F = (u: number, b: number): number => 1 / (b * b) - u * u * (1 - 2 * M * u);

function simpson(f: (x: number) => number, a: number, c: number, n = 4000): number {
  const h = (c - a) / n;
  let s = f(a) + f(c);
  for (let i = 1; i < n; i++) s += (i % 2 === 1 ? 4 : 2) * f(a + i * h);
  return (s * h) / 3;
}

function periapsis(b: number): number {
  let lo = 3 * M;
  let hi = b;
  for (let i = 0; i < 200; i++) {
    const mid = 0.5 * (lo + hi);
    if (mid / Math.sqrt(1 - (2 * M) / mid) < b) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

function toTurn(r: number, b: number): number {
  const up = 1 / periapsis(b);
  const ua = 1 / r;
  if (ua >= up) return 0;
  const dF = -2 * up + 6 * M * up * up;
  return simpson((x) => (x === 0 ? 2 / Math.sqrt(-dF) : (2 * x) / Math.sqrt(Math.max(F(up - x * x, b), 1e-300))), 0, Math.sqrt(up - ua));
}

function sweepExact(b: number, r1: number, r2: number, passes: boolean): number {
  if (passes) return toTurn(r1, b) + toTurn(r2, b);
  if (b < 3 * Math.sqrt(3) * M * 1.001) return simpson((u) => 1 / Math.sqrt(Math.max(F(u, b), 1e-300)), 1 / r2, 1 / r1);
  return toTurn(r2, b) - toTurn(r1, b);
}

/** Impact parameter of the first image of a point at radius R, angle psi from a camera at D, exactly. */
function exactImpact(R: number, psi: number, D: number): number {
  const r1 = Math.min(R, D);
  const r2 = Math.max(R, D);
  const bGraze = r1 / Math.sqrt(1 - (2 * M) / r1);
  const at = (s: number): { sweep: number; b: number } => {
    if (s <= 1) return { sweep: sweepExact(s * bGraze, r1, r2, false), b: s * bGraze };
    const rp = r1 - (s - 1) * (r1 - 3.2 * M);
    const b = rp / Math.sqrt(1 - (2 * M) / rp);
    return { sweep: sweepExact(b, r1, r2, true), b };
  };
  let lo = 1e-6;
  let hi = 2;
  for (let i = 0; i < 50; i++) {
    const mid = 0.5 * (lo + hi);
    if (at(mid).sweep < psi) lo = mid;
    else hi = mid;
  }
  return at(0.5 * (lo + hi)).b;
}

describe('the first image the gas is drawn at', () => {
  it('agrees with exact Schwarzschild rays in front of and behind the hole', () => {
    let worst = 0;
    for (const R of [6, 10, 30, 100, 400]) {
      for (const D of [60, 400, 3000]) {
        for (const deg of [20, 60, 100, 140, 175]) {
          const psi = (deg * Math.PI) / 180;
          const img = lensmapApparent([R * Math.sin(psi), 0, R * Math.cos(psi)], [0, 0, D], M);
          // The image's angle from the hole at the camera, as an impact parameter (Beloborodov 2002, eq. 10 at D).
          const ang = Math.atan2(Math.hypot(img[0], img[1]), D - img[2]);
          const b = (D * Math.sin(ang)) / Math.sqrt(1 - (2 * M) / D);
          worst = Math.max(worst, Math.abs(b / exactImpact(R, psi, D) - 1));
        }
      }
    }
    console.log(`worst relative error of the impact parameter: ${worst.toExponential(2)}`);
    // Measured 2026-12-04: under 1e-4 (T02's map since its Rev 2).
    expect(worst).toBeLessThan(1e-3);
  });
});
