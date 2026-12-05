// The select tool without a page (plan T20): hover, select, move on the working plane, re-aim
// by the velocity handle, and the promise that a drag is the editor's own edit as one undo step.
import { describe, expect, it } from 'vitest';
import { norm, sub } from '../../src/contracts/math';
import { type Body } from '../../src/contracts/scene';
import { type EditCommand } from '../../src/contracts/sim';
import { AIM_LABEL, HANDLE_MAX_PX, HANDLE_MIN_PX, MOVE_LABEL, createSelectSession, handleFor } from '../../src/interact/select-session';
import { DRAG_CIRCULAR_PX } from '../../src/interact/speed';
import { LABELS } from '../../src/ui/editor/actions';
import { bodiesOf } from '../../src/ui/editor/model';
import { SGR_MASS, hole, hoverAt, pointer, star, testApp, type TestApp } from './fixtures';

const M = SGR_MASS;
const SCALE = 0.5 * M;
const R = 80 * M;
const V = Math.sqrt(M / R);

/** Sagittarius A* at the middle, a star 80 M to the right moving "up" at circular speed, a second star at rest far to the left. */
function scene(): TestApp {
  return testApp([
    { ...hole('sgr', M), name: 'Sagittarius A*' },
    { ...star('sun', 1, 4.7e5, [R, 0, 0], [0, V, 0]), name: 'Sun' },
    { ...star('idle', 1, 4.7e5, [-150 * M, 0, 0]), name: 'Idle' },
  ], 'sgr', SCALE);
}

const edits = (t: TestApp): Extract<EditCommand, { type: 'editBody' }>[] => t.client.sent.filter((c): c is Extract<EditCommand, { type: 'editBody' }> => c.type === 'editBody');
const bodyOf = (t: TestApp, id: string): Body => t.client.scene.bodies.find((b) => b.id === id)!;

describe('the select tool', () => {
  it('uses the editor\'s own undo labels for a move and a change of velocity', () => {
    expect(MOVE_LABEL).toBe(LABELS.position);
    expect(AIM_LABEL).toBe(LABELS.velocity);
  });

  it('lights up the body under the pointer and nothing on empty sky', () => {
    const t = scene();
    const s = createSelectSession(t.app);
    expect(s.pointer(hoverAt(560, 300))).toBe(false);
    expect(s.hoverId.peek()).toBe('sun');
    s.pointer(hoverAt(565, 304));
    expect(s.hoverId.peek()).toBe('sun');
    s.pointer(hoverAt(620, 420));
    expect(s.hoverId.peek()).toBeNull();
    // A finger is allowed to be further off than a mouse.
    s.pointer(hoverAt(576, 300, { pointerType: 'touch' }));
    expect(s.hoverId.peek()).toBe('sun');
    s.pointer(hoverAt(576, 300));
    expect(s.hoverId.peek()).toBeNull();
  });

  it('selects on a press and release, and leaves a press on empty sky to the camera', () => {
    const t = scene();
    const s = createSelectSession(t.app);
    expect(s.pointer(pointer('down', 620, 420))).toBe(false);
    expect(s.pointer(pointer('down', 560, 300))).toBe(true);
    expect(s.pointer(pointer('up', 560, 300, { buttons: 0 }))).toBe(true);
    expect(t.store.selection.peek()).toBe('sun');
    expect(t.said.at(-1)).toBe('Selected Sun.');
    expect(edits(t).length).toBe(0);
    // Other buttons and Ctrl are the camera's too.
    expect(s.pointer(pointer('down', 560, 300, { buttons: 2 }))).toBe(false);
    expect(s.pointer(pointer('down', 560, 300, { ctrl: true }))).toBe(false);
  });

  it('does not move a body that was not selected first, and says how', () => {
    const t = scene();
    const s = createSelectSession(t.app);
    s.pointer(pointer('down', 560, 300));
    s.pointer(pointer('move', 600, 260));
    s.pointer(pointer('up', 600, 260, { buttons: 0 }));
    expect(edits(t).length).toBe(0);
    expect(t.said.at(-1)).toMatch(/Select Sun first/);
    expect(t.store.selection.peek()).toBeNull();
  });

  it('drags the selected body across the working plane, velocity kept, as one undo step', async () => {
    const t = scene();
    const s = createSelectSession(t.app);
    t.store.select('sun');
    const before = bodyOf(t, 'sun');
    s.pointer(pointer('down', 562, 301));
    for (let k = 1; k <= 10; k++) {
      t.clock += 16;
      s.pointer(pointer('move', 562 + 4 * k, 301 - 6 * k));
      t.publish();
      s.refresh();
    }
    expect(s.preview.peek()?.mode).toBe('move');
    expect(s.preview.peek()?.prediction).not.toBeNull();
    s.pointer(pointer('up', 602, 241, { buttons: 0 }));
    await t.settle();
    const after = bodyOf(t, 'sun');
    // 40 pixels right and 60 up at half a gravitational radius a pixel; it was grabbed 2 px off centre and keeps that offset.
    expect(after.pos[0]).toBeCloseTo(R + 40 * SCALE, 3);
    expect(after.pos[1]).toBeCloseTo(60 * SCALE, 3);
    expect(after.pos[2]).toBeCloseTo(0, 6);
    expect(after.vel).toEqual(before.vel);
    expect(edits(t).length).toBe(10);
    expect(edits(t).every((e) => e.id === 'sun' && e.patch.pos !== undefined && e.patch.vel === undefined)).toBe(true);
    expect(t.store.history.peek()).toMatchObject({ undoCount: 1, undoLabel: MOVE_LABEL });
    expect(s.preview.peek()).toBeNull();
    t.store.undo();
    await t.settle();
    expect(bodyOf(t, 'sun').pos).toEqual(before.pos);
  });

  it('will not drag a body into the hole: it is kept out along the line of sight', () => {
    const t = scene();
    const s = createSelectSession(t.app);
    t.store.select('sun');
    s.pointer(pointer('down', 560, 300));
    s.pointer(pointer('move', 480, 300));
    s.pointer(pointer('move', 401, 300));
    t.publish();
    const at = bodyOf(t, 'sun').pos;
    expect(norm(at)).toBeGreaterThan(2 * M + 4.7e5);
    expect(s.notice.peek()).toBe('Kept out of Sagittarius A*.');
    s.cancel();
  });

  it('shows a handle on the speed scale: 120 pixels for circular speed, none for a body at rest', () => {
    const t = scene();
    const bodies = bodiesOf(t.client.snapshot.peek());
    const sun = bodies.find((b) => b.id === 'sun')!;
    const h = handleFor(sun, bodies, [0, 0, 1]);
    expect(h.px).toBeCloseTo(DRAG_CIRCULAR_PX, 3);
    expect(h.dir![1]).toBeCloseTo(1, 12);
    const idle = handleFor(bodies.find((b) => b.id === 'idle')!, bodies, [0, 0, 1]);
    expect(idle.dir).toBeNull();
    expect(idle.px).toBeLessThan(HANDLE_MIN_PX);
    // A body moving at many times the circular speed keeps its handle on the canvas.
    const fast = handleFor({ ...sun, vel: [0, 50 * V, 0] }, bodies, [0, 0, 1]);
    expect(fast.px).toBe(HANDLE_MAX_PX);
    const s = createSelectSession(t.app);
    expect(s.handleOf('sun')?.px).toBeCloseTo(DRAG_CIRCULAR_PX, 3);
    expect(s.handleOf('nobody')).toBeNull();
  });

  it('re-aims the selected body by dragging the handle, position kept, as one undo step', async () => {
    const t = scene();
    const s = createSelectSession(t.app);
    t.store.select('sun');
    // The handle's end: 120 pixels "up" from the body at (560, 300).
    s.pointer(hoverAt(560, 180));
    expect(s.hoverHandle.peek()).toBe(true);
    expect(s.hoverId.peek()).toBeNull();
    expect(s.pointer(pointer('down', 560, 180))).toBe(true);
    for (let k = 1; k <= 6; k++) {
      t.clock += 16;
      s.pointer(pointer('move', 560 - 10 * k, 180 + 10 * k));
      t.publish();
      s.refresh();
    }
    expect(s.preview.peek()?.mode).toBe('aim');
    s.pointer(pointer('up', 500, 240, { buttons: 0 }));
    await t.settle();
    const after = bodyOf(t, 'sun');
    // The handle's end is now 60 px left and 60 px up of the body: 84.9 px, towards -x and +y.
    const speed = (Math.hypot(60, 60) / DRAG_CIRCULAR_PX) * Math.sqrt((M + 1) / R);
    expect(norm(after.vel)).toBeCloseTo(speed, 9);
    expect(after.vel[0]).toBeCloseTo(-speed * Math.SQRT1_2, 9);
    expect(after.vel[1]).toBeCloseTo(speed * Math.SQRT1_2, 9);
    expect(after.pos).toEqual([R, 0, 0]);
    expect(t.store.history.peek()).toMatchObject({ undoCount: 1, undoLabel: AIM_LABEL });
    expect(edits(t).every((e) => e.patch.vel !== undefined && e.patch.pos === undefined)).toBe(true);
  });

  it('a second finger ends a drag where it is; cancel clears the hover', () => {
    const t = scene();
    const s = createSelectSession(t.app);
    t.store.select('sun');
    const touch = { pointerType: 'touch' as const };
    s.pointer(pointer('down', 560, 300, { ...touch, pointerId: 3 }));
    s.pointer(pointer('move', 600, 300, { ...touch, pointerId: 3 }));
    const sent = edits(t).length;
    expect(sent).toBe(1);
    expect(s.pointer(pointer('down', 200, 500, { ...touch, pointerId: 4 }))).toBe(false);
    s.pointer(pointer('move', 640, 300, { ...touch, pointerId: 3 }));
    expect(edits(t).length).toBe(sent);
    s.pointer(hoverAt(560, 300));
    s.cancel();
    expect(s.hoverId.peek()).toBeNull();
    expect(norm(sub(bodyOf(t, 'sun').pos, [R + 40 * SCALE, 0, 0]))).toBeLessThan(1e-3);
  });
});
