// The shared vector helpers. `basisFromAxis` matters most: every module rotates into a hole's
// spin frame with it.
import { describe, expect, it } from 'vitest';
import {
  basisFromAxis, createRng, cross, dot, mat3FromRows, mat3MulVec, mat3Transpose, norm, normalize,
  quatFromAxisAngle, quatMul, quatNormalize, quatRotate, smoothstep, type Vec3,
} from '../../src/contracts/math';

const close = (a: Vec3, b: Vec3, digits = 12): void => {
  for (let i = 0; i < 3; i++) expect(a[i]).toBeCloseTo(b[i]!, digits);
};

describe('basisFromAxis', () => {
  it('is the identity for an axis along +z', () => {
    const [ex, ey, ez] = basisFromAxis([0, 0, 2]);
    close(ex, [1, 0, 0]);
    close(ey, [0, 1, 0]);
    close(ez, [0, 0, 1]);
  });

  it('is orthonormal and right-handed for any axis', () => {
    const rng = createRng(7);
    const axes: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, -1], [0.95, 0.3, 0.1]];
    for (let i = 0; i < 500; i++) axes.push([rng.next() * 2 - 1, rng.next() * 2 - 1, rng.next() * 2 - 1]);
    for (const axis of axes) {
      const [ex, ey, ez] = basisFromAxis(axis);
      close(ez, normalize(axis));
      expect(norm(ex)).toBeCloseTo(1, 12);
      expect(norm(ey)).toBeCloseTo(1, 12);
      expect(dot(ex, ey)).toBeCloseTo(0, 12);
      expect(dot(ex, ez)).toBeCloseTo(0, 12);
      close(cross(ex, ey), ez);
    }
  });

  it('falls back to +z for an axis with no length', () => {
    close(basisFromAxis([0, 0, 0])[2], [0, 0, 1]);
  });
});

describe('rotations', () => {
  it('turn x into y by a quarter turn about z', () => {
    close(quatRotate(quatFromAxisAngle([0, 0, 1], Math.PI / 2), [1, 0, 0]), [0, 1, 0]);
  });

  it('compose: quatMul(a, b) applies b first', () => {
    const a = quatFromAxisAngle([1, 0, 0], Math.PI / 2);
    const b = quatFromAxisAngle([0, 0, 1], Math.PI / 2);
    // x -> y under b, then y -> z under a.
    close(quatRotate(quatMul(a, b), [1, 0, 0]), [0, 0, 1]);
  });

  it('keep length, and normalise a drifting quaternion', () => {
    const q = quatNormalize([0.2, -0.4, 0.1, 3]);
    expect(Math.hypot(...q)).toBeCloseTo(1, 14);
    expect(norm(quatRotate(q, [3, -4, 12]))).toBeCloseTo(13, 12);
    expect(quatNormalize([0, 0, 0, 0])).toEqual([0, 0, 0, 1]);
  });

  it('a basis matrix takes scene components to basis components, and its transpose back', () => {
    const [ex, ey, ez] = basisFromAxis([0.3, -0.5, 0.8]);
    const m = mat3FromRows(ex, ey, ez);
    close(mat3MulVec(m, ez), [0, 0, 1]);
    const v: Vec3 = [1.5, -2, 0.25];
    close(mat3MulVec(mat3Transpose(m), mat3MulVec(m, v)), v);
  });
});

describe('smoothstep', () => {
  it('is 0 below, 1 above, a half in the middle, and never decreases', () => {
    expect(smoothstep(2, 4, 1)).toBe(0);
    expect(smoothstep(2, 4, 5)).toBe(1);
    expect(smoothstep(2, 4, 3)).toBeCloseTo(0.5, 14);
    let last = 0;
    for (let x = 2; x <= 4; x += 0.01) {
      const y = smoothstep(2, 4, x);
      expect(y).toBeGreaterThanOrEqual(last);
      last = y;
    }
  });
});

describe('createRng', () => {
  it('repeats for a seed and differs between seeds', () => {
    const a = createRng(42);
    const b = createRng(42);
    const c = createRng(43);
    const xs = Array.from({ length: 20 }, () => a.next());
    expect(Array.from({ length: 20 }, () => b.next())).toEqual(xs);
    expect(Array.from({ length: 20 }, () => c.next())).not.toEqual(xs);
  });

  it('is uniform in [0, 1)', () => {
    const r = createRng(1);
    let sum = 0;
    for (let i = 0; i < 100_000; i++) {
      const x = r.next();
      expect(x >= 0 && x < 1).toBe(true);
      sum += x;
    }
    expect(sum / 100_000).toBeCloseTo(0.5, 2);
  });
});
