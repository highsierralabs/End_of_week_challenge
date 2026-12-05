// The "Trace a ray" tool's session (plan T20 Rev 5): clicks trace, drags do not, eight rays at
// most, pinning and clearing, the next sub-ring, following the camera, and no edit to the world.
import { signal } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { type CameraState } from '../../../src/contracts/render';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, type SimSnapshot } from '../../../src/contracts/sim';
import { type AppServices, type ToolPointer } from '../../../src/contracts/ui';
import { axesFromState, projectPoint } from '../../../src/camera/project';
import { rayPaths } from '../../../src/render/overlays/rayStore';
import { MAX_RAYS, createRaySession } from '../../../src/interact/ray/session';
import { tools } from '../../../src/interact/ray/tool';
import { cameraAt, tonHole, TON_MASS } from './helpers';

const W = 640;
const H = 400;
const DEG = Math.PI / 180;

function fakeApp(distanceM = 60, incDeg = 75) {
  const hole = tonHole();
  const state = new Float64Array(BODY_STRIDE);
  state[OFF_MASS] = TON_MASS;
  state[OFF_CHI + 2] = 0.5;
  state[OFF_POS] = 0;
  const snapshot = {
    t: 0, rev: 1, n: 1, state, events: [], extras: {},
    meta: [{ id: 'ton-618', kind: 'blackhole', name: 'TON 618', color: null, disk: hole.disk, temperature: null, polytrope: null, type: null, piloted: false, ghost: false }],
  } as unknown as SimSnapshot;
  let cam = cameraAt(hole, distanceM, incDeg * DEG, 40 * DEG);
  const camState = (): CameraState => ({ pos: cam.pos, u: cam.tetrad[0], tetrad: cam.tetrad, fovY: cam.fovY, rig: 'orbit', moving: false });
  const captions: string[] = [];
  const edits: string[] = [];
  const app = {
    snapshot: signal<SimSnapshot | null>(snapshot),
    format: (x: number) => `${x.toPrecision(3)} sim`,
    caption: (t: string) => captions.push(t),
    edit: (label: string) => edits.push(label),
    send: () => edits.push('send'),
    openNote: () => undefined,
    has: () => true,
    camera: {
      state: camState,
      project: (pos: Vec3) => projectPoint({ pos: cam.pos, axes: axesFromState(camState()), fovY: cam.fovY, width: W, height: H }, pos),
      pose: () => null,
      goTo: () => Promise.resolve(),
    },
  } as unknown as AppServices;
  return { app, captions, edits, move: (d: number, inc: number) => { cam = cameraAt(hole, d, inc * DEG, 40 * DEG); } };
}

const ptr = (type: ToolPointer['type'], x: number, y: number, buttons = 1): ToolPointer => ({ type, x, y, pointerId: 1, pointerType: 'mouse', buttons, shift: false, alt: false, ctrl: false });

describe('the ray session', () => {
  it('a click traces and is taken; a drag is left to the camera; nothing edits the world', () => {
    const f = fakeApp();
    const s = createRaySession(f.app, { size: () => ({ width: W, height: H }) });
    s.active.value = true;
    expect(s.pointer(ptr('down', 320, 100))).toBe(false);
    expect(s.pointer(ptr('up', 321, 100, 0))).toBe(true);
    expect(s.rays.value).toHaveLength(1);
    expect(s.rays.value[0]!.trace.source).toBe('disk');
    expect(s.rays.value[0]!.lines[0]).toMatch(/^Ray 1\. From TON 618's disk at r = /);
    expect(f.captions.at(-1)).toMatch(/^Ray 1: From TON 618's disk/);
    expect(rayPaths.list).toHaveLength(1);
    // A drag past the slop: not taken, nothing traced.
    s.pointer(ptr('down', 100, 100));
    expect(s.pointer(ptr('move', 140, 100))).toBe(false);
    expect(s.pointer(ptr('up', 140, 100, 0))).toBe(false);
    expect(s.rays.value).toHaveLength(1);
    expect(f.edits).toEqual([]);
  });

  it('a new trace replaces the unpinned ray; pinned ones stay; eight at most; clear empties', () => {
    const f = fakeApp();
    const s = createRaySession(f.app, { size: () => ({ width: W, height: H }) });
    s.active.value = true;
    s.traceAt(50, 50);
    s.traceAt(60, 50);
    expect(s.rays.value).toHaveLength(1);
    for (let i = 0; i < MAX_RAYS; i++) {
      const r = s.traceAt(40 + 20 * i, 30)!;
      s.setPinned(r.key, true);
    }
    expect(s.rays.value).toHaveLength(MAX_RAYS);
    expect(new Set(s.rays.value.map((r) => r.label)).size).toBe(MAX_RAYS);
    expect(s.traceAt(300, 30)).toBeNull();
    expect(s.notice.value).toMatch(/8 rays are pinned/);
    s.clear();
    expect(s.rays.value).toHaveLength(0);
    expect(rayPaths.list).toHaveLength(0);
  });

  it('next sub-ring steps towards the shadow until the image order grows by one', () => {
    const f = fakeApp();
    const s = createRaySession(f.app, { size: () => ({ width: W, height: H }) });
    s.active.value = true;
    s.traceAt(250, 200);
    let order = s.rays.value.at(-1)!.trace.order ?? 0;
    for (let k = 0; k < 2; k++) {
      const r = s.nextSubring();
      expect(r).not.toBeNull();
      expect(r!.trace.order).toBe(order + 1);
      order = r!.trace.order!;
      s.setPinned(r!.key, true);
    }
    expect(order).toBeGreaterThanOrEqual(2);
    expect(s.rays.value.at(-1)!.trace.orbits).toBeGreaterThan(0.75);
  });

  it('follows the camera only when asked', () => {
    const f = fakeApp();
    const s = createRaySession(f.app, { size: () => ({ width: W, height: H }) });
    s.active.value = true;
    const first = s.traceAt(320, 100)!;
    f.move(80, 60);
    s.refresh(0);
    expect(s.rays.value[0]!.trace).toBe(first.trace);
    s.follow.value = true;
    s.refresh(16);
    expect(s.rays.value[0]!.trace).not.toBe(first.trace);
    expect(s.rays.value[0]!.trace.px).toBe(320);
  });

  it('the tool is found by the registry under plain literals', () => {
    expect(tools.map((t) => [t.id, t.title, t.order])).toEqual([['ray', 'Trace a ray', 30]]);
  });
});
