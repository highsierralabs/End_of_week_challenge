// Picking a body with a click, laying names beside bodies, the tall-window pull-back and the
// scene a first visit opens.
import { describe, expect, it } from 'vitest';
import { COMPOSED_ASPECT, FIRST_SCENARIO, FIRST_VIEW, MAX_PULL_BACK, firstScenarioId, firstViewPose, pullBackFor } from '../../src/app/firstView';
import { axesOf } from '../../src/camera/quat';
import { emptyScene } from '../../src/contracts/scene';
import { scenarios } from '../../src/scenarios/scenarios';
import { LABEL_LINE_PX, MAX_LABELS, PICK_MIN_PX, PICK_MIN_TOUCH_PX, pickBody, placeLabels, type Place } from '../../src/app/pick';

const W = 1000;
const H = 500;

/** A place given in CSS pixels on a 1000 by 500 picture. */
function place(id: string, x: number, y: number, radiusPx = 0, more: Partial<Place> = {}): Place {
  return { id, name: id, kind: 'planet', x: x / W, y: y / H, radiusPx, distance: 1, onScreen: true, ...more };
}

describe('pickBody', () => {
  it('finds the body under the pointer and nothing in empty sky', () => {
    const places = [place('earth', 200, 100), place('mars', 600, 300)];
    expect(pickBody(places, 203, 98, W, H, 1)).toBe('earth');
    expect(pickBody(places, 598, 305, W, H, 1)).toBe('mars');
    expect(pickBody(places, 400, 200, W, H, 1)).toBeNull();
  });

  it('gives a point-like body a target a pointer can hit, and a finger a larger one', () => {
    const places = [place('probe', 500, 250)];
    expect(pickBody(places, 500 + PICK_MIN_PX - 1, 250, W, H, 1)).toBe('probe');
    expect(pickBody(places, 500 + PICK_MIN_PX + 1, 250, W, H, 1)).toBeNull();
    expect(pickBody(places, 500 + PICK_MIN_PX + 1, 250, W, H, 1, true)).toBe('probe');
    expect(pickBody(places, 500 + PICK_MIN_TOUCH_PX + 1, 250, W, H, 1, true)).toBeNull();
  });

  it('uses the drawn size of a large body, in CSS pixels whatever the pixel ratio', () => {
    // 200 device pixels of radius at a ratio of 2 is 100 CSS pixels.
    const places = [place('hole', 500, 250, 200, { kind: 'blackhole' })];
    expect(pickBody(places, 590, 250, W, H, 2)).toBe('hole');
    expect(pickBody(places, 610, 250, W, H, 2)).toBeNull();
  });

  it('picks a small body in front of a large one', () => {
    const places = [place('hole', 500, 250, 150, { kind: 'blackhole' }), place('planet', 540, 250)];
    expect(pickBody(places, 538, 252, W, H, 1)).toBe('planet');
    expect(pickBody(places, 460, 250, W, H, 1)).toBe('hole');
  });

  it('picks the nearer of two small bodies', () => {
    const places = [place('a', 500, 250), place('b', 512, 250)];
    expect(pickBody(places, 503, 250, W, H, 1)).toBe('a');
    expect(pickBody(places, 510, 250, W, H, 1)).toBe('b');
  });

  it('ignores what is off screen', () => {
    expect(pickBody([place('behind', 500, 250, 0, { onScreen: false })], 500, 250, W, H, 1)).toBeNull();
  });
});

describe('placeLabels', () => {
  it('puts a name up and to the right of its body', () => {
    const [label] = placeLabels([place('Earth', 400, 250, 20)], null, W, H, 1);
    expect(label).toBeDefined();
    expect(label!.left).toBeGreaterThan(400);
    expect(label!.top + LABEL_LINE_PX).toBeLessThan(250);
    expect(label!.selected).toBe(false);
  });

  it('puts it to the left near the right edge, and leaves out one that would not fit at all', () => {
    const [right] = placeLabels([place('Neptune', 990, 250)], null, W, H, 1);
    expect(right!.left).toBeLessThan(990);
    expect(placeLabels([place('Top', 500, 5)], null, W, H, 1)).toHaveLength(0);
  });

  it('leaves out a name that would lie on another, keeping the selected one first', () => {
    const places = [place('Alpha', 400, 250, 0, { kind: 'star' }), place('Beta', 404, 252, 0, { kind: 'planet' })];
    expect(placeLabels(places, null, W, H, 1).map((l) => l.id)).toEqual(['Alpha']);
    const picked = placeLabels(places, 'Beta', W, H, 1);
    expect(picked.map((l) => l.id)).toEqual(['Beta']);
    expect(picked[0]!.selected).toBe(true);
  });

  it('orders holes before stars before planets, then nearest first', () => {
    const places = [
      place('far planet', 100, 400, 0, { distance: 9 }),
      place('near planet', 300, 400, 0, { distance: 2 }),
      place('star', 500, 400, 0, { kind: 'star', distance: 50 }),
      place('hole', 700, 400, 0, { kind: 'blackhole', distance: 100 }),
    ];
    expect(placeLabels(places, null, W, H, 1).map((l) => l.id)).toEqual(['hole', 'star', 'near planet', 'far planet']);
  });

  it('shows no more names than a picture can carry, skips the nameless and reuses its list', () => {
    const many: Place[] = [];
    for (let i = 0; i < 60; i++) many.push(place(`b${i}`, 40 + (i % 10) * 95, 60 + Math.floor(i / 10) * 70));
    many.push(place('', 900, 450));
    const out: ReturnType<typeof placeLabels> = [];
    const first = placeLabels(many, null, W, H, 1, out);
    expect(first).toBe(out);
    expect(first).toHaveLength(MAX_LABELS);
    expect(placeLabels([place('one', 500, 250)], null, W, H, 1, out)).toHaveLength(1);
  });
});

describe('pullBackFor', () => {
  it('leaves a wide window alone', () => {
    expect(pullBackFor(16 / 9)).toBe(1);
    expect(pullBackFor(COMPOSED_ASPECT)).toBe(1);
  });

  it('stands back in a tall one, in proportion, up to a limit', () => {
    expect(pullBackFor(1)).toBeCloseTo(COMPOSED_ASPECT, 12);
    expect(pullBackFor(412 / 915)).toBe(MAX_PULL_BACK);
  });

  it('does nothing with a size it cannot use', () => {
    for (const bad of [0, -1, NaN, Infinity]) expect(pullBackFor(bad)).toBe(1);
  });
});

describe('the first scene', () => {
  it('is a scenario the build has', () => {
    expect(scenarios.some((s) => s.id === FIRST_SCENARIO)).toBe(true);
    expect(firstScenarioId(scenarios)).toBe(FIRST_SCENARIO);
  });

  it('is a known hole drawn with a disk, seen well off its spin axis', () => {
    const scene = scenarios.find((s) => s.id === FIRST_SCENARIO)!.build();
    const hole = scene.bodies.find((b) => b.kind === 'blackhole');
    expect(hole?.kind === 'blackhole' && hole.disk).toBeTruthy();
    expect(hole?.kind === 'blackhole' && Math.hypot(...hole.chi)).toBeGreaterThan(0);
    expect(scene.camera).not.toBeNull();
  });

  it('falls back when the build lacks it, and gives null for a build with no scenes', () => {
    expect(firstScenarioId([{ id: 'solar-system' }, { id: 'known-sgr-a-star' }])).toBe('known-sgr-a-star');
    expect(firstScenarioId([{ id: 'solar-system' }])).toBe('solar-system');
    expect(firstScenarioId([])).toBeNull();
  });
});

describe('the first view (Rev 3)', () => {
  const hole = (chi: [number, number, number]) => ({ id: 'h', kind: 'blackhole' as const, name: 'H', mass: 10, pos: [0, 0, 0] as [number, number, number], vel: [0, 0, 0] as [number, number, number], chi, disk: null });
  const sceneWith = (chi: [number, number, number]) => ({ ...emptyScene('x'), bodies: [hole(chi)] });

  it('stands 72 M out, 80 degrees from the spin axis, with the spin pointing down in the picture', () => {
    const pose = firstViewPose(sceneWith([0, 0, 0.5]))!;
    expect(pose.target).toBe('h');
    expect(pose.distance).toBeCloseTo(FIRST_VIEW.distanceM * 10, 9);
    const a = axesOf(pose.orientation);
    // back is the direction from the hole to the camera; its angle from the spin axis is 80 degrees.
    const fromAxis = Math.acos(-a.forward[2]);
    expect(Math.min(fromAxis, Math.PI - fromAxis)).toBeCloseTo(FIRST_VIEW.inclination, 9);
    // The spin (+z) points down the picture, which puts a prograde disk's approaching side on the right.
    expect(a.up[2]).toBeLessThan(0);
    // A disk turning with the spin: the point at the picture's right moves towards the camera.
    const right = a.right;
    const vel = [-right[1], right[0], 0];
    const toCamera = [-a.forward[0], -a.forward[1], -a.forward[2]];
    expect(vel[0]! * toCamera[0]! + vel[1]! * toCamera[1]! + vel[2]! * toCamera[2]!).toBeGreaterThan(0);
  });

  it('turns over for a spin along -z, and leaves a tilted spin to the scenario', () => {
    expect(axesOf(firstViewPose(sceneWith([0, 0, -0.5]))!.orientation).up[2]).toBeGreaterThan(0);
    expect(firstViewPose(sceneWith([0.3, 0, 0.3]))).toBeNull();
    expect(firstViewPose(emptyScene('nothing'))).toBeNull();
  });
});
