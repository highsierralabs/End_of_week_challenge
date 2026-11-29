import { describe, expect, it } from 'vitest';
import {
  COMB_DONE, OP_FLOATS, applyDrop, combPull, packOp, traceBack, unapply,
  type CombOp, type DropOp, type Op, type RowOp, type StrokeOp, type SwirlOp,
} from '../../src/core/ops';
import { makeRng } from '../../src/core/rng';

/** Determinant of the Jacobian of an operation's backward map at p, by central differences. */
function jacobian(op: Op, x: number, y: number, e = 1e-6): number {
  const at = (px: number, py: number): [number, number] => {
    const p: [number, number] = [px, py];
    unapply(op, p);
    return p;
  };
  const [ax, ay] = at(x + e, y);
  const [bx, by] = at(x - e, y);
  const [cx, cy] = at(x, y + e);
  const [dx, dy] = at(x, y - e);
  return ((ax - bx) * (cy - dy) - (cx - dx) * (ay - by)) / (4 * e * e);
}

const drop = (x: number, y: number, r: number, ink = 0): DropOp => ({ kind: 'drop', x, y, r, ink, tint: 0.5 });
const comb = (o: Partial<CombOp> = {}): CombOp => ({
  kind: 'comb', ax: 0.1, ay: 0.2, angle: 0.4, z: 0.08, lambda: 0.02, spacing: 0.05, tines: 12, travel: COMB_DONE, soft: 0.05, ...o,
});
const row = (o: Partial<RowOp> = {}): RowOp => ({
  kind: 'row', ax: 0.3, ay: 0.3, bx: 0.3, by: 0.3 + 0.7 * 0.02, lambda: 0.02, strength: 0.8, spacing: 0.09, barAngle: 0, ...o,
});
const stroke = (o: Partial<StrokeOp> = {}): StrokeOp => ({
  kind: 'stroke', ax: 0.3, ay: 0.3, bx: 0.3 + 0.7 * 0.02, by: 0.3, lambda: 0.02, strength: 1, tines: 1, spacing: 0.1, barAngle: Math.PI / 2, ...o,
});

describe('a drop', () => {
  it('claims its own disc and nothing else', () => {
    const op = drop(0.5, 0.5, 0.1);
    expect(unapply(op, [0.55, 0.52])).toBe(true);
    expect(unapply(op, [0.5 + 0.1001, 0.5])).toBe(false);
  });

  it('pushes outward by the amount that keeps area: the backward map undoes the forward one', () => {
    const op = drop(0.3, 0.7, 0.12);
    const rng = makeRng(1);
    for (let i = 0; i < 200; i++) {
      const p: [number, number] = [rng.range(-1, 2), rng.range(-1, 2)];
      const start: [number, number] = [p[0], p[1]];
      applyDrop(op, p);
      expect(Math.hypot(p[0] - op.x, p[1] - op.y)).toBeGreaterThan(op.r);
      expect(unapply(op, p)).toBe(false);
      expect(p[0]).toBeCloseTo(start[0], 10);
      expect(p[1]).toBeCloseTo(start[1], 10);
    }
  });

  it('sends a ring of area A to a ring of area A', () => {
    // Everything within distance d of the centre before the drop lies within sqrt(d^2 + r^2) after.
    const op = drop(0, 0, 0.2);
    for (const d of [0.01, 0.1, 0.5, 3]) {
      const p: [number, number] = [d, 0];
      applyDrop(op, p);
      expect(Math.PI * p[0] * p[0] - Math.PI * 0.2 * 0.2).toBeCloseTo(Math.PI * d * d, 12);
    }
  });
});

describe('every operation keeps areas', () => {
  const rng = makeRng(7);
  const swirl: SwirlOp = { kind: 'swirl', x: 0.4, y: 0.5, theta: 5, lambda: 0.05, ring: 0.03 };
  const cases: [string, Op, number][] = [
    ['drop', drop(0.5, 0.5, 0.1), 1e-6],
    ['comb', comb(), 1e-6],
    ['single tine', comb({ tines: 1 }), 1e-6],
    ['swirl', swirl, 1e-6],
    ['wave', { kind: 'wave', angle: 0.3, amp: 0.05, wavelength: 0.2, phase: 1 }, 1e-6],
    // The flows are stepped with the implicit midpoint rule, which keeps area exactly, solved by
    // rounds of substitution, which leave a small remainder right beside a tine.
    ['stylus step', stroke(), 3e-3],
    ['rake step', stroke({ tines: 6, spacing: 0.09, strength: 0.9 }), 3e-3],
    ['endless row step', row(), 3e-3],
    ['endless row, pulled on the slant', row({ bx: 0.3 + 0.01, by: 0.3 + 0.01 }), 3e-3],
    ['breath', { kind: 'noise', amp: 0.03, scale: 0.3, seed: 3.3 }, 3e-3],
  ];
  for (const [name, op, tol] of cases) {
    it(name, () => {
      let worst = 0;
      for (let i = 0; i < 4000; i++) {
        // Half the samples crowd round (0.3, 0.3), where the stroke cases have their tine.
        const near = i % 2 === 0;
        const x = near ? 0.3 + rng.range(-0.05, 0.05) : rng.range(0, 1);
        const y = near ? 0.3 + rng.range(-0.05, 0.05) : rng.range(0, 1);
        if (op.kind === 'drop' && Math.hypot(x - op.x, y - op.y) < op.r * 1.05) continue;
        // The comb's pull has a corner at every tooth; stay off the corners themselves.
        if (op.kind === 'comb') {
          const n = -Math.sin(op.angle) * (x - op.ax) + Math.cos(op.angle) * (y - op.ay);
          const m = ((n % op.spacing) + op.spacing) % op.spacing;
          if (Math.min(m, op.spacing - m) < 1e-4) continue;
        }
        if (op.kind === 'swirl' && Math.abs(Math.hypot(x - op.x, y - op.y) - op.ring) < 1e-4) continue;
        worst = Math.max(worst, Math.abs(jacobian(op, x, y) - 1));
      }
      expect(worst).toBeLessThan(tol);
    });
  }
});

describe('a comb', () => {
  it('pulls with the closed-form sum over its teeth', () => {
    const rng = makeRng(3);
    for (let i = 0; i < 300; i++) {
      const spacing = rng.range(0.01, 0.2);
      const lambda = rng.range(0.004, 0.1);
      const tines = 1 + rng.int(40);
      const n = rng.range(-0.5, tines * spacing + 0.5);
      let sum = 0;
      for (let k = 0; k < tines; k++) sum += Math.exp(-Math.abs(n - k * spacing) / lambda);
      expect(combPull(n, spacing, lambda, tines)).toBeCloseTo(sum, 9);
    }
  });

  it('drags colour along its travel only, and by z at a lone tooth', () => {
    const op = comb({ tines: 1, angle: Math.PI / 2, ax: 0.5, ay: 0, z: 0.1 });
    const p: [number, number] = [0.5, 0.4];
    unapply(op, p);
    expect(p[0]).toBeCloseTo(0.5, 12);
    expect(p[1]).toBeCloseTo(0.3, 12);
  });

  it('has not touched the colour ahead of it while it is still crossing', () => {
    const op = comb({ angle: 0, ax: 0, ay: 0, travel: 0.3, soft: 0.05 });
    const ahead: [number, number] = [0.5, 0.2];
    unapply(op, ahead);
    expect(ahead).toEqual([0.5, 0.2]);
    const behind: [number, number] = [0.1, 0.2];
    const done: [number, number] = [0.1, 0.2];
    unapply(op, behind);
    unapply(comb({ angle: 0, ax: 0, ay: 0 }), done);
    expect(behind[0]).toBeCloseTo(done[0], 12);
  });
});

describe('a stroke', () => {
  it('carries the colour at the tine along with the tine', () => {
    const op = stroke();
    const len = op.bx - op.ax;
    // The colour that ends under the middle of the step has come most of a step: all of it
    // while the tine was on top of it, a little less as the tine drew ahead.
    const p: [number, number] = [0.5 * (op.ax + op.bx), op.ay];
    unapply(op, p);
    const moved = 0.5 * (op.ax + op.bx) - p[0];
    expect(moved).toBeGreaterThan(0.85 * len);
    expect(moved).toBeLessThanOrEqual(len);
    expect(p[1]).toBeCloseTo(op.ay, 9);
  });

  it('by an endless row is the sum of a great many single tines', () => {
    const r = row();
    const many = stroke({ ax: r.ax, ay: r.ay, bx: r.bx, by: r.by, lambda: r.lambda, strength: r.strength, tines: 4001, spacing: r.spacing, barAngle: r.barAngle });
    const rng = makeRng(5);
    for (let i = 0; i < 200; i++) {
      const x = 0.3 + rng.range(-0.2, 0.2);
      const y = 0.3 + rng.range(-0.2, 0.2);
      const a: [number, number] = [x, y];
      const b: [number, number] = [x, y];
      unapply(r, a);
      unapply(many, b);
      expect(a[0]).toBeCloseTo(b[0], 5);
      expect(a[1]).toBeCloseTo(b[1], 5);
    }
    // The same when the rake is pulled at a slant to its bar.
    const slant = row({ bx: 0.31, by: 0.31 });
    const manySlant = stroke({ ax: slant.ax, ay: slant.ay, bx: slant.bx, by: slant.by, lambda: slant.lambda, strength: slant.strength, tines: 4001, spacing: slant.spacing, barAngle: slant.barAngle });
    for (let i = 0; i < 200; i++) {
      const x = 0.3 + rng.range(-0.2, 0.2);
      const y = 0.3 + rng.range(-0.2, 0.2);
      const a: [number, number] = [x, y];
      const b: [number, number] = [x, y];
      unapply(slant, a);
      unapply(manySlant, b);
      expect(a[0]).toBeCloseTo(b[0], 5);
      expect(a[1]).toBeCloseTo(b[1], 5);
    }
  });

  it('leaves far colour almost alone', () => {
    const op = stroke();
    const p: [number, number] = [0.3, 0.9];
    unapply(op, p);
    expect(Math.hypot(p[0] - 0.3, p[1] - 0.9)).toBeLessThan(2e-5);
  });
});

describe('a swirl', () => {
  it('turns colour about its centre without moving it in or out', () => {
    const op: SwirlOp = { kind: 'swirl', x: 0.4, y: 0.5, theta: 3, lambda: 0.05, ring: 0 };
    const p: [number, number] = [0.47, 0.52];
    const d = Math.hypot(p[0] - op.x, p[1] - op.y);
    unapply(op, p);
    expect(Math.hypot(p[0] - op.x, p[1] - op.y)).toBeCloseTo(d, 12);
  });
});

describe('tracing back', () => {
  it('finds the later of two drops on top and the earlier one pushed aside, whole', () => {
    const ops: Op[] = [drop(0.5, 0.5, 0.1, 0), drop(0.55, 0.5, 0.08, 1)];
    expect(traceBack(ops, 0.55, 0.5)).toBe(1);
    expect(traceBack(ops, 2, 2)).toBe(-1);
    // Count the area of each drop on a fine grid: both keep pi r^2.
    const n = 700;
    const area = [0, 0];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = traceBack(ops, (i + 0.5) / n, (j + 0.5) / n);
        if (k >= 0) area[k]!++;
      }
    }
    expect(area[0]! / (n * n)).toBeCloseTo(Math.PI * 0.01, 3);
    expect(area[1]! / (n * n)).toBeCloseTo(Math.PI * 0.0064, 3);
  });

  it('keeps every drop’s area through drops, combs, strokes and swirls', () => {
    const rng = makeRng(11);
    const ops: Op[] = [];
    const want: number[] = [];
    for (let i = 0; i < 14; i++) {
      const r = rng.range(0.03, 0.07);
      ops.push(drop(rng.range(0.35, 0.65), rng.range(0.35, 0.65), r, i % 4));
      want.push(Math.PI * r * r);
    }
    ops.push(comb({ ax: 0, ay: 0, angle: Math.PI / 2, z: 0.05, lambda: 0.02, spacing: 0.07, tines: 16 }));
    for (let k = 0; k < 12; k++) {
      ops.push(stroke({ ax: 0.3 + k * 0.012, ay: 0.5, bx: 0.3 + (k + 1) * 0.012, by: 0.5 }));
    }
    ops.push({ kind: 'swirl', x: 0.5, y: 0.5, theta: 2, lambda: 0.08, ring: 0 });
    const n = 520;
    const got = new Array<number>(ops.length).fill(0);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = traceBack(ops, (i + 0.5) / n, (j + 0.5) / n);
        if (k >= 0) got[k]!++;
      }
    }
    // The window is the unit square and the drops stay well inside it.
    for (let i = 0; i < want.length; i++) {
      expect(Math.abs(got[i]! / (n * n) - want[i]!) / want[i]!).toBeLessThan(0.04);
    }
    const total = got.reduce((a, b) => a + b, 0) / (n * n);
    expect(Math.abs(total - want.reduce((a, b) => a + b, 0))).toBeLessThan(0.002);
  });
});

describe('packing', () => {
  it('writes each kind of operation where the shader reads it', () => {
    const out = new Float32Array(OP_FLOATS * 3);
    packOp(drop(0.25, 0.5, 0.125, 3), out, 0);
    packOp(comb({ travel: 0.75 }), out, OP_FLOATS);
    packOp(stroke({ tines: 5 }), out, 2 * OP_FLOATS);
    expect(Array.from(out.subarray(0, 6))).toEqual([0, 0.25, 0.5, 0.125, 3, 0.5]);
    expect(out[OP_FLOATS]).toBe(1);
    expect(out[OP_FLOATS + 7]).toBe(12);
    expect(out[OP_FLOATS + 8]).toBe(0.75);
    expect(out[2 * OP_FLOATS]).toBe(2);
    expect(out[2 * OP_FLOATS + 7]).toBe(5);
  });
});
