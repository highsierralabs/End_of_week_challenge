// The client and the shell: command order, one advance in flight, the body list kept between
// revisions, and the fall-back to the main thread (plan T08). Node has no workers, so the worker
// side is played here by the real core behind the real shell, with the test deciding when each
// message is delivered; the real worker is tried in a browser (see the plan's Progress).
import { computed, signal } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import { type Scene } from '../../../src/contracts/scene';
import { type SimCommand, type SimEvent, type SimSnapshot } from '../../../src/contracts/sim';
import { createSimClient, type Connect, type CorePort, type SimClient } from '../../../src/sim/core/client';
import { SimCore } from '../../../src/sim/core/core';
import { createShell, type FromCore } from '../../../src/sim/core/shell';
import { type SimClientLike } from '../../../src/state/types';
import { TWO_BODY, planet, sceneOf, star } from './scenes';

/** A stand-in for the worker: the real core and shell, answering only when told to. */
function fakeWorker(opts: { ready?: boolean } = {}) {
  const posted: SimCommand[] = [];
  const inbox: SimCommand[] = [];
  let deliver: ((message: FromCore) => void) | null = null;
  let fail: ((reason: string) => void) | null = null;
  let closed = false;
  const core = new SimCore();
  const outbox: FromCore[] = [];
  const handle = createShell(core, (message) => { outbox.push(message); });
  // As a real port does, an answer reaches the client after the core has finished with the command.
  const one = (): void => {
    handle(inbox.shift()!);
    for (const message of outbox.splice(0)) if (!closed) deliver?.(message);
  };
  const connect: Connect = (onMessage, onFailure): CorePort => {
    deliver = onMessage;
    fail = onFailure;
    if (opts.ready !== false) queueMicrotask(() => onMessage({ type: 'ready', systems: [] }));
    return {
      post(command) { posted.push(command); inbox.push(command); },
      close() { closed = true; },
    };
  };
  return {
    connect,
    core,
    posted,
    types: () => posted.map((c) => c.type),
    /** Handle the next `count` commands that were posted (all of them by default). */
    work(count = Infinity) { for (let k = 0; k < count && inbox.length > 0; k++) one(); },
    waiting: () => inbox.length,
    fail(reason: string) { fail?.(reason); },
    get closed() { return closed; },
  };
}

const tick = async (): Promise<void> => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
const advance = (until: number): SimCommand => ({ type: 'advance', until, budgetMs: Infinity });

/** Wait until `done` holds, letting timers and dynamic imports run. */
async function eventually(done: () => boolean, ms = 5000): Promise<void> {
  const began = Date.now();
  while (!done()) {
    if (Date.now() - began > ms) throw new Error('waited too long');
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}

describe('the client: order', () => {
  it('keeps at most one advance unanswered, replaces a waiting advance by a newer one, and keeps everything else in order', async () => {
    const worker = fakeWorker();
    const client = createSimClient({ connect: worker.connect });
    await tick();
    expect(client.mode.value).toBe('worker');

    client.send({ type: 'load', scene: TWO_BODY.scene });
    client.send(advance(1e9));
    client.send(advance(2e9));
    client.send(advance(3e9));
    client.send({ type: 'editBody', id: 'world', patch: { mass: 5e-3 } });
    const exported = client.exportScene();
    client.send(advance(4e9));
    client.send(advance(5e9));
    // Only the first advance has left; the rest wait behind it.
    expect(worker.types()).toEqual(['load', 'advance']);

    worker.work(2);
    // Its answer released the next advance (the newest of the two that waited) and what was sent
    // after it, up to the following advance.
    expect(worker.types()).toEqual(['load', 'advance', 'advance', 'editBody', 'exportScene']);
    expect((worker.posted[2] as { until: number }).until).toBe(3e9);
    worker.work(1);
    expect(worker.types()).toEqual(['load', 'advance', 'advance', 'editBody', 'exportScene', 'advance']);
    expect((worker.posted[5] as { until: number }).until).toBe(5e9);
    worker.work();

    // The export saw the world after the edit sent before it and before the advances sent after.
    const scene = await exported;
    expect(scene.t).toBe(3e9);
    expect(scene.bodies.find((b) => b.id === 'world')!.mass).toBe(5e-3);
    expect(client.snapshot.value!.t).toBe(5e9);
    client.dispose();
    expect(worker.closed).toBe(true);
  });

  it('answers exportScene with the world as of the call, whatever is sent straight after', async () => {
    const worker = fakeWorker();
    const client = createSimClient({ connect: worker.connect });
    client.send({ type: 'load', scene: TWO_BODY.scene });
    // What the store's `edit` does: ask for the scene, then send the edit, both at once.
    const before = client.exportScene();
    client.send({ type: 'editBody', id: 'world', patch: { mass: 9e-3 } });
    client.send({ type: 'removeBody', id: 'sun' });
    const after = client.exportScene();
    worker.work();
    expect((await before).bodies.map((b) => [b.id, b.mass])).toEqual([['sun', 1], ['world', 1e-3]]);
    expect((await after).bodies.map((b) => [b.id, b.mass])).toEqual([['world', 9e-3]]);
    client.dispose();
  });

  it('keeps a batch of edits in its place between two exports', async () => {
    const worker = fakeWorker();
    const client = createSimClient({ connect: worker.connect });
    client.send({ type: 'load', scene: TWO_BODY.scene });
    client.send(advance(1e9));
    client.send(advance(2e9));
    const before = client.exportScene();
    client.send({ type: 'batch', edits: [
      { type: 'addBody', body: planet('a', 1e-8, [3e8, 0, 0]) },
      { type: 'addBody', body: planet('b', 1e-8, [4e8, 0, 0]) },
      { type: 'removeBody', id: 'world' },
    ] });
    const after = client.exportScene();
    worker.work();
    expect((await before).bodies.map((b) => b.id)).toEqual(['sun', 'world']);
    expect((await before).t).toBe(2e9);
    expect((await after).bodies.map((b) => b.id).sort()).toEqual(['a', 'b', 'sun']);
    client.dispose();
  });

  it('keeps exports matched to their answers when an exportScene command is sent by hand', async () => {
    const worker = fakeWorker();
    const client = createSimClient({ connect: worker.connect });
    client.send({ type: 'load', scene: TWO_BODY.scene });
    client.send({ type: 'exportScene' });
    client.send({ type: 'removeBody', id: 'world' });
    const mine = client.exportScene();
    worker.work();
    expect((await mine).bodies.map((b) => b.id)).toEqual(['sun']);
    client.dispose();
  });
});

describe('the client: snapshots and events', () => {
  it('publishes each snapshot with its body list, though the list crosses the port only once per revision', async () => {
    const wire: FromCore[] = [];
    const worker = fakeWorker();
    const spy: Connect = (onMessage, onFailure) => worker.connect((m) => { wire.push(m); onMessage(m); }, onFailure);
    const client = createSimClient({ connect: spy });
    const seen: (SimSnapshot | null)[] = [];
    const stop = client.snapshot.subscribe((s) => seen.push(s));
    // A watcher hears the present value at once, as with a signal.
    expect(seen).toEqual([null]);

    client.send({ type: 'load', scene: TWO_BODY.scene });
    client.send(advance(1e9));
    worker.work();
    client.send(advance(2e9));
    worker.work();
    client.send({ type: 'addBody', body: planet('moon', 1e-8, [3e8, 0, 0]) });
    client.send(advance(3e9));
    worker.work();

    const snapshots = wire.filter((m) => m.type === 'snapshot');
    expect(snapshots.map((m) => m.reply)).toEqual(['load', 'advance', 'advance', 'advance']);
    expect(snapshots.map((m) => m.snapshot.meta === null)).toEqual([false, true, true, false]);
    const published = seen.filter((s): s is SimSnapshot => s !== null);
    expect(published.map((s) => s.t)).toEqual([0, 1e9, 2e9, 3e9]);
    expect(published.map((s) => s.meta.map((m) => m.id))).toEqual([['sun', 'world'], ['sun', 'world'], ['sun', 'world'], ['sun', 'world', 'moon']]);
    expect(published[1]!.meta).toBe(published[0]!.meta);
    expect(published.map((s) => s.state.length)).toEqual([24, 24, 24, 36]);
    stop();
    client.send(advance(4e9));
    worker.work();
    expect(seen).toHaveLength(5);
    expect(client.snapshot.peek()!.t).toBe(4e9);
    client.dispose();
  });

  it('hands every event of a snapshot to the listeners, after the snapshot is the newest', async () => {
    const worker = fakeWorker();
    const client = createSimClient({ connect: worker.connect });
    const heard: [string, number][] = [];
    const stop = client.onEvent((e) => heard.push([e.type, client.snapshot.peek()?.t ?? -1]));
    client.send({ type: 'load', scene: TWO_BODY.scene });
    client.send({ type: 'removeBody', id: 'nobody' });
    client.send({ type: 'editBody', id: 'nobody', patch: {} });
    client.send(advance(7));
    worker.work();
    expect(heard).toEqual([['refused', 7], ['refused', 7]]);
    stop();
    client.send({ type: 'removeBody', id: 'nobody' });
    client.send(advance(8));
    worker.work();
    expect(heard).toHaveLength(2);
    client.dispose();
  });

  it('is not left stuck by a watcher that throws', async () => {
    const worker = fakeWorker();
    const client = createSimClient({ connect: worker.connect });
    client.send({ type: 'load', scene: TWO_BODY.scene });
    worker.work();
    client.snapshot.subscribe((s) => { if (s && s.t === 1) throw new Error('a careless watcher'); });
    client.send(advance(1));
    client.send(advance(2));
    expect(() => worker.work(1)).toThrow('a careless watcher');
    // The second advance left all the same.
    expect(worker.waiting()).toBe(1);
    worker.work();
    expect(client.snapshot.peek()!.t).toBe(2);
    client.dispose();
  });

  it('holds its values in the cells it is given, so a signal can carry the snapshot to the interface', async () => {
    const worker = fakeWorker();
    const client = createSimClient({ connect: worker.connect, cell: signal });
    const bodies = computed(() => client.snapshot.value?.n ?? -1);
    expect(bodies.value).toBe(-1);
    client.send({ type: 'load', scene: TWO_BODY.scene });
    worker.work();
    expect(bodies.value).toBe(2);
    client.dispose();
  });

  it('is what the store asks of a client', () => {
    const worker = fakeWorker();
    const client: SimClient = createSimClient({ connect: worker.connect });
    const like: SimClientLike = client;
    expect(typeof like.send).toBe('function');
    client.dispose();
  });
});

describe('the client: when the worker fails', () => {
  it('runs the core on the main thread when no worker can be made, and says so', async () => {
    // Node has no Worker: the default connection throws, and the client falls back by itself.
    const client = createSimClient();
    const events: SimEvent[] = [];
    client.onEvent((e) => events.push(e));
    expect(client.mode.value).toBe('starting');
    client.send({ type: 'load', scene: TWO_BODY.scene });
    client.send(advance(1e9));
    const scene = client.exportScene();
    client.send(advance(2e9));
    await eventually(() => client.snapshot.peek()?.t === 2e9);
    expect(client.mode.value).toBe('main-thread');
    expect((await scene).t).toBe(1e9);
    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('notice');
    expect((events[0] as { reason: string }).reason).toMatch(/running on the page's own thread.*workers are not available here/);
    expect(client.snapshot.peek()!.meta.map((m) => m.id)).toEqual(['sun', 'world']);
    client.dispose();
  });

  it('goes straight to the main thread when asked, without a word', async () => {
    const client = createSimClient({ connect: null });
    const events: SimEvent[] = [];
    client.onEvent((e) => events.push(e));
    client.send({ type: 'load', scene: sceneOf([star('only', 1, [0, 0, 0])]) });
    await eventually(() => client.snapshot.peek() !== null);
    expect(client.mode.value).toBe('main-thread');
    expect(events).toEqual([]);
    // On the main thread an advance is cut to a few milliseconds, whatever was asked.
    client.send({ type: 'advance', until: 1, budgetMs: 1e9 });
    await eventually(() => client.snapshot.peek()!.t === 1);
    client.dispose();
  });

  it('sends everything again to the main thread when the worker dies before it has answered', async () => {
    const dead = fakeWorker({ ready: false });
    const spare = fakeWorker();
    const client = createSimClient({ connect: dead.connect, local: spare.connect });
    const events: SimEvent[] = [];
    client.onEvent((e) => events.push(e));
    client.send({ type: 'load', scene: TWO_BODY.scene });
    client.send(advance(1e9));
    const scene = client.exportScene();
    client.send(advance(2e9));
    // The export follows the advance that is in flight; the second advance waits for the first.
    expect(dead.types()).toEqual(['load', 'advance', 'exportScene']);
    expect(client.mode.value).toBe('starting');

    dead.fail('the script would not load');
    expect(dead.closed).toBe(true);
    await tick();
    expect(client.mode.value).toBe('main-thread');
    expect(spare.types()).toEqual(['load', 'advance', 'exportScene']);
    spare.work();
    expect(spare.types()).toEqual(['load', 'advance', 'exportScene', 'advance']);
    expect((await scene).t).toBe(1e9);
    expect(client.snapshot.peek()!.t).toBe(2e9);
    expect(events.map((e) => e.type)).toEqual(['notice']);
    expect((events[0] as { reason: string }).reason).toContain('the script would not load');
    // Nothing more comes from the worker that was given up on.
    dead.work();
    expect(client.snapshot.peek()!.t).toBe(2e9);
    client.dispose();
  });

  it('gives up on a worker that never answers', async () => {
    const silent = fakeWorker({ ready: false });
    const spare = fakeWorker();
    const client = createSimClient({ connect: silent.connect, local: spare.connect, startTimeoutMs: 5 });
    client.send({ type: 'load', scene: TWO_BODY.scene });
    await eventually(() => client.mode.peek() === 'main-thread');
    spare.work();
    expect(client.snapshot.peek()!.n).toBe(2);
    client.dispose();
  });

  it('reports failure when the main thread cannot run the core either', async () => {
    const broken: Connect = () => { throw new Error('no room'); };
    const client = createSimClient({ connect: broken, local: broken });
    expect(client.mode.value).toBe('failed');
    await expect(client.exportScene()).rejects.toThrow('not running');
    expect(() => client.send(advance(1))).not.toThrow();
    client.dispose();
  });

  it('turns a fault in the worker into an event, and is not left waiting for the answer', async () => {
    const worker = fakeWorker();
    let onMessage: ((m: FromCore) => void) | null = null;
    const connect: Connect = (deliver, onFailure) => { onMessage = deliver; return worker.connect(deliver, onFailure); };
    const client = createSimClient({ connect });
    const events: SimEvent[] = [];
    client.onEvent((e) => events.push(e));
    await tick();
    client.send(advance(1));
    client.send(advance(2));
    const scene = client.exportScene();
    onMessage!({ type: 'fault', reply: 'advance', message: 'a defect' });
    expect(events).toEqual([{ type: 'refused', t: 0, reason: 'The simulation could not carry out "advance": a defect' }]);
    expect(worker.types()).toEqual(['advance', 'advance', 'exportScene']);
    onMessage!({ type: 'fault', reply: 'exportScene', message: 'another' });
    await expect(scene).rejects.toThrow('another');
    client.dispose();
  });

  it('rejects the exports that were waiting when it is disposed, and then does nothing', async () => {
    const worker = fakeWorker();
    const client = createSimClient({ connect: worker.connect });
    client.send({ type: 'load', scene: TWO_BODY.scene });
    const scene = client.exportScene();
    client.dispose();
    await expect(scene).rejects.toThrow('closed');
    await expect(client.exportScene()).rejects.toThrow('not running');
    client.send(advance(5));
    worker.work();
    expect(client.snapshot.peek()).toBeNull();
    client.dispose();
  });
});

describe('the shell', () => {
  it('answers every advance and load with one snapshot, every export with one scene, and a defect with a fault', () => {
    const out: FromCore[] = [];
    const core = new SimCore();
    const handle = createShell(core, (m) => out.push(m));
    handle({ type: 'load', scene: TWO_BODY.scene });
    handle({ type: 'editBody', id: 'world', patch: { mass: 1 } });
    handle(advance(5));
    handle({ type: 'exportScene' });
    expect(out.map((m) => m.type)).toEqual(['snapshot', 'snapshot', 'scene']);
    expect((out[2] as { scene: Scene }).scene.bodies).toHaveLength(2);

    // A core that throws stands for a defect: the shell says so and stays alive.
    const broken = { handle: () => { throw new Error('a bug'); } } as unknown as SimCore;
    const faults: FromCore[] = [];
    const guarded = createShell(broken, (m) => faults.push(m));
    expect(() => guarded(advance(1))).not.toThrow();
    expect(faults).toEqual([{ type: 'fault', reply: 'advance', message: 'a bug' }]);
  });

  it('lists the buffers to hand over, and still answers when a system\'s data cannot cross the port', () => {
    const calls: { message: FromCore; transfer: Transferable[] }[] = [];
    const core = new SimCore({ systems: [{ id: 'chatty', order: 0, create: () => ({ snapshot(_w, extras) { extras['chatty'] = () => 'functions cannot be sent'; } }) }] });
    let refuse = true;
    const handle = createShell(core, (message, transfer) => {
      // What a real port does with a function in the message.
      if (refuse && message.type === 'snapshot' && typeof message.snapshot.extras['chatty'] === 'function') {
        refuse = false;
        throw new Error('could not be cloned');
      }
      calls.push({ message, transfer });
    });
    handle({ type: 'load', scene: TWO_BODY.scene });
    expect(calls).toHaveLength(1);
    const sent = calls[0]!.message as Extract<FromCore, { type: 'snapshot' }>;
    expect(sent.snapshot.extras).toEqual({});
    expect(sent.snapshot.n).toBe(2);
    expect(sent.snapshot.events.at(-1)).toMatchObject({ type: 'notice' });
    expect(calls[0]!.transfer).toEqual([sent.snapshot.state.buffer]);

    // Normally: the state and the trail points are both handed over, not copied.
    refuse = false;
    const plain: { transfer: Transferable[] }[] = [];
    const quiet = createShell(new SimCore(), (_m, transfer) => plain.push({ transfer }));
    quiet({ type: 'load', scene: TWO_BODY.scene });
    expect(plain[0]!.transfer).toHaveLength(2);
  });
});
