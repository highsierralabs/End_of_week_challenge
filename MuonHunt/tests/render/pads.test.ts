// Pad rings and name tags (plan T04, follow-up 5): two pads a couple of metres apart must read as
// two, a click on a name tag must pick that tag's pad, and where rings overlap the nearest ring
// centre wins and is the one drawn lit.
import { PerspectiveCamera, Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SITES } from '../../src/sites';
import { createInstruments, CROWDED_M, type Instruments } from '../../src/render/instruments';
import { createLineKit } from '../../src/render/lines';

const W = 1400;
const H = 800;
const ALLOWED = ['queen', 'queen-north', 'corridor', 'gallery'];

/** a 2D context that accepts everything the tag painter calls */
const context2d = () =>
  new Proxy(
    {},
    {
      get: (_t, name) => {
        if (name === 'measureText') return (text: string) => ({ width: text.length * 7 });
        if (typeof name === 'string' && name.startsWith('create')) return () => ({ addColorStop: () => {} });
        return () => {};
      },
      set: () => true,
    },
  );

beforeAll(() => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: context2d, width: 0, height: 0 }) });
});
afterAll(() => {
  vi.unstubAllGlobals();
});

function camera(distance: number): PerspectiveCamera {
  const v = SITES.pyramid.view;
  const el = (v.elevationDeg * Math.PI) / 180;
  const az = (v.azimuthDeg * Math.PI) / 180;
  const target = new Vector3(...v.target);
  const cam = new PerspectiveCamera(38, W / H, 1, 3000);
  cam.position.set(target.x + distance * Math.cos(el) * Math.cos(az), target.y + distance * Math.sin(el), target.z + distance * Math.cos(el) * Math.sin(az));
  cam.lookAt(target);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

function scene(distance: number): { ins: Instruments; cam: PerspectiveCamera; at: (id: string) => { x: number; y: number } } {
  const ins = createInstruments(createLineKit());
  ins.setPads(SITES.pyramid, ALLOWED, 140);
  const cam = camera(distance);
  const update = () => ins.update(0.016, cam, { width: W, height: H, insets: { left: 0, right: 0, top: 0, bottom: 0 }, reach: distance }, true);
  update();
  update();
  const at = (id: string) => {
    const pad = SITES.pyramid.pads.find((p) => p.id === id)!;
    const p = new Vector3(...pad.position).project(cam);
    return { x: ((p.x + 1) / 2) * W, y: ((1 - p.y) / 2) * H };
  };
  Object.assign(ins, { _update: update });
  return { ins, cam, at };
}

const refresh = (ins: Instruments) => (ins as unknown as { _update: () => void })._update();

describe('pads 1.9 m apart (queen and queen-north in the pyramid)', () => {
  it('are within the crowded distance, as the test assumes', () => {
    const [a, b] = ['queen', 'queen-north'].map((id) => SITES.pyramid.pads.find((p) => p.id === id)!.position);
    expect(Math.hypot(a![0] - b![0], a![1] - b![1], a![2] - b![2])).toBeLessThan(CROWDED_M);
  });

  it('are drawn with smaller rings that do not run into each other (once there is room for two), while pads far apart keep the usual ring', () => {
    for (const distance of [70, 90, 130, 200, 430]) {
      const { ins, at } = scene(distance);
      const rings = new Map(ins.layout().rings.map((r) => [r.id, r]));
      const q = rings.get('queen')!;
      const n = rings.get('queen-north')!;
      expect(q.crowded && n.crowded).toBe(true);
      // (zoomed right in, the ring's floor of about half a metre across the ground takes over)
      if (distance >= 90) {
        expect(q.radiusPx).toBeLessThanOrEqual(8.6);
        expect(n.radiusPx).toBeLessThanOrEqual(8.6);
      }
      const spacing = Math.hypot(at('queen').x - at('queen-north').x, at('queen').y - at('queen-north').y);
      // with room for two (about 9 px between the centres or more) the rings together fit between them, give or take a pixel
      if (spacing >= 9) expect(q.radiusPx + n.radiusPx).toBeLessThanOrEqual(spacing + 1.5);
      // and never smaller than 4 px, so each is still a ring
      expect(Math.min(q.radiusPx, n.radiusPx)).toBeGreaterThanOrEqual(3.9);
    }
    const far = scene(430);
    const gallery = far.ins.layout().rings.find((r) => r.id === 'gallery')!;
    expect(gallery.crowded).toBe(false);
    expect(gallery.radiusPx).toBeGreaterThan(10);
  });

  it('at a usual zoom the rings of the pair are narrower than the 11.5 px every other ring has', () => {
    const { ins, at } = scene(90);
    const spacing = Math.hypot(at('queen').x - at('queen-north').x, at('queen').y - at('queen-north').y);
    expect(spacing).toBeGreaterThan(9);
    const q = ins.layout().rings.find((r) => r.id === 'queen')!;
    expect(q.radiusPx).toBeLessThan(11.5 * 0.75 + 0.01);
  });

  it('have their name tags on opposite sides', () => {
    const { ins } = scene(90);
    const labels = new Map(ins.layout().labels.map((l) => [l.id, l]));
    const q = labels.get('queen');
    const n = labels.get('queen-north');
    expect(q).toBeDefined();
    expect(n).toBeDefined();
    expect(q!.left).not.toBe(n!.left);
    // the tag of the pad on the left of the pair is on the left (a tie in x goes to the pad that sorts last)
    const view = scene(90);
    const dx = view.at('queen').x - view.at('queen-north').x;
    const leftmost = Math.abs(dx) < 3 ? 'queen-north' : dx < 0 ? 'queen' : 'queen-north';
    expect(labels.get(leftmost)!.left).toBe(true);
    // and the two do not overlap
    expect(q!.x1 <= n!.x0 || n!.x1 <= q!.x0).toBe(true);
  });

  it('a click on a pad\'s name tag picks that pad (and not the neighbouring ring)', () => {
    const { ins, cam } = scene(90);
    for (const l of ins.layout().labels) {
      const hit = ins.pick((l.x0 + l.x1) / 2, (l.y0 + l.y1) / 2, cam, W, H, false);
      expect(hit).toEqual({ type: 'pad', id: l.id, via: 'label' });
    }
  });

  it('a tag blocks nothing outside its own rectangle: a point just beside it picks by the rings as before', () => {
    const { ins, cam, at } = scene(90);
    const l = ins.layout().labels.find((x) => x.id === 'queen')!;
    // well clear of every tag, on the pad's own ring
    const hit = ins.pick(at('queen').x, at('queen').y, cam, W, H, false);
    expect(hit).toMatchObject({ type: 'pad', id: 'queen' });
    expect(hit && 'via' in hit && hit.via).toBeFalsy();
    // far from everything
    expect(ins.pick(l.x1 + 300, l.y0 - 200, cam, W, H, false)).toBeNull();
  });

  it('where the rings overlap the nearest ring centre is picked', () => {
    const { ins, cam, at } = scene(90);
    const a = at('queen');
    const b = at('queen-north');
    const along = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    // the labels sit to the sides of the pair; the points between the centres are clear of them
    const near = along(0.3);
    const far = along(0.7);
    expect(ins.pick(near.x, near.y, cam, W, H, false)).toMatchObject({ id: 'queen' });
    expect(ins.pick(far.x, far.y, cam, W, H, false)).toMatchObject({ id: 'queen-north' });
  });

  it('the hovered ring is drawn larger than its neighbour, which shows which will be picked', () => {
    const { ins, cam, at } = scene(90);
    const before = new Map(ins.layout().rings.map((r) => [r.id, r.radiusPx]));
    const p = at('queen');
    const hit = ins.pick(p.x, p.y, cam, W, H, false);
    ins.setHover(hit);
    refresh(ins);
    const after = new Map(ins.layout().rings.map((r) => [r.id, r.radiusPx]));
    expect(after.get('queen')!).toBeGreaterThan(before.get('queen')! * 1.2);
    expect(after.get('queen-north')!).toBeCloseTo(before.get('queen-north')!, 5);
  });

  it('hovering a tag keeps that tag, lit, where it stands, and hides the others so only it can be hit', () => {
    const { ins, cam } = scene(90);
    const all = ins.layout().labels;
    const target = all.find((l) => l.id === 'queen')!;
    const other = all.find((l) => l.id === 'queen-north')!;
    ins.setHover({ type: 'pad', id: 'queen', via: 'label' });
    refresh(ins);
    const now = ins.layout().labels;
    expect(now.map((l) => l.id)).toEqual(['queen']);
    expect(now[0]).toMatchObject({ x0: target.x0, x1: target.x1, left: target.left });
    // the other tag is not drawn, so a click where it was does not hit it
    const hit = ins.pick((other.x0 + other.x1) / 2, (other.y0 + other.y1) / 2, cam, W, H, false);
    expect(hit && 'via' in hit ? hit.via : undefined).not.toBe('label');
  });

  it('a touch gets a little slack round the tag', () => {
    const { ins, cam } = scene(90);
    const l = ins.layout().labels[0]!;
    expect(ins.pick(l.x0 - 4, (l.y0 + l.y1) / 2, cam, W, H, true)).toEqual({ type: 'pad', id: l.id, via: 'label' });
  });
});

describe('pads far apart are drawn as before', () => {
  it('the usual 11.5 pixel ring and the tag to the right', () => {
    const ins = createInstruments(createLineKit());
    // only two pads that are not close to each other
    ins.setPads(SITES.pyramid, ['queen', 'gallery'], 140);
    const cam = camera(430);
    ins.update(0.016, cam, { width: W, height: H, insets: { left: 0, right: 0, top: 0, bottom: 0 }, reach: 430 }, true);
    for (const r of ins.layout().rings) {
      expect(r.crowded).toBe(false);
      expect(r.radiusPx).toBeCloseTo(11.5, 0);
    }
    expect(ins.layout().labels.every((l) => !l.left)).toBe(true);
  });
});
