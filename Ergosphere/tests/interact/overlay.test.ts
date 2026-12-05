// What the tools draw, as shapes (plan T20): the grid and its scale, the arrow on the speed
// scale, the predicted path and its markers, the capture ring, and where the read-out goes.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../src/contracts/math';
import { type AppServices } from '../../src/contracts/ui';
import { AU_M, SIM_LENGTH_M } from '../../src/contracts/units';
import { EMPTY_MODEL, PATH_LABEL, arrowShape, gridShapes, lengthUnit, pathShapes, polylines, readoutPlace, selectOverlay, throwOverlay } from '../../src/interact/overlay-model';
import { createPredictor } from '../../src/interact/predict';
import { createSelectSession } from '../../src/interact/select-session';
import { createThrowSession } from '../../src/interact/session';
import { DRAG_CIRCULAR_PX } from '../../src/interact/speed';
import { workingPlane } from '../../src/interact/geometry';
import { bodiesOf } from '../../src/ui/editor/model';
import { SGR_MASS, hole, hoverAt, pointer, star, testApp, viewsOf } from './fixtures';

const M = SGR_MASS;
const SCALE = 0.5 * M;
const flat = (pos: Vec3): { x: number; y: number } => ({ x: 400 + pos[0] / SCALE, y: 300 - pos[1] / SCALE });
const every = (lines: readonly number[][], test: (n: number) => boolean): boolean => lines.every((l) => l.every(test));

describe('lines on the canvas', () => {
  it('cuts a line where a point is behind the camera or far off the canvas, and never passes on a bad number', () => {
    const project = (pos: Vec3): { x: number; y: number } | null => (pos[2] < 0 ? null : pos[0] > 5 ? { x: 1e9, y: 0 } : pos[0] === 3 ? { x: NaN, y: 0 } : { x: pos[0] * 10, y: pos[1] * 10 });
    const pts: Vec3[] = [[0, 0, 0], [1, 0, 0], [2, 0, -1], [2, 1, 0], [2, 2, 0], [3, 0, 0], [4, 0, 0], [6, 0, 0], [4, 1, 0]];
    const lines = polylines(pts, project);
    // Two runs of two points; the lone points either side of a cut are dropped.
    expect(lines).toEqual([[0, 0, 10, 0], [20, 10, 20, 20]]);
    expect(every(lines, Number.isFinite)).toBe(true);
  });

  it('draws the grid as rings a round number of the visitor\'s unit apart, and labels it', () => {
    const bodies = viewsOf([hole('sgr', M)]);
    const plane = workingPlane('orbit', bodies[0]!, bodies, [0, 0, -1]);
    const unit = { id: 'rg', label: 'gravitational radii', sim: M };
    const g = gridShapes(plane, 400 * M, () => unit, flat);
    // A camera 400 M away: rings every 50 M (400 / 8, rounded down to 1, 2 or 5 times a power of ten).
    expect(g.label?.text).toBe('Rings every 50 gravitational radii');
    // Six rings and twelve spokes, each a line of finite numbers.
    expect(g.lines.length).toBe(18);
    expect(every(g.lines, Number.isFinite)).toBe(true);
    // The first ring passes 50 M to the right of the centre: 100 pixels at half an M a pixel.
    const first = g.lines[0]!;
    expect(first[0]).toBeCloseTo(500, 6);
    expect(first[1]).toBeCloseTo(300, 6);
    expect(gridShapes(plane, 0, () => unit, flat)).toEqual({ lines: [], label: null });
  });

  it('chooses the unit of the scale: the visitor\'s, or one that suits the size', () => {
    const bodies = viewsOf([{ ...hole('sgr', M), name: 'Sagittarius A*' }]);
    const prefs = (length: string): Pick<AppServices, 'units'> => ({ units: { value: { length, time: 'auto', mass: 'auto', speed: 'auto', rgHole: null }, peek() { return this.value; }, subscribe: () => () => undefined } });
    expect(lengthUnit(prefs('auto'), 50 * M, bodies).id).toBe('rg');
    expect(lengthUnit(prefs('auto'), 5e5 * M, bodies).id).not.toBe('rg');
    expect(lengthUnit(prefs('km'), 50 * M, bodies).id).toBe('km');
    expect(lengthUnit(prefs('rg'), 5e9 * M, bodies).id).toBe('rg');
    expect(lengthUnit(prefs('no-such-unit'), 50 * M, bodies).id).toBe('rg');
    // With no hole in the scene there is no gravitational radius to count in.
    const au = AU_M / SIM_LENGTH_M;
    expect(lengthUnit(prefs('rg'), 3 * au, viewsOf([star('sun', 1, 4.7e5, [0, 0, 0])])).id).toBe('au');
  });

  it('draws the arrow along the velocity as the camera sees it, as long as the speed scale says', () => {
    const a = arrowShape([80 * M, 0, 0], [0, 1, 0], DRAG_CIRCULAR_PX, [0, 0, 1e9], flat)!;
    expect(a.x1).toBeCloseTo(560, 6);
    expect(a.y1).toBeCloseTo(300, 6);
    expect(a.x2).toBeCloseTo(560, 6);
    expect(a.y2).toBeCloseTo(300 - DRAG_CIRCULAR_PX, 6);
    expect(arrowShape([80 * M, 0, 0], null, 100, null, flat)).toBeNull();
    expect(arrowShape([80 * M, 0, 0], [0, 1, 0], 0, null, flat)).toBeNull();
    expect(arrowShape([80 * M, 0, 0], [0, 1, 0], 100, null, () => null)).toBeNull();
  });

  it('draws the predicted path relative to where the reference body is now, to its very last point', () => {
    const bodies = viewsOf([hole('sgr', M)]);
    const p = createPredictor().predict({ bodies, thrown: star('new', 1, 4.7e5, [60 * M, 0, 0], [-0.1, 0, 0]), refId: 'sgr' });
    expect(p.end).toBe('captured');
    const shifted: Vec3 = [10 * M, -4 * M, 0];
    const lines = pathShapes(p, shifted, flat);
    expect(lines.length).toBe(1);
    const line = lines[0]!;
    expect(line[0]).toBeCloseTo(400 + (60 * M + shifted[0]) / SCALE, 6);
    expect(line[1]).toBeCloseTo(300 - shifted[1] / SCALE, 6);
    const last = p.count - 1;
    expect(line[line.length - 2]).toBeCloseTo(400 + (p.points[3 * last]! + shifted[0]) / SCALE, 6);
    expect(line.length / 2).toBeLessThanOrEqual(702);
  });
});

describe('the throw tool\'s drawing', () => {
  it('shows the grid and the hover mark before a press, and nothing else', () => {
    const t = testApp([{ ...hole('sgr', M), name: 'Sagittarius A*' }], 'sgr', SCALE);
    const s = createThrowSession(t.app);
    s.pointer(hoverAt(560, 300));
    const m = throwOverlay(s, t.app, bodiesOf(t.app.snapshot.peek()));
    expect(m.grid.length).toBeGreaterThan(10);
    expect(m.gridLabel?.text).toMatch(/^Rings every /);
    expect(m.hover).toEqual({ x: 560, y: 300, r: 5 });
    expect({ ...m, grid: [], gridLabel: null, hover: null }).toEqual(EMPTY_MODEL);
    // Standing down, the hover mark goes.
    s.armed.value = false;
    expect(throwOverlay(s, t.app, bodiesOf(t.app.snapshot.peek())).hover).toBeNull();
  });

  it('shows the body, the arrow to the pointer, the path with its markers, and the read-out beside the body', () => {
    const t = testApp([{ ...hole('sgr', M), name: 'Sagittarius A*' }], 'sgr', SCALE);
    const s = createThrowSession(t.app);
    s.pointer(pointer('down', 560, 300));
    s.pointer(pointer('move', 590, 200));
    s.refresh(0);
    const m = throwOverlay(s, t.app, bodiesOf(t.app.snapshot.peek()));
    expect(m.body).toEqual({ x: 560, y: 300, r: 6 });
    expect(m.hover).toBeNull();
    // A free drag: the arrow ends at the pointer.
    expect(m.arrow!.x1).toBeCloseTo(560, 6);
    expect(m.arrow!.x2).toBeCloseTo(590, 4);
    expect(m.arrow!.y2).toBeCloseTo(200, 4);
    expect(m.path.length).toBeGreaterThan(0);
    expect(m.path[0]![0]).toBeCloseTo(560, 6);
    expect(m.markers.some((k) => k.kind === 'periapsis' && /^Closest: about /.test(k.label))).toBe(true);
    expect(m.note).toBe(PATH_LABEL);
    expect(m.readout?.lines[0]).toMatch(/^Speed /);
    // A mouse: the box goes on the side of the body the arrow does not point to.
    expect(m.readout).toMatchObject({ x: 560, y: 300, above: false });
    expect(m.readout!.awayX * (m.arrow!.x2 - m.arrow!.x1) + m.readout!.awayY * (m.arrow!.y2 - m.arrow!.y1)).toBeLessThan(0);
    expect(Math.hypot(m.readout!.awayX, m.readout!.awayY)).toBeCloseTo(1, 12);
    s.cancel();
  });

  it('puts the read-out above a finger, and draws the snapped velocity, not the raw drag', () => {
    const t = testApp([{ ...hole('sgr', M), name: 'Sagittarius A*' }], 'sgr', SCALE);
    const s = createThrowSession(t.app);
    s.snap.value = 'circular';
    const touch = { pointerType: 'touch' as const, pointerId: 9 };
    s.pointer(pointer('down', 560, 300, touch));
    s.pointer(pointer('move', 640, 250, touch));
    const m = throwOverlay(s, t.app, bodiesOf(t.app.snapshot.peek()));
    expect(m.readout).toMatchObject({ x: 640, y: 250, above: true });
    // Snapped to the circular orbit: straight "up" from the body, the circular length.
    expect(m.arrow!.x2).toBeCloseTo(560, 4);
    expect(m.arrow!.y2).toBeCloseTo(300 - DRAG_CIRCULAR_PX, 2);
    s.cancel();
  });

  it('draws the capture ring about the hole, in the plane of the throw, only for a throw that heads inward', () => {
    const t = testApp([{ ...hole('sgr', M), name: 'Sagittarius A*' }], 'sgr', SCALE);
    const s = createThrowSession(t.app);
    // 160 pixels at the hole from 80 M out: faster than circular, so some aim misses.
    s.pointer(pointer('down', 560, 300));
    s.pointer(pointer('move', 400, 300));
    const p = s.preview.peek()!;
    expect(p.aim.capture?.captured).toBe(true);
    const ring = p.aim.capture!.ring!;
    const m = throwOverlay(s, t.app, bodiesOf(t.app.snapshot.peek()));
    expect(m.ring.length).toBe(1);
    // A circle about the hole at (400, 300), its radius the ring's in pixels: the camera looks down on the plane.
    const line = m.ring[0]!;
    for (let i = 0; i < line.length; i += 2) expect(Math.hypot(line[i]! - 400, line[i + 1]! - 300)).toBeCloseTo(ring / SCALE, 4);
    // The arrow's line passes through the hole: inside the ring.
    expect(ring / SCALE).toBeGreaterThan(5);
    // Thrown the other way, no ring.
    s.pointer(pointer('move', 700, 300));
    expect(throwOverlay(s, t.app, bodiesOf(t.app.snapshot.peek())).ring).toEqual([]);
    s.cancel();
  });
});

describe('the select tool\'s drawing', () => {
  it('rings the selected body and the one under the pointer, and shows the selected body\'s velocity handle', () => {
    const R = 80 * M;
    const t = testApp([
      { ...hole('sgr', M), name: 'Sagittarius A*' },
      star('sun', 1, 4.7e5, [R, 0, 0], [0, Math.sqrt(M / R), 0]),
      star('idle', 1, 4.7e5, [-150 * M, 0, 0]),
    ], 'sgr', SCALE);
    const s = createSelectSession(t.app);
    const bodies = bodiesOf(t.app.snapshot.peek());
    expect(selectOverlay(s, t.app, bodies)).toEqual(EMPTY_MODEL);
    s.pointer(hoverAt(100, 300));
    t.store.select('sun');
    const m = selectOverlay(s, t.app, bodies);
    expect(m.highlights).toEqual([{ x: 560, y: 300, r: 14, selected: true }, { x: 100, y: 300, r: 11, selected: false }]);
    expect(m.arrow!.y2).toBeCloseTo(300 - DRAG_CIRCULAR_PX, 2);
    expect(m.handle).toMatchObject({ x: 560, r: 7, hot: false });
    expect(m.handle!.y).toBeCloseTo(300 - DRAG_CIRCULAR_PX, 2);
    // A body at rest has no handle to grab.
    t.store.select('idle');
    const rest = selectOverlay(s, t.app, bodies);
    expect(rest.handle).toBeNull();
    expect(rest.arrow).toBeNull();
    expect(rest.highlights.length).toBe(1);
  });
});

describe('where the read-out box goes (visitor QA, 2026-12-05)', () => {
  const W = 1440;
  const H = 900;
  const palette = { x: 86, y: 54, w: 320, h: 506 };
  const overlaps = (a: { x: number; y: number }, w: number, h: number, b: { x: number; y: number; w: number; h: number }): boolean =>
    a.x < b.x + b.w && a.x + w > b.x && a.y < b.y + b.h && a.y + h > b.y;

  it('keeps out from under a panel: a body just right of the palette, aimed right, gets its box on the right', () => {
    // Aimed right, the preferred side is left (away from the arrow), which is under the palette.
    const r = { x: 440, y: 300, lines: ['Speed'], above: false, awayX: -1, awayY: 0, alt: null };
    const at = readoutPlace(r, 240, 120, W, H, [palette]);
    expect(overlaps(at, 240, 120, palette)).toBe(false);
    expect(at.x).toBeGreaterThan(440);
  });

  it('follows the pointer when the body is off the canvas, instead of sticking in a corner', () => {
    const r = { x: -9000, y: -4000, lines: ['Speed'], above: false, awayX: 1, awayY: 0, alt: { x: 700, y: 400 } };
    const at = readoutPlace(r, 240, 120, W, H, []);
    // Beside the pointer, not over it, and nowhere near the corner.
    expect(Math.hypot(at.x + 120 - 700, at.y + 60 - 400)).toBeLessThan(200);
    expect(overlaps(at, 240, 120, { x: 690, y: 390, w: 20, h: 20 })).toBe(false);
  });

  it('goes by the pointer when the body is hidden under a panel, and never covers the panel', () => {
    // As seen at 1440 by 900: a star moved out to three tidal radii lands under the palette.
    const r = { x: 340, y: 165, lines: ['Speed'], above: false, awayX: -0.99, awayY: -0.16, alt: { x: 620, y: 340 } };
    const at = readoutPlace(r, 290, 122, W, H, [palette]);
    expect(overlaps(at, 290, 122, palette)).toBe(false);
    expect(Math.hypot(at.x + 145 - 620, at.y + 61 - 340)).toBeLessThan(260);
  });

  it('above a finger first, beside it when the top edge leaves no room', () => {
    const r = { x: 200, y: 400, lines: ['Speed'], above: true, awayX: 0, awayY: -1, alt: null };
    const at = readoutPlace(r, 240, 120, 412, 915, []);
    expect(at.y + 120).toBeLessThanOrEqual(400 - 56 + 1e-9);
    const top = readoutPlace({ ...r, y: 60 }, 240, 120, 412, 915, []);
    expect(top.y).toBeGreaterThan(60);
  });
});
