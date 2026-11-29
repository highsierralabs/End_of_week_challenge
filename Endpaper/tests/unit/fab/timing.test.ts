// How long the whole chain takes on a full-size sheet: 2048 x 2048 px with about 2,000 regions.
// The stage timings are printed (run with --silent=false to see them); the assertions only guard
// against a collapse in speed, with a wide margin for a busy machine.

import { describe, expect, it } from 'vitest';
import { applyMask, mergeSpecks, modeFilter } from '../../../src/core/fab/labels';
import { buildInlayKit, buildStepRelief, toStlBinary } from '../../../src/core/fab/solid';
import { svgFilled, svgHatch, svgOutline } from '../../../src/core/fab/svg';
import { countCrossings, tracePartition } from '../../../src/core/fab/trace';
import { type Palette } from '../../../src/core/types';
import { image, marbled, prng } from './helpers';

const palette: Palette = {
  paper: [244, 239, 226],
  inks: ['Indigo', 'Madder', 'Ochre', 'Viridian', 'Black', 'Violet'].map((name, i) => ({ name, rgb: [40 * i, 120, 220 - 30 * i] as const })),
};

describe('timing at 2048 x 2048', () => {
  it('prepares, traces and writes every output in a few seconds', () => {
    const clock = (): number => performance.now();
    const ms: Record<string, number> = {};
    const time = <T>(name: string, run: () => T): T => {
      const t0 = clock();
      const out = run();
      ms[name] = Math.round(clock() - t0);
      return out;
    };

    const source = marbled(2048, 2048, 500, 6, 11);
    const masked = time('applyMask', () => applyMask(source, { kind: 'roundRect', radius: 120, hole: { cx: 200, cy: 200, r: 40 } }));
    const filtered = time('modeFilter r=2', () => modeFilter(masked, 2));
    const img = time('mergeSpecks 80', () => mergeSpecks(filtered, 80));

    const p = time('tracePartition', () => tracePartition(img, { clock }));
    const stages = Object.fromEntries(Object.entries(p.stats.ms).map(([k, v]) => [k, Math.round(v)]));
    let vertices = 0;
    for (const c of p.chains) vertices += c.points.length / 2;
    expect(time('countCrossings', () => countCrossings(p))).toBe(0);

    const sheet = { widthMm: 200, heightMm: 200 };
    const filled = time('svgFilled', () => svgFilled(p, { ...sheet, palette }));
    const outline = time('svgOutline', () => svgOutline(p, sheet));
    const hatch = time('svgHatch 0.5 mm', () => svgHatch(p, { ...sheet, palette, hatch: { spacingMm: 0.5, angleDeg: 45 } }));
    const kit = time('buildInlayKit', () => buildInlayKit(p, { ...sheet, baseMm: 0.6, inlayMm: 0.4 }));
    const relief = time('buildStepRelief', () => buildStepRelief(p, (l) => l % 4, { ...sheet, baseMm: 0.6, stepMm: 0.2 }));
    const stl = time('toStlBinary (relief)', () => toStlBinary(relief.mesh));

    console.log([
      `2048 x 2048: ${p.regions.length} regions, ${p.chains.length} chains, ${p.nodes.length} nodes, ${vertices} vertices`,
      `trace stages (ms): ${JSON.stringify(stages)}; rounds ${p.stats.rounds}; chains per fallback rung ${p.stats.levels.join('/')}`,
      `timings (ms): ${JSON.stringify(ms)}`,
      `svgFilled ${(filled.length / 1024).toFixed(0)} KiB; svgOutline ${(outline.svg.length / 1024).toFixed(0)} KiB, ${outline.report.paths} strokes, travel ${outline.report.travelBeforeMm.toFixed(0)} -> ${outline.report.travelAfterMm.toFixed(0)} mm; svgHatch ${(hatch.svg.length / 1024).toFixed(0)} KiB, ${hatch.report.lines} lines`,
      `kit ${kit.parts.reduce((n, part) => n + part.report.triangles, 0)} triangles in ${kit.parts.length} parts; relief ${relief.report.mesh.triangles} triangles (${kit.report.retriedFaces + relief.report.retriedFaces} faces retried, ${kit.report.faultyFaces + relief.report.faultyFaces} faulty), STL ${(stl.length / 1048576).toFixed(1)} MiB`,
    ].join('\n'));

    expect(p.regions.length).toBeGreaterThan(1500);
    expect(p.regions.length).toBeLessThan(3000);
    expect(kit.report.manifold).toBe(true);
    expect(kit.report.faultyFaces).toBe(0);
    expect(relief.report.mesh.manifold).toBe(true);
    expect(relief.report.faultyFaces).toBe(0);
    expect(outline.report.travelAfterMm).toBeLessThan(outline.report.travelBeforeMm);
    // The target is a few seconds for the trace; it measured well under one.
    expect(ms['tracePartition']!).toBeLessThan(10_000);
    expect(ms['buildInlayKit']! + ms['buildStepRelief']!).toBeLessThan(20_000);
  });

  it('thousands of islands in one region: the hole check stays near-linear', () => {
    // One region with thousands of sibling holes is the hard case for checking that each hole
    // is still inside its region: counting crossings per sibling grows with the cube of their
    // number. The check walks one grid row per hole to the first segment it meets instead.
    const clock = (): number => performance.now();
    const islands = (onRow: number, scattered: number): ReturnType<typeof image> => {
      const img = image(2048, 2048, () => 0);
      for (let k = 0; k < onRow; k++) img.data[1000 * 2048 + 10 + 2 * k] = 1 + (k % 5);
      const rnd = prng(3);
      for (let k = 0; k < scattered; k++) {
        const x = 3 * Math.floor(rnd() * 680) + 2;
        const y = 3 * Math.floor(rnd() * 330) + 2;
        img.data[y * 2048 + x] = 1 + (k % 5);
      }
      return img;
    };
    const lines: string[] = [];
    const verify: number[] = [];
    for (const [onRow, scattered] of [[500, 2000], [1000, 2000], [1000, 20000]] as const) {
      const p = tracePartition(islands(onRow, scattered), { clock });
      const holes = p.regions[0]!.holes.length;
      expect(holes).toBeGreaterThan(onRow + scattered * 0.9);
      expect(countCrossings(p)).toBe(0);
      verify.push(p.stats.ms['verify']!);
      lines.push(`${onRow} islands on one row + ${scattered} scattered (${holes} holes in one region): verify ${Math.round(p.stats.ms['verify']!)} ms, trace ${Math.round(Object.values(p.stats.ms).reduce((a, b) => a + b, 0))} ms`);
      // Stated bound: under a second for the check, a few seconds for the trace. Measured: tens
      // of milliseconds for the check.
      expect(p.stats.ms['verify']!).toBeLessThan(1000);
      expect(Object.values(p.stats.ms).reduce((a, b) => a + b, 0)).toBeLessThan(5000);
      if (scattered === 2000 && onRow === 500) {
        const sheet = { widthMm: 200, heightMm: 200 };
        const t0 = clock();
        const kit = buildInlayKit(p, { ...sheet, baseMm: 0.6, inlayMm: 0.4 });
        const t1 = clock();
        const relief = buildStepRelief(p, (l) => l % 3, { ...sheet, baseMm: 0.6, stepMm: 0.2 });
        const t2 = clock();
        lines.push(`  inlay kit ${Math.round(t1 - t0)} ms, relief ${Math.round(t2 - t1)} ms`);
        // Islands of one pixel never meet corner to corner here, so welding changes nothing.
        expect(kit.report.manifold).toBe(true);
        expect(kit.report.weldedBadEdges).toBe(0);
        expect(kit.report.faultyFaces).toBe(0);
        expect(relief.report.mesh.manifold).toBe(true);
        expect(relief.report.mesh.weldedBadEdges).toBe(0);
        expect(t2 - t0).toBeLessThan(10_000);
      }
    }
    // Doubling the islands on the row must not quadruple the check (it did before, and worse).
    expect(verify[1]!).toBeLessThan(3 * verify[0]! + 100);

    // The extreme: every other pixel of every other row is an island, 262,144 of them.
    const dotted = tracePartition(image(1024, 1024, (x, y) => (x % 2 === 1 && y % 2 === 1 ? 1 : 0)), { clock });
    expect(dotted.regions.length).toBe(262145);
    lines.push(`1024 x 1024 dotted with 262,144 islands: verify ${Math.round(dotted.stats.ms['verify']!)} ms, trace ${Math.round(Object.values(dotted.stats.ms).reduce((a, b) => a + b, 0))} ms`);
    expect(dotted.stats.ms['verify']!).toBeLessThan(10_000);
    console.log(lines.join('\n'));
  });
});
