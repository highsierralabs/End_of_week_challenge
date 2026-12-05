// The sound's host on the main thread (plan T28): it makes the AudioContext and the worklet node
// on the visitor's gesture, carries messages to the engine and reports back, and owns the output
// gain that volume and mute move. Browser quirks live here: autoplay rules, a suspended context.
//
// The one thing to know before changing anything: the AudioContext is made synchronously inside
// `start`, so inside the gesture that called it, as autoplay rules require; everything the
// browser provides comes in through `SoundEnv` (env.ts makes the real one), so Node tests drive
// the host with fakes. A failure of any kind ends in state 'failed' with a sentence for the
// visitor, never an exception out of `start`.
import { PROCESSOR_NAME, type FromSound, type SoundStatus, type ToSound } from './protocol';

export interface SoundEnv {
  /** Make the AudioContext. Called synchronously inside `start`, so inside the visitor's gesture. */
  createContext(): AudioContext;
  /** Load the worklet module into the context. */
  loadWorklet(ctx: AudioContext): Promise<void>;
  createNode(ctx: AudioContext, name: string): AudioWorkletNode;
}

export type HostState = 'idle' | 'starting' | 'running' | 'failed';

/** Time constant of a volume or mute change, seconds: immediate to the ear, without a click. */
export const GAIN_TAU_S = 0.005;

export class SoundHost {
  private readonly env: SoundEnv;
  state: HostState = 'idle';
  /** Why the sound failed, in a visitor's words; empty otherwise. */
  error = '';
  ctx: AudioContext | null = null;
  node: AudioWorkletNode | null = null;
  private gain: GainNode | null = null;
  private target = 0;
  private starting: Promise<void> | null = null;
  private pending: ToSound[] = [];
  private readonly statusListeners = new Set<(s: SoundStatus) => void>();
  private readonly stateListeners = new Set<() => void>();

  constructor(env: SoundEnv) {
    this.env = env;
  }

  /** The AudioContext's own state ('running', 'suspended', 'closed'), or 'none'. */
  get contextState(): string {
    return this.ctx ? this.ctx.state : 'none';
  }

  onStatus(cb: (s: SoundStatus) => void): () => void {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  onState(cb: () => void): () => void {
    this.stateListeners.add(cb);
    return () => this.stateListeners.delete(cb);
  }

  private setState(s: HostState): void {
    if (this.state === s) return;
    this.state = s;
    for (const cb of this.stateListeners) cb();
  }

  /** Make the context and the node. Call from a gesture. Resolves when running or failed. */
  start(): Promise<void> {
    if (this.state === 'running') return this.resume();
    if (this.starting) return this.starting;
    this.error = '';
    let ctx: AudioContext;
    try {
      ctx = this.env.createContext();
      this.ctx = ctx;
      void ctx.resume().catch(() => undefined);
    } catch (e) {
      this.fail(e);
      return Promise.resolve();
    }
    this.setState('starting');
    ctx.onstatechange = () => {
      for (const cb of this.stateListeners) cb();
    };
    this.starting = (async () => {
      try {
        await this.env.loadWorklet(ctx);
        if (this.ctx !== ctx) return;
        const node = this.env.createNode(ctx, PROCESSOR_NAME);
        const gain = ctx.createGain();
        gain.gain.value = this.target;
        node.connect(gain);
        gain.connect(ctx.destination);
        node.port.onmessage = (e: MessageEvent<FromSound>) => {
          if (this.node !== node) return;
          const msg = e.data;
          if (msg.type === 'status') for (const cb of this.statusListeners) cb(msg);
          else if (msg.type === 'fault') this.fail(new Error(`the sound engine stopped (${msg.detail})`));
        };
        node.onprocessorerror = () => {
          if (this.node === node) this.fail(new Error('the sound engine stopped'));
        };
        this.node = node;
        this.gain = gain;
        for (const m of this.pending) this.post(m);
        this.pending = [];
        this.setState('running');
      } catch (e) {
        this.fail(e);
      } finally {
        this.starting = null;
      }
    })();
    return this.starting;
  }

  /**
   * Send a message to the engine. Before the node exists the newest message of each kind is kept
   * for it, except strain samples, which are dropped: the owner sends the whole history afresh
   * once the host is running (the state listeners hear it).
   */
  post(msg: ToSound): void {
    if (!this.node) {
      if (msg.type === 'grid') return;
      this.pending = this.pending.filter((m) => m.type !== msg.type);
      this.pending.push(msg);
      return;
    }
    if (msg.type === 'grid') this.node.port.postMessage(msg, [msg.plus.buffer, msg.cross.buffer]);
    else this.node.port.postMessage(msg);
  }

  /** The output level, 0 to 1 (0 is mute). Takes effect at once (5 ms time constant). */
  setOutput(level: number): void {
    this.target = Number.isFinite(level) ? Math.min(Math.max(level, 0), 1) : 0;
    const g = this.gain;
    const ctx = this.ctx;
    if (!g || !ctx) return;
    try {
      g.gain.cancelScheduledValues(ctx.currentTime);
      g.gain.setTargetAtTime(this.target, ctx.currentTime, GAIN_TAU_S);
    } catch {
      g.gain.value = this.target;
    }
  }

  private tap: MediaStreamAudioDestinationNode | null = null;

  /**
   * The output (after volume and mute) as a MediaStream, for recording a clip (plan T32). Made
   * on first ask and kept; null before the sound is running.
   */
  stream(): MediaStream | null {
    if (!this.ctx || !this.gain) return null;
    if (!this.tap || this.tap.context !== this.ctx) {
      this.tap = this.ctx.createMediaStreamDestination();
      this.gain.connect(this.tap);
    }
    return this.tap.stream;
  }

  /** The level asked for last. */
  get output(): number {
    return this.target;
  }

  async resume(): Promise<void> {
    const c = this.ctx;
    if (!c || c.state === 'running' || c.state === 'closed') return;
    try {
      await c.resume();
    } catch {
      // Without a gesture some browsers refuse; the next gesture tries again.
    }
  }

  async suspend(): Promise<void> {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    try {
      await c.suspend();
    } catch {
      // Already closing.
    }
  }

  private fail(e: unknown): void {
    const why = e instanceof Error ? e.message : String(e);
    this.error = `Sound is not available here: ${why || 'the browser refused.'}`;
    console.warn(`Ergosphere: ${this.error}`);
    this.teardown();
    this.setState('failed');
  }

  private teardown(): void {
    const n = this.node;
    if (n) {
      n.port.onmessage = null;
      n.onprocessorerror = null;
      try {
        n.disconnect();
      } catch {
        // Already disconnected.
      }
    }
    const c = this.ctx;
    this.node = null;
    this.gain = null;
    this.tap = null;
    this.ctx = null;
    if (c && c.state !== 'closed') void c.close().catch(() => undefined);
  }

  async dispose(): Promise<void> {
    this.teardown();
    this.statusListeners.clear();
    this.setState('idle');
    this.stateListeners.clear();
  }
}
