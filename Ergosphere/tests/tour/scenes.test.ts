// The scene the tour builds: valid as it is, and saying what the captions say of it.
import { describe, expect, it } from 'vitest';
import { validateScene } from '../../src/contracts/scene';
import { SIM_LENGTH_M } from '../../src/contracts/units';
import { HOLE_ID, HOLE_MASS, TOUR_SCENES } from '../../src/tour/scenes';

describe('tour scenes', () => {
  it('pass validateScene unchanged, with no repairs', () => {
    for (const [id, t] of Object.entries(TOUR_SCENES)) {
      const scene = t.build();
      const checked = validateScene(scene);
      expect(checked.repairs, id).toEqual([]);
      expect(checked.scene, id).toEqual(scene);
      expect(scene.bodies.some((b) => b.id === t.holeId), id).toBe(true);
      expect(t.warp, id).toBeGreaterThan(0);
    }
  });

  it('the lone hole is alone, without spin or disk, so the stops can add them', () => {
    const scene = TOUR_SCENES.hole.build();
    expect(scene.bodies).toHaveLength(1);
    const h = scene.bodies[0]!;
    expect(h.id).toBe(HOLE_ID);
    if (h.kind !== 'blackhole') throw new Error('not a hole');
    expect(h.chi).toEqual([0, 0, 0]);
    expect(h.disk).toBeNull();
  });

  it('has a horizon of about 30 km (2 M for ten solar masses; note ship-tides says 30 km)', () => {
    const km = (2 * HOLE_MASS * SIM_LENGTH_M) / 1000;
    expect(km).toBeGreaterThan(29);
    expect(km).toBeLessThan(30);
  });
});
