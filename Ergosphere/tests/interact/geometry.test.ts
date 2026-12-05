// Rays, planes, picking and placement (plan T20's first check): the geometry the pointer tools
// stand on, and the speed scale's promise that one gesture means one thing at every size.
import { describe, expect, it } from 'vitest';
import { createRng, cross, dot, norm, normalize, sub, type Vec3 } from '../../src/contracts/math';
import { kerrHole } from '../../src/physics/kerr/field';
import { horizonRadius } from '../../src/physics/kerr/radii';
import { circularSpeed } from '../../src/physics/orbits/kepler';
import {
  CLEAR_MARGIN, EDGE_ON_MIN, clearPlacement, closestOnRay, inPlane, keepOutRadius, obstaclesFor, pickBody, pixelAngle, planeAxes, planeCentre,
  rayPlane, tangentAbout, workingPlane, type Ray,
} from '../../src/interact/geometry';
import { DRAG_CIRCULAR_PX, dominantAt, dragFromSpeed, localSpeeds, speedFromDrag } from '../../src/interact/speed';
import { AU, SGR_MASS, hole, planetBody, star, viewsOf } from './fixtures';

const ray = (origin: Vec3, towards: Vec3): Ray => ({ origin, dir: normalize(sub(towards, origin)) });

describe('ray and plane', () => {
  it('meets a plane where the algebra says, and the point is on both', () => {
    const plane = { point: [1, 2, 3] as Vec3, normal: normalize([1, 1, 2]) };
    const r = ray([10, -4, 30], [0, 1, 2]);
    const hit = rayPlane(r, plane)!;
    expect(hit).not.toBeNull();
    expect(Math.abs(dot(sub(hit.point, plane.point), plane.normal))).toBeLessThan(1e-12);
    // On the ray: the offset from the origin is parallel to the direction.
    expect(norm(cross(sub(hit.point, r.origin), r.dir))).toBeLessThan(1e-11);
    expect(hit.t).toBeCloseTo(norm(sub(hit.point, r.origin)), 10);
    expect(hit.facing).toBeCloseTo(Math.abs(dot(r.dir, plane.normal)), 12);
  });

  it('gives null for a ray along the plane, and for a plane behind the ray', () => {
    const plane = { point: [0, 0, 0] as Vec3, normal: [0, 0, 1] as Vec3 };
    expect(rayPlane({ origin: [0, 0, 5], dir: [1, 0, 0] }, plane)).toBeNull();
    expect(rayPlane({ origin: [0, 0, 5], dir: [0, 0, 1] }, plane)).toBeNull();
    expect(rayPlane({ origin: [0, 0, 5], dir: normalize([1, 0, -1e-5]) }, plane)).toBeNull();
  });

  it('keeps every answer finite at astronomical distances', () => {
    const plane = { point: [3e15, -2e15, 1e14] as Vec3, normal: [0, 0, 1] as Vec3 };
    const hit = rayPlane(ray([3e15, -2e15, 9e17], [3.1e15, -2e15, 1e14]), plane)!;
    expect(hit.point.every(Number.isFinite)).toBe(true);
    expect(hit.point[0]).toBeCloseTo(3.1e15, -4);
  });

  it('spans a plane with two unit vectors perpendicular to the normal and each other', () => {
    const n = normalize([0.3, -0.5, 0.8]);
    const [u, v] = planeAxes(n);
    expect(norm(u)).toBeCloseTo(1, 12);
    expect(norm(v)).toBeCloseTo(1, 12);
    expect(Math.abs(dot(u, n))).toBeLessThan(1e-12);
    expect(Math.abs(dot(v, n))).toBeLessThan(1e-12);
    expect(Math.abs(dot(u, v))).toBeLessThan(1e-12);
    expect(Math.abs(dot(inPlane([4, 5, 6], n), n))).toBeLessThan(1e-12);
    // The way round the axis: a quarter turn ahead of +x about +z is +y.
    expect(tangentAbout([0, 0, 1], [1, 0, 0])).toEqual([0, 1, 0]);
  });
});

describe('the working plane', () => {
  const bodies = viewsOf([
    hole('spinner', 1e6, [0, 0, 0], [0, 0, 0], [0.3, 0, 0.4]),
    star('sun', 1, 471000, [5e9, 0, 0], [0, 0.01, 0.002]),
    planetBody('rock', 3e-6, 4300, [5e9 + 1e8, 0, 0], [0, 0.01 + 1e-4, 0.002]),
  ]);

  it('is perpendicular to the spin of a spinning hole', () => {
    const p = workingPlane('orbit', bodies[0]!, bodies, [0, 0, -1]);
    expect(p.from).toBe('spin');
    expect(norm(cross(p.normal, [0.3, 0, 0.4]))).toBeLessThan(1e-12);
    expect(p.point).toEqual([0, 0, 0]);
    expect(p.centreId).toBe('spinner');
  });

  it('is the plane of its orbit for a body that goes round something', () => {
    const p = workingPlane('orbit', bodies[1]!, bodies, [0, 0, -1]);
    expect(p.from).toBe('orbit');
    // r x v of the star about the hole.
    const axis = normalize(cross([5e9, 0, 0], [0, 0.01, 0.002]));
    expect(norm(sub(p.normal, axis))).toBeLessThan(1e-12);
  });

  it('is the scene\'s x-y plane for a body with neither spin nor orbit, and for no body at all', () => {
    const lone = viewsOf([hole('h', 10)]);
    expect(workingPlane('orbit', lone[0]!, lone, [0, 0, -1]).from).toBe('scene');
    const empty = workingPlane('orbit', null, [], [0, 0, -1]);
    expect(empty.normal).toEqual([0, 0, 1]);
    expect(empty.point).toEqual([0, 0, 0]);
    expect(empty.centreId).toBeNull();
  });

  it('faces the camera when asked, and when the orbit plane is seen nearly edge-on', () => {
    const lone = viewsOf([hole('h', 10)]);
    const forward = normalize([1, 2, -0.5]);
    const asked = workingPlane('camera', lone[0]!, lone, forward);
    expect(asked.from).toBe('camera');
    expect(asked.fellBack).toBe(false);
    expect(norm(sub(asked.normal, [-forward[0], -forward[1], -forward[2]]))).toBeLessThan(1e-12);

    const edge = normalize([1, 0, -0.5 * EDGE_ON_MIN]);
    const fell = workingPlane('orbit', lone[0]!, lone, edge);
    expect(fell.fellBack).toBe(true);
    expect(fell.from).toBe('camera');
    const steep = workingPlane('orbit', lone[0]!, lone, normalize([1, 0, -2 * EDGE_ON_MIN]));
    expect(steep.fellBack).toBe(false);
  });

  it('centres on the focused body, else the heaviest hole, else the heaviest body', () => {
    expect(planeCentre(bodies, 'rock')?.id).toBe('rock');
    expect(planeCentre(bodies, null)?.id).toBe('spinner');
    expect(planeCentre(bodies, 'gone')?.id).toBe('spinner');
    expect(planeCentre(bodies.slice(1), null)?.id).toBe('sun');
    expect(planeCentre([], null)).toBeNull();
  });
});

describe('placement', () => {
  it('counts a hole out to the farthest reach of its horizon, sqrt(r+^2 + a^2)', () => {
    // r+ = M + sqrt(M^2 - a^2) (architecture.md section 5.1); the surface r = r+ of
    // Kerr-Schild coordinates reaches sqrt(r+^2 + a^2) from the centre at the equator.
    const b = viewsOf([hole('h', 10, [0, 0, 0], [0, 0, 0], [0, 0, 0.6])])[0]!;
    const rPlus = horizonRadius(kerrHole(10, 0.6));
    expect(rPlus).toBeCloseTo(10 + Math.sqrt(100 - 36), 12);
    expect(keepOutRadius(b)).toBeCloseTo(Math.hypot(rPlus, 6), 12);
    expect(keepOutRadius(viewsOf([hole('h', 10)])[0]!)).toBeCloseTo(20, 12);
    expect(keepOutRadius(viewsOf([star('s', 1, 471000, [0, 0, 0])])[0]!)).toBe(471000);
    // A gas cloud is not solid.
    expect(keepOutRadius(viewsOf([{ id: 'c', kind: 'cloud', name: 'c', mass: 1e-5, pos: [0, 0, 0], vel: [0, 0, 0], radius: 5e9, temperature: 1e4 }])[0]!)).toBe(0);
  });

  it('never leaves a placement inside a horizon or another body, over 20,000 random rays', () => {
    const rng = createRng(20);
    const bodies = viewsOf([
      hole('big', 1e6, [0, 0, 0], [0, 0, 0], [0, 0, 0.9]),
      hole('small', 2e5, [2.6e6, 3e5, 0]),
      star('giant', 1, 1.5e6, [-3e6, 1e6, 2e5]),
      star('near', 1, 9e5, [-3e6, 2.8e6, 0]),
      planetBody('rock', 3e-6, 2e5, [1e6, -3e6, 0]),
    ]);
    const obstacles = obstaclesFor(bodies, 3e5);
    let pushed = 0;
    for (let i = 0; i < 20000; i++) {
      const origin: Vec3 = [(rng.next() - 0.5) * 4e7, (rng.next() - 0.5) * 4e7, 1.5e7 + rng.next() * 1e7];
      const target: Vec3 = [(rng.next() - 0.5) * 9e6, (rng.next() - 0.5) * 9e6, 0];
      const r = ray(origin, target);
      const hit = rayPlane(r, { point: [0, 0, 0], normal: [0, 0, 1] })!;
      const cleared = clearPlacement(hit.point, r, obstacles);
      if (cleared.pushedBy !== null) pushed++;
      for (const o of obstacles) expect(norm(sub(cleared.point, o.pos))).toBeGreaterThanOrEqual(o.clearance);
      // Pushed out along the ray: still on it, and nearer the camera than the plane was.
      expect(norm(cross(sub(cleared.point, r.origin), r.dir)) / norm(sub(cleared.point, r.origin))).toBeLessThan(1e-9);
      if (cleared.pushedBy !== null) expect(closestOnRay(r, cleared.point).t).toBeLessThan(hit.t);
      else expect(cleared.point).toBe(hit.point);
    }
    // The scene is crowded enough that the rule is really exercised.
    expect(pushed).toBeGreaterThan(2000);
  });

  it('says which body it moved the placement out of, and leaves room for the new body itself', () => {
    const bodies = viewsOf([hole('Sagittarius A*', SGR_MASS)]);
    const own = 471000;
    const obstacles = obstaclesFor(bodies, own);
    expect(obstacles[0]!.clearance).toBeCloseTo((2 * SGR_MASS + own) * CLEAR_MARGIN, 3);
    const r: Ray = { origin: [1e6, 0, 1e9], dir: [0, 0, -1] };
    const cleared = clearPlacement([1e6, 0, 0], r, obstacles);
    expect(cleared.pushedBy).toBe('Sagittarius A*');
    expect(norm(cleared.point)).toBeGreaterThanOrEqual(obstacles[0]!.clearance);
    expect(cleared.point[0]).toBeCloseTo(1e6, 3);
    expect(cleared.point[2]).toBeGreaterThan(0);
  });

  it('moves a placement straight out when the camera itself is inside the clearance', () => {
    const obstacles = [{ id: 'a', name: 'A', pos: [0, 0, 0] as Vec3, clearance: 100 }];
    const cleared = clearPlacement([10, 0, 0], { origin: [0, 0, 50], dir: normalize([10, 0, -50]) }, obstacles);
    expect(norm(cleared.point)).toBeGreaterThanOrEqual(100);
    expect(cleared.pushedBy).toBe('A');
  });

  it('skips the body being moved, and gives two probes no room to keep', () => {
    const bodies = viewsOf([hole('h', 10), { id: 'p', kind: 'probe', name: 'p', mass: 0, pos: [100, 0, 0], vel: [0, 0, 0], tau: 0, piloted: false }]);
    expect(obstaclesFor(bodies, 0).map((o) => o.id)).toEqual(['h']);
    expect(obstaclesFor(bodies, 5, 'h').map((o) => o.id)).toEqual(['p']);
  });
});

describe('picking', () => {
  const positions: Vec3[] = [[0, 0, -100], [3, 0, -100], [0.4, 0, -10], [0, 0, 50]];
  const sizes = [1, 1, 0.05, 1];

  it('picks the body the ray points at, within the tolerance and the body\'s own size', () => {
    const along: Ray = { origin: [0, 0, 0], dir: [0, 0, -1] };
    // Body 2 is nearer but 2.3 degrees off the ray; body 0 is dead ahead.
    expect(pickBody(along, positions, sizes, 0.01)?.index).toBe(0);
    expect(pickBody(ray([0, 0, 0], [0.4, 0, -10]), positions, sizes, 0.01)?.index).toBe(2);
    expect(pickBody(ray([0, 0, 0], [3, 0, -100]), positions, sizes, 0.01)?.index).toBe(1);
  });

  it('picks nothing when the ray points at nothing, and never a body behind the camera', () => {
    expect(pickBody(ray([0, 0, 0], [50, 50, -100]), positions, sizes, 0.01)).toBeNull();
    expect(pickBody({ origin: [0, 0, 0], dir: [0, 0, 1] }, positions.slice(0, 3), sizes, 0.01)).toBeNull();
    expect(pickBody({ origin: [0, 0, 0], dir: [0, 0, 1] }, positions, sizes, 0.01)?.index).toBe(3);
  });

  it('lets a small body in front of a large one be picked by pointing at it', () => {
    // A planet 1 unit across in front of a star 40 across, a little off the star's centre.
    const pos: Vec3[] = [[0, 0, -1000], [6, 0, -100]];
    const size = [20, 0.5];
    expect(pickBody(ray([0, 0, 0], [6, 0, -100]), pos, size, 0.004)?.index).toBe(1);
    expect(pickBody(ray([0, 0, 0], [-10, 0, -1000]), pos, size, 0.004)?.index).toBe(0);
  });

  it('turns pixels into an angle at the middle of the view', () => {
    // Half the view's height is half the field of view.
    expect(pixelAngle(450, 1, 900)).toBeCloseTo(0.5, 12);
    expect(pixelAngle(0, 1, 900)).toBe(0);
  });
});

describe('the speed scale', () => {
  it('gives circular speed for the same number of pixels at 10 M from a hole and 10 au from a star', () => {
    const scenes = [
      { bodies: viewsOf([hole('h', SGR_MASS)]), pos: [10 * SGR_MASS, 0, 0] as Vec3 },
      { bodies: viewsOf([star('sun', 1, 471000, [0, 0, 0])]), pos: [10 * AU, 0, 0] as Vec3 },
    ];
    const pixels = scenes.map((s) => {
      const centre = dominantAt(s.pos, s.bodies)!;
      const local = localSpeeds(s.pos, 1e-6, centre, [0, 0, 1]);
      // The speeds themselves are about ten thousand times apart.
      expect(local.circular).toBeCloseTo(circularSpeed(norm(s.pos), centre.mass + 1e-6), 12);
      expect(speedFromDrag(DRAG_CIRCULAR_PX, local.circular)).toBeCloseTo(local.circular, 15);
      return dragFromSpeed(local.circular, local.circular);
    });
    expect(pixels[0]).toBe(DRAG_CIRCULAR_PX);
    expect(pixels[1]).toBe(DRAG_CIRCULAR_PX);
    const c0 = localSpeeds(scenes[0]!.pos, 1e-6, dominantAt(scenes[0]!.pos, scenes[0]!.bodies)!, [0, 0, 1]);
    const c1 = localSpeeds(scenes[1]!.pos, 1e-6, dominantAt(scenes[1]!.pos, scenes[1]!.bodies)!, [0, 0, 1]);
    expect(c0.circular / c1.circular).toBeGreaterThan(1000);
    // Escape speed is the square root of two times circular, so the same drag again.
    expect(dragFromSpeed(c0.escape, c0.circular)).toBeCloseTo(DRAG_CIRCULAR_PX * Math.SQRT2, 6);
    expect(dragFromSpeed(c1.escape, c1.circular)).toBeCloseTo(DRAG_CIRCULAR_PX * Math.SQRT2, 6);
  });

  it('is linear, and zero for no drag or no centre', () => {
    expect(speedFromDrag(60, 0.2)).toBeCloseTo(0.1, 15);
    expect(speedFromDrag(240, 0.2)).toBeCloseTo(0.4, 15);
    expect(speedFromDrag(0, 0.2)).toBe(0);
    expect(speedFromDrag(100, 0)).toBe(0);
    expect(dragFromSpeed(0.1, 0.2)).toBeCloseTo(60, 12);
  });

  it('measures against the body that pulls hardest there, light or heavy', () => {
    const bodies = viewsOf([hole('h', 1e6), star('sun', 1, 471000, [1e9, 0, 0])]);
    expect(dominantAt([1e9 + 1e5, 0, 0], bodies)?.id).toBe('sun');
    expect(dominantAt([5e8, 0, 0], bodies)?.id).toBe('h');
    expect(dominantAt([5e8, 0, 0], bodies, 'h')?.id).toBe('sun');
    expect(dominantAt([0, 0, 0], [])).toBeNull();
  });
});
