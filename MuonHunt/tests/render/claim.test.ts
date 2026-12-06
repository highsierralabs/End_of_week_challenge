// The claim marker's drag (plan T04 follow-up 5): it must never jump when the pointer's ray to the
// marker's plane crosses the shallow-angle cutoff in the middle of a drag.
import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import type { SiteDef } from '../../src/contracts';
import { createClaim } from '../../src/render/claim';
import { createLineKit } from '../../src/render/lines';

const SITE = { analysis: { min: [-60, 0, -60], max: [60, 40, 60], voxelM: 2 } } as unknown as SiteDef;

function setup(camera: [number, number, number], marker: [number, number, number]) {
  const kit = createLineKit();
  const claim = createClaim(kit);
  claim.setWorld(SITE, 30);
  claim.set({ center: marker, radiusM: 1.5, sign: 'void' }, true);
  const cam = new PerspectiveCamera(38, 800 / 600, 0.1, 2000);
  cam.position.set(...camera);
  cam.lookAt(...marker);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return { claim, cam };
}

/** drag the pointer from (x, y) by (dx, dy) pixels in single pixels; returns the largest move of the marker in one step, metres */
function dragSteps(claim: ReturnType<typeof setup>['claim'], cam: PerspectiveCamera, x: number, y: number, dx: number, dy: number, steps: number): { worst: number; moved: number } {
  claim.startDrag('level', x, y, cam, 800, 600);
  let last = claim.centre()!;
  const start = last.clone();
  let worst = 0;
  for (let i = 1; i <= steps; i++) {
    claim.drag(x + dx * i, y + dy * i, cam, 800, 600);
    const now = claim.centre()!;
    worst = Math.max(worst, now.distanceTo(last));
    last = now;
  }
  claim.endDrag();
  return { worst, moved: last.distanceTo(start) };
}

describe('claim marker drag', () => {
  it('does not jump when the first pixel of the drag crosses the shallow-ray cutoff (the reported case)', () => {
    // 800 x 600 view, camera [10, 19.2, 0] looking at the marker [0, 18, 0], grabbed at (450, 300)
    const { claim, cam } = setup([10, 19.2, 0], [0, 18, 0]);
    const { worst } = dragSteps(claim, cam, 450, 300, 0, 1, 1);
    // one pixel is about a centimetre across the screen; on a shallow plane it may be ten
    expect(worst).toBeLessThan(0.2);
  });

  it('moves smoothly across the whole range of ray slopes, down and up', () => {
    for (const camY of [18.5, 19.2, 19.6, 20.5, 25]) {
      const { claim, cam } = setup([10, camY, 0], [0, 18, 0]);
      const down = dragSteps(claim, cam, 450, 300, 0, 1, 60);
      expect(down.worst).toBeLessThan(0.4);
      const up = dragSteps(claim, cam, 450, 360, 0, -1, 60);
      expect(up.worst).toBeLessThan(0.4);
    }
  });

  it('a drag that starts on the screen method and then meets a steeper ray does not snap to the pointer', () => {
    // nearly edge on at the start (camera barely above the marker's plane)
    const { claim, cam } = setup([10, 18.4, 0], [0, 18, 0]);
    const { worst } = dragSteps(claim, cam, 400, 300, 0, 1, 200);
    expect(worst).toBeLessThan(0.6);
  });

  it('keeps the height of the marker while dragging on the level', () => {
    const { claim, cam } = setup([10, 25, 0], [0, 18, 0]);
    dragSteps(claim, cam, 400, 300, 40, 25, 30);
    expect(claim.centre()!.y).toBeCloseTo(18, 6);
  });

  it('a drag from straight above still follows the pointer (the plane method)', () => {
    const { claim, cam } = setup([0.01, 60, 0], [0, 18, 0]);
    const start = claim.centre()!.clone();
    const { moved } = dragSteps(claim, cam, 400, 300, 50, 0, 1);
    expect(moved).toBeGreaterThan(1);
    expect(claim.centre()!.y).toBeCloseTo(start.y, 6);
  });
});
