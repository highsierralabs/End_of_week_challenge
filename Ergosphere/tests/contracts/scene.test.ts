// A scene comes from share links and files as well as from our own code, so the validator is
// tested as a door: a good scene passes through unchanged, and nothing hostile gets past it.
import { describe, expect, it } from 'vitest';
import { MAX_MASSIVE_BODIES, SPIN_MAX } from '../../src/contracts/physics';
import { DEFAULT_OBSERVER, DEFAULT_VIEW, emptyScene, validateScene, type Scene } from '../../src/contracts/scene';

const good: Scene = {
  v: 1,
  name: 'A little of everything',
  t: 12.5,
  bodies: [
    { id: 'hole', kind: 'blackhole', name: 'Hole', mass: 10, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0.7], disk: { mdot: 0.1, outer: 40, displayKelvin: 6500 } },
    { id: 'bare', kind: 'blackhole', name: 'Bare hole', mass: 4e6, pos: [1e9, 0, 0], vel: [0, 1e-4, 0], chi: [0, 0, 0], disk: null },
    { id: 'sun', kind: 'star', name: 'Star', mass: 1, pos: [1e6, 0, 0], vel: [0, 0.003, 0], radius: 4.7e5, teff: 5772, polytrope: 3, type: 'G2V', color: '#ffeecc' },
    { id: 'earth', kind: 'planet', name: 'Planet', mass: 3e-6, pos: [1e8, 0, 0], vel: [0, 1e-4, 0], radius: 4319 },
    { id: 'ship', kind: 'probe', name: 'Ship', mass: 0, pos: [100, 0, 0], vel: [0, 0.1, 0], tau: 3, piloted: true },
    { id: 'gas', kind: 'cloud', name: 'Cloud', mass: 1e-5, pos: [0, 5e6, 0], vel: [0, 0, 0], radius: 1e6, temperature: 1e4 },
  ],
  focus: 'hole',
  camera: { rig: 'orbit', target: 'hole', offset: [0, 0, 0], distance: 300, orientation: [0, 0, 0, 1], fovY: 0.8 },
  view: { ...DEFAULT_VIEW, overlays: { ...DEFAULT_VIEW.overlays, horizon: true }, waves: { ...DEFAULT_VIEW.waves, exaggeration: 1e20 } },
  observer: DEFAULT_OBSERVER,
};

describe('validateScene', () => {
  it('returns a valid scene unchanged, with no repairs', () => {
    const r = validateScene(JSON.parse(JSON.stringify(good)));
    expect(r.repairs).toEqual([]);
    expect(r.usable).toBe(true);
    expect(r.scene).toEqual(good);
  });

  it('accepts the empty scene', () => {
    const r = validateScene(emptyScene('Blank'));
    expect(r.repairs).toEqual([]);
    expect(r.scene.name).toBe('Blank');
  });

  it('answers anything that is not a scene with an empty one, and says so', () => {
    for (const junk of [null, undefined, 3, 'scene', [], {}, { bodies: 'many' }]) {
      const r = validateScene(junk);
      expect(r.usable).toBe(false);
      expect(r.scene.bodies).toEqual([]);
      expect(r.repairs.length).toBe(1);
    }
  });

  it('caps spin and speed', () => {
    const r = validateScene({ ...good, bodies: [{ ...good.bodies[0], chi: [0, 3, 4], vel: [0, 2, 0] }] });
    const hole = r.scene.bodies[0]!;
    expect(hole.kind).toBe('blackhole');
    if (hole.kind === 'blackhole') expect(Math.hypot(...hole.chi)).toBeCloseTo(SPIN_MAX, 12);
    expect(Math.hypot(...hole.vel)).toBeLessThan(1);
    expect(r.repairs.length).toBe(2);
  });

  it('accepts its own capped output without repairing it again', () => {
    // Contract change request from T13 (2026-12-04): [5, 5, 5] used to re-trip the cap.
    for (const v of [[5, 5, 5], [0.7, 0.7, 0.7], [1e5, -3, 2], [0, 0, 0.9995]] as const) {
      const once = validateScene({ ...good, bodies: [{ ...good.bodies[0], chi: v, vel: v }] });
      const twice = validateScene(once.scene);
      expect(twice.repairs).toEqual([]);
    }
  });

  it('drops bodies it cannot place or weigh, and never lets a NaN through', () => {
    const bodies = [
      { ...good.bodies[2], id: 'a', mass: Number.NaN },
      { ...good.bodies[2], id: 'b', mass: -1 },
      { ...good.bodies[2], id: 'c', pos: [0, Number.POSITIVE_INFINITY, 0] },
      { ...good.bodies[2], id: 'd', pos: [1, 2] },
      { ...good.bodies[2], id: 'e', kind: 'unicorn' },
      'not a body',
      { ...good.bodies[2], id: 'ok', radius: Number.NaN, teff: -5, vel: 'fast', polytrope: 2 },
    ];
    const r = validateScene({ ...good, bodies, focus: null, camera: null });
    expect(r.scene.bodies.map((b) => b.id)).toEqual(['ok']);
    expect(JSON.stringify(r.scene.bodies)).not.toMatch(/null|NaN/);
    const star = r.scene.bodies[0]!;
    if (star.kind === 'star') {
      expect(star.radius).toBeGreaterThan(0);
      expect(star.teff).toBeGreaterThan(0);
      expect(star.polytrope).toBe(3);
    }
    expect(star.vel).toEqual([0, 0, 0]);
  });

  it('makes ids unique and non-empty', () => {
    const bodies = [{ ...good.bodies[3], id: 'x' }, { ...good.bodies[3], id: 'x' }, { ...good.bodies[3], id: '' }, { ...good.bodies[3], id: 7 }];
    const r = validateScene({ ...good, bodies, focus: null, camera: null });
    const ids = r.scene.bodies.map((b) => b.id);
    expect(ids.length).toBe(4);
    expect(new Set(ids).size).toBe(4);
    expect(ids.every((id) => typeof id === 'string' && id.length > 0)).toBe(true);
  });

  it('holds to the body limits and to one piloted probe', () => {
    const planets = Array.from({ length: 100 }, (_, i) => ({ ...good.bodies[3], id: `p${i}` }));
    const probes = [{ ...good.bodies[4], id: 's1' }, { ...good.bodies[4], id: 's2' }];
    const r = validateScene({ ...good, bodies: [...planets, ...probes], focus: null, camera: null });
    expect(r.scene.bodies.filter((b) => b.kind === 'planet').length).toBe(MAX_MASSIVE_BODIES);
    expect(r.scene.bodies.filter((b) => b.kind === 'probe' && b.piloted).length).toBe(1);
    expect(r.scene.bodies.filter((b) => b.kind === 'probe').length).toBe(2);
  });

  it('clears a focus or camera target that is not in the scene, and a camera that is not a camera', () => {
    const r = validateScene({ ...good, focus: 'nobody', camera: { ...good.camera, target: 'nobody' } });
    expect(r.scene.focus).toBeNull();
    expect(r.scene.camera).toBeNull();
    const r2 = validateScene({ ...good, camera: { ...good.camera, orientation: [0, 0, 0, 0] } });
    expect(r2.scene.camera).toBeNull();
    const r3 = validateScene({ ...good, camera: { ...good.camera, fovY: Number.NaN } });
    expect(r3.scene.camera).toBeNull();
  });

  it('fills missing view settings from the defaults and refuses unknown choices', () => {
    const r = validateScene({ ...good, view: { bloom: false, waves: { gridStyle: 'spirals', exaggeration: -1 } }, observer: { distance: -1 } });
    expect(r.scene.view.bloom).toBe(false);
    expect(r.scene.view.trueColour).toBe(DEFAULT_VIEW.trueColour);
    expect(r.scene.view.overlays).toEqual(DEFAULT_VIEW.overlays);
    expect(r.scene.view.waves.gridStyle).toBe('planes');
    expect(r.scene.view.waves.exaggeration).toBeNull();
    expect(r.scene.observer).toEqual(DEFAULT_OBSERVER);
    expect(r.repairs.length).toBeGreaterThan(0);
  });

  it('keeps text short and never keeps a colour that is not #rrggbb', () => {
    const r = validateScene({ ...good, name: 'x'.repeat(5000), bodies: [{ ...good.bodies[3], name: 42, color: 'url(javascript:alert(1))' }], focus: null, camera: null });
    expect(r.scene.name.length).toBeLessThanOrEqual(80);
    expect(r.scene.bodies[0]!.name).toBe('planet');
    expect(r.scene.bodies[0]!.color).toBeUndefined();
  });

  it('is stable: validating its own output changes nothing', () => {
    const hostile = { v: 9, name: 5, t: 'now', bodies: [{ ...good.bodies[0], chi: [9, 9, 9], disk: { mdot: -1, outer: 'far', displayKelvin: 5 } }], focus: 1, camera: 2, view: 3, observer: 4 };
    const once = validateScene(hostile);
    expect(once.repairs.length).toBeGreaterThan(5);
    const twice = validateScene(JSON.parse(JSON.stringify(once.scene)));
    expect(twice.repairs).toEqual([]);
    expect(twice.scene).toEqual(once.scene);
  });
});
