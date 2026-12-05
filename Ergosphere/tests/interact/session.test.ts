// The throw tool's behaviour without a page (plan T20's checks): a throw is one undo step, a
// cancelled throw leaves no trace, and the pointer, the held keys and the numbers form all make
// the same throw. The stand-in camera looks straight down the z axis (fixtures.ts).
import { describe, expect, it } from 'vitest';
import { norm, sub, type Vec3 } from '../../src/contracts/math';
import { MAX_MASSIVE_BODIES } from '../../src/contracts/physics';
import { type Body, validateScene } from '../../src/contracts/scene';
import { type EditCommand } from '../../src/contracts/sim';
import { elementsFromState } from '../../src/physics/orbits/kepler';
import { tools as selectTools } from '../../src/interact/select/tool';
import { SHOWER_LABEL, THROW_LABEL, createThrowSession, showerPattern, throwSessionFor } from '../../src/interact/session';
import { DRAG_CIRCULAR_PX } from '../../src/interact/speed';
import { TIDAL_START_RADII } from '../../src/interact/tidal-start';
import { tidalRadius } from '../../src/physics/tidal/tidal';
import { tools as throwTools } from '../../src/interact/throw/tool';
import { tools as registered } from '../../src/registry/tools';
import { FLUID_FEATURE } from '../../src/interact/kinds';
import { PATH_LABEL } from '../../src/interact/overlay-model';
import { SGR_MASS, hole, hoverAt, pointer, star, testApp, type TestApp } from './fixtures';

const M = SGR_MASS;
/** Scene lengths per pixel: half a gravitational radius, so 160 pixels right of centre is 80 M out. */
const SCALE = 0.5 * M;

function sgr(): TestApp {
  return testApp([{ ...hole('sgr', M), name: 'Sagittarius A*' }], 'sgr', SCALE);
}

/** Every body added so far, in order, whether sent alone or inside a batch. */
const added = (t: TestApp): Body[] => {
  const out: Body[] = [];
  const take = (c: EditCommand): void => {
    if (c.type === 'addBody') out.push(c.body);
    else if (c.type === 'batch') c.edits.forEach(take);
  };
  for (const c of t.client.sent) if (c.type === 'addBody' || c.type === 'batch') take(c);
  return out;
};

describe('a throw by pointer', () => {
  it('is one edit and one undo step, and undo takes it back', async () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    const sentBefore = t.client.sent.length;
    expect(s.pointer(pointer('down', 560, 300))).toBe(true);
    for (let k = 1; k <= 12; k++) expect(s.pointer(pointer('move', 560, 300 - 10 * k))).toBe(true);
    // Nothing reaches the world while aiming.
    expect(t.client.sent.length).toBe(sentBefore);
    expect(s.pointer(pointer('up', 560, 180, { buttons: 0 }))).toBe(true);
    await t.settle();

    const bodies = added(t);
    expect(bodies.length).toBe(1);
    expect(t.client.sent.length).toBe(sentBefore + 1);
    const body = bodies[0]!;
    expect(body.kind).toBe('star');
    expect(body.pos[0]).toBeCloseTo(80 * M, 3);
    expect(body.pos[1]).toBeCloseTo(0, 3);
    // 120 pixels straight "up" the screen: the circular speed, along +y.
    expect(body.vel[1] / Math.sqrt((M + body.mass) / (80 * M))).toBeCloseTo(1, 9);
    expect(Math.abs(body.vel[0])).toBeLessThan(1e-12);
    expect(elementsFromState(body.pos, body.vel, M + body.mass).e).toBeLessThan(1e-9);
    // It is a scene body the validator has nothing to say about.
    expect(validateScene({ ...t.client.scene }).repairs).toEqual([]);

    expect(t.store.history.peek()).toMatchObject({ undoCount: 1, undoLabel: THROW_LABEL });
    expect(t.store.selection.peek()).toBe(body.id);
    expect(t.said.at(-1)).toMatch(/^Threw Sun-like star \(G\) near Sagittarius A\*/);
    expect(t.client.scene.bodies.length).toBe(2);
    t.store.undo();
    await t.settle();
    expect(t.client.scene.bodies.map((b) => b.id)).toEqual(['sgr']);
    expect(t.store.history.peek()).toMatchObject({ undoCount: 0, redoCount: 1 });
  });

  it('cancelled, leaves no trace: no command, no undo step, no preview', async () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    const before = t.client.sent.length;
    s.pointer(pointer('down', 560, 300));
    s.pointer(pointer('move', 600, 200));
    s.refresh(0);
    expect(s.preview.peek()).not.toBeNull();
    s.cancel();
    expect(s.preview.peek()).toBeNull();
    // The pointer is still down; whatever it does now means nothing.
    s.pointer(pointer('move', 640, 150));
    s.pointer(pointer('up', 640, 150, { buttons: 0 }));
    await t.settle();
    expect(t.client.sent.length).toBe(before);
    expect(t.store.history.peek().undoCount).toBe(0);
    expect(t.client.scene.bodies.length).toBe(1);

    // The browser cancelling the pointer does the same.
    s.pointer(pointer('down', 560, 300, { pointerId: 2 }));
    s.pointer(pointer('move', 600, 200, { pointerId: 2 }));
    expect(s.pointer(pointer('cancel', 600, 200, { pointerId: 2, buttons: 0 }))).toBe(true);
    expect(s.preview.peek()).toBeNull();
    expect(t.client.sent.length).toBe(before);
  });

  it('a second finger cancels the throw and is left to the camera', async () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    const before = t.client.sent.length;
    const touch = { pointerType: 'touch' as const, buttons: 1 };
    expect(s.pointer(pointer('down', 560, 300, { ...touch, pointerId: 11 }))).toBe(true);
    s.pointer(pointer('move', 560, 200, { ...touch, pointerId: 11 }));
    expect(s.preview.peek()?.pointer?.touch).toBe(true);
    expect(s.pointer(pointer('down', 300, 300, { ...touch, pointerId: 12 }))).toBe(false);
    expect(s.preview.peek()).toBeNull();
    expect(t.said.at(-1)).toBe('Throw cancelled.');
    // The first finger lifts: still nothing thrown.
    s.pointer(pointer('move', 560, 150, { ...touch, pointerId: 11 }));
    s.pointer(pointer('up', 560, 150, { ...touch, pointerId: 11, buttons: 0 }));
    await t.settle();
    expect(t.client.sent.length).toBe(before);
    // And the tool is ready for the next throw with that same pointer id.
    expect(s.pointer(pointer('down', 560, 300, { ...touch, pointerId: 11 }))).toBe(true);
    s.pointer(pointer('up', 560, 300, { ...touch, pointerId: 11, buttons: 0 }));
    expect(added(t).length).toBe(1);
  });

  it('a press with no drag gives a circular orbit; a finger gets a wider allowance than a mouse', () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    s.pointer(pointer('down', 400, 100));
    s.pointer(pointer('move', 402, 101));
    s.pointer(pointer('up', 402, 101, { buttons: 0 }));
    const first = added(t)[0]!;
    expect(first.pos[1]).toBeCloseTo(100 * M, 3);
    expect(elementsFromState(first.pos, first.vel, M + first.mass).e).toBeLessThan(1e-9);
    // Round the working plane's normal (+z): at +y the body moves towards -x.
    expect(first.vel[0]).toBeLessThan(0);

    t.publish();
    const touch = { pointerType: 'touch' as const, pointerId: 5 };
    s.pointer(pointer('down', 100, 300, touch));
    s.pointer(pointer('move', 106, 303, touch));
    s.pointer(pointer('up', 106, 303, { ...touch, buttons: 0 }));
    const second = added(t)[1]!;
    expect(elementsFromState(second.pos, second.vel, M + second.mass).e).toBeLessThan(1e-9);
    // The same six pixels with a mouse are a drag: a slow throw, far from circular.
    t.publish();
    s.pointer(pointer('down', 100, 500));
    s.pointer(pointer('move', 106, 503));
    s.pointer(pointer('up', 106, 503, { buttons: 0 }));
    const third = added(t)[2]!;
    expect(norm(third.vel)).toBeLessThan(0.1 * norm(second.vel));
  });

  it('never places a body inside the horizon: it is moved out along the line of sight, and says so', () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    // A planet: a star this close is first moved out to a few tidal radii (the next test).
    s.choice.value = { kind: 'planet', type: 'earth-like' };
    s.pointer(hoverAt(401, 300));
    expect(s.hover.peek()?.pushedBy).toBe('Sagittarius A*');
    s.pointer(pointer('down', 401, 300));
    const p = s.preview.peek()!;
    expect(p.pushedBy).toBe('Sagittarius A*');
    expect(p.lines).toContain('Moved out of Sagittarius A*.');
    // Outside the horizon (2 M) plus the star's own radius, towards the camera (+z).
    expect(norm(p.aim.pos)).toBeGreaterThan(2 * M + p.spec.radius);
    expect(p.aim.pos[2]).toBeGreaterThan(0);
    expect(p.aim.pos[0]).toBeCloseTo(SCALE, 3);
    s.cancel();
  });

  it('starts a star outside three of its tidal radii, straight out from the hole, and says so (visitor QA, 2026-12-05)', () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    // 20 pixels right of the hole: 10 M out, inside the Sun's tidal radius about Sgr A*
    // (r_t = R (M / m)^(1/3), physics/tidal/tidal.ts: about 18 M here).
    s.pointer(pointer('down', 420, 300));
    const p = s.preview.peek()!;
    const rt = tidalRadius(M, p.spec.mass, p.spec.radius);
    expect(rt / M).toBeGreaterThan(15);
    expect(norm(p.aim.pos)).toBeCloseTo(TIDAL_START_RADII * rt, 0);
    // Straight out along +x, in the working plane (z = 0).
    expect(p.aim.pos[1]).toBeCloseTo(0, 3);
    expect(p.aim.pos[2]).toBeCloseTo(0, 3);
    expect(p.tidalBy).toBe('Sagittarius A*');
    expect(p.lines.join(' ')).toMatch(/Started 3 tidal radii from Sagittarius A\*/);
    s.cancel();
    // A press far enough out is left where it is.
    s.pointer(pointer('down', 560, 300));
    expect(s.preview.peek()!.tidalBy).toBeNull();
    expect(s.preview.peek()!.aim.pos[0]).toBeCloseTo(80 * M, 3);
    s.cancel();
  });

  it('leaves other buttons, and a press with Ctrl held, to the camera', () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    expect(s.pointer(pointer('down', 560, 300, { buttons: 2 }))).toBe(false);
    expect(s.pointer(pointer('down', 560, 300, { buttons: 4 }))).toBe(false);
    expect(s.pointer(pointer('down', 560, 300, { ctrl: true }))).toBe(false);
    expect(s.pointer(hoverAt(560, 300))).toBe(false);
    expect(s.preview.peek()).toBeNull();
    expect(added(t).length).toBe(0);
  });

  it('Shift held is a circular orbit and Alt is escape speed, whatever the drag', () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    s.pointer(pointer('down', 560, 300));
    s.pointer(pointer('move', 590, 130, { shift: true }));
    s.pointer(pointer('up', 590, 130, { shift: true, buttons: 0 }));
    const round = added(t)[0]!;
    expect(elementsFromState(round.pos, round.vel, M + round.mass).e).toBeLessThan(1e-9);
    t.publish();
    s.pointer(pointer('down', 400, 460));
    s.pointer(pointer('move', 300, 440, { alt: true }));
    s.pointer(pointer('up', 300, 440, { alt: true, buttons: 0 }));
    const away = added(t)[1]!;
    expect(Math.abs(elementsFromState(away.pos, away.vel, M + away.mass).e - 1)).toBeLessThan(1e-9);
    // The palette's own choice was not disturbed by the held keys.
    expect(s.snap.peek()).toBe('free');
  });

  it('with "keep throwing" off, stands down after one throw until re-armed', () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    s.repeat.value = false;
    s.pointer(pointer('down', 560, 300));
    s.pointer(pointer('up', 560, 300, { buttons: 0 }));
    expect(added(t).length).toBe(1);
    expect(s.armed.peek()).toBe(false);
    t.publish();
    expect(s.pointer(pointer('down', 300, 300))).toBe(false);
    s.pointer(hoverAt(300, 300));
    expect(s.hover.peek()).toBeNull();
    s.armed.value = true;
    expect(s.pointer(pointer('down', 300, 300))).toBe(true);
    s.cancel();
  });

  it('refuses a throw the scene has no room for, and says why', async () => {
    const crowd: Body[] = [hole('sgr', M)];
    for (let i = 1; i < MAX_MASSIVE_BODIES; i++) crowd.push(star(`s${i}`, 1, 4.7e5, [1e12 + i * 1e10, 0, 0]));
    const t = testApp(crowd, 'sgr', SCALE);
    const s = createThrowSession(t.app);
    const before = t.client.sent.length;
    s.pointer(pointer('down', 560, 300));
    s.pointer(pointer('up', 560, 300, { buttons: 0 }));
    await t.settle();
    expect(t.client.sent.length).toBe(before);
    expect(t.said.at(-1)).toMatch(/at most 64 bodies/);
    expect(t.store.history.peek().undoCount).toBe(0);
    // A probe is another matter: it does not count against the bodies with mass.
    s.choice.value = { kind: 'probe' };
    s.pointer(pointer('down', 560, 300));
    s.pointer(pointer('up', 560, 300, { buttons: 0 }));
    expect(added(t).map((b) => b.kind)).toEqual(['probe']);
  });

  it('says when the working plane is not under the pointer', () => {
    const t = sgr();
    // A camera that looks along the plane from the side: no ray from it meets the plane.
    t.app.camera.rayThrough = () => ({ origin: [0, -1e9, 5], dir: [0, 1, 0] });
    const s = createThrowSession(t.app);
    expect(s.pointer(pointer('down', 560, 300))).toBe(false);
    expect(t.said.at(-1)).toMatch(/working plane is not under the pointer/);
  });
});

describe('what is thrown', () => {
  it('throws each kind as a body the scene validator accepts unchanged', async () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    const choices = [
      { kind: 'star', type: 'red-giant' },
      { kind: 'planet', type: 'jupiter-like' },
      { kind: 'blackhole', mass: 1e4, spin: 0.7 },
      { kind: 'cloud', mass: 1e-5, radius: 5e9, temperature: 1e4 },
      { kind: 'probe' },
    ] as const;
    let x = 520;
    for (const choice of choices) {
      s.choice.value = choice;
      s.pointer(pointer('down', x, 120));
      s.pointer(pointer('move', x + 30, 60));
      s.pointer(pointer('up', x + 30, 60, { buttons: 0 }));
      t.publish();
      x += 45;
    }
    await t.settle();
    const bodies = added(t);
    expect(bodies.map((b) => b.kind)).toEqual(['star', 'planet', 'blackhole', 'cloud', 'probe']);
    expect(validateScene({ ...t.client.scene }).repairs).toEqual([]);
    const thrownHole = bodies[2]!;
    // The thrown hole spins about the working plane's normal, here the scene's z axis.
    expect(thrownHole.kind === 'blackhole' && thrownHole.chi).toEqual([0, 0, 0.7]);
    expect(new Set(t.client.scene.bodies.map((b) => b.id)).size).toBe(6);
    expect(t.store.history.peek().undoCount).toBe(5);
  });

  it('offers a gas cloud only once the fluid is built', () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    expect(s.canThrowCloud()).toBe(false);
    t.features.add(FLUID_FEATURE);
    expect(s.canThrowCloud()).toBe(true);
  });

  it('a shower throws a small cluster as one undo step, the same one for the same throw, none of them touching', async () => {
    const run = async (): Promise<Body[]> => {
      const t = sgr();
      const s = createThrowSession(t.app);
      s.shower.value = true;
      s.showerCount.value = 6;
      s.pointer(pointer('down', 560, 300));
      s.pointer(pointer('move', 560, 190));
      const sentBefore = t.client.sent.length;
      s.pointer(pointer('up', 560, 190, { buttons: 0 }));
      await t.settle();
      // The whole cluster is one command and one undo step.
      expect(t.client.sent.length).toBe(sentBefore + 1);
      expect(t.client.sent.at(-1)?.type).toBe('batch');
      expect(t.store.history.peek()).toMatchObject({ undoCount: 1, undoLabel: SHOWER_LABEL });
      expect(t.client.scene.bodies.length).toBe(7);
      const bodies = added(t);
      t.store.undo();
      await t.settle();
      expect(t.client.scene.bodies.length).toBe(1);
      return bodies;
    };
    const a = await run();
    const b = await run();
    expect(a.length).toBe(6);
    expect(a).toEqual(b);
    expect(new Set(a.map((x) => x.id)).size).toBe(6);
    const first = a[0]!;
    for (const body of a) {
      // A small cluster against the orbit, and all moving nearly alike.
      expect(norm(sub(body.pos, first.pos))).toBeLessThan(0.1 * norm(first.pos));
      expect(norm(sub(body.vel, first.vel))).toBeLessThan(0.05 * norm(first.vel));
      for (const other of a) if (other !== body) expect(norm(sub(body.pos, other.pos))).toBeGreaterThan(2 * 4.7e5);
    }
    // The pattern itself is a function of its seed alone.
    expect(showerPattern(5, 7)).toEqual(showerPattern(5, 7));
    expect(showerPattern(5, 7)).not.toEqual(showerPattern(5, 8));
    expect(showerPattern(5, 7)[0]).toEqual({ offset: [0, 0], nudge: [0, 0] });
  });
});

describe('a throw by numbers (the keyboard\'s way)', () => {
  it('makes the same throw as the drag it describes, as one undo step', async () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    s.numbers.value = { distance: 80 * M, bearing: 0, speed: 1, heading: 0 };
    const result = s.throwNumbers();
    await t.settle();
    expect(result.ok).toBe(true);
    const body = added(t)[0]!;
    expect(body.pos).toEqual([80 * M, 0, 0]);
    expect(elementsFromState(body.pos, body.vel, M + body.mass).e).toBeLessThan(1e-9);
    expect(body.vel[1]).toBeGreaterThan(0);
    expect(t.store.history.peek()).toMatchObject({ undoCount: 1, undoLabel: THROW_LABEL });

    // Against the same throw made by dragging 120 pixels "up" from the same place.
    const u = sgr();
    const d = createThrowSession(u.app);
    d.pointer(pointer('down', 560, 300));
    d.pointer(pointer('move', 560, 300 - DRAG_CIRCULAR_PX));
    d.pointer(pointer('up', 560, 300 - DRAG_CIRCULAR_PX, { buttons: 0 }));
    const dragged = added(u)[0]!;
    for (let k = 0; k < 3; k++) {
      expect(body.pos[k]!).toBeCloseTo(dragged.pos[k]!, 3);
      expect(body.vel[k]!).toBeCloseTo(dragged.vel[k]!, 12);
    }
  });

  it('heading turns the throw: a quarter turn is straight out, half a turn is backwards', () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    s.numbers.value = { distance: 80 * M, bearing: Math.PI / 2, speed: 0.5, heading: Math.PI / 2 };
    s.throwNumbers();
    const out = added(t)[0]!;
    expect(out.pos[1]).toBeCloseTo(80 * M, 3);
    expect(out.vel[1]).toBeGreaterThan(0);
    expect(Math.abs(out.vel[0])).toBeLessThan(1e-12);
    t.publish();
    s.numbers.value = { distance: 60 * M, bearing: 0, speed: 1, heading: Math.PI };
    s.throwNumbers();
    expect(added(t)[1]!.vel[1]).toBeLessThan(0);
  });

  it('refuses a place inside a body, and previews the throw while the form is open', () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    s.numbers.value = { distance: 1.5 * M, bearing: 0, speed: 1, heading: 0 };
    const refused = s.throwNumbers();
    expect(refused.ok).toBe(false);
    expect(t.said.at(-1)).toMatch(/inside Sagittarius A\*/);
    expect(added(t).length).toBe(0);

    s.numbers.value = { distance: 80 * M, bearing: 0, speed: 1, heading: 0 };
    s.numbersOpen.value = true;
    s.refresh(0);
    const p = s.preview.peek()!;
    expect(p.origin).toBe('numbers');
    expect(p.prediction?.end).toBe('time');
    expect(p.lines.join(' ')).toMatch(/1\.00 of circular speed.*Stays in orbit/);
    // Changing a number changes the preview at the next frame.
    s.numbers.value = { ...s.numbers.peek(), speed: 0.1 };
    s.refresh(16);
    expect(s.preview.peek()!.lines.join(' ')).toMatch(/0\.10 of circular speed/);
    expect(s.preview.peek()!.prediction?.end).toBe('captured');
    s.numbersOpen.value = false;
    s.refresh(32);
    expect(s.preview.peek()).toBeNull();
  });

  it('starts from a distance that is clear of the centre when none was typed', () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    const result = s.throwNumbers();
    expect(result.ok).toBe(true);
    const body = added(t)[0]!;
    expect(norm(body.pos)).toBeGreaterThan(6 * M);
    expect(s.numbers.peek().distance).toBeCloseTo(norm(body.pos), 3);
  });
});

describe('the preview', () => {
  it('gets its predicted path at the next frame, not at every pointer event, and keeps the last one meanwhile', () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    s.pointer(pointer('down', 560, 300));
    s.pointer(pointer('move', 560, 180));
    expect(s.preview.peek()!.prediction).toBeNull();
    s.refresh(0);
    const first = s.preview.peek()!;
    expect(first.prediction?.end).toBe('time');
    expect(first.summary.outcome).toBe('orbit');
    expect(first.lines.join(' ')).toMatch(/Stays in orbit/);
    s.pointer(pointer('move', 500, 300));
    // The old path is still shown while the new aim waits for its own.
    expect(s.preview.peek()!.prediction).toBe(first.prediction);
    s.refresh(16);
    const second = s.preview.peek()!;
    expect(second.prediction).not.toBe(first.prediction);
    expect(second.prediction?.end).toBe('captured');
    expect(second.lines.join(' ')).toMatch(/Falls into Sagittarius A\*/);
    // Nothing changed: the next frame leaves it alone.
    s.refresh(32);
    expect(s.preview.peek()).toBe(second);
    s.cancel();
  });

  it('uses the plane that faces the camera when asked', () => {
    const t = sgr();
    const s = createThrowSession(t.app);
    expect(s.plane().from).toBe('scene');
    s.planeMode.value = 'camera';
    expect(s.plane().from).toBe('camera');
    const up: Vec3 = [0, 0, 1];
    expect(norm(sub(s.plane().normal, up))).toBeLessThan(1e-12);
  });
});

describe('the tools as the registry finds them', () => {
  it('registers the select tool and the throw tool, the throw tool with a palette', () => {
    const ids = registered.map((d) => d.id);
    expect(ids).toContain('select');
    expect(ids).toContain('throw');
    expect(ids.indexOf('select')).toBeLessThan(ids.indexOf('throw'));
    expect(typeof throwTools[0]!.palette).toBe('function');
    expect(selectTools[0]!.palette).toBeUndefined();
    expect(PATH_LABEL).toBe('Predicted, ignoring the motion of other bodies');
  });

  it('a tool made without a page still throws, and the palette\'s session is the tool\'s', async () => {
    const t = sgr();
    const tool = throwTools[0]!.create(t.app);
    const session = throwSessionFor(t.app);
    expect(session.active.peek()).toBe(true);
    session.choice.value = { kind: 'planet', type: 'earth-like' };
    expect(tool.pointer(pointer('down', 560, 300))).toBe(true);
    expect(tool.pointer(pointer('up', 560, 300, { buttons: 0 }))).toBe(true);
    await t.settle();
    expect(added(t).map((b) => b.kind)).toEqual(['planet']);
    tool.pointer(pointer('down', 300, 300));
    tool.cancel();
    expect(session.preview.peek()).toBeNull();
    tool.dispose();
    expect(session.active.peek()).toBe(false);
    // What was chosen outlives the tool.
    expect(throwSessionFor(t.app).choice.peek()).toEqual({ kind: 'planet', type: 'earth-like' });
  });
});
