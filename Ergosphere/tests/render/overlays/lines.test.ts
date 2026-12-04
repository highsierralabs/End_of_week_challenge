// The overlay's line builder: projection, cutting to the picture, the running length that keeps
// a dash pattern unbroken, and the dash table the shader reads.
import { describe, expect, it } from 'vitest';
import { createFlatView, setFlatView } from '../../../src/render/bodies/view';
import { OVERLAY_KEYS, OVERLAY_STYLES } from '../../../src/ui/kit/overlays';
import { CLIP_MARGIN, DASH_SLOTS, LineBatch, dashCover, writeDash } from '../../../src/render/overlays/lines';
import { DASH_STYLES, LINE_FRAG, LINE_VERT, SHELL_FRAG, SHELL_VERT } from '../../../src/render/overlays/overlays.glsl';
import { frameAt, makeCamera } from '../bodies/helpers';

/** A camera at the origin looking along -z, 1000 by 500 pixels. */
const view = (): ReturnType<typeof createFlatView> => setFlatView(createFlatView(), makeCamera([0, 0, 0]), frameAt(), 1000, 500);

describe('a polyline in three dimensions', () => {
  it('lands where the camera sees it, with its length on screen as the running length', () => {
    const v = view();
    const batch = new LineBatch(4);
    batch.reset(v);
    batch.pen(0.1, 0.2, 0.3, 0.8, 5, 0.75);
    batch.moveTo(0, 0, -10);
    batch.lineTo(10 * v.tanX * 0.5, 0, -10, 0.5);
    batch.lineTo(10 * v.tanX * 0.5, 10 * v.tanY * 0.5, -10);
    expect(batch.count).toBe(2);
    expect(Array.from(batch.seg.subarray(0, 8))).toEqual([500, 250, 750, 250, 750, 250, 750, 375]);
    // 250 pixels across, then 125 up: the second piece starts where the first ended.
    expect(Array.from(batch.run.subarray(0, 2))).toEqual([0, 250]);
    expect(Array.from(batch.run.subarray(4, 6))).toEqual([250, 375]);
    // Opacity: the pen's, times the fade given at each end.
    expect(batch.run[2]).toBeCloseTo(0.8, 6);
    expect(batch.run[3]).toBeCloseTo(0.4, 6);
    expect(batch.run[6]).toBeCloseTo(0.4, 6);
    expect(Array.from(batch.look.subarray(0, 4)).map((x) => Math.round(x * 10) / 10)).toEqual([0.1, 0.2, 0.3, 5]);
    expect(batch.wide[0]).toBe(0.75);
  });

  it('is cut at the edge of the picture and behind the camera, and stays finite', () => {
    const v = view();
    const batch = new LineBatch();
    batch.reset(v);
    batch.pen(1, 1, 1, 1, 0, 1);
    // From straight ahead to a point behind the camera and to the right.
    batch.moveTo(0, 0, -10);
    batch.lineTo(40, 0, 10);
    expect(batch.count).toBe(1);
    expect(batch.seg[0]).toBe(500);
    // It leaves through the right edge, the margin beyond it.
    expect(batch.seg[2]).toBeCloseTo(500 + 500 * CLIP_MARGIN, 3);
    expect(batch.seg[3]).toBeCloseTo(250, 6);
    for (let i = 0; i < 4; i++) expect(Number.isFinite(batch.seg[i]!)).toBe(true);
    // Wholly behind, wholly off to one side: nothing.
    batch.moveTo(1, 1, 5);
    batch.lineTo(-3, 2, 9);
    batch.moveTo(100, 0, -1);
    batch.lineTo(200, 5, -1);
    expect(batch.count).toBe(1);
    // A piece through the camera itself is dropped, not divided by zero.
    batch.moveTo(0, 0, -1);
    batch.lineTo(0, 0, 1);
    for (let i = 0; i < batch.count * 4; i++) expect(Number.isFinite(batch.seg[i]!)).toBe(true);
  });

  it('keeps the running length going when a ring leaves the picture and comes back', () => {
    const v = view();
    const batch = new LineBatch();
    batch.reset(v);
    batch.pen(1, 1, 1, 1, 1, 1);
    // A zigzag whose middle piece is off screen above.
    batch.moveTo(-1, 0, -10);
    batch.lineTo(0, 0, -10);
    batch.lineTo(0, 100, -10);
    batch.lineTo(1, 100, -10);
    batch.lineTo(1, 0, -10);
    batch.lineTo(2, 0, -10);
    const runs = Array.from({ length: batch.count }, (_, i) => [batch.run[i * 4]!, batch.run[i * 4 + 1]!]);
    for (let i = 1; i < runs.length; i++) expect(runs[i]![0]).toBeCloseTo(runs[i - 1]![1]!, 3);
    expect(runs[0]![0]).toBe(0);
    // A new moveTo starts again from zero.
    batch.moveTo(0, 0, -10);
    batch.lineTo(1, 0, -10);
    expect(batch.run[(batch.count - 1) * 4]).toBe(0);
  });

  it('grows without losing what it holds, and draws in pixels too', () => {
    const v = view();
    const batch = new LineBatch(2);
    batch.reset(v);
    batch.pen(1, 0, 0, 1, 0, 0.5);
    batch.circle2(100, 100, 10, 32);
    expect(batch.count).toBe(32);
    expect(batch.seg.length).toBeGreaterThanOrEqual(32 * 4);
    expect(Array.from(batch.seg.subarray(0, 2))).toEqual([110, 100]);
    // Closed: the last piece ends where the first began; its running length is the perimeter of the polygon.
    expect(batch.seg[31 * 4 + 2]).toBeCloseTo(110, 4);
    expect(batch.seg[31 * 4 + 3]).toBeCloseTo(100, 4);
    expect(batch.run[31 * 4 + 1]).toBeCloseTo(32 * 2 * 10 * Math.sin(Math.PI / 32), 3);
    batch.circle2(0, 0, 0);
    expect(batch.count).toBe(32);
    batch.reset(v);
    expect(batch.count).toBe(0);
  });
});

describe('dash patterns', () => {
  it('are written as running sums padded with the period', () => {
    const table = new Float32Array(DASH_STYLES * DASH_SLOTS);
    writeDash(table, 0, [], 1);
    writeDash(table, 1, [7, 4], 1);
    writeDash(table, 2, [9, 3, 2, 3], 2);
    writeDash(table, 3, [12, 3, 2, 3, 2, 3], 1);
    expect(Array.from(table.subarray(0, 8))).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(Array.from(table.subarray(8, 16))).toEqual([7, 11, 11, 11, 11, 11, 11, 0]);
    expect(Array.from(table.subarray(16, 24))).toEqual([18, 24, 28, 34, 34, 34, 34, 0]);
    expect(Array.from(table.subarray(24, 32))).toEqual([12, 15, 17, 20, 22, 25, 25, 0]);
  });

  it('cover a dash and not a gap, repeat, and soften over a pixel', () => {
    const table = new Float32Array(DASH_STYLES * DASH_SLOTS);
    writeDash(table, 0, [], 1);
    writeDash(table, 1, [9, 3, 2, 3], 1);
    for (const run of [0, 5, 1e4]) expect(dashCover(table, 0, run)).toBe(1);
    // Dash 0 to 9, gap to 12, dash to 14, gap to 17.
    expect(dashCover(table, 1, 4)).toBe(1);
    expect(dashCover(table, 1, 10.5)).toBe(0);
    expect(dashCover(table, 1, 13)).toBe(1);
    expect(dashCover(table, 1, 15.5)).toBe(0);
    expect(dashCover(table, 1, 17 * 20 + 4)).toBe(1);
    expect(dashCover(table, 1, 17 * 20 + 10.5)).toBe(0);
    // Half covered exactly on an edge, from either side and across the wrap.
    expect(dashCover(table, 1, 9)).toBeCloseTo(0.5, 12);
    expect(dashCover(table, 1, 12)).toBeCloseTo(0.5, 12);
    expect(dashCover(table, 1, 17)).toBeCloseTo(0.5, 12);
    expect(dashCover(table, 1, 16.75)).toBeCloseTo(0.25, 12);
    // Over one period the covered length is the dashes' length.
    let covered = 0;
    for (let i = 0; i < 17000; i++) covered += dashCover(table, 1, (i + 0.5) / 1000) / 1000;
    expect(covered).toBeCloseTo(11, 2);
  });

  it('give every overlay of the legend its own pattern, and the table has room for all', () => {
    expect(OVERLAY_KEYS.length + 1).toBeLessThanOrEqual(DASH_STYLES);
    const table = new Float32Array(DASH_STYLES * DASH_SLOTS);
    OVERLAY_KEYS.forEach((key, i) => writeDash(table, i + 1, OVERLAY_STYLES[key].dash, 1));
    const seen = new Set<string>();
    OVERLAY_KEYS.forEach((key, i) => {
      const row = Array.from(table.subarray((i + 1) * DASH_SLOTS, (i + 2) * DASH_SLOTS)).join(',');
      expect(seen.has(row)).toBe(false);
      seen.add(row);
      expect(OVERLAY_STYLES[key].dash.length).toBeLessThanOrEqual(6);
    });
  });

  it('are read by a shader that declares the same table', () => {
    expect(LINE_FRAG).toContain(`uniform float u_dash[${DASH_STYLES * DASH_SLOTS}];`);
    expect(LINE_FRAG).toContain('float dashCover(float run, int style)');
    for (const source of [LINE_VERT, LINE_FRAG, SHELL_VERT, SHELL_FRAG]) {
      expect(source.startsWith('#version 300 es')).toBe(true);
      expect(source).toContain('precision highp float;');
    }
    // After tone mapping: nothing here touches HDR radiance or the scene's depth.
    expect(LINE_FRAG).not.toContain('gl_FragDepth');
    expect(SHELL_FRAG).not.toContain('gl_FragDepth');
  });
});
