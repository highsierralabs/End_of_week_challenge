// Turns a traced label image into files for making the paper real: SVG for a plotter or a
// cutter, STL for a 3D printer. It runs in a worker because tracing ten thousand regions takes
// seconds, and the page should stay alive meanwhile.

import { uncross } from '../core/corners';
import { applyMask, labelCounts, mergeSpecks, modeFilter, type MaskShape } from '../core/fab/labels';
import { buildInlayKit, buildStepRelief, toStlBinary } from '../core/fab/solid';
import { svgFilled, svgHatch, svgOutline, type HatchStyle } from '../core/fab/svg';
import { tracePartition } from '../core/fab/trace';
import { zipStore, type ZipEntry } from '../core/fab/zip';
import { oklch, toHex } from '../core/inks';
import { BARE, OUTSIDE, type LabelImage, type Palette } from '../core/types';

export type MakeKind = 'outline' | 'hatch' | 'layers' | 'inlay' | 'relief';

export interface MakeRequest {
  kind: MakeKind;
  width: number;
  height: number;
  labels: Uint8Array;
  palette: Palette;
  widthMm: number;
  heightMm: number;
  shape: MaskShape;
  /** Features thinner than about this many pixels are smoothed away. */
  modeRadius: number;
  /** Islands smaller than this many pixels are given to their neighbour. */
  minArea: number;
  /** Solids: thickness of the plain base, of the coloured layer, and of one step, in mm. */
  baseMm: number;
  inlayMm: number;
  stepMm: number;
}

export type MakeReply =
  | { type: 'progress'; text: string }
  | { type: 'error'; message: string }
  | {
    type: 'done';
    fileName: string;
    mime: string;
    bytes: Uint8Array<ArrayBuffer>;
    /** The label image the file was made from, after cleaning: what the visitor will get. */
    preview: Uint8Array;
    /** Height level of each label (relief only), for shading the preview. */
    levels: number[] | null;
    report: string[];
  };

const post = (m: MakeReply, transfer: Transferable[] = []): void => {
  (self as unknown as { postMessage(m: MakeReply, t: Transferable[]): void }).postMessage(m, transfer);
};

const text = (s: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(s) as Uint8Array<ArrayBuffer>;
const mm = (v: number): string => (Math.round(v * 10) / 10).toString();
const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ink';

function inkName(palette: Palette, label: number): string {
  return label === BARE ? 'Paper' : palette.inks[label]?.name ?? `Ink ${label + 1}`;
}

function inkHex(palette: Palette, label: number): string {
  return toHex(label === BARE ? palette.paper : palette.inks[label]?.rgb ?? [128, 128, 128]);
}

function run(req: MakeRequest): void {
  const { palette, widthMm, heightMm } = req;
  let img: LabelImage = { width: req.width, height: req.height, data: req.labels };
  post({ type: 'progress', text: 'Clearing away what is too fine to make…' });
  img = applyMask(img, req.shape);
  if (req.modeRadius >= 1) img = modeFilter(img, req.modeRadius);
  if (req.minArea > 1) img = mergeSpecks(img, req.minArea);
  // No four shapes may meet at a point: as solids they would touch along a line with no thickness.
  // Opening a corner can cut an island off, so the islands are merged again, and so on round
  // until nothing changes (in practice the second round finds nothing to do).
  let corners = uncross(img);
  img = corners.image;
  for (let round = 0; round < 4 && corners.changed > 0 && req.minArea > 1; round++) {
    img = mergeSpecks(img, req.minArea);
    corners = uncross(img);
    img = corners.image;
  }
  const counts = labelCounts(img);
  const used: number[] = [];
  for (let l = 0; l < 256; l++) if (l !== OUTSIDE && counts[l]! > 0) used.push(l);

  post({ type: 'progress', text: 'Tracing the outlines…' });
  const part = tracePartition(img, { smooth: 4, simplify: 0.2 });
  const inks = used.filter((l) => l !== BARE).length;
  const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
  const report: string[] = [`${mm(widthMm)} × ${mm(heightMm)} mm`,
    `${count(part.regions.length, 'shape', 'shapes')} in ${count(inks, 'ink', 'inks')}${used.includes(BARE) ? ' and the bare paper' : ''}`];
  const pxMm = widthMm / img.width;
  let levels: number[] | null = null;
  let fileName = 'endpaper.svg';
  let mime = 'image/svg+xml';
  let bytes: Uint8Array<ArrayBuffer>;

  switch (req.kind) {
    case 'outline': {
      post({ type: 'progress', text: 'Ordering the lines for the pen…' });
      const out = svgOutline(part, { widthMm, heightMm, strokeMm: 0.3, frame: true, title: 'Endpaper: outlines' });
      report.push(`${count(out.report.paths, 'stroke', 'strokes')} of the pen, ${mm(out.report.drawnMm / 1000)} m of line`,
        `Pen-up travel ${mm(out.report.travelAfterMm / 1000)} m (it would be ${mm(out.report.travelBeforeMm / 1000)} m unordered)`,
        'Every boundary is drawn once, never twice.');
      bytes = text(out.svg);
      fileName = 'endpaper-outlines.svg';
      break;
    }
    case 'hatch': {
      post({ type: 'progress', text: 'Hatching each colour…' });
      // Darker inks get closer lines; each ink its own direction, so layers read apart.
      const angles = [45, -45, 0, 90, 20, -20, 65, -65];
      const hatch: (HatchStyle | null)[] = palette.inks.map((ink, i) => ({
        spacingMm: Math.round((0.5 + 1.4 * Math.min(1, Math.max(0, oklch(ink.rgb).l))) * 10) / 10,
        angleDeg: angles[i % angles.length]!,
      }));
      const out = svgHatch(part, { widthMm, heightMm, palette, hatch, strokeMm: 0.3, minLengthMm: 0.4, title: 'Endpaper: hatched' });
      report.push(`${out.report.lines} lines, ${mm(out.report.drawnMm / 1000)} m in all`);
      for (const k of out.report.inks) if (k.lines) report.push(`${k.name}: ${k.lines} lines, ${mm(k.drawnMm / 1000)} m`);
      report.push('One layer for each pen. The paper itself is left bare.');
      bytes = text(out.svg);
      fileName = 'endpaper-hatched.svg';
      break;
    }
    case 'layers': {
      const svg = svgFilled(part, { widthMm, heightMm, palette, includeBare: true, paperRect: false, title: 'Endpaper: layers' });
      report.push('One layer for each colour; neighbouring shapes share their edges exactly, with no gap and no overlap.',
        'No allowance is made for the width of a cut.');
      bytes = text(svg);
      fileName = 'endpaper-layers.svg';
      break;
    }
    case 'inlay': {
      post({ type: 'progress', text: 'Raising the solids…' });
      const kit = buildInlayKit(part, { widthMm, heightMm, baseMm: req.baseMm, inlayMm: req.inlayMm });
      const files: ZipEntry[] = [];
      const lines = [
        'Endpaper: inlay tile', '',
        `Size ${mm(widthMm)} x ${mm(heightMm)} mm, ${mm(req.baseMm + req.inlayMm)} mm thick.`,
        `A plain base ${mm(req.baseMm)} mm thick carries a coloured layer ${mm(req.inlayMm)} mm thick.`,
        'Load every STL together as the parts of one object, keeping their positions,',
        'and give each part its own filament. The parts sit flush and do not overlap.', '',
        'Part, colour, volume:',
      ];
      let n = 0;
      for (const p of kit.parts) {
        const name = p.kind === 'base' ? 'base' : `${String(++n).padStart(2, '0')}-${slug(inkName(palette, p.label))}`;
        files.push({ name: `${name}.stl`, data: toStlBinary(p.mesh, `Endpaper ${name}`) });
        lines.push(`  ${name}.stl  ${p.kind === 'base' ? '(any colour)' : inkHex(palette, p.label)}  ${mm(p.report.volume / 1000)} cm3`);
      }
      const sound = kit.report.manifold && kit.report.weldedBadEdges === 0 && kit.report.faultyFaces === 0;
      lines.push('', 'Checked by computation, with points that coincide joined as a slicer joins them:',
        `every edge of every part is shared by exactly two faces (${sound ? 'yes' : `NO: ${kit.report.weldedBadEdges} edges are not, and ${kit.report.faultyFaces} shapes were left out`});`,
        `the coloured parts together fill ${mm(kit.report.inlayVolumeMm3 / 1000)} cm3 of the layer's ${mm(kit.report.expectedInlayVolumeMm3 / 1000)} cm3.`,
        'Not checked: that it prints. Nobody has printed this file.');
      files.push({ name: 'README.txt', data: text(lines.join('\r\n')) });
      report.push(`${kit.parts.length} parts: a base and one for each colour`,
        `Every part a closed solid: ${sound ? 'yes' : 'no'}`,
        `Coloured parts fill ${mm(kit.report.inlayVolumeMm3 / 1000)} of ${mm(kit.report.expectedInlayVolumeMm3 / 1000)} cm³`);
      if (kit.report.weldedBadEdges) report.push(`${kit.report.weldedBadEdges} edges where a part touches itself: a slicer may complain there.`);
      if (kit.report.faultyFaces) report.push(`${kit.report.faultyFaces} shapes could not be faced and were left out; try a bolder setting.`);
      bytes = zipStore(files);
      fileName = 'endpaper-inlay.zip';
      mime = 'application/zip';
      break;
    }
    case 'relief': {
      post({ type: 'progress', text: 'Raising the tile…' });
      // Paper lowest, then the inks from the darkest up, so the lightest colours stand proud.
      const order = used.filter((l) => l !== BARE).sort((a, b) => oklch(palette.inks[a]!.rgb).l - oklch(palette.inks[b]!.rgb).l);
      if (used.includes(BARE)) order.unshift(BARE);
      const levelOf = new Map<number, number>(order.map((l, i) => [l, i]));
      levels = new Array<number>(256).fill(0);
      for (const [l, i] of levelOf) levels[l] = i;
      const relief = buildStepRelief(part, levelOf, { widthMm, heightMm, baseMm: req.baseMm, stepMm: req.stepMm });
      const lines = [
        'Endpaper: stepped tile', '',
        `Size ${mm(widthMm)} x ${mm(heightMm)} mm. One solid, for a printer with a single nozzle.`,
        'Each colour of the paper stands at its own height. Print with a layer height that divides',
        `the step (${mm(req.stepMm)} mm) and change filament at each height below.`, '',
        'Start with, then change at:',
      ];
      order.forEach((l, i) => {
        lines.push(i === 0
          ? `  from the bed      ${inkName(palette, l)} ${inkHex(palette, l)}`
          : `  at Z = ${mm(req.baseMm + (i - 1) * req.stepMm).padEnd(5)} mm  ${inkName(palette, l)} ${inkHex(palette, l)}`);
      });
      const whole = relief.report.mesh.manifold && relief.report.weldedBadEdges === 0 && relief.report.faultyFaces === 0;
      lines.push('', 'Checked by computation, with points that coincide joined as a slicer joins them:',
        `every edge is shared by exactly two faces (${whole ? 'yes' : `NO: ${relief.report.weldedBadEdges} edges are not, and ${relief.report.faultyFaces} shapes were left flat`});`,
        `volume ${mm(relief.report.mesh.volume / 1000)} cm3 against ${mm(relief.report.expectedVolumeMm3 / 1000)} cm3 expected.`,
        'Not checked: that it prints. Nobody has printed this file.');
      report.push(order.length > 1
        ? `One solid, ${order.length} heights from ${mm(req.baseMm)} to ${mm(req.baseMm + (order.length - 1) * req.stepMm)} mm`
        : `One solid, ${mm(req.baseMm)} mm high`,
        `Closed solid: ${whole ? 'yes' : 'no'}`,
        `Volume ${mm(relief.report.mesh.volume / 1000)} cm³ (expected ${mm(relief.report.expectedVolumeMm3 / 1000)})`);
      if (relief.report.weldedBadEdges) report.push(`${relief.report.weldedBadEdges} edges where the solid touches itself: a slicer may complain there.`);
      if (relief.report.faultyFaces) report.push(`${relief.report.faultyFaces} shapes could not be faced and were left flat; try a bolder setting.`);
      bytes = zipStore([
        { name: 'tile.stl', data: toStlBinary(relief.mesh, 'Endpaper stepped tile') },
        { name: 'README.txt', data: text(lines.join('\r\n')) },
      ]);
      fileName = 'endpaper-stepped-tile.zip';
      mime = 'application/zip';
      break;
    }
  }
  report.push(`Lines thinner than about ${mm(Math.max(1, req.modeRadius) * pxMm)} mm are smoothed away`);
  if (corners.left) report.push(`${corners.left} corners where four shapes meet at a point could not be opened.`);
  const preview = img.data.slice();
  post({ type: 'done', fileName, mime, bytes, preview, levels, report }, [bytes.buffer, preview.buffer]);
}

self.onmessage = (e: MessageEvent<MakeRequest>): void => {
  try {
    run(e.data);
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
