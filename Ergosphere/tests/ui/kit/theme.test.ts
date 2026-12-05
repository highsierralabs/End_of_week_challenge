// Tests of the theme's promises (plan T12), read from theme.css itself: text contrast on the
// panel, control edges, the overlay palette, and that every token a kit stylesheet uses exists.
// Also the small pure helpers in util.ts and the icon set.
//
// Contrast is WCAG 2.1's: relative luminance L = 0.2126 R + 0.7152 G + 0.0722 B of linearised
// sRGB, and the ratio (L1 + 0.05) / (L2 + 0.05) (WCAG 2.1, "relative luminance" and "contrast
// ratio" in its glossary). Success criterion 1.4.3 asks 4.5 to 1 for text and 1.4.11 asks 3 to
// 1 for the parts of a control and for graphics.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ICON_NAMES, isIconName } from '../../../src/ui/kit/icons';
import { OVERLAY_KEYS, OVERLAY_STYLES } from '../../../src/ui/kit/overlays';
import { cx, rovingIndex, safeHref } from '../../../src/ui/kit/util';

const kitDir = new URL('../../../src/ui/kit/', import.meta.url);
const css = (name: string): string => readFileSync(new URL(name, kitDir), 'utf8');
const theme = css('theme.css');

/** The tokens of the first `:root` block: the values on a fine pointer at full width. */
function rootTokens(source: string): Map<string, string> {
  const block = /:root\s*\{([\s\S]*?)\n\}/.exec(source);
  if (!block) throw new Error('theme.css has no :root block');
  const out = new Map<string, string>();
  for (const m of block[1]!.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) out.set(m[1]!, m[2]!.trim());
  return out;
}
const tokens = rootTokens(theme);

type Rgba = readonly [number, number, number, number];

function colour(name: string): Rgba {
  const v = tokens.get(name);
  if (!v) throw new Error(`no token ${name}`);
  const hex = /^#([0-9a-f]{6})$/i.exec(v);
  if (hex) {
    const n = Number.parseInt(hex[1]!, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgb = /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([\d.]+))?\s*\)$/.exec(v);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), rgb[4] === undefined ? 1 : Number(rgb[4])];
  throw new Error(`token ${name} is not a colour this test can read: ${v}`);
}

const over = (top: Rgba, under: Rgba): Rgba => [0, 1, 2].map((i) => top[i]! * top[3] + under[i]! * (1 - top[3])).concat(1) as unknown as Rgba;

function luminance(c: Rgba): number {
  const lin = (u: number) => { const s = u / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
}

function contrast(a: Rgba, b: Rgba): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const WHITE: Rgba = [255, 255, 255, 1];
const ground = colour('--c-ground');
/** The translucent panel over the darkest and the brightest picture there can be. */
const panelOverSky = over(colour('--c-panel'), ground);
const panelOverDisk = over(colour('--c-panel'), WHITE);

describe('theme contrast', () => {
  it('the contrast arithmetic gives the known extremes', () => {
    expect(contrast(WHITE, [0, 0, 0, 1])).toBeCloseTo(21, 10);
    expect(contrast(WHITE, WHITE)).toBe(1);
  });

  it('text is at least 4.5 to 1 on every surface it sits on, whatever is behind the panel', () => {
    const surfaces: readonly (readonly [string, Rgba])[] = [
      ['panel over the sky', panelOverSky],
      ['panel over a white-hot disk', panelOverDisk],
      ['solid panel', colour('--c-panel-solid')],
      ['well', colour('--c-well')],
      ['well, hovered', colour('--c-well-hover')],
      ['raised', colour('--c-raise')],
      ['raised, hovered', colour('--c-raise-hover')],
    ];
    for (const text of ['--c-text', '--c-text-dim', '--c-text-faint']) {
      for (const [name, surface] of surfaces) expect(contrast(colour(text), surface), `${text} on ${name}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the accent, the danger colour and the focus ring read on the panel', () => {
    for (const name of ['--c-accent', '--c-accent-strong', '--c-danger', '--c-ok', '--c-focus']) {
      expect(contrast(colour(name), panelOverDisk), name).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colour(name), colour('--c-raise-hover')), name).toBeGreaterThanOrEqual(4.5);
    }
    // Amber text on its own wash (a pressed button), over a raised surface.
    expect(contrast(colour('--c-accent-strong'), over(colour('--c-accent-wash'), colour('--c-raise')))).toBeGreaterThanOrEqual(4.5);
    // Danger text on its wash (an invalid field), over a well.
    expect(contrast(colour('--c-danger'), over(colour('--c-danger-wash'), colour('--c-well')))).toBeGreaterThanOrEqual(4.5);
  });

  it('the primary button reads: dark ink on amber', () => {
    expect(contrast(colour('--c-accent-ink'), colour('--c-accent'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colour('--c-accent-ink'), colour('--c-accent-strong'))).toBeGreaterThanOrEqual(4.5);
  });

  it('a control edge is at least 3 to 1 against what it borders', () => {
    for (const surface of ['--c-panel-solid', '--c-well', '--c-well-hover']) expect(contrast(colour('--c-edge'), colour(surface)), surface).toBeGreaterThanOrEqual(3);
    expect(contrast(colour('--c-edge'), panelOverDisk)).toBeGreaterThanOrEqual(3);
    // A slider's amber fill and its thumb against the track.
    expect(contrast(colour('--c-accent'), colour('--c-raise-hover'))).toBeGreaterThanOrEqual(3);
    expect(contrast(colour('--c-text'), colour('--c-raise-hover'))).toBeGreaterThanOrEqual(3);
  });
});

describe('overlay palette', () => {
  it('has the same colours in theme.css and in overlays.ts', () => {
    for (const key of OVERLAY_KEYS) {
      const s = OVERLAY_STYLES[key];
      expect(tokens.get(s.token), key).toBe(s.colour);
      const [r, g, b] = colour(s.token);
      expect(s.rgb.map((c) => Math.round(c * 255)), key).toEqual([r, g, b]);
    }
    const inTheme = [...tokens.keys()].filter((k) => k.startsWith('--ov-')).sort();
    expect(inTheme).toEqual(OVERLAY_KEYS.map((k) => OVERLAY_STYLES[k].token).sort());
  });

  it('gives every overlay its own colour and its own dash pattern', () => {
    const colours = OVERLAY_KEYS.map((k) => OVERLAY_STYLES[k].colour);
    const dashes = OVERLAY_KEYS.map((k) => OVERLAY_STYLES[k].dash.join(' '));
    expect(new Set(colours).size).toBe(OVERLAY_KEYS.length);
    expect(new Set(dashes).size).toBe(OVERLAY_KEYS.length);
    for (const k of OVERLAY_KEYS) {
      const d = OVERLAY_STYLES[k].dash;
      // A dash list is pairs of dash and gap, every length positive.
      expect(d.length % 2, k).toBe(0);
      for (const n of d) expect(n, k).toBeGreaterThan(0);
    }
  });

  it('every overlay line is at least 3 to 1 against the sky and against the panel', () => {
    for (const k of OVERLAY_KEYS) {
      const c = colour(OVERLAY_STYLES[k].token);
      expect(contrast(c, ground), k).toBeGreaterThanOrEqual(3);
      expect(contrast(c, panelOverDisk), k).toBeGreaterThanOrEqual(3);
    }
  });

  it('covers the six overlays of the plan, with labels in sentence case', () => {
    expect([...OVERLAY_KEYS].sort()).toEqual(['alert', 'ergosphere', 'horizon', 'isco', 'orbitPaths', 'photonOrbit', 'tidalRadius']);
    for (const k of OVERLAY_KEYS) expect(OVERLAY_STYLES[k].label, k).toMatch(/^[A-Z][a-z]+( [a-z]+)*$/);
  });
});

describe('the kit stylesheets', () => {
  const sheets = readdirSync(kitDir).filter((f) => f.endsWith('.css'));
  // Tokens a stylesheet may set for itself or be handed by a control's inline style or the shell.
  const local = new Set(['--f', '--decades', '--sw-thumb', '--sheet-bottom']);

  it('use only tokens that theme.css defines', () => {
    expect(sheets.length).toBeGreaterThanOrEqual(5);
    for (const sheet of sheets) {
      for (const m of css(sheet).matchAll(/var\((--[a-z0-9-]+)/g)) {
        expect(tokens.has(m[1]!) || local.has(m[1]!), `${sheet} uses ${m[1]}`).toBe(true);
      }
    }
  });

  it('write no colour except through a token', () => {
    for (const sheet of sheets.filter((f) => f !== 'theme.css')) {
      const body = css(sheet).replace(/\/\*[\s\S]*?\*\//g, '');
      expect(body.match(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/gi) ?? [], sheet).toEqual([]);
    }
  });

  it('give no control a fixed height of its own, so the coarse-pointer size reaches all of them', () => {
    // Heights in the control sheets are tokens, percentages or zero: never a literal length.
    for (const sheet of ['controls.css', 'quantity.css']) {
      const body = css(sheet).replace(/\/\*[\s\S]*?\*\//g, '');
      for (const m of body.matchAll(/(?:^|[\s;{])(?:min-)?height:\s*([^;]+);/g)) {
        expect(/\d(px|rem|em)\b/.test(m[1]!), `${sheet}: height: ${m[1]}`).toBe(false);
      }
    }
  });

  it('grow every control to 40 CSS px on a coarse pointer', () => {
    const coarse = /@media \(pointer: coarse\)\s*\{\s*:root\s*\{([\s\S]*?)\}/.exec(theme);
    expect(coarse).not.toBeNull();
    expect(/--ctl-h:\s*40px;/.test(coarse![1]!)).toBe(true);
    expect(/--hit:\s*40px;/.test(coarse![1]!)).toBe(true);
  });

  it('show every chosen state in forced colours too, where backgrounds and shadows are dropped (Rev 6)', () => {
    // An accessibility audit, Windows contrast theme: a pressed Throw, the chosen Orbit and the
    // switches' thumbs all looked like the others, because each was drawn by a fill or a shadow.
    const body = css('controls.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const forced = /@media \(forced-colors: active\)\s*\{([\s\S]*)\}\s*$/.exec(body);
    expect(forced).not.toBeNull();
    for (const sel of ['.ek-btn[aria-pressed="true"]', '.ek-seg__item[aria-checked="true"]', '.ek-tabs__tab[aria-selected="true"]', '.ek-switch[aria-checked="true"] .ek-switch__thumb', '.ek-slider__fill']) {
      expect(forced![1], sel).toContain(sel);
    }
    expect(forced![1]).toMatch(/Highlight/);
    expect(css('panel.css')).toMatch(/@media \(forced-colors: active\)[\s\S]*\.ek-progress__bar/);
  });

  it('leave only opacity to change when the visitor asked for less motion', () => {
    expect(theme).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*transition-property: opacity !important/);
    expect(theme).toMatch(/:root\[data-reduced-motion="true"\] \*[\s\S]*transition-property: opacity !important/);
  });
});

describe('icons', () => {
  it('has every icon the plan names', () => {
    for (const name of ['play', 'pause', 'step', 'orbit', 'fly', 'ship', 'throw', 'layers', 'notes', 'sound', 'wave', 'plus', 'trash', 'link', 'undo', 'redo', 'search']) {
      expect(isIconName(name), name).toBe(true);
    }
    expect(isIconName('no-such-icon')).toBe(false);
    expect(isIconName('constructor')).toBe(false);
    expect(isIconName(undefined)).toBe(false);
    expect(new Set(ICON_NAMES).size).toBe(ICON_NAMES.length);
  });
});

describe('helpers', () => {
  it('only lets web addresses and relative paths become links', () => {
    expect(safeHref('https://arxiv.org/abs/1906.11238')).toBe('https://arxiv.org/abs/1906.11238');
    expect(safeHref(' http://example.org ')).toBe('http://example.org');
    expect(safeHref('./notes.html')).toBe('./notes.html');
    expect(safeHref('#kerr')).toBe('#kerr');
    for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', 'vbscript:x', '//example.org', 'file:///etc/passwd', '', null, undefined]) {
      expect(safeHref(bad), String(bad)).toBeNull();
    }
  });

  it('moves a roving index with arrows, Home and End, wrapping at the ends', () => {
    expect(rovingIndex('ArrowRight', 0, 3)).toBe(1);
    expect(rovingIndex('ArrowRight', 2, 3)).toBe(0);
    expect(rovingIndex('ArrowLeft', 0, 3)).toBe(2);
    expect(rovingIndex('ArrowDown', 1, 3)).toBe(2);
    expect(rovingIndex('ArrowUp', 1, 3)).toBe(0);
    expect(rovingIndex('Home', 2, 3)).toBe(0);
    expect(rovingIndex('End', 0, 3)).toBe(2);
    expect(rovingIndex('a', 0, 3)).toBeNull();
    expect(rovingIndex('ArrowRight', 0, 0)).toBeNull();
    expect(rovingIndex('ArrowDown', 0, 3, true)).toBe(1);
    expect(rovingIndex('ArrowRight', 0, 3, true)).toBeNull();
  });

  it('joins class names', () => {
    expect(cx('a', false, null, undefined, '', 'b')).toBe('a b');
  });
});
