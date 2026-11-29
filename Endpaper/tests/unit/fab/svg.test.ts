// The SVG writers: millimetre geometry that reads back to the partition's areas, every chain
// drawn once by the outline writer, and hatch lines that cover each ink's area at the given spacing.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyMask } from '../../../src/core/fab/labels';
import { svgFilled, svgHatch, svgOutline } from '../../../src/core/fab/svg';
import { EXTERIOR, tracePartition, type Partition } from '../../../src/core/fab/trace';
import { BARE, type Palette } from '../../../src/core/types';
import { blobs, fromRows, image, marbled, parsePath, polyArea, polyLength, regionRings } from './helpers';

const palette: Palette = {
  paper: [244, 239, 226],
  inks: [
    { name: 'Indigo', rgb: [38, 52, 110] },
    { name: 'Rose & Madder', rgb: [190, 60, 70] },
    { name: 'Ochre <deep>', rgb: [200, 150, 40] },
    { name: 'Viridian', rgb: [30, 120, 100] },
    { name: 'Lamp "black"', rgb: [20, 20, 24] },
    { name: 'Indigo', rgb: [80, 90, 160] },
  ],
};

interface Group {
  id: string;
  label: string;
  attrs: string;
  paths: Array<{ attrs: string; d: string }>;
  body: string;
}

function unescape(s: string): string {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}

const python = spawnSync('python', ['--version'], { encoding: 'utf8' });
const hasPython = !python.error && python.status === 0;

/**
 * A small well-formedness check, enough for what the writers emit: only characters XML 1.0
 * allows, one root, balanced tags, quoted attributes without duplicates, and no entity other
 * than the predefined ones. Returns what is wrong.
 */
function wellFormed(xml: string): string[] {
  const problems: string[] = [];
  for (const ch of xml) {
    const c = ch.codePointAt(0)!;
    const legal = c === 0x9 || c === 0xa || c === 0xd || (c >= 0x20 && c <= 0xd7ff) || (c >= 0xe000 && c <= 0xfffd) || c >= 0x10000;
    if (!legal) problems.push(`character U+${c.toString(16)} is not allowed in XML`);
  }
  const text = (s: string): void => {
    for (const m of s.matchAll(/&[^;&]{0,10};?/g)) {
      if (!['&amp;', '&lt;', '&gt;', '&quot;', '&apos;'].includes(m[0])) problems.push(`bad entity ${m[0]}`);
    }
  };
  const declaration = /^<\?xml version="1\.0" encoding="UTF-8"\?>\s*/.exec(xml);
  let at = declaration ? declaration[0].length : 0;
  const tag = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*="[^"<]*")*)\s*(\/?)>/y;
  const stack: string[] = [];
  let roots = 0;
  while (at < xml.length) {
    if (xml[at] === '<') {
      tag.lastIndex = at;
      const m = tag.exec(xml);
      if (!m) {
        problems.push(`malformed tag: ${xml.slice(at, at + 60)}`);
        break;
      }
      const seen = new Set<string>();
      for (const a of m[3]!.matchAll(/\s+([A-Za-z_][\w:.-]*)="([^"<]*)"/g)) {
        if (seen.has(a[1]!)) problems.push(`attribute ${a[1]} given twice`);
        seen.add(a[1]!);
        text(a[2]!);
      }
      if (m[1] === '/') {
        if (stack.pop() !== m[2]) problems.push(`</${m[2]}> closes nothing`);
      } else {
        if (stack.length === 0) roots++;
        if (m[4] !== '/') stack.push(m[2]!);
      }
      at = tag.lastIndex;
    } else {
      const next = xml.indexOf('<', at);
      const run = xml.slice(at, next < 0 ? xml.length : next);
      if (stack.length === 0 && run.trim() !== '') problems.push('text outside the root element');
      text(run);
      at = next < 0 ? xml.length : next;
    }
  }
  if (stack.length > 0) problems.push(`<${stack[stack.length - 1]}> is never closed`);
  if (roots !== 1) problems.push(`${roots} root elements`);
  return problems;
}

function parseSvg(svg: string): { widthMm: number; heightMm: number; viewBox: number[]; groups: Group[] } {
  const root = /<svg [^>]*width="([\d.]+)mm" height="([\d.]+)mm" viewBox="([^"]+)"/.exec(svg)!;
  const groups: Group[] = [];
  const re = /<g id="([^"]+)" inkscape:label="([^"]*)" inkscape:groupmode="layer" ([^>]*)>([\s\S]*?)<\/g>/g;
  for (let m = re.exec(svg); m !== null; m = re.exec(svg)) {
    const paths: Group['paths'] = [];
    const pr = /<path ([^>]*?)d="([^"]*)"\/>/g;
    for (let q = pr.exec(m[4]!); q !== null; q = pr.exec(m[4]!)) paths.push({ attrs: q[1]!, d: q[2]! });
    groups.push({ id: m[1]!, label: unescape(m[2]!), attrs: m[3]!, paths, body: m[4]! });
  }
  return { widthMm: Number(root[1]), heightMm: Number(root[2]), viewBox: root[3]!.split(' ').map(Number), groups };
}

/** Is the point inside the region (even-odd over its rings)? */
function inRegion(rings: Float64Array[], x: number, y: number): boolean {
  let inside = false;
  for (const pts of rings) {
    const n = pts.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = pts[2 * i]!;
      const yi = pts[2 * i + 1]!;
      const xj = pts[2 * j]!;
      const yj = pts[2 * j + 1]!;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

const micron = (v: number): number => Math.round(v * 1000);

describe('svgFilled', () => {
  const img = applyMask(blobs(160, 120, 12, 6, 3), { kind: 'roundRect', radius: 18, hole: { cx: 30, cy: 30, r: 7 } });
  const p = tracePartition(img);
  const sheet = { widthMm: 80, heightMm: 60 };
  const scale = 0.5;

  it('is sized in millimetres with one layer per ink', () => {
    const svg = svgFilled(p, { ...sheet, palette, title: 'Test & <title>' });
    const doc = parseSvg(svg);
    expect(doc.widthMm).toBe(80);
    expect(doc.heightMm).toBe(60);
    expect(doc.viewBox).toEqual([0, 0, 80, 60]);
    expect(svg).toContain('<title>Test &amp; &lt;title&gt;</title>');
    expect(svg).toContain('xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"');
    const labels = [...new Set(p.regions.map((r) => r.label))].sort((a, b) => a - b);
    expect(doc.groups.length).toBe(labels.length);
    doc.groups.forEach((g, i) => {
      const label = labels[i]!;
      expect(g.id.startsWith(`ink-${label}-`)).toBe(true);
      expect(g.label).toBe(palette.inks[label]!.name);
      expect(g.attrs).toContain('stroke="none"');
      const [r, gr, b] = palette.inks[label]!.rgb;
      const hex = '#' + [r, gr, b].map((c) => c.toString(16).padStart(2, '0')).join('');
      expect(g.attrs).toContain(`fill="${hex}"`);
      expect(g.paths.length).toBe(p.regions.filter((region) => region.label === label).length);
      for (const path of g.paths) expect(path.attrs).toContain('fill-rule="evenodd"');
    });
    // Ids are unique even though two inks share a name.
    expect(new Set(doc.groups.map((g) => g.id)).size).toBe(doc.groups.length);
    // Names are escaped; the markup has no raw ampersand or angle bracket from them.
    expect(svg).toContain('inkscape:label="Rose &amp; Madder"');
    expect(svg).toContain('inkscape:label="Ochre &lt;deep&gt;"');
    expect(svg).toContain('inkscape:label="Lamp &quot;black&quot;"');
    // Numbers are short: never more than three decimals.
    expect(/\d\.\d{4,}/.test(svg)).toBe(false);
    // Path data is plain decimals: no exponents, nothing that is not a number.
    for (const g of doc.groups) for (const path of g.paths) expect(/^[MlLz\d. -]+$/.test(path.d)).toBe(true);
  });

  it('path data reads back to each region\'s area', () => {
    const doc = parseSvg(svgFilled(p, { ...sheet, palette }));
    let total = 0;
    for (const g of doc.groups) {
      const label = Number(/^ink-(\d+)-/.exec(g.id)![1]);
      const regions = p.regions.filter((r) => r.label === label);
      g.paths.forEach((path, i) => {
        const region = regions[i]!;
        const polys = parsePath(path.d);
        expect(polys.length).toBe(1 + region.holes.length);
        let area = 0;
        let length = 0;
        polys.forEach((poly, k) => {
          const a = polyArea(poly);
          // The outer ring is clockwise on screen (positive), holes run the other way.
          if (k === 0) expect(a).toBeGreaterThan(0);
          else expect(a).toBeLessThan(0);
          area += a;
          length += polyLength(poly, true);
        });
        const want = region.area * scale * scale;
        // Each vertex is rounded to a micron, which can shift an edge by half of that.
        expect(Math.abs(area - want)).toBeLessThanOrEqual(0.001 * length + 1e-9);
        total += area;
      });
    }
    let outline = 0;
    for (const piece of p.outline) outline += piece.area * scale * scale;
    expect(Math.abs(total - outline)).toBeLessThan(1e-3 * outline);
  });

  it('neighbours write the same vertices: every shared edge appears once each way', () => {
    const q = tracePartition(blobs(120, 90, 9, 6, 8));
    const doc = parseSvg(svgFilled(q, { widthMm: 60, heightMm: 45, palette }));
    const edges = new Map<string, number>();
    for (const g of doc.groups) {
      for (const path of g.paths) {
        for (const poly of parsePath(path.d)) {
          const n = poly.length / 2;
          for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            const key = `${micron(poly[2 * i]!)},${micron(poly[2 * i + 1]!)}>${micron(poly[2 * j]!)},${micron(poly[2 * j + 1]!)}`;
            edges.set(key, (edges.get(key) ?? 0) + 1);
          }
        }
      }
    }
    let unmatched = 0;
    for (const [key, count] of edges) {
      expect(count).toBe(1);
      const [a, b] = key.split('>') as [string, string];
      if (edges.has(`${b}>${a}`)) continue;
      // An edge with no twin must lie on the frame of the sheet.
      const [ax, ay] = a.split(',').map(Number) as [number, number];
      const [bx, by] = b.split(',').map(Number) as [number, number];
      const onFrame = (ax === bx && (ax === 0 || ax === 60000)) || (ay === by && (ay === 0 || ay === 45000));
      if (!onFrame) unmatched++;
    }
    expect(unmatched).toBe(0);
  });

  it('writes bare paper and a paper rectangle only on request', () => {
    const img2 = image(40, 30, (x, y) => (x < 10 ? BARE : (x + y) % 17 < 9 ? 0 : 1));
    const q = tracePartition(img2);
    const plain = parseSvg(svgFilled(q, { widthMm: 40, heightMm: 30, palette }));
    expect(plain.groups.map((g) => g.id)).toEqual(['ink-0-indigo', 'ink-1-rose-madder']);
    const full = parseSvg(svgFilled(q, { widthMm: 40, heightMm: 30, palette, includeBare: true, paperRect: true }));
    expect(full.groups.map((g) => g.id)).toEqual(['paper', 'bare-paper', 'ink-0-indigo', 'ink-1-rose-madder']);
    expect(full.groups[0]!.body).toContain('<rect x="0" y="0" width="40" height="30"/>');
    expect(full.groups[0]!.attrs).toContain('fill="#f4efe2"');
    expect(full.groups[1]!.attrs).toContain('fill="#f4efe2"');
    let bare = 0;
    for (const path of full.groups[1]!.paths) for (const poly of parsePath(path.d)) bare += polyArea(poly);
    expect(Math.abs(bare - 300)).toBeLessThan(0.5);
  });

  it('ink names with characters XML forbids still give a well-formed file', () => {
    const hostile: Palette = {
      paper: [250, 250, 250],
      inks: [
        { name: 'A\u0001B', rgb: [1, 2, 3] },
        { name: 'tab\there\nand a line end', rgb: [4, 5, 6] },
        { name: 'bell\u0007 nul\u0000 esc\u001b del\u007f nel\u0085', rgb: [7, 8, 9] },
        { name: 'bad￾￿ lone\ud800surrogate, good 🌊 wave', rgb: [10, 11, 12] },
        { name: '<&">\'', rgb: [13, 14, 15] },
        { name: '\u0002\u0003', rgb: [16, 17, 18] },
      ],
    };
    const q = tracePartition(image(36, 24, (x, y) => (Math.floor(x / 6) + Math.floor(y / 12)) % 6));
    const sheet2 = { widthMm: 36, heightMm: 24 };
    const title = 'Sheet\u0000 one\u001f <draft> & "final"';
    const files = [
      svgFilled(q, { ...sheet2, palette: hostile, includeBare: true, paperRect: true, title }),
      svgOutline(q, { ...sheet2, title, stroke: 'red"\u0001' }).svg,
      svgHatch(q, { ...sheet2, palette: hostile, hatch: { spacingMm: 1, angleDeg: 30 }, title }).svg,
    ];
    for (const svg of files) {
      expect(wellFormed(svg)).toEqual([]);
      for (const g of parseSvg(svg).groups) expect(/^[a-z][a-z0-9-]*$/.test(g.id)).toBe(true);
    }
    const labels = parseSvg(files[0]!).groups.filter((g) => g.id.startsWith('ink-')).map((g) => g.label);
    expect(labels).toEqual([
      'AB',
      'tab here and a line end',
      'bell nul esc del nel',
      'bad lonesurrogate, good 🌊 wave',
      '<&">\'',
      '',
    ]);
    expect(files[0]).toContain('<title>Sheet one &lt;draft&gt; &amp; &quot;final&quot;</title>');
    expect(files[1]).toContain('stroke="red&quot;"');
  });

  it.skipIf(!hasPython)('a strict XML parser (Python expat) accepts the files and reads the names back', () => {
    const hostile: Palette = {
      paper: [250, 250, 250],
      inks: [{ name: 'A\u0001B <&"> ￾\ud800 café 🌊', rgb: [1, 2, 3] }, { name: 'tab\there', rgb: [4, 5, 6] }],
    };
    const q = tracePartition(image(24, 16, (x) => (x < 12 ? 0 : 1)));
    const sheet2 = { widthMm: 24, heightMm: 16 };
    const dir = mkdtempSync(join(tmpdir(), 'endpaper-svg-'));
    try {
      const names = ['filled.svg', 'outline.svg', 'hatch.svg'];
      writeFileSync(join(dir, names[0]!), svgFilled(q, { ...sheet2, palette: hostile, title: 'T\u0000 & <t>' }), 'utf8');
      writeFileSync(join(dir, names[1]!), svgOutline(q, sheet2).svg, 'utf8');
      writeFileSync(join(dir, names[2]!), svgHatch(q, { ...sheet2, palette: hostile, hatch: { spacingMm: 1, angleDeg: 0 } }).svg, 'utf8');
      const script = join(dir, 'check.py');
      writeFileSync(script, [
        'import json, sys',
        'import xml.dom.minidom as minidom',
        'out = {}',
        'for path in sys.argv[1:]:',
        '    doc = minidom.parse(path)',
        '    ns = "http://www.inkscape.org/namespaces/inkscape"',
        '    out[path[-10:]] = [g.getAttributeNS(ns, "label") for g in doc.getElementsByTagName("g")]',
        'sys.stdout.write(json.dumps(out))',
        '',
      ].join('\n'));
      const run = spawnSync('python', [script, ...names.map((n) => join(dir, n))], { encoding: 'utf8' });
      expect(run.stderr).toBe('');
      expect(run.status).toBe(0);
      const read = Object.values(JSON.parse(run.stdout) as Record<string, string[]>);
      expect(read[0]).toEqual(['AB <&">  café 🌊', 'tab here']);
      expect(read[1]).toEqual(['Outline']);
      expect(read[2]).toEqual(['AB <&">  café 🌊', 'tab here']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('scales x and y separately', () => {
    const q = tracePartition(fromRows(['0011', '0011']), { smooth: 0, simplify: 0 });
    const doc = parseSvg(svgFilled(q, { widthMm: 10, heightMm: 3, palette }));
    const corners = (d: string): string[] => {
      const poly = parsePath(d)[0]!;
      const out: string[] = [];
      for (let i = 0; i < poly.length; i += 2) out.push(`${poly[i]},${poly[i + 1]}`);
      return out.sort();
    };
    expect(corners(doc.groups[0]!.paths[0]!.d)).toEqual(['0,0', '0,3', '5,0', '5,3']);
    expect(corners(doc.groups[1]!.paths[0]!.d)).toEqual(['10,0', '10,3', '5,0', '5,3']);
    expect(polyArea(parsePath(doc.groups[0]!.paths[0]!.d)[0]!)).toBe(15);
  });
});

describe('svgOutline', () => {
  const img = applyMask(blobs(160, 120, 12, 6, 3), { kind: 'ellipse' });
  const p = tracePartition(img);
  const sheet = { widthMm: 80, heightMm: 60 };

  function segmentsOf(points: ArrayLike<number>, bag: Map<string, number>, sign: number): void {
    for (let i = 0; i + 3 < points.length; i += 2) {
      const a = `${points[i]},${points[i + 1]}`;
      const b = `${points[i + 2]},${points[i + 3]}`;
      if (a === b) continue;
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      bag.set(key, (bag.get(key) ?? 0) + sign);
    }
  }

  function expectedSegments(part: Partition, frame: boolean, sx: number, sy: number): Map<string, number> {
    const bag = new Map<string, number>();
    for (const c of part.chains) {
      if (!frame && (c.left === EXTERIOR || c.right === EXTERIOR)) continue;
      const pts: number[] = [];
      for (let i = 0; i < c.points.length; i += 2) pts.push(micron(c.points[i]! * sx), micron(c.points[i + 1]! * sy));
      segmentsOf(pts, bag, 1);
    }
    return bag;
  }

  it('draws every chain exactly once', () => {
    for (const frame of [true, false]) {
      const out = svgOutline(p, { ...sheet, frame });
      const doc = parseSvg(out.svg);
      expect(doc.groups.length).toBe(1);
      expect(doc.groups[0]!.attrs).toContain('fill="none"');
      expect(doc.groups[0]!.attrs).toContain('stroke-width="0.3"');
      const bag = expectedSegments(p, frame, 0.5, 0.5);
      let drawn = 0;
      for (const path of doc.groups[0]!.paths) {
        const polys = parsePath(path.d);
        expect(polys.length).toBe(1);
        segmentsOf(polys[0]!.map(micron), bag, -1);
        drawn += polyLength(polys[0]!, false);
      }
      // Every segment of every chain was drawn once: the two multisets cancel exactly.
      for (const count of bag.values()) expect(count).toBe(0);
      const chains = p.chains.filter((c) => frame || (c.left !== EXTERIOR && c.right !== EXTERIOR)).length;
      expect(out.report.chains).toBe(chains);
      expect(out.report.paths).toBe(doc.groups[0]!.paths.length);
      expect(out.report.paths).toBeLessThanOrEqual(chains);
      expect(Math.abs(out.report.drawnMm - drawn)).toBeLessThan(1e-6 * drawn);
    }
  });

  it('orders strokes to shorten pen-up travel and reports it truthfully', () => {
    const out = svgOutline(p, sheet);
    const doc = parseSvg(out.svg);
    let travel = 0;
    let x = 0;
    let y = 0;
    for (const path of doc.groups[0]!.paths) {
      const poly = parsePath(path.d)[0]!;
      travel += Math.hypot(poly[0]! - x, poly[1]! - y);
      x = poly[poly.length - 2]!;
      y = poly[poly.length - 1]!;
    }
    expect(Math.abs(travel - out.report.travelAfterMm)).toBeLessThan(1e-6 * (1 + travel));
    // Unordered travel, recomputed here from the chains in stored order.
    let before = 0;
    x = 0;
    y = 0;
    for (const c of p.chains) {
      const n = c.points.length;
      before += Math.hypot(micron(c.points[0]! * 0.5) / 1000 - x, micron(c.points[1]! * 0.5) / 1000 - y);
      x = micron(c.points[n - 2]! * 0.5) / 1000;
      y = micron(c.points[n - 1]! * 0.5) / 1000;
    }
    expect(Math.abs(before - out.report.travelBeforeMm)).toBeLessThan(1e-6 * (1 + before));
    expect(out.report.travelAfterMm).toBeLessThan(0.5 * out.report.travelBeforeMm);
    // Joining chains end to end saves pen lifts.
    expect(out.report.paths).toBeLessThan(out.report.chains);
  });

  it('honours the stroke options, keeps numbers short and is deterministic', () => {
    const a = svgOutline(p, { ...sheet, strokeMm: 0.25, stroke: '#123456', title: 'Outline' });
    expect(a.svg).toContain('stroke="#123456"');
    expect(a.svg).toContain('stroke-width="0.25"');
    expect(a.svg).toContain('<title>Outline</title>');
    expect(/\d\.\d{4,}/.test(a.svg)).toBe(false);
    expect(svgOutline(p, { ...sheet, strokeMm: 0.25, stroke: '#123456', title: 'Outline' }).svg).toBe(a.svg);
  });

  it('copes with one chain and with none', () => {
    const one = svgOutline(tracePartition(image(8, 6, () => 0)), { widthMm: 8, heightMm: 6 });
    expect(one.report).toEqual({ chains: 1, paths: 1, drawnMm: 28, travelBeforeMm: 0, travelAfterMm: 0 });
    expect(parsePath(parseSvg(one.svg).groups[0]!.paths[0]!.d)).toEqual([[0, 0, 8, 0, 8, 6, 0, 6, 0, 0]]);
    const none = svgOutline(tracePartition(image(8, 6, () => 0)), { widthMm: 8, heightMm: 6, frame: false });
    expect(none.report).toEqual({ chains: 0, paths: 0, drawnMm: 0, travelBeforeMm: 0, travelAfterMm: 0 });
  });
});

describe('svgHatch', () => {
  it('total length is close to area over spacing, for each ink', () => {
    const img = marbled(240, 180, 120, 6, 31);
    const p = tracePartition(img);
    const sheet = { widthMm: 120, heightMm: 90 };
    const styles = [
      { spacingMm: 0.4, angleDeg: 0 },
      { spacingMm: 0.5, angleDeg: 45 },
      { spacingMm: 0.3, angleDeg: 90 },
      { spacingMm: 0.6, angleDeg: -30 },
      { spacingMm: 0.45, angleDeg: 120 },
      { spacingMm: 0.35, angleDeg: 17 },
    ];
    const out = svgHatch(p, { ...sheet, palette, hatch: styles, strokeMm: 0.2 });
    const doc = parseSvg(out.svg);
    expect(out.report.inks.length).toBe(6);
    expect(doc.groups.length).toBe(6);
    let lines = 0;
    let drawn = 0;
    out.report.inks.forEach((ink, i) => {
      const style = styles[ink.label]!;
      const g = doc.groups[i]!;
      expect(g.id.startsWith(`hatch-${ink.label}-`)).toBe(true);
      expect(g.label).toBe(palette.inks[ink.label]!.name);
      expect(g.attrs).toContain('fill="none"');
      expect(g.attrs).toContain('stroke-width="0.2"');
      let area = 0;
      for (const r of p.regions) if (r.label === ink.label) area += r.area * 0.25;
      expect(Math.abs(ink.areaMm2 - area)).toBeLessThan(1e-9 * area);
      // The hatch samples the area along lines `spacing` apart; the sum of the chords times the
      // spacing estimates the area. Within 2 percent here.
      expect(Math.abs(ink.drawnMm * style.spacingMm - area) / area).toBeLessThan(0.02);

      const rings = p.regions.filter((r) => r.label === ink.label).map((r) => regionRings(p, r));
      const dir = ((style.angleDeg % 180) + 180) % 180;
      let count = 0;
      let length = 0;
      let outside = 0;
      let skewed = 0;
      for (const path of g.paths) {
        for (const seg of parsePath(path.d)) {
          expect(seg.length).toBe(4);
          const [ax, ay, bx, by] = seg as [number, number, number, number];
          count++;
          const len = Math.hypot(bx - ax, by - ay);
          length += len;
          if (Math.min(ax, bx) < -1e-9 || Math.max(ax, bx) > 120 + 1e-9 || Math.min(ay, by) < -1e-9 || Math.max(ay, by) > 90 + 1e-9) outside++;
          if (len > 2) {
            const a = ((Math.atan2(by - ay, bx - ax) * 180) / Math.PI + 360) % 180;
            const off = Math.min(Math.abs(a - dir), 180 - Math.abs(a - dir));
            if (off > 0.1) skewed++;
          }
          // The middle of each line lies in a region of this ink.
          if (len > 0.05) {
            const mx = (ax + bx) / 2 / 0.5;
            const my = (ay + by) / 2 / 0.5;
            if (!rings.some((r) => inRegion(r, mx, my))) outside++;
          }
        }
      }
      expect(outside).toBe(0);
      expect(skewed).toBe(0);
      expect(count).toBe(ink.lines);
      expect(Math.abs(length - ink.drawnMm)).toBeLessThan(0.002 * count + 1e-6);
      lines += ink.lines;
      drawn += ink.drawnMm;
    });
    expect(out.report.lines).toBe(lines);
    expect(Math.abs(out.report.drawnMm - drawn)).toBeLessThan(1e-9 * drawn);
    expect(/\d\.\d{4,}/.test(out.svg)).toBe(false);
  });

  it('rows alternate direction (boustrophedon) and holes are left clear', () => {
    // A 20 x 10 mm sheet of one ink with a 6 x 4 mm block of another in the middle.
    const img = image(20, 10, (x, y) => (x >= 7 && x < 13 && y >= 3 && y < 7 ? 1 : 0));
    const p = tracePartition(img, { smooth: 0, simplify: 0 });
    const out = svgHatch(p, { widthMm: 20, heightMm: 10, palette, hatch: [{ spacingMm: 1, angleDeg: 0 }, null] });
    const doc = parseSvg(out.svg);
    expect(doc.groups.length).toBe(1);
    const rows = doc.groups[0]!.paths.map((path) => parsePath(path.d));
    expect(rows.length).toBe(10);
    // Lines at y = 0.5, 1.5, ...; even rows left to right, odd rows right to left, the block skipped.
    expect(rows[0]).toEqual([[0, 0.5, 20, 0.5]]);
    expect(rows[1]).toEqual([[20, 1.5, 0, 1.5]]);
    expect(rows[2]).toEqual([[0, 2.5, 20, 2.5]]);
    expect(rows[3]).toEqual([[20, 3.5, 13, 3.5], [7, 3.5, 0, 3.5]]);
    expect(rows[4]).toEqual([[0, 4.5, 7, 4.5], [13, 4.5, 20, 4.5]]);
    expect(out.report.lines).toBe(14);
    expect(out.report.drawnMm).toBeCloseTo(200 - 24, 9);
    expect(out.report.inks).toEqual([{ label: 0, name: 'Indigo', lines: 14, drawnMm: out.report.drawnMm, areaMm2: 176 }]);
  });

  it('takes one style for all inks, hatches bare paper on request, and drops short lines', () => {
    const img = image(60, 40, (x, y) => (x < 20 ? BARE : Math.hypot(x - 40, y - 20) < 12 ? 1 : 0));
    const p = tracePartition(img);
    const sheet = { widthMm: 30, heightMm: 20 };
    const all = svgHatch(p, { ...sheet, palette, hatch: { spacingMm: 0.5, angleDeg: 30 } });
    expect(all.report.inks.map((k) => k.label)).toEqual([0, 1]);
    const withBare = svgHatch(p, { ...sheet, palette, hatch: { spacingMm: 0.5, angleDeg: 30 }, bare: { spacingMm: 1, angleDeg: 90 } });
    expect(withBare.report.inks.map((k) => k.label)).toEqual([0, 1, BARE]);
    expect(withBare.report.inks[2]!.name).toBe('Paper');
    expect(parseSvg(withBare.svg).groups[2]!.id).toBe('hatch-bare-paper');
    expect(Math.abs(withBare.report.inks[2]!.drawnMm - 200) / 200).toBeLessThan(0.03);

    const trimmed = svgHatch(p, { ...sheet, palette, hatch: { spacingMm: 0.5, angleDeg: 30 }, minLengthMm: 1.5 });
    expect(trimmed.report.lines).toBeLessThan(all.report.lines);
    for (const g of parseSvg(trimmed.svg).groups) {
      for (const path of g.paths) {
        for (const [ax, ay, bx, by] of parsePath(path.d) as Array<[number, number, number, number]>) {
          expect(Math.hypot(bx - ax, by - ay)).toBeGreaterThan(1.49);
        }
      }
    }
    const nothing = svgHatch(p, { ...sheet, palette, hatch: [] });
    expect(nothing.report).toEqual({ lines: 0, drawnMm: 0, inks: [] });
  });

  it('covers each ring of a region with a hole once', () => {
    const p = tracePartition(image(50, 50, (x, y) => (Math.hypot(x - 24.5, y - 24.5) < 10 ? 1 : 0)));
    expect(p.regions[0]!.holes.length).toBe(1);
    const out = svgHatch(p, { widthMm: 50, heightMm: 50, palette, hatch: { spacingMm: 0.25, angleDeg: 63 } });
    for (const ink of out.report.inks) {
      expect(Math.abs(ink.drawnMm * 0.25 - ink.areaMm2) / ink.areaMm2).toBeLessThan(0.01);
    }
    expect(out.report.inks[0]!.areaMm2 + out.report.inks[1]!.areaMm2).toBeCloseTo(2500, 6);
  });
});
