// The frame loop with fakes: the order of a frame's steps, one advance in flight at most, and
// work that belongs to a snapshot done once however many frames are drawn from it.
import { describe, expect, it } from 'vitest';
import { MAX_FAILURES, MAX_FRAME_S, STALL_S, createLoop, runLoop, type LoopHost } from '../../src/app/loop';
import { type CameraState } from '../../src/contracts/render';
import { type SimCommand, type SimSnapshot } from '../../src/contracts/sim';

const FRAME = 1 / 60;

function snapshotAt(t: number): SimSnapshot {
  return { t, rev: 0, n: 0, state: new Float64Array(0), meta: [], events: [], warpAchieved: 1, limiter: 'none', diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 }, extras: {} };
}

const CAMERA: CameraState = { pos: [0, 0, 0], u: [1, 0, 0, 0], tetrad: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]], fovY: 1, rig: 'orbit', moving: false };

/** A stand-in for the store, the worker's client, the camera and the pipeline, recording what the loop did. */
function rig() {
  const log: string[] = [];
  const sent: SimCommand[] = [];
  const drawn: SimSnapshot[] = [];
  const seen: SimSnapshot[] = [];
  let current: SimSnapshot | null = null;
  let clock = 0;
  const loop = createLoop({
    targetTime(dt) {
      log.push('target');
      clock += dt;
      return clock;
    },
    send(command) {
      log.push(`send:${command.type}`);
      sent.push(command);
    },
    snapshot: () => current,
    budgetMs: () => 8,
    updateCamera() {
      log.push('camera');
      return CAMERA;
    },
    render(snapshot) {
      log.push('render');
      drawn.push(snapshot);
    },
    onSnapshot(snapshot) {
      log.push('snapshot');
      seen.push(snapshot);
    },
    afterFrame() {
      log.push('after');
    },
  });
  return {
    loop, log, sent, drawn, seen,
    /** The worker answers: a new snapshot is the newest. */
    answer(t: number): SimSnapshot {
      current = snapshotAt(t);
      return current;
    },
    advances: () => sent.filter((c) => c.type === 'advance'),
  };
}

describe('one frame', () => {
  it('asks the worker before there is anything to draw, and draws nothing', () => {
    const r = rig();
    r.loop.frame(FRAME);
    expect(r.log).toEqual(['target', 'send:advance']);
    expect(r.loop.stats.frames).toBe(0);
  });

  it('takes the snapshot, asks for the next time, moves the camera, then draws', () => {
    const r = rig();
    r.loop.frame(FRAME);
    r.answer(1);
    r.log.length = 0;
    r.loop.frame(FRAME);
    expect(r.log).toEqual(['snapshot', 'target', 'send:advance', 'camera', 'render', 'after']);
  });

  it('sends the store\'s target time and the tier\'s budget', () => {
    const r = rig();
    r.loop.frame(0.5 * FRAME);
    const first = r.sent[0];
    expect(first).toEqual({ type: 'advance', until: 0.5 * FRAME, budgetMs: 8 });
  });

  it('counts a frame after a long sleep as a short one, and a bad time as none', () => {
    const r = rig();
    r.loop.frame(30);
    expect(r.loop.stats.dt).toBe(MAX_FRAME_S);
    r.loop.frame(NaN);
    expect(r.loop.stats.dt).toBe(0);
    r.loop.frame(-1);
    expect(r.loop.stats.dt).toBe(0);
  });
});

describe('advances', () => {
  it('never has two in flight: frames without an answer send nothing', () => {
    const r = rig();
    for (let i = 0; i < 20; i++) r.loop.frame(FRAME);
    expect(r.advances()).toHaveLength(1);
    expect(r.loop.awaiting).toBe(1);
    r.answer(1);
    r.loop.frame(FRAME);
    expect(r.advances()).toHaveLength(2);
    for (let i = 0; i < 20; i++) r.loop.frame(FRAME);
    expect(r.advances()).toHaveLength(2);
  });

  it('keeps the clock counting while it waits, so the next advance asks for where time is now', () => {
    const r = rig();
    for (let i = 0; i < 10; i++) r.loop.frame(FRAME);
    r.answer(1);
    r.loop.frame(FRAME);
    const second = r.advances()[1];
    expect(second?.type === 'advance' && second.until).toBeCloseTo(11 * FRAME, 12);
  });

  it('waits for the answer to a load as well as to its own advance', () => {
    const r = rig();
    r.loop.frame(FRAME);
    // Someone loads a scene: the worker will answer the advance, then the load.
    r.loop.expectAnswer();
    expect(r.loop.awaiting).toBe(2);
    r.answer(1);
    r.loop.frame(FRAME);
    expect(r.advances()).toHaveLength(1);
    r.answer(0);
    r.loop.frame(FRAME);
    expect(r.advances()).toHaveLength(2);
    expect(r.loop.awaiting).toBe(1);
  });

  it('counts two answers that arrive between two frames as two when the client reports each (Rev 3)', () => {
    let current: SimSnapshot | null = null;
    const sent: SimCommand[] = [];
    const loop = createLoop({
      targetTime: () => 0, send: (c) => sent.push(c), snapshot: () => current, budgetMs: () => 8,
      updateCamera: () => CAMERA, render: () => {}, answersCounted: true,
    });
    loop.frame(FRAME);
    loop.expectAnswer();
    expect(loop.awaiting).toBe(2);
    // The advance's answer and the load's both come in before the next frame.
    current = snapshotAt(1);
    loop.answered();
    current = snapshotAt(0);
    loop.answered();
    loop.frame(FRAME);
    // Without per-reply counting the loop would still owe one answer and send nothing for STALL_S.
    expect(sent.filter((c) => c.type === 'advance')).toHaveLength(2);
    expect(loop.awaiting).toBe(1);
  });

  it('asks again when an answer never comes', () => {
    const r = rig();
    r.loop.frame(FRAME);
    const frames = Math.ceil(STALL_S / 0.1) + 2;
    for (let i = 0; i < frames; i++) r.loop.frame(0.1);
    expect(r.advances()).toHaveLength(2);
  });
});

describe('snapshots', () => {
  it('draws every frame from the newest snapshot but handles each snapshot once', () => {
    const r = rig();
    r.loop.frame(FRAME);
    const a = r.answer(1);
    for (let i = 0; i < 5; i++) r.loop.frame(FRAME);
    expect(r.seen).toEqual([a]);
    expect(r.drawn).toHaveLength(5);
    expect(r.drawn.every((s) => s === a)).toBe(true);
    const b = r.answer(2);
    r.loop.frame(FRAME);
    expect(r.seen).toEqual([a, b]);
    expect(r.loop.stats.snapshots).toBe(2);
    expect(r.loop.stats.frames).toBe(6);
  });

  it('does not count a snapshot it has already seen as an answer', () => {
    const r = rig();
    r.loop.frame(FRAME);
    r.answer(1);
    r.loop.frame(FRAME);
    // The same snapshot object again: the advance sent last frame is still unanswered.
    r.loop.frame(FRAME);
    r.loop.frame(FRAME);
    expect(r.advances()).toHaveLength(2);
    expect(r.loop.awaiting).toBe(1);
  });
});

describe('waiting for frames', () => {
  it('afterFrames resolves after that many drawn frames', async () => {
    const r = rig();
    let done = false;
    void r.loop.afterFrames(2).then(() => { done = true; });
    r.loop.frame(FRAME);
    await Promise.resolve();
    expect(done).toBe(false);
    r.answer(1);
    r.loop.frame(FRAME);
    await Promise.resolve();
    expect(done).toBe(false);
    r.loop.frame(FRAME);
    await Promise.resolve();
    expect(done).toBe(true);
  });

  it('afterAnswer waits for a frame drawn from a snapshot newer than everything sent so far', async () => {
    const r = rig();
    r.loop.frame(FRAME);
    r.answer(1);
    r.loop.frame(FRAME);
    // An advance is in flight; a load follows it.
    r.loop.expectAnswer();
    let done = false;
    void r.loop.afterAnswer().then(() => { done = true; });
    r.answer(2);
    r.loop.frame(FRAME);
    await Promise.resolve();
    expect(done).toBe(false);
    r.answer(0);
    r.loop.frame(FRAME);
    await Promise.resolve();
    expect(done).toBe(false);
    // The advance sent after the load comes back: only now is the picture certainly the new scene.
    r.answer(0.1);
    r.loop.frame(FRAME);
    await Promise.resolve();
    expect(done).toBe(true);
  });
});

describe('runLoop', () => {
  function host() {
    let next: ((t: number) => void) | null = null;
    let hidden = false;
    let onVisibility: (() => void) | null = null;
    let handles = 0;
    const h: LoopHost = {
      requestFrame(fn) {
        next = fn;
        return ++handles;
      },
      cancelFrame() {
        next = null;
      },
      hidden: () => hidden,
      onVisibility(fn) {
        onVisibility = fn;
        return () => { onVisibility = null; };
      },
    };
    return {
      h,
      /** Run the frame that was asked for, at this time in milliseconds. False when none was. */
      tick(t: number): boolean {
        const fn = next;
        next = null;
        if (!fn) return false;
        fn(t);
        return true;
      },
      setHidden(value: boolean) {
        hidden = value;
        onVisibility?.();
      },
      listening: () => onVisibility !== null,
    };
  }

  it('passes the time between frames in seconds, and none for the first', () => {
    const page = host();
    const dts: number[] = [];
    const runner = runLoop({ frame: (dt) => dts.push(dt) }, page.h, () => {});
    runner.start();
    page.tick(1000);
    page.tick(1016);
    page.tick(1049);
    expect(dts[0]).toBe(0);
    expect(dts[1]).toBeCloseTo(0.016, 12);
    expect(dts[2]).toBeCloseTo(0.033, 12);
  });

  it('asks for no frame while the tab is hidden, saves, and counts no time for the gap', () => {
    const page = host();
    const dts: number[] = [];
    let saved = 0;
    const runner = runLoop({ frame: (dt) => dts.push(dt) }, page.h, () => {}, () => { saved++; });
    runner.start();
    page.tick(0);
    page.tick(16);
    page.setHidden(true);
    expect(saved).toBe(1);
    expect(page.tick(32)).toBe(false);
    page.setHidden(false);
    expect(page.tick(60_000)).toBe(true);
    expect(dts[dts.length - 1]).toBe(0);
    page.tick(60_016);
    expect(dts[dts.length - 1]).toBeCloseTo(0.016, 12);
  });

  it('reports a frame that throws, stops after several in a row, and starts again when asked', () => {
    const page = host();
    const reports: boolean[] = [];
    let broken = true;
    let frames = 0;
    const runner = runLoop({ frame: () => { frames++; if (broken) throw new Error('boom'); } }, page.h, (_, fatal) => reports.push(fatal));
    runner.start();
    let t = 0;
    while (page.tick(t += 16)) { /* run until it stops asking */ }
    expect(reports).toEqual([...Array<boolean>(MAX_FAILURES - 1).fill(false), true]);
    expect(runner.running).toBe(false);
    broken = false;
    const before = frames;
    runner.start();
    expect(page.tick(t += 16)).toBe(true);
    expect(page.tick(t += 16)).toBe(true);
    expect(frames).toBe(before + 2);
    expect(runner.running).toBe(true);
  });

  it('stop and dispose leave nothing running', () => {
    const page = host();
    const runner = runLoop({ frame: () => {} }, page.h, () => {});
    runner.start();
    runner.stop();
    expect(page.tick(0)).toBe(false);
    runner.dispose();
    expect(page.listening()).toBe(false);
  });
});
