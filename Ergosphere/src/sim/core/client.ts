// The main thread's handle on the simulation: it starts the worker, sends it commands in
// order, and turns its answers into a snapshot value and a stream of events (plan T08,
// architecture.md section 4). If no worker can be started it runs the same core on the main
// thread with a small time budget, and says so.
//
// The one thing to know before changing anything: commands leave in exactly the order they were
// sent, and at most one `advance` is unanswered at any time. A second `advance` waits here, and
// so does everything sent after it; a newer `advance` right behind a waiting one replaces it.
// That is what lets `exportScene` promise "the world after every command sent before this call
// and none sent after", which undo depends on (src/state/types.ts), without the worker ever
// building up a backlog of frames.
import { type Scene } from '../../contracts/scene';
import { type BodyMeta, type SimCommand, type SimEvent, type SimSnapshot } from '../../contracts/sim';
import { type Readable } from '../../contracts/ui';
import { createShell, type FromCore } from './shell';

/** Where the core is running. 'starting' until it has answered for the first time. */
export type SimMode = 'starting' | 'worker' | 'main-thread' | 'failed';

/** A value that can be set and watched. A `@preact/signals` signal is one. */
export interface Cell<T> {
  value: T;
  peek(): T;
  subscribe(fn: (value: T) => void): () => void;
}
export type MakeCell = <T>(initial: T) => Cell<T>;

export interface SimClient {
  /** Commands are handled in the order they are sent. */
  send(command: SimCommand): void;
  /** The newest snapshot; null before the first. */
  readonly snapshot: Readable<SimSnapshot | null>;
  /** Hear events as their snapshots arrive; returns the function that stops listening. */
  onEvent(fn: (event: SimEvent) => void): () => void;
  /** The live world as a scene, after every command sent before this call and none sent after. */
  exportScene(): Promise<Scene>;
  /** Stop the worker. Pending exports are rejected; later calls do nothing. */
  dispose(): void;
  readonly mode: Readable<SimMode>;
}

/** One end of a connection to a core. */
export interface CorePort {
  post(command: SimCommand): void;
  close(): void;
}

/**
 * Opens a connection to a core. It may throw at once, or call `onFailure` later, when the core
 * cannot be reached. The core's first message is `ready`.
 */
export type Connect = (onMessage: (message: FromCore) => void, onFailure: (reason: string) => void) => CorePort;

export interface SimClientOptions {
  /**
   * Makes the values `snapshot` and `mode` are held in. The simulation layer may not import the
   * interface's signal library, so the app passes `signal` from `@preact/signals` here; then a
   * component that reads `snapshot.value` redraws when a snapshot arrives. Left out, a plain
   * value with `subscribe` is used, which no component can watch by itself.
   */
  readonly cell?: MakeCell;
  /** How to reach the worker. Tests pass their own; `null` goes straight to the main thread. */
  readonly connect?: Connect | null;
  /** How to run the core on the main thread when the worker fails. */
  readonly local?: Connect;
  /** A worker that has not answered after this many milliseconds is given up on. */
  readonly startTimeoutMs?: number;
}

/** The longest the main-thread fallback integrates per `advance`, in milliseconds: half of the worker's 8 (architecture.md section 7). */
export const MAIN_THREAD_BUDGET_MS = 4;
const START_TIMEOUT_MS = 15_000;

const describe = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function plainCell<T>(initial: T): Cell<T> {
  let current = initial;
  const watchers = new Set<(value: T) => void>();
  return {
    get value(): T {
      return current;
    },
    set value(next: T) {
      if (Object.is(next, current)) return;
      current = next;
      for (const fn of [...watchers]) fn(next);
    },
    peek: () => current,
    // As a signal does: the watcher hears the present value at once, then every change.
    subscribe(fn) {
      watchers.add(fn);
      fn(current);
      return () => { watchers.delete(fn); };
    },
  };
}

/** The real worker. The `new Worker(new URL(...))` form is the one the bundler recognizes. */
export const connectWorker: Connect = (onMessage, onFailure) => {
  if (typeof Worker === 'undefined') throw new Error('workers are not available here');
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (ev: MessageEvent<FromCore>): void => onMessage(ev.data);
  worker.onerror = (ev: ErrorEvent): void => {
    ev.preventDefault();
    onFailure(ev.message || 'the worker could not be loaded');
  };
  worker.onmessageerror = (): void => onFailure('a message from the worker could not be read');
  return { post: (command) => worker.postMessage(command), close: () => worker.terminate() };
};

/**
 * The core on the calling thread. Commands are still answered later, never inside `post`, so the
 * client behaves the same in both modes; every `advance` is cut to `budgetMs`.
 */
export function connectLocal(budgetMs = MAIN_THREAD_BUDGET_MS): Connect {
  return (onMessage, onFailure) => {
    let closed = false;
    let scheduled = false;
    let handle: ((command: SimCommand) => void) | null = null;
    const waiting: SimCommand[] = [];
    const answers: FromCore[] = [];
    const drain = (): void => {
      scheduled = false;
      if (closed || !handle) return;
      for (const command of waiting.splice(0)) handle(command);
      // Delivered only now, outside the shell: an error thrown by someone watching the snapshot
      // must reach the page as an error, not come back to the core as a failed send.
      let thrown: unknown;
      let failed = false;
      for (const message of answers.splice(0)) {
        try {
          if (!closed) onMessage(message);
        } catch (e) {
          if (!failed) thrown = e;
          failed = true;
        }
      }
      if (failed) throw thrown;
    };
    const schedule = (): void => {
      if (scheduled || !handle) return;
      scheduled = true;
      setTimeout(drain, 0);
    };
    // Loaded only when needed: the worker carries its own copy of the physics.
    Promise.all([import('./core'), import('../../registry/systems')]).then(([{ SimCore }, { systems }]) => {
      if (closed) return;
      const core = new SimCore({ now: () => performance.now(), systems });
      handle = createShell(core, (message) => { answers.push(message); });
      onMessage({ type: 'ready', systems: systems.map((s) => s.id) });
      schedule();
    }).catch((e: unknown) => { if (!closed) onFailure(describe(e)); });
    return {
      post(command) {
        waiting.push(command.type === 'advance' ? { ...command, budgetMs: Math.min(command.budgetMs, budgetMs) } : command);
        schedule();
      },
      close() {
        closed = true;
        waiting.length = 0;
      },
    };
  };
}

interface Waiter {
  resolve(scene: Scene): void;
  reject(error: Error): void;
}

export function createSimClient(opts: SimClientOptions = {}): SimClient {
  const makeCell = opts.cell ?? plainCell;
  const snapshot = makeCell<SimSnapshot | null>(null);
  const mode = makeCell<SimMode>('starting');
  const listeners = new Set<(event: SimEvent) => void>();

  /** Commands not yet handed to a port, oldest first. */
  const queue: SimCommand[] = [];
  /** Commands handed to a port that has not yet said `ready`: sent again if that port fails. */
  let unconfirmed: SimCommand[] | null = [];
  /** One entry per `exportScene` on its way, oldest first; null for one nobody waits for. */
  const exports: (Waiter | null)[] = [];
  let port: CorePort | null = null;
  let local = false;
  /** Messages from a port that was given up on carry an old number and are ignored. */
  let generation = 0;
  let inFlight = false;
  let disposed = false;
  let meta: readonly BodyMeta[] = [];
  let lastT = 0;
  let fallbackReason: string | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const emit = (event: SimEvent): void => {
    for (const fn of [...listeners]) fn(event);
  };
  const stopTimer = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  function pump(): void {
    if (!port) return;
    while (queue.length > 0) {
      const head = queue[0]!;
      if (head.type === 'advance' && inFlight) return;
      queue.shift();
      if (head.type === 'advance') inFlight = true;
      unconfirmed?.push(head);
      port.post(head);
    }
  }

  function receive(message: FromCore): void {
    switch (message.type) {
      case 'ready':
        unconfirmed = null;
        stopTimer();
        mode.value = local ? 'main-thread' : 'worker';
        if (local && fallbackReason !== null) {
          emit({ type: 'refused', t: lastT, reason: `The simulation is running on the page's own thread, which may be slower, because a background worker could not be started (${fallbackReason}).` });
        }
        return;
      case 'snapshot': {
        const wire = message.snapshot;
        if (wire.meta) meta = wire.meta;
        const snap: SimSnapshot = wire.meta ? { ...wire, meta: wire.meta } : { ...wire, meta };
        lastT = snap.t;
        // The books first: a watcher that throws must not leave the next `advance` stuck.
        if (message.reply === 'advance') inFlight = false;
        pump();
        snapshot.value = snap;
        for (const event of snap.events) emit(event);
        return;
      }
      case 'scene':
        exports.shift()?.resolve(message.scene);
        return;
      case 'fault':
        if (message.reply === 'exportScene') {
          exports.shift()?.reject(new Error(message.message));
          return;
        }
        if (message.reply === 'advance') inFlight = false;
        pump();
        emit({ type: 'refused', t: lastT, reason: `The simulation could not carry out "${message.reply}": ${message.message}` });
    }
  }

  function give(up: string): void {
    stopTimer();
    port?.close();
    port = null;
    mode.value = 'failed';
    queue.length = 0;
    for (const waiter of exports.splice(0)) waiter?.reject(new Error(up));
    emit({ type: 'refused', t: lastT, reason: `The simulation could not be started: ${up}` });
  }

  function failed(reason: string): void {
    if (disposed) return;
    if (local) return give(reason);
    if (unconfirmed === null) {
      // The worker had started and something in it threw outside a command. It may still be
      // alive, so it is kept; whatever it was doing is not waited for any longer.
      inFlight = false;
      emit({ type: 'refused', t: lastT, reason: `The simulation worker reported an error: ${reason}` });
      pump();
      return;
    }
    // The worker never started: give its commands to a core on this thread instead.
    stopTimer();
    port?.close();
    port = null;
    queue.unshift(...unconfirmed);
    unconfirmed = [];
    inFlight = false;
    fallbackReason = reason;
    open(opts.local ?? connectLocal(), true);
  }

  function open(connect: Connect, isLocal: boolean): void {
    const mine = ++generation;
    local = isLocal;
    try {
      port = connect(
        (message) => { if (mine === generation && !disposed) receive(message); },
        (reason) => { if (mine === generation) failed(reason); },
      );
    } catch (e) {
      port = null;
      failed(describe(e));
      return;
    }
    if (!isLocal) {
      timer = setTimeout(() => { if (mine === generation && unconfirmed !== null) failed('it did not answer'); }, opts.startTimeoutMs ?? START_TIMEOUT_MS);
    }
    pump();
  }

  if (opts.connect === null) open(opts.local ?? connectLocal(), true);
  else open(opts.connect ?? connectWorker, false);

  return {
    snapshot,
    mode,

    send(command) {
      if (disposed || mode.peek() === 'failed') return;
      if (command.type === 'exportScene') exports.push(null);
      const last = queue[queue.length - 1];
      if (command.type === 'advance' && last?.type === 'advance') queue[queue.length - 1] = command;
      else queue.push(command);
      pump();
    },

    exportScene() {
      if (disposed || mode.peek() === 'failed') return Promise.reject(new Error('the simulation is not running'));
      return new Promise<Scene>((resolve, reject) => {
        exports.push({ resolve, reject });
        queue.push({ type: 'exportScene' });
        pump();
      });
    },

    onEvent(fn) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      stopTimer();
      generation++;
      port?.close();
      port = null;
      queue.length = 0;
      for (const waiter of exports.splice(0)) waiter?.reject(new Error('the simulation was closed'));
      listeners.clear();
    },
  };
}
