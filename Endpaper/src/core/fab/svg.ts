// SVG writers for a traced partition, all in millimetres on the sheet size the caller gives:
// filled regions in a layer per ink (print, vinyl, paper cutting, laser inlay), every boundary
// drawn once in a pen-friendly order (plotter outline), and hatch fills per ink (plotter colour).

import { BARE, type Palette, type Rgb } from '../types';
import { EXTERIOR, ringPoints, type Partition, type Ring } from './trace';

export interface SheetSize {
  /** Physical width of the whole image in mm; x is scaled by `widthMm / partition.width`. */
  readonly widthMm: number;
  /** Physical height of the whole image in mm. */
  readonly heightMm: number;
}

export interface SvgFilledOptions extends SheetSize {
  readonly palette: Palette;
  /** Also write the bare-paper regions, as a layer under the inks. Default false. */
  readonly includeBare?: boolean;
  /** Put a paper-coloured rectangle over the whole sheet under everything. Default false. */
  readonly paperRect?: boolean;
  readonly title?: string;
}

export interface SvgOutlineOptions extends SheetSize {
  /** Stroke width in mm. Default 0.3. */
  readonly strokeMm?: number;
  /** Draw the outline of the sheet too (the chains that border the exterior). Default true. */
  readonly frame?: boolean;
  /** Stroke colour. Default black. */
  readonly stroke?: string;
  readonly title?: string;
}

export interface OutlineReport {
  /** Chains drawn; each exactly once. */
  readonly chains: number;
  /** `<path>` elements, one per pen-down stroke: chains that follow on without a gap are joined. */
  readonly paths: number;
  /** Total pen-down length in mm. */
  readonly drawnMm: number;
  /** Pen-up travel in mm, starting from the sheet origin, with the chains in stored order. */
  readonly travelBeforeMm: number;
  /** The same after greedy ordering. */
  readonly travelAfterMm: number;
}

export interface HatchStyle {
  /** Distance between neighbouring hatch lines in mm. */
  readonly spacingMm: number;
  /** Direction of the lines in degrees, clockwise on the sheet from the +x axis. */
  readonly angleDeg: number;
}

export interface SvgHatchOptions extends SheetSize {
  readonly palette: Palette;
  /**
   * One style for every ink, or a list indexed like `palette.inks`; a null or missing entry
   * leaves that ink unhatched.
   */
  readonly hatch: HatchStyle | readonly (HatchStyle | null | undefined)[];
  /** Hatch the bare-paper regions too, with this style. Default: not hatched. */
  readonly bare?: HatchStyle | null;
  /** Stroke width in mm. Default 0.3. */
  readonly strokeMm?: number;
  /** Drop hatch lines shorter than this, which only blot. Default 0 (keep all). */
  readonly minLengthMm?: number;
  readonly title?: string;
}

export interface HatchInkReport {
  /** Ink index, or BARE. */
  readonly label: number;
  readonly name: string;
  readonly lines: number;
  readonly drawnMm: number;
  /** Area of this ink's regions in mm^2; `drawnMm` is close to `areaMm2 / spacingMm`. */
  readonly areaMm2: number;
}

export interface HatchReport {
  readonly lines: number;
  readonly drawnMm: number;
  readonly inks: readonly HatchInkReport[];
}

/** Coordinates are written as thousandths of a millimetre: one micron, three decimals. */
const UNIT = 1000;

function num(k: number): string {
  if (k === 0) return '0';
  const a = Math.abs(k);
  const whole = Math.floor(a / UNIT);
  const frac = a % UNIT;
  let s = String(whole);
  if (frac !== 0) s += '.' + String(frac).padStart(3, '0').replace(/0+$/, '');
  return k < 0 ? '-' + s : s;
}

function mm(value: number): string {
  return num(Math.round(value * UNIT));
}

function hex(rgb: Rgb): string {
  let s = '#';
  for (const c of rgb) s += Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0');
  return s;
}

/**
 * Text made safe for an XML attribute or element. Names come from the user, and one character
 * that XML 1.0 forbids (a control character, U+FFFE, U+FFFF, half of a surrogate pair) makes a
 * strict parser reject the whole file: those are dropped, along with the C1 controls. Tabs and
 * line ends become spaces, as a parser would make them inside an attribute anyway.
 */
function escapeXml(s: string): string {
  let out = '';
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c === 0x9 || c === 0xa || c === 0xd) out += ' ';
    else if (c < 0x20 || (c >= 0x7f && c <= 0x9f) || (c >= 0xd800 && c <= 0xdfff) || c === 0xfffe || c === 0xffff) continue;
    else if (ch === '&') out += '&amp;';
    else if (ch === '<') out += '&lt;';
    else if (ch === '>') out += '&gt;';
    else if (ch === '"') out += '&quot;';
    else out += ch;
  }
  return out;
}

/** The part of an id taken from a name: a-z, 0-9 and '-' only, whatever the name contains. */
function slug(s: string): string {
  const t = s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return t.length > 0 ? t : 'ink';
}

function open(sheet: SheetSize, title: string | undefined): string {
  const w = mm(sheet.widthMm);
  const h = mm(sheet.heightMm);
  let s = '<?xml version="1.0" encoding="UTF-8"?>\n';
  s += '<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"';
  s += ` width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">\n`;
  if (title !== undefined) s += `<title>${escapeXml(title)}</title>\n`;
  return s;
}

function layer(id: string, label: string, attrs: string): string {
  return `<g id="${id}" inkscape:label="${escapeXml(label)}" inkscape:groupmode="layer" ${attrs}>\n`;
}

function inkName(palette: Palette, label: number): string {
  if (label === BARE) return 'Paper';
  return palette.inks[label]?.name ?? `Ink ${label + 1}`;
}

function inkColour(palette: Palette, label: number): string {
  if (label === BARE) return hex(palette.paper);
  const ink = palette.inks[label];
  return ink ? hex(ink.rgb) : '#808080';
}

/** The labels present in the partition: inks in index order, then BARE. */
function labelsPresent(p: Partition): number[] {
  const seen = new Set<number>();
  for (const r of p.regions) seen.add(r.label);
  return [...seen].sort((a, b) => a - b);
}

/**
 * One closed subpath. Relative moves are differences of the rounded absolute positions, so the
 * rounding never accumulates and two regions that share a chain write the same vertices.
 */
function closedSubpath(pts: Float64Array, sx: number, sy: number): string {
  const n = pts.length >> 1;
  let s = '';
  let px = 0;
  let py = 0;
  let moves = 0;
  for (let i = 0; i < n; i++) {
    const x = Math.round(pts[2 * i]! * sx * UNIT);
    const y = Math.round(pts[2 * i + 1]! * sy * UNIT);
    if (i === 0) {
      s = `M${num(x)} ${num(y)}l`;
    } else {
      if (x === px && y === py) continue;
      s += `${num(x - px)} ${num(y - py)} `;
      moves++;
    }
    px = x;
    py = y;
  }
  // A ring smaller than a micron has nothing left to draw.
  return moves < 2 ? '' : s.trimEnd() + 'z';
}

/**
 * Filled regions, one layer per ink and one `<path fill-rule="evenodd">` per region (outer ring
 * and holes as subpaths), no strokes. Neighbouring regions share their boundary vertices exactly.
 */
export function svgFilled(p: Partition, opts: SvgFilledOptions): string {
  const sx = opts.widthMm / p.width;
  const sy = opts.heightMm / p.height;
  const parts: string[] = [open(opts, opts.title)];
  if (opts.paperRect) {
    parts.push(layer('paper', 'Paper', `fill="${hex(opts.palette.paper)}" stroke="none"`));
    parts.push(`<rect x="0" y="0" width="${mm(opts.widthMm)}" height="${mm(opts.heightMm)}"/>\n</g>\n`);
  }
  const order = labelsPresent(p).filter((l) => l !== BARE);
  if (opts.includeBare && p.regions.some((r) => r.label === BARE)) order.unshift(BARE);
  for (const label of order) {
    const name = inkName(opts.palette, label);
    const id = label === BARE ? 'bare-paper' : `ink-${label}-${slug(name)}`;
    parts.push(layer(id, label === BARE ? 'Bare paper' : name, `fill="${inkColour(opts.palette, label)}" stroke="none"`));
    for (const region of p.regions) {
      if (region.label !== label) continue;
      let d = closedSubpath(ringPoints(p.chains, region.outer), sx, sy);
      for (const hole of region.holes) d += closedSubpath(ringPoints(p.chains, hole), sx, sy);
      parts.push(`<path fill-rule="evenodd" d="${d}"/>\n`);
    }
    parts.push('</g>\n');
  }
  parts.push('</svg>\n');
  return parts.join('');
}

/**
 * Greedy tour over polylines: from the pen position always take the nearest unused end, start
 * or finish. Returns the order and, per polyline, whether it is drawn backwards.
 */
function greedyTour(
  startX: Float64Array, startY: Float64Array, endX: Float64Array, endY: Float64Array,
): { order: Int32Array; flip: Uint8Array } {
  const n = startX.length;
  const order = new Int32Array(n);
  const flip = new Uint8Array(n);
  if (n === 0) return { order, flip };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, startX[i]!, endX[i]!);
    minY = Math.min(minY, startY[i]!, endY[i]!);
    maxX = Math.max(maxX, startX[i]!, endX[i]!);
    maxY = Math.max(maxY, startY[i]!, endY[i]!);
  }
  // About two end points per bucket.
  const cell = Math.max(1e-6, Math.sqrt(Math.max(1e-12, (maxX - minX) * (maxY - minY)) / n));
  const gw = Math.min(2048, Math.floor((maxX - minX) / cell) + 1);
  const gh = Math.min(2048, Math.floor((maxY - minY) / cell) + 1);
  const cw = (maxX - minX) / gw || 1;
  const chh = (maxY - minY) / gh || 1;
  const side = Math.min(cw, chh);
  const cellX = (x: number): number => Math.min(gw - 1, Math.max(0, Math.floor((x - minX) / cw)));
  const cellY = (y: number): number => Math.min(gh - 1, Math.max(0, Math.floor((y - minY) / chh)));
  const buckets: number[][] = [];
  for (let i = 0; i < gw * gh; i++) buckets.push([]);
  for (let i = 0; i < n; i++) {
    buckets[cellY(startY[i]!) * gw + cellX(startX[i]!)]!.push(i * 2);
    buckets[cellY(endY[i]!) * gw + cellX(endX[i]!)]!.push(i * 2 + 1);
  }
  const used = new Uint8Array(n);
  let x = 0;
  let y = 0;
  let best = -1;
  let bestD = Infinity;
  const scan = (bx: number, by: number): void => {
    if (bx < 0 || by < 0 || bx >= gw || by >= gh) return;
    const list = buckets[by * gw + bx]!;
    for (let i = 0; i < list.length; i++) {
      const ref = list[i]!;
      if (used[ref >> 1] === 1) {
        // Forget ends of polylines already drawn, so buckets empty out as the tour goes on.
        list[i] = list[list.length - 1]!;
        list.pop();
        i--;
        continue;
      }
      const px = (ref & 1) === 0 ? startX[ref >> 1]! : endX[ref >> 1]!;
      const py = (ref & 1) === 0 ? startY[ref >> 1]! : endY[ref >> 1]!;
      const d = (px - x) * (px - x) + (py - y) * (py - y);
      if (d < bestD || (d === bestD && ref < best)) {
        bestD = d;
        best = ref;
      }
    }
  };
  const reach = Math.max(gw, gh);
  for (let k = 0; k < n; k++) {
    const cx = cellX(x);
    const cy = cellY(y);
    best = -1;
    bestD = Infinity;
    for (let r = 0; r <= reach; r++) {
      // Everything in ring r is at least (r - 1) cells away; stop once that cannot beat the best.
      if (best >= 0 && (r - 1) * side > Math.sqrt(bestD)) break;
      if (r === 0) {
        scan(cx, cy);
        continue;
      }
      for (let i = cx - r; i <= cx + r; i++) {
        scan(i, cy - r);
        scan(i, cy + r);
      }
      for (let j = cy - r + 1; j <= cy + r - 1; j++) {
        scan(cx - r, j);
        scan(cx + r, j);
      }
    }
    const i = best >> 1;
    used[i] = 1;
    order[k] = i;
    flip[i] = best & 1;
    x = (best & 1) === 0 ? endX[i]! : startX[i]!;
    y = (best & 1) === 0 ? endY[i]! : startY[i]!;
  }
  return { order, flip };
}

/**
 * Every chain once, as unfilled strokes for a pen plotter, ordered greedily (nearest next end,
 * either direction) to shorten pen-up travel. Travel is counted from the sheet origin to the
 * first stroke and between strokes; the return home is not counted.
 */
export function svgOutline(p: Partition, opts: SvgOutlineOptions): { svg: string; report: OutlineReport } {
  const sx = opts.widthMm / p.width;
  const sy = opts.heightMm / p.height;
  const drawFrame = opts.frame !== false;
  const lines: Int32Array[] = [];
  for (const c of p.chains) {
    if (!drawFrame && (c.left === EXTERIOR || c.right === EXTERIOR)) continue;
    const n = c.points.length >> 1;
    const k = new Int32Array(n * 2);
    for (let i = 0; i < n; i++) {
      k[2 * i] = Math.round(c.points[2 * i]! * sx * UNIT);
      k[2 * i + 1] = Math.round(c.points[2 * i + 1]! * sy * UNIT);
    }
    lines.push(k);
  }
  const n = lines.length;
  const startX = new Float64Array(n);
  const startY = new Float64Array(n);
  const endX = new Float64Array(n);
  const endY = new Float64Array(n);
  let drawn = 0;
  for (let i = 0; i < n; i++) {
    const k = lines[i]!;
    startX[i] = k[0]! / UNIT;
    startY[i] = k[1]! / UNIT;
    endX[i] = k[k.length - 2]! / UNIT;
    endY[i] = k[k.length - 1]! / UNIT;
    for (let j = 2; j < k.length; j += 2) drawn += Math.hypot(k[j]! - k[j - 2]!, k[j + 1]! - k[j - 1]!) / UNIT;
  }
  let before = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < n; i++) {
    before += Math.hypot(startX[i]! - x, startY[i]! - y);
    x = endX[i]!;
    y = endY[i]!;
  }

  const { order, flip } = greedyTour(startX, startY, endX, endY);
  const parts: string[] = [open(opts, opts.title)];
  parts.push(layer('outline', 'Outline', `fill="none" stroke="${escapeXml(opts.stroke ?? '#000000')}" stroke-width="${mm(opts.strokeMm ?? 0.3)}" stroke-linecap="round" stroke-linejoin="round"`));
  let after = 0;
  let paths = 0;
  let d = '';
  let moves = 0;
  let px = 0;
  let py = 0;
  let penX = 0;
  let penY = 0;
  const flush = (): void => {
    // A stroke shorter than a micron leaves no move behind; it is not worth a pen-down.
    if (moves > 0) {
      parts.push(`<path d="${d.trimEnd()}"/>\n`);
      paths++;
    }
    d = '';
    moves = 0;
  };
  for (let o = 0; o < n; o++) {
    const i = order[o]!;
    const k = lines[i]!;
    const count = k.length >> 1;
    const back = flip[i] === 1;
    const fx = k[back ? k.length - 2 : 0]!;
    const fy = k[back ? k.length - 1 : 1]!;
    after += Math.hypot(fx / UNIT - penX, fy / UNIT - penY);
    // A stroke that starts where the pen already is continues the same path: no pen lift.
    if (d === '' || fx !== px || fy !== py) {
      flush();
      d = `M${num(fx)} ${num(fy)}l`;
      px = fx;
      py = fy;
    }
    for (let j = 1; j < count; j++) {
      const at = back ? count - 1 - j : j;
      const qx = k[2 * at]!;
      const qy = k[2 * at + 1]!;
      if (qx === px && qy === py) continue;
      d += `${num(qx - px)} ${num(qy - py)} `;
      moves++;
      px = qx;
      py = qy;
    }
    penX = px / UNIT;
    penY = py / UNIT;
  }
  flush();
  parts.push('</g>\n</svg>\n');
  return {
    svg: parts.join(''),
    report: { chains: n, paths, drawnMm: drawn, travelBeforeMm: before, travelAfterMm: after },
  };
}

/**
 * Hatch fills for a pen plotter: per ink a layer of parallel lines clipped to that ink's regions
 * by even-odd scanline clipping against their rings. Rows alternate direction (boustrophedon) so
 * the pen snakes across the sheet instead of flying back.
 */
export function svgHatch(p: Partition, opts: SvgHatchOptions): { svg: string; report: HatchReport } {
  const sx = opts.widthMm / p.width;
  const sy = opts.heightMm / p.height;
  const minLength = Math.max(0, opts.minLengthMm ?? 0);
  const parts: string[] = [open(opts, opts.title)];
  const inks: HatchInkReport[] = [];
  let totalLines = 0;
  let totalDrawn = 0;

  for (const label of labelsPresent(p)) {
    const style = label === BARE ? opts.bare : 'spacingMm' in opts.hatch ? opts.hatch : opts.hatch[label];
    if (!style || !(style.spacingMm > 0)) continue;
    const name = inkName(opts.palette, label);
    const spacing = style.spacingMm;
    const cos = Math.cos((style.angleDeg * Math.PI) / 180);
    const sin = Math.sin((style.angleDeg * Math.PI) / 180);

    // In the rotated frame the hatch lines are v = (k + 1/2) * spacing; u runs along them.
    const rowOf: number[] = [];
    const uOf: number[] = [];
    let area = 0;
    for (const region of p.regions) {
      if (region.label !== label) continue;
      area += region.area * sx * sy;
      const rings: Ring[] = [region.outer, ...region.holes];
      for (const ring of rings) {
        const pts = ringPoints(p.chains, ring);
        const n = pts.length >> 1;
        let x1 = pts[2 * n - 2]! * sx;
        let y1 = pts[2 * n - 1]! * sy;
        let u1 = x1 * cos + y1 * sin;
        let v1 = y1 * cos - x1 * sin;
        for (let i = 0; i < n; i++) {
          x1 = pts[2 * i]! * sx;
          y1 = pts[2 * i + 1]! * sy;
          const u2 = x1 * cos + y1 * sin;
          const v2 = y1 * cos - x1 * sin;
          if (v1 !== v2) {
            const lo = Math.floor(Math.min(v1, v2) / spacing - 0.5) - 1;
            const hi = Math.ceil(Math.max(v1, v2) / spacing - 0.5) + 1;
            for (let k = lo; k <= hi; k++) {
              const v = (k + 0.5) * spacing;
              // Half-open rule: a line through a vertex is counted for exactly one of its edges,
              // so every row crosses each closed ring an even number of times.
              if (v1 > v === v2 > v) continue;
              rowOf.push(k);
              uOf.push(u1 + ((v - v1) * (u2 - u1)) / (v2 - v1));
            }
          }
          u1 = u2;
          v1 = v2;
        }
      }
    }

    const index = new Int32Array(rowOf.length);
    for (let i = 0; i < index.length; i++) index[i] = i;
    index.sort((a, b) => rowOf[a]! - rowOf[b]! || uOf[a]! - uOf[b]!);

    const body: string[] = [];
    let lines = 0;
    let drawn = 0;
    let rowNumber = 0;
    let i = 0;
    while (i < index.length) {
      const row = rowOf[index[i]!]!;
      let j = i;
      while (j < index.length && rowOf[index[j]!] === row) j++;
      // Pair the crossings; spans that meet end to end (regions touching at a point) are joined.
      const spans: number[] = [];
      for (let k = i; k + 1 < j; k += 2) {
        const a = uOf[index[k]!]!;
        const b = uOf[index[k + 1]!]!;
        if (spans.length > 0 && a - spans[spans.length - 1]! <= 1e-9) spans[spans.length - 1] = b;
        else spans.push(a, b);
      }
      i = j;
      const v = (row + 0.5) * spacing;
      let d = '';
      const count = spans.length >> 1;
      for (let s = 0; s < count; s++) {
        // Odd rows run backwards, last span first.
        const at = (rowNumber & 1) === 0 ? s : count - 1 - s;
        let ua = spans[2 * at]!;
        let ub = spans[2 * at + 1]!;
        if (ub - ua < minLength || ub <= ua) continue;
        if ((rowNumber & 1) === 1) [ua, ub] = [ub, ua];
        const ax = Math.round((ua * cos - v * sin) * UNIT);
        const ay = Math.round((ua * sin + v * cos) * UNIT);
        const bx = Math.round((ub * cos - v * sin) * UNIT);
        const by = Math.round((ub * sin + v * cos) * UNIT);
        d += `M${num(ax)} ${num(ay)}L${num(bx)} ${num(by)}`;
        lines++;
        drawn += Math.abs(ub - ua);
      }
      if (d !== '') {
        body.push(`<path d="${d}"/>\n`);
        rowNumber++;
      }
    }

    const id = label === BARE ? 'hatch-bare-paper' : `hatch-${label}-${slug(name)}`;
    parts.push(layer(id, label === BARE ? 'Bare paper' : name, `fill="none" stroke="${inkColour(opts.palette, label)}" stroke-width="${mm(opts.strokeMm ?? 0.3)}" stroke-linecap="round"`));
    parts.push(body.join(''));
    parts.push('</g>\n');
    inks.push({ label, name, lines, drawnMm: drawn, areaMm2: area });
    totalLines += lines;
    totalDrawn += drawn;
  }
  parts.push('</svg>\n');
  return { svg: parts.join(''), report: { lines: totalLines, drawnMm: totalDrawn, inks } };
}
