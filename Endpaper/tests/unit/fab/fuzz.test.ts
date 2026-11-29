// Random small sheets through the whole chain: noise, blocks and diagonal bands, with scattered
// OUTSIDE pixels (holes in the sheet, pieces that touch at corners) and bare paper. Small images
// make the worst cases dense, and every check can be brute force. Seeded, so a failure repeats;
// FUZZ_N, FUZZ_SEED and FUZZ_SIDE (largest side in px) widen the search by hand.

import { describe, expect, it } from 'vitest';
import { buildInlayKit, buildStepRelief } from '../../../src/core/fab/solid';
import { svgFilled, svgHatch, svgOutline } from '../../../src/core/fab/svg';
import { countCrossings, tracePartition, type Partition } from '../../../src/core/fab/trace';
import { BARE, OUTSIDE, type LabelImage, type Palette } from '../../../src/core/types';
import { bruteCrossings, chainUses, coverageProblems, image, nonOutside, parsePath, polyArea, polyLength, prng, regionRings } from './helpers';

const palette: Palette = { paper: [255, 255, 255], inks: [] };

function randomImage(rnd: () => number, maxSide: number): LabelImage {
  const w = 1 + Math.floor(rnd() * maxSide);
  const h = 1 + Math.floor(rnd() * maxSide);
  const labels = 1 + Math.floor(rnd() * 5);
  const pOutside = rnd() < 0.5 ? 0 : rnd() * 0.4;
  const pBare = rnd() < 0.5 ? 0 : rnd() * 0.3;
  const style = Math.floor(rnd() * 3);
  const scale = 1 + Math.floor(rnd() * 4);
  const cells = new Map<number, number>();
  return image(w, h, (x, y) => {
    let label: number;
    if (style === 0) label = Math.floor(rnd() * labels);
    else {
      const key = Math.floor(x / scale) * 100 + Math.floor(y / scale) + (style === 2 ? Math.floor((x + y) / (scale + 1)) * 10000 : 0);
      if (!cells.has(key)) cells.set(key, Math.floor(rnd() * labels));
      label = cells.get(key)!;
    }
    const r = rnd();
    if (r < pOutside) return OUTSIDE;
    if (r < pOutside + pBare) return BARE;
    return label;
  });
}

function show(img: LabelImage): string {
  const rows: string[] = [];
  for (let y = 0; y < img.height; y++) {
    let s = '';
    for (let x = 0; x < img.width; x++) {
      const v = img.data[y * img.width + x]!;
      s += v === BARE ? '.' : v === OUTSIDE ? '#' : v.toString(16);
    }
    rows.push(s);
  }
  return JSON.stringify(rows);
}

/** Faces for which earcut needed a second attempt, over the whole run. */
let retried = 0;
let faces = 0;

/**
 * The length of hatch actually written for each layer, read back from the path data, against
 * the area it should fill. A row of hatch samples the chord of a shape across one strip of
 * width `spacing`; summed, length times spacing differs from the area by at most half the
 * spacing times the perimeter (the total variation of the chord), plus the rounding to microns.
 */
function hatchProblems(p: Partition, svg: string, styles: { ink: { spacingMm: number }; bare: { spacingMm: number } }): string[] {
  const problems: string[] = [];
  const layers = new Map<number, { length: number; lines: number }>();
  const re = /<g id="hatch-([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/g>/g;
  for (let m = re.exec(svg); m !== null; m = re.exec(svg)) {
    const label = m[1] === 'bare-paper' ? BARE : Number(/^(\d+)-/.exec(m[1]!)![1]);
    let length = 0;
    let lines = 0;
    const paths = /<path d="([^"]*)"\/>/g;
    for (let q = paths.exec(m[2]!); q !== null; q = paths.exec(m[2]!)) {
      for (const seg of parsePath(q[1]!)) {
        length += polyLength(seg, false);
        lines++;
      }
    }
    layers.set(label, { length, lines });
  }
  const labels = new Set(p.regions.map((r) => r.label));
  for (const label of labels) {
    const layer = layers.get(label);
    if (!layer) {
      problems.push(`no hatch layer for label ${label}`);
      continue;
    }
    const spacing = label === BARE ? styles.bare.spacingMm : styles.ink.spacingMm;
    let area = 0;
    let perimeter = 0;
    for (const r of p.regions) {
      if (r.label !== label) continue;
      for (const ring of regionRings(p, r)) {
        area += polyArea(ring);
        perimeter += polyLength(ring, true);
      }
    }
    const slack = 0.5 * spacing * perimeter + 0.002 * spacing * layer.lines + 1e-9;
    if (Math.abs(layer.length * spacing - area) > slack) {
      problems.push(`label ${label}: ${layer.length.toFixed(3)} mm of hatch at ${spacing} mm for ${area.toFixed(3)} mm2 (slack ${slack.toFixed(3)})`);
    }
  }
  if (layers.size !== labels.size) problems.push('a hatch layer for a label that has no region');
  return problems;
}

/** Everything that must hold, as a list of what does not. */
function problemsOf(img: LabelImage, p: Partition, smooth: number, simplify: number): string[] {
  const problems = new Set<string>();
  const uses = chainUses(p);
  p.chains.forEach((c, i) => {
    if (uses.forward[i] !== (c.right < 0 ? 0 : 1) || uses.reversed[i] !== (c.left < 0 ? 0 : 1)) problems.add('a chain is not walked once per side');
  });
  let total = 0;
  let pixels = 0;
  for (const r of p.regions) {
    let area = 0;
    regionRings(p, r).forEach((poly, k) => {
      const a = polyArea(poly);
      if (k === 0 ? a <= 0 : a >= 0) problems.add('a ring turns the wrong way');
      area += a;
    });
    if (Math.abs(area - r.area) > 1e-6 * (1 + area)) problems.add('a region area disagrees with its rings');
    total += area;
    pixels += r.pixels;
  }
  if (pixels !== nonOutside(img)) problems.add('pixel counts do not sum to the sheet');
  let outline = 0;
  for (const piece of p.outline) outline += piece.area;
  if (Math.abs(total - outline) > 1e-6 * (1 + outline)) problems.add('regions do not sum to the outline');
  if (countCrossings(p) !== 0) problems.add('crossings (grid test)');
  let segments = 0;
  for (const c of p.chains) segments += c.points.length / 2 - 1;
  if (segments <= 3000 && bruteCrossings(p) !== 0) problems.add('crossings (brute force)');
  // Sampled at every pixel centre, masked or not: the regions cover the traced sheet exactly
  // once and nothing else, and the traced sheet is the image's sheet to within the stated reach
  // (pixel edges: exactly; up to four passes: one pixel plus the tolerance; beyond: not stated).
  const raw = smooth === 0 && simplify === 0;
  const reach = raw ? 0 : smooth <= 4 ? Math.ceil(simplify) + 1 : -1;
  for (const problem of coverageProblems(img, p, reach, raw)) problems.add(problem);
  if (p.regions.length === 0) return [...problems];

  const sheet = { widthMm: img.width, heightMm: img.height };
  const kit = buildInlayKit(p, { ...sheet, baseMm: 0.5, inlayMm: 0.5 });
  if (!kit.report.manifold) problems.add('a kit part is not a closed manifold');
  if (kit.report.faultyFaces > 0) problems.add('a kit face could not be triangulated cleanly');
  retried += kit.report.retriedFaces;
  faces += p.regions.length + p.outline.length;
  for (const part of kit.parts) {
    if (Math.abs(part.report.volume - part.expectedVolumeMm3) > 1e-4 * part.expectedVolumeMm3) problems.add('a kit part has the wrong volume');
    if (part.report.degenerate > 0) problems.add('a kit part has degenerate triangles');
  }
  if (Math.abs(kit.report.inlayVolumeMm3 - kit.report.expectedInlayVolumeMm3) > 1e-4 * kit.report.expectedInlayVolumeMm3) problems.add('the kit does not fill the tile');
  const relief = buildStepRelief(p, (l) => (l === BARE ? 0 : (l * 7) % 4), { ...sheet, baseMm: 0.5, stepMm: 0.25 });
  if (!relief.report.mesh.manifold) problems.add('the relief is not a closed manifold');
  if (relief.report.faultyFaces > 0) problems.add('a relief face could not be triangulated cleanly');
  if (Math.abs(relief.report.mesh.volume - relief.report.expectedVolumeMm3) > 1e-4 * relief.report.expectedVolumeMm3) problems.add('the relief has the wrong volume');
  if (relief.report.mesh.degenerate > 0) problems.add('the relief has degenerate triangles');

  svgFilled(p, { ...sheet, palette, includeBare: true });
  const outlineSvg = svgOutline(p, sheet);
  if (outlineSvg.report.chains !== p.chains.length) problems.add('the outline writer skipped a chain');
  const styles = { ink: { spacingMm: 0.37, angleDeg: 33 }, bare: { spacingMm: 0.5, angleDeg: 0 } };
  const hatch = svgHatch(p, { ...sheet, palette, hatch: styles.ink, bare: styles.bare });
  for (const problem of hatchProblems(p, hatch.svg, styles)) problems.add(problem);
  let reported = 0;
  for (const ink of hatch.report.inks) reported += ink.drawnMm;
  if (Math.abs(reported - hatch.report.drawnMm) > 1e-9 * (1 + reported)) problems.add('the hatch report does not add up');
  return [...problems];
}

describe('random sheets', () => {
  it('trace, solids and SVG hold up on every one', () => {
    const rnd = prng(Number(process.env['FUZZ_SEED'] ?? 20261128));
    const count = Number(process.env['FUZZ_N'] ?? 120);
    const maxSide = Number(process.env['FUZZ_SIDE'] ?? 22);
    const settings = [[0, 0], [4, 0.2], [12, 2], [40, 6], [0, 3], [2, 1], [3, 9]] as const;
    const failures: string[] = [];
    let weakened = 0;
    for (let i = 0; i < count && failures.length < 3; i++) {
      const img = randomImage(rnd, maxSide);
      for (const [smooth, simplify] of settings) {
        const p = tracePartition(img, { smooth, simplify });
        weakened += p.stats.levels.slice(1).reduce((a, b) => a + b, 0);
        const problems = problemsOf(img, p, smooth, simplify);
        if (problems.length > 0) failures.push(`sheet ${i}, smooth ${smooth}, simplify ${simplify}: ${problems.join('; ')}\n${show(img)}`);
      }
    }
    console.log(`${count} sheets, ${faces} faces triangulated, ${retried} needed a second attempt, ${weakened} chains fell back`);
    expect(failures).toEqual([]);
    // The settings are harsh enough that the fallback really is exercised.
    expect(weakened).toBeGreaterThan(0);
  }, 3_600_000);
});
