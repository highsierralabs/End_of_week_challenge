// The shell's pure helpers: the bar.beat readout, tap tempo, key names, and the shortcut map.
import { describe, expect, it } from 'vitest';
import { TICKS_PER_BAR, TICKS_PER_BEAT } from '../../src/contracts';
import { KEY_ROOTS, SCALE_OPTIONS, TAP_RESET_MS, TAP_WINDOW, beatIndex, formatBarBeat, keyName, pushTap, tapTempo } from '../../src/app/format';
import { VIEW_ORDER, shortcutFor } from '../../src/app/shortcuts';
import { createTicker } from '../../src/app/ticker';

describe('formatBarBeat', () => {
  it('counts bars and beats from 1', () => {
    expect(formatBarBeat(0)).toBe('1.1');
    expect(formatBarBeat(TICKS_PER_BEAT - 1)).toBe('1.1');
    expect(formatBarBeat(TICKS_PER_BEAT)).toBe('1.2');
    expect(formatBarBeat(TICKS_PER_BAR - 1)).toBe('1.4');
    expect(formatBarBeat(TICKS_PER_BAR)).toBe('2.1');
    expect(formatBarBeat(2 * TICKS_PER_BAR + 2 * TICKS_PER_BEAT + 5)).toBe('3.3');
  });
  it('reads nonsense as the top', () => {
    expect(formatBarBeat(-5)).toBe('1.1');
    expect(formatBarBeat(Number.NaN)).toBe('1.1');
  });
  it('gives the beat index', () => {
    expect(beatIndex(0)).toBe(0);
    expect(beatIndex(TICKS_PER_BEAT * 5 + 3)).toBe(5);
  });
});

describe('tap tempo', () => {
  it('needs two taps', () => {
    expect(tapTempo([])).toBeNull();
    expect(tapTempo([1000])).toBeNull();
  });
  it('averages the intervals', () => {
    expect(tapTempo([0, 500, 1000, 1500])).toBe(120);
    expect(tapTempo([0, 480, 1010, 1500])).toBe(120);
    expect(tapTempo([0, 600, 1200])).toBe(100);
  });
  it('clamps to the studio range', () => {
    expect(tapTempo([0, 100, 200])).toBe(200);
    expect(tapTempo([0, 1900])).toBe(60);
  });
  it('starts a new count after a long gap and keeps a window', () => {
    let taps: number[] = [];
    for (const t of [0, 500, 1000]) taps = pushTap(taps, t);
    expect(taps).toEqual([0, 500, 1000]);
    taps = pushTap(taps, 1000 + TAP_RESET_MS + 1);
    expect(taps).toEqual([1000 + TAP_RESET_MS + 1]);
    taps = [];
    for (let i = 0; i < TAP_WINDOW + 4; i++) taps = pushTap(taps, i * 400);
    expect(taps.length).toBe(TAP_WINDOW);
    expect(tapTempo(taps)).toBe(150);
  });
  it('ignores a clock that went back', () => {
    expect(pushTap([1000], 900)).toEqual([900]);
  });
});

describe('key names', () => {
  it('lists twelve roots and every scale', () => {
    expect(KEY_ROOTS.map((k) => k.label).join(' ')).toBe('C C# D D# E F F# G G# A A# B');
    expect(SCALE_OPTIONS[0]).toEqual({ value: 'minor', label: 'Minor' });
    expect(keyName(9, 'minor')).toBe('A minor');
    expect(keyName(6, 'harmonicMinor')).toBe('F# harmonic minor');
  });
});

describe('shortcutFor', () => {
  const k = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) =>
    shortcutFor({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });
  it('maps the transport and history keys', () => {
    expect(k(' ')).toEqual({ type: 'play' });
    expect(k('l')).toEqual({ type: 'loop' });
    // Caps Lock gives a capital without Shift; it is still L.
    expect(k('L')).toEqual({ type: 'loop' });
    expect(k('L', { shiftKey: true })).toBeNull();
    expect(k('z', { ctrlKey: true })).toEqual({ type: 'undo' });
    expect(k('z', { metaKey: true })).toEqual({ type: 'undo' });
    expect(k('Z', { ctrlKey: true, shiftKey: true })).toEqual({ type: 'redo' });
    expect(k('z', { metaKey: true, shiftKey: true })).toEqual({ type: 'redo' });
    expect(k('y', { ctrlKey: true })).toEqual({ type: 'redo' });
    expect(k('?', { shiftKey: true })).toEqual({ type: 'help' });
  });
  it('maps 1 to 5 to the views in tab order', () => {
    expect(VIEW_ORDER).toEqual(['song', 'clip', 'sound', 'mix', 'scene']);
    VIEW_ORDER.forEach((view, i) => expect(k(String(i + 1))).toEqual({ type: 'view', view }));
    expect(k('6')).toBeNull();
    expect(k('0')).toBeNull();
  });
  it('leaves other combinations to the browser', () => {
    expect(k('l', { ctrlKey: true })).toBeNull();
    expect(k(' ', { altKey: true })).toBeNull();
    expect(k('1', { ctrlKey: true })).toBeNull();
    expect(k('z', { ctrlKey: true, altKey: true })).toBeNull();
    expect(k('a')).toBeNull();
  });
});

describe('createTicker', () => {
  it('runs only while it has subscribers and hands each the position', () => {
    const queued: (() => void)[] = [];
    const raf = (cb: () => void) => queued.push(cb);
    let n = 0;
    const t = createTicker(() => ({ playing: true, section: 0, tick: ++n, songTick: n }), raf);
    const seen: number[] = [];
    const off = t.add((p) => seen.push(p.tick));
    expect(queued.length).toBe(1);
    queued.shift()!();
    queued.shift()!();
    expect(seen).toEqual([1, 2]);
    off();
    queued.shift()!();
    expect(queued.length).toBe(0);
    t.add(() => undefined);
    expect(queued.length).toBe(1);
  });
});
