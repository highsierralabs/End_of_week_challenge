// Node checks for the tunnel scene's pure parts and its frame loop: how tracks map onto the
// tunnel's faces, the chord colour staying inside the palette, the drum onset rule, and a run of
// the scene against a recording stand-in for WebGL that proves every uniform it sends is a finite
// number over a minute of synthetic music, playing, stopped and held still. The picture itself
// is checked in a browser, not here.

import { describe, expect, it } from 'vitest';
import { type TrackRole, type VizFrame } from '../../src/contracts';
import { PALETTES, SCENES, createFakeFrames } from '../../src/viz';
import { linearPalette } from '../../src/viz/gl';
import { FACES, assignFaces, chordColor, createTunnel, isOnset } from '../../src/viz/scenes/tunnel';

function faces(roles: TrackRole[]): number[] {
  const out = new Int8Array(FACES);
  assignFaces(roles, out);
  return Array.from(out);
}

describe('tunnel faces', () => {
  it('puts the drums on the road and mirrors up to four melodic tracks left and right', () => {
    // Faces: 0 road, 1 lower right, 2 right, 3 upper right, 4 ceiling, 5 upper left, 6 left, 7 lower left.
    expect(faces(['drums', 'bass', 'chords', 'lead', 'pad'])).toEqual([0, 1, 2, 3, 4, 3, 2, 1]);
  });

  it('cycles fewer melodic tracks so every wall is lit', () => {
    expect(faces(['bass', 'drums', 'lead'])).toEqual([1, 0, 2, 0, 2, 0, 2, 0]);
    expect(faces(['lead'])).toEqual([-1, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('gives each of many melodic tracks its own face', () => {
    const f = faces(['drums', 'bass', 'chords', 'arp', 'lead', 'pad', 'keys']);
    expect(f[0]).toBe(0);
    expect(new Set(f.slice(1)).size).toBe(6);
    expect(f.slice(1).every((t) => t >= 1 && t <= 6)).toBe(true);
  });

  it('leaves the walls dark with no melodic track, and everything dark with no tracks', () => {
    expect(faces(['drums', 'drums'])).toEqual([0, -1, -1, -1, -1, -1, -1, -1]);
    expect(faces([])).toEqual([-1, -1, -1, -1, -1, -1, -1, -1]);
  });

  it('never names a track that is not there', () => {
    const roles: TrackRole[] = ['bass', 'chords', 'arp', 'lead', 'pad', 'keys', 'fx', 'bass', 'lead', 'drums'];
    for (let n = 0; n <= roles.length; n++) {
      for (const t of faces(roles.slice(0, n))) {
        expect(t).toBeGreaterThanOrEqual(-1);
        expect(t).toBeLessThan(n);
      }
    }
  });
});

describe('tunnel chord colour', () => {
  it('stays inside the span of the palette colours for every root, and survives bad input', () => {
    const out = new Float32Array(3);
    for (const p of PALETTES) {
      const lin = linearPalette(p);
      for (const root of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, -3, 25, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
        chordColor(lin, root, out);
        for (let c = 0; c < 3; c++) {
          const slots = [2, 5, 3, 4].map((s) => lin[s * 3 + c]!);
          expect(Number.isFinite(out[c]!)).toBe(true);
          expect(out[c]!).toBeGreaterThanOrEqual(Math.min(...slots) - 1e-6);
          expect(out[c]!).toBeLessThanOrEqual(Math.max(...slots) + 1e-6);
        }
      }
    }
  });

  it('gives different chords different colours', () => {
    const lin = linearPalette(PALETTES[0]!);
    const a = new Float32Array(3);
    const b = new Float32Array(3);
    chordColor(lin, 0, a);
    chordColor(lin, 9, b);
    expect(Math.abs(a[0]! - b[0]!) + Math.abs(a[1]! - b[1]!) + Math.abs(a[2]! - b[2]!)).toBeGreaterThan(0.05);
  });
});

describe('tunnel onsets', () => {
  it('fires on a jump or a fresh full impulse, not on a decay', () => {
    expect(isOnset(1, 0.1, 0)).toBe(true);
    expect(isOnset(0.95, 0.94, 0.5)).toBe(true);
    expect(isOnset(0.95, 0.94, 0.05)).toBe(false);
    expect(isOnset(0.5, 0.6, 1)).toBe(false);
  });
});

/** A WebGL2 stand-in that records uniform values and answers every query with success. */
function recordingGl(): { gl: WebGL2RenderingContext; bad: string[]; calls: Map<string, number> } {
  const bad: string[] = [];
  const calls = new Map<string, number>();
  const handler: ProxyHandler<object> = {
    get(_t, prop) {
      if (typeof prop !== 'string') return undefined;
      if (/^[A-Z0-9_]+$/.test(prop)) return 1;
      return (...args: unknown[]) => {
        calls.set(prop, (calls.get(prop) ?? 0) + 1);
        if (prop.startsWith('uniform')) {
          for (const a of args.slice(1)) {
            const values = typeof a === 'number' ? [a] : a instanceof Float32Array ? Array.from(a) : typeof a === 'boolean' ? [] : [];
            for (const v of values) if (!Number.isFinite(v)) bad.push(`${prop} got ${v}`);
          }
        }
        if (prop === 'getShaderParameter' || prop === 'getProgramParameter') return true;
        if (prop === 'isContextLost') return false;
        if (prop === 'getUniformLocation') return { name: args[1] };
        if (prop.startsWith('create')) return {};
        return undefined;
      };
    },
  };
  return { gl: new Proxy({}, handler) as WebGL2RenderingContext, bad, calls };
}

describe('tunnel scene', () => {
  it('is registered among the scenes', () => {
    const entry = SCENES.find((s) => s.id === 'tunnel');
    expect(entry).toBeDefined();
    expect(entry!.label).toBe('Tunnel');
  });

  it('sends only finite uniforms over a minute of music, playing, stopped and held still', () => {
    const { gl, bad, calls } = recordingGl();
    const scene = createTunnel();
    scene.init(gl);
    const fake = createFakeFrames({ bpm: 118, seed: 5 });
    let held: VizFrame | null = null;
    for (let i = 0; i <= 60 * 60; i += 2) {
      const t = i / 60;
      if (i === 30 * 60) fake.stop(t);
      if (i === 40 * 60) fake.play(t);
      let f = fake(t);
      // From 50 s on, hand it the same time and beat each frame, as the stage does for reduced motion.
      if (i >= 50 * 60) {
        if (!held) held = { ...f };
        f = { ...f, time: held.time, beat: held.beat };
      }
      scene.render(gl, f, PALETTES[(i >> 8) % PALETTES.length]!, 1280, 720);
    }
    // Odd frames: an empty song, and fields out of range.
    const odd = { ...fake(61), levels: [], roles: [], notes: [], bpm: 0, chordRoot: Number.NaN, beat: Number.NaN } as VizFrame;
    scene.render(gl, odd, PALETTES[0]!, 390, 844);
    expect(bad).toEqual([]);
    expect(calls.get('drawArrays')).toBeGreaterThan(1000);
    scene.dispose(gl);
    expect(calls.get('deleteProgram')).toBe(1);
    expect(calls.get('deleteTexture')).toBe(1);
  });
});
