// Label anchors, the overlay layer's definition and switches, and the overlays' notes.
import { describe, expect, it } from 'vitest';
import { DEFAULT_VIEW, type OverlaySettings, type ViewSettings } from '../../../src/contracts/scene';
import { kerrHole } from '../../../src/physics/kerr/field';
import { photonOrbitImpact } from '../../../src/physics/kerr/radii';
import { createFlatView, setFlatView } from '../../../src/render/bodies/view';
import { SHADOW_RADIUS_M, anchorOf, createAnchor, drawnRadius, labelAnchors } from '../../../src/render/overlays/anchors';
import { DIAGRAM_NOTE_ID, MAX_DIAGRAM_HOLES, diagramOverlaysOn, gridDrawn, layers, overlayOptions } from '../../../src/render/overlays/layer';
import { notes } from '../../../src/render/overlays/notes';
import { frameAt, makeCamera, makeSnapshot } from '../bodies/helpers';

describe('label anchors', () => {
  // A camera at +z looking down at the origin, x to the right and y up in the picture.
  const camera = makeCamera([0, 0, 1000]);
  const snapshot = makeSnapshot([
    { id: 'centre', kind: 'star', pos: [0, 0, 0], mass: 1, radius: 10, temperature: 5000 },
    { id: 'right-up', kind: 'planet', pos: [100, 50, 0], mass: 1e-6, radius: 2 },
    { id: 'behind', kind: 'planet', pos: [0, 0, 2000], mass: 1e-6, radius: 2 },
    { id: 'off', kind: 'planet', pos: [5000, 0, 0], mass: 1e-6, radius: 2 },
    { id: 'gas', kind: 'star', pos: [10, 10, 0], mass: 1, radius: 10, ghost: true },
    { id: 'probe', kind: 'probe', pos: [-100, 0, 0] },
  ]);

  it('place each body in the picture, from the top left as a page counts', () => {
    const anchors = labelAnchors(snapshot, camera, frameAt(), 1600, 900);
    expect(anchors.map((a) => a.id)).toEqual(['centre', 'right-up', 'behind', 'off', 'gas', 'probe']);
    const [centre, rightUp, behind, off, gas, probe] = anchors;
    expect([centre!.x, centre!.y, centre!.onScreen]).toEqual([0.5, 0.5, true]);
    expect(centre!.distance).toBe(1000);
    // To the right is a larger x; up in the picture is a smaller y.
    expect(rightUp!.x).toBeGreaterThan(0.5);
    expect(rightUp!.y).toBeLessThan(0.5);
    expect(rightUp!.px).toBeCloseTo(800 + (100 / 1000) * (450 / Math.tan(0.4)), 9);
    expect(rightUp!.py).toBeCloseTo(450 + (50 / 1000) * (450 / Math.tan(0.4)), 9);
    expect(behind!.onScreen).toBe(false);
    expect(off!.onScreen).toBe(false);
    expect(gas!.onScreen).toBe(false);
    expect(probe!.onScreen).toBe(true);
    expect(probe!.radiusPx).toBe(0);
    // The same array is filled again, and shrinks with the scene.
    expect(labelAnchors(snapshot, camera, frameAt(), 1600, 900, anchors)).toBe(anchors);
    expect(labelAnchors(makeSnapshot([]), camera, frameAt(), 1600, 900, anchors).length).toBe(0);
  });

  it('give the size a body is drawn at: its disc, or a hole\'s shadow', () => {
    // The shadow of a hole without spin has radius sqrt(27) M, the critical impact parameter
    // (T02's `photonOrbitImpact`; architecture.md section 10).
    expect(SHADOW_RADIUS_M).toBeCloseTo(photonOrbitImpact(kerrHole(1, 0), 1), 12);
    const scene = makeSnapshot([
      { id: 'hole', kind: 'blackhole', pos: [0, 0, 0], mass: 4 },
      { id: 'star', kind: 'star', pos: [300, 0, 0], mass: 1, radius: 30, temperature: 5000 },
    ]);
    expect(drawnRadius(scene, 0)).toBeCloseTo(4 * Math.sqrt(27), 12);
    expect(drawnRadius(scene, 1)).toBe(30);
    const view = setFlatView(createFlatView(), camera, frameAt(), 1600, 900);
    const anchor = createAnchor();
    expect(anchorOf(scene, 0, view, [], anchor)).toBe(true);
    const r = 4 * Math.sqrt(27);
    expect(anchor.radiusPx).toBeCloseTo((view.focal * r) / Math.sqrt(1000 * 1000 - r * r), 9);
  });

  it('are where a body is drawn: on its first image when its light passes a hole', () => {
    const scene = makeSnapshot([
      { id: 'hole', kind: 'blackhole', pos: [0, 0, 0], mass: 1 },
      { id: 'star', kind: 'star', pos: [30, 0, -400], mass: 1e-6, radius: 1, temperature: 5000 },
    ]);
    const anchors = labelAnchors(scene, camera, frameAt(), 1600, 900);
    const straight = 800 + (30 / 1400) * (450 / Math.tan(0.4));
    // Pushed outwards from the hole, which is at the middle of the picture.
    expect(anchors[1]!.px).toBeGreaterThan(straight + 5);
    expect(anchors[0]!.px).toBeCloseTo(800, 9);
  });
});

describe('the overlay layer', () => {
  it('is one layer of the overlay stage, and (Rev 6) the traced rays in the scene stage', () => {
    expect(layers.map((l) => [l.id, l.stage])).toEqual([['overlays', 'overlay'], ['overlays.rays', 'scene']]);
    expect(MAX_DIAGRAM_HOLES).toBeGreaterThanOrEqual(4);
  });

  it('says a diagram is on for every overlay but trails and labels', () => {
    const off: OverlaySettings = { horizon: false, ergosphere: false, photonOrbit: false, isco: false, tidalRadius: false, orbitPaths: false, trails: false, labels: false, grid: false, spinAxis: false };
    const withOnly = (key: keyof OverlaySettings): ViewSettings => ({ ...DEFAULT_VIEW, overlays: { ...off, [key]: true } });
    // The default view has trails and labels on and no diagram.
    expect(diagramOverlaysOn(DEFAULT_VIEW)).toBe(false);
    for (const key of Object.keys(off) as (keyof OverlaySettings)[]) {
      expect(diagramOverlaysOn(withOnly(key))).toBe(key !== 'trails' && key !== 'labels');
    }
  });

  it('starts with the grid in gravitational radii and nothing drawn', () => {
    expect(overlayOptions.gridUnit).toBeNull();
    expect(gridDrawn).toEqual({ step: 0, stepInUnit: 0, rings: 0 });
  });
});

describe('the overlay notes', () => {
  it('are well formed, and the diagram tag\'s note exists', () => {
    expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length);
    expect(notes.some((n) => n.id === DIAGRAM_NOTE_ID)).toBe(true);
    for (const n of notes) {
      expect(n.id).toMatch(/^overlays-[a-z-]+$/);
      expect(n.feature).toBe('overlays');
      expect(n.body.length).toBeGreaterThan(200);
      expect(n.approximations.length).toBeGreaterThanOrEqual(2);
      expect(n.sources.length).toBeGreaterThanOrEqual(1);
      for (const s of n.sources) expect(Boolean(s.doi ?? s.arxiv ?? s.url)).toBe(true);
      expect(n.body).not.toMatch(/[<>]/);
      expect(n.body).not.toMatch(/[A-Za-z]:\\|localhost|\d+\.\d+\.\d+\.\d+/);
    }
  });

  it('quote the numbers the code gives', () => {
    const text = notes.map((n) => n.body).join('\n');
    expect(text).toContain('The horizon of a hole without spin is at 2 M');
    expect(text).toContain('a radius of about 5.2 M');
    expect(SHADOW_RADIUS_M).toBeCloseTo(5.2, 1);
    expect(text).toContain('The photon orbit at 3 M');
  });
});
