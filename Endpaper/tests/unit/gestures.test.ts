import { describe, expect, it } from 'vitest';
import {
  STROKE_STEP, TRAY_MARGIN, combOp, combSpan, dropletsOf, expandGesture, expandPiece, parsePiece,
  rakeStrength, resamplePath, round4, roundGesture, serializePiece, strokeSpan, strokeStepOps,
  type Gesture, type Piece, type Sheet, type StrokeGesture,
} from '../../src/core/gestures';
import { INK_CLEAR, PALETTES, paletteById } from '../../src/core/inks';
import { MAX_STROKE_TINES, unapply, type Op } from '../../src/core/ops';
import { RECIPES, pass, teethAcross } from '../../src/core/recipes';

const LANDSCAPE: Sheet = { w: 1.414, h: 1 };
const PORTRAIT: Sheet = { w: 1, h: 1.414 };

describe('gestures', () => {
  it('expand the same way every time', () => {
    const g: Gesture = { kind: 'sprinkle', ink: 1, x: 0.5, y: 0.5, radius: 0.1, count: 40, size: 0.01, seed: 99 };
    expect(expandGesture(g, LANDSCAPE)).toEqual(expandGesture(g, LANDSCAPE));
    expect(expandGesture(g, LANDSCAPE)).toHaveLength(40);
  });

  it('scatter colour over the whole tray, margins included', () => {
    const drops = dropletsOf({ kind: 'scatter', ink: 0, count: 400, size: 0.02, seed: 5 }, LANDSCAPE);
    expect(drops).toHaveLength(400);
    const cells = new Set<number>();
    for (const d of drops) {
      expect(d.x).toBeGreaterThanOrEqual(-TRAY_MARGIN);
      expect(d.x).toBeLessThanOrEqual(LANDSCAPE.w + TRAY_MARGIN);
      expect(d.y).toBeGreaterThanOrEqual(-TRAY_MARGIN);
      expect(d.y).toBeLessThanOrEqual(LANDSCAPE.h + TRAY_MARGIN);
      cells.add(Math.floor((d.x + TRAY_MARGIN) * 4) * 100 + Math.floor((d.y + TRAY_MARGIN) * 4));
    }
    // No quarter-unit square of the tray is left empty.
    expect(cells.size).toBe(Math.ceil((LANDSCAPE.w + 2 * TRAY_MARGIN) * 4) * Math.ceil((LANDSCAPE.h + 2 * TRAY_MARGIN) * 4));
  });

  it('resample a path to steps no longer than asked, ending where it ended', () => {
    const out = resamplePath([0, 0, 1, 0, 1, 0.33], 0.07);
    for (let i = 2; i < out.length; i += 2) {
      expect(Math.hypot(out[i]! - out[i - 2]!, out[i + 1]! - out[i - 1]!)).toBeLessThanOrEqual(0.07 + 1e-12);
    }
    expect(out.slice(-2)).toEqual([1, 0.33]);
    // Already-fine paths come back as they are, so a saved stroke replays exactly.
    expect(resamplePath(out, 0.07)).toEqual(out);
  });

  it('split a wide rake into operations the shader can carry', () => {
    const g: StrokeGesture = { kind: 'stroke', tines: 60, spacing: 0.02, lambda: 0.01, strength: 1, barAngle: 0, path: [] };
    const ops = strokeStepOps(g, 0, 0, 0, 0.007).filter((o) => o.kind === 'stroke');
    expect(ops.reduce((n, o) => n + o.tines, 0)).toBe(60);
    for (const o of ops) expect(o.tines).toBeLessThanOrEqual(MAX_STROKE_TINES);
    // Together the groups put a tine every 0.02 from -0.59 to +0.59.
    const xs = ops.flatMap((o) => Array.from({ length: o.tines }, (_, k) => 0.5 * (o.ax + o.bx) + (k - (o.tines - 1) / 2) * o.spacing));
    xs.sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(-0.59, 9);
    expect(xs[59]).toBeCloseTo(0.59, 9);
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeCloseTo(0.02, 9);
  });

  it('give a rake the strength at which colour at an inner tine keeps pace with it', () => {
    const g: StrokeGesture = { kind: 'stroke', tines: 7, spacing: 0.09, lambda: 0.02, strength: 1, barAngle: 0, path: [] };
    const step = STROKE_STEP * g.lambda;
    const moved = (gesture: StrokeGesture): number => {
      const [op] = strokeStepOps(gesture, 0, 0, 0, step);
      const p: [number, number] = [0, step / 2];
      unapply(op!, p);
      return step / 2 - p[1];
    };
    const alone = moved({ ...g, tines: 1 });
    expect(moved(g) / alone).toBeGreaterThan(0.97);
    expect(moved(g) / alone).toBeLessThan(1.03);
    // An endless row of pins, the same.
    expect(moved({ ...g, endless: true }) / alone).toBeGreaterThan(0.97);
    expect(moved({ ...g, endless: true }) / alone).toBeLessThan(1.03);
    expect(rakeStrength(1, 0.1, 0.02)).toBe(1);
  });

  it('centre a comb on the sheet and take it right across the tray', () => {
    for (const sheet of [LANDSCAPE, PORTRAIT]) {
      for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.5]) {
        const g = pass(sheet, angle, 0.03, { drag: 0.05, lambda: 0.01 });
        const op = combOp(g, sheet);
        const nx = -Math.sin(angle);
        const ny = Math.cos(angle);
        const mid = (g.tines - 1) * g.spacing / 2;
        expect(op.ax + nx * mid).toBeCloseTo(sheet.w / 2, 9);
        expect(op.ay + ny * mid).toBeCloseTo(sheet.h / 2, 9);
        // Teeth reach past every corner of the tray.
        for (const [x, y] of [[-TRAY_MARGIN, -TRAY_MARGIN], [sheet.w + TRAY_MARGIN, sheet.h + TRAY_MARGIN], [sheet.w + TRAY_MARGIN, -TRAY_MARGIN], [-TRAY_MARGIN, sheet.h + TRAY_MARGIN]] as const) {
          const n = (x - op.ax) * nx + (y - op.ay) * ny;
          expect(n).toBeGreaterThan(0);
          expect(n).toBeLessThan((g.tines - 1) * g.spacing);
        }
        const span = combSpan(g, sheet);
        expect(span.to).toBeGreaterThan(span.from);
        expect(teethAcross(sheet, angle, 0.03)).toBe(g.tines);
      }
    }
  });
});

describe('a saved piece', () => {
  const piece: Piece = {
    v: 1, sheet: LANDSCAPE, palette: paletteById('bindery'),
    gestures: [
      { kind: 'scatter', ink: 0, count: 30, size: 0.04, seed: 12345 },
      { kind: 'drop', ink: INK_CLEAR, x: 0.123456789, y: 0.5, r: 0.05 },
      { kind: 'stroke', tines: 1, spacing: 1, lambda: 0.02, strength: 1, barAngle: 0, path: [0.1, 0.1, 0.11234567, 0.1, 0.12, 0.11] },
      { kind: 'comb', tines: 40, spacing: 0.03, lambda: 0.01, drag: 0.06, angle: Math.PI / 2, offset: 0 },
      { kind: 'swirl', x: 0.5, y: 0.5, theta: 6.3, lambda: 0.03, ring: 0.02 },
    ],
  };

  it('reads back to the same paper once it has been written', () => {
    const once = parsePiece(serializePiece(piece));
    const twice = parsePiece(serializePiece(once));
    expect(twice).toEqual(once);
    expect(expandPiece(twice)).toEqual(expandPiece(once));
    // Writing rounds coordinates to four places and nothing more.
    const a = expandPiece(piece);
    const b = expandPiece(once);
    expect(b).toHaveLength(a.length);
    const drop = b.find((o: Op) => o.kind === 'drop' && o.ink === INK_CLEAR);
    expect(drop && drop.kind === 'drop' ? drop.x : NaN).toBeCloseTo(0.1235, 10);
  });

  it('remembers how its sheet was laid', () => {
    const rocked: Piece = { ...piece, lay: { amp: 0.0125, wavelength: 0.066, angle: Math.PI / 4 } };
    expect(parsePiece(serializePiece(rocked)).lay).toEqual({ amp: 0.0125, wavelength: 0.066, angle: 0.7854 });
    expect(parsePiece(serializePiece(piece)).lay).toBeUndefined();
    // A sheet dragged backwards would smear: refuse it.
    expect(() => parsePiece(JSON.stringify({ ...piece, lay: { amp: 0.05, wavelength: 0.066, angle: 0 } }))).toThrow();
  });

  it('gives back exactly the operations it was made with, once its gestures are kept to four decimals', () => {
    // The bench rounds every gesture before making operations from it; so must a saved piece expand.
    const rounded: Piece = { ...piece, gestures: piece.gestures.map((g) => roundGesture(g)) };
    expect(expandPiece(parsePiece(serializePiece(rounded)))).toEqual(expandPiece(rounded));
    for (const r of RECIPES) {
      const p: Piece = { v: 1, sheet: LANDSCAPE, palette: paletteById(r.palette), gestures: r.steps(LANDSCAPE, 77).map((s) => roundGesture(s.gesture)) };
      expect(expandPiece(parsePiece(serializePiece(p)))).toEqual(expandPiece(p));
    }
  });

  it('never splits a hand-drawn stroke differently after saving', () => {
    // Points laid down a step apart, then kept to four decimals, as the bench does it: rounding
    // can lengthen a step a little, and the saved path must still be one operation a step.
    const lambda = 0.01;
    const step = STROKE_STEP * lambda;
    const path: number[] = [round4(0.000049), round4(0.000049)];
    let x = 0.000049;
    let y = 0.000049;
    for (let i = 0; i < 400; i++) {
      const a = i * 0.37;
      x += step * Math.cos(a) * 0.9999;
      y += step * Math.sin(a) * 0.9999;
      path.push(round4(x), round4(y));
    }
    const g: StrokeGesture = { kind: 'stroke', tines: 1, spacing: 1, lambda, strength: 1, barAngle: 0, path };
    expect(expandGesture(g, LANDSCAPE)).toHaveLength(400);
    expect(strokeSpan(lambda)).toBeGreaterThan(step);
    // A coarse path (a recipe's) is still cut into steps.
    expect(expandGesture({ ...g, path: [0, 0, 1, 0] }, LANDSCAPE).length).toBeGreaterThan(130);
  });

  it('is refused when it would never finish drawing', () => {
    const stroke = { kind: 'stroke', tines: 1, spacing: 1, lambda: 1e-300, strength: 1, barAngle: 0, path: [0, 0, 1, 0] };
    expect(() => parsePiece(JSON.stringify({ ...piece, gestures: [stroke] }))).toThrow();
    expect(() => parsePiece(JSON.stringify({ ...piece, gestures: [{ ...stroke, lambda: 0.002, tines: 400, path: [0, 0, 8, 8, 0, 0, 8, 8] }] }))).toThrow(/too large/);
    expect(() => parsePiece(JSON.stringify({ ...piece, gestures: [{ ...stroke, lambda: 0.02, path: [0, 0, 1e9, 0] }] }))).toThrow();
    expect(() => parsePiece(JSON.stringify({ ...piece, gestures: [{ ...stroke, lambda: 0.02, path: 'x' }] }))).toThrow();
    expect(() => parsePiece(JSON.stringify({ ...piece, gestures: [{ kind: 'drop', ink: 0, x: 0, y: 0, r: 'big' }] }))).toThrow();
    expect(() => parsePiece(JSON.stringify({ ...piece, gestures: [{ kind: 'comb', tines: 40, spacing: 0, lambda: 0.01, drag: 0.05, angle: 0, offset: 0 }] }))).toThrow();
    expect(() => parsePiece(JSON.stringify({ ...piece, gestures: Array.from({ length: 40 }, (_, i) => ({ kind: 'scatter', ink: 0, count: 5000, size: 0.01, seed: i })) }))).toThrow(/too large/);
    // What the bench itself makes is read.
    expect(parsePiece(JSON.stringify({ ...piece, gestures: [{ ...stroke, lambda: 0.011, path: [0, 0, 1, 1] }] })).gestures).toHaveLength(1);
  });

  it('is refused when its colours are not plain colours with plain names', () => {
    const withInk = (ink: unknown): string => JSON.stringify({ ...piece, palette: { paper: [240, 240, 230], inks: [ink] }, gestures: [] });
    expect(parsePiece(withInk({ name: 'Madder', rgb: [160, 40, 30] })).palette.inks).toHaveLength(1);
    // Names are written into SVG files: nothing a strict reader would choke on.
    expect(() => parsePiece(withInk({ name: 'A\u0001B', rgb: [1, 2, 3] }))).toThrow();
    expect(() => parsePiece(withInk({ name: '<b>', rgb: [1, 2, 3] }))).toThrow();
    expect(() => parsePiece(withInk({ name: 'x'.repeat(41), rgb: [1, 2, 3] }))).toThrow();
    expect(() => parsePiece(withInk({ name: 'Red', rgb: [1, 2, 300] }))).toThrow();
    expect(() => parsePiece(withInk({ name: 'Red', rgb: [1, 2] }))).toThrow();
    expect(() => parsePiece(withInk({ rgb: [1, 2, 3] }))).toThrow();
    expect(() => parsePiece(JSON.stringify({ ...piece, palette: { paper: 'white', inks: piece.palette.inks } }))).toThrow();
  });

  it('is refused when it is not one', () => {
    expect(() => parsePiece('{}')).toThrow();
    expect(() => parsePiece('null')).toThrow();
    expect(() => parsePiece(JSON.stringify({ ...piece, gestures: [{ kind: 'explode' }] }))).toThrow();
    expect(() => parsePiece(JSON.stringify({ ...piece, gestures: [{ kind: 'drop', ink: 99, x: 0, y: 0, r: 0.1 }] }))).toThrow();
    expect(() => parsePiece(JSON.stringify({ ...piece, sheet: { w: 9, h: 1 } }))).toThrow();
    expect(() => parsePiece(JSON.stringify({ ...piece, gestures: [{ kind: 'scatter', ink: 0, count: 1e9, size: 0.1, seed: 1 }] }))).toThrow();
  });
});

describe('the pattern book', () => {
  it('has eleven papers with distinct names', () => {
    expect(RECIPES).toHaveLength(11);
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(11);
  });

  it('lays the Spanish wave rocked, never moving the sheet back over colour it has taken', () => {
    const lay = RECIPES.find((r) => r.id === 'spanish')?.lay;
    expect(lay).toBeDefined();
    expect(Math.PI * lay!.amp / lay!.wavelength).toBeLessThan(1);
    expect(RECIPES.filter((r) => r.lay).map((r) => r.id)).toEqual(['spanish']);
  });

  for (const r of RECIPES) {
    it(`${r.title}: plays on both sheets, with inks its palette has, the same way for the same seed`, () => {
      const palette = PALETTES.find((p) => p.id === r.palette);
      expect(palette).toBeDefined();
      for (const sheet of [LANDSCAPE, PORTRAIT]) {
        const steps = r.steps(sheet, 4242);
        expect(steps.length).toBeGreaterThan(2);
        expect(r.steps(sheet, 4242)).toEqual(steps);
        let ops = 0;
        let work = 0;
        for (const s of steps) {
          expect(s.note.length).toBeGreaterThan(0);
          const ink = (s.gesture as { ink?: number }).ink;
          if (ink !== undefined && ink !== INK_CLEAR) expect(ink).toBeLessThan(palette!.inks.length);
          for (const op of expandGesture(s.gesture, sheet)) {
            ops++;
            work += op.kind === 'stroke' ? 6 * op.tines : op.kind === 'row' ? 12 : 1;
            for (const v of Object.values(op)) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
          }
        }
        // What a pixel costs to trace: kept low enough for a phone to settle in seconds.
        expect(ops).toBeLessThan(2500);
        expect(work).toBeLessThan(9000);
        const piece: Piece = { v: 1, sheet, palette: palette!, gestures: steps.map((s) => s.gesture) };
        expect(parsePiece(serializePiece(piece)).gestures).toHaveLength(steps.length);
      }
    });
  }
});
