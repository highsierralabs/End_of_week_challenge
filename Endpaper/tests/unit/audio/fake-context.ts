// A stand-in for a live AudioContext, for running the engine's control flow under vitest. It
// makes no sound; it is strict instead: like the real API it throws on non-finite numbers,
// negative times, a zero target for an exponential ramp, events inside a value curve, a source
// started twice or stopped before it started. It also keeps count of nodes, of connections
// into every input, and a digest of every call, so tests can check that the work is bounded
// and repeatable. And it can be told to misbehave the ways a browser does: refuse to start,
// stay suspended, or take its time over resume() and suspend().

type Numbers = readonly number[] | Float32Array;

class Fail extends Error {
  constructor(name: string, message: string) {
    super(`${name}: ${message}`);
    this.name = name;
  }
}

export class FakeParam {
  value: number;
  private events: { method: string; time: number; end: number; curve: boolean }[] = [];

  constructor(
    private readonly ctx: FakeContext,
    private readonly label: string,
    initial: number,
  ) {
    this.value = initial;
  }

  private add(method: string, time: number, end: number, curve: boolean, numbers: readonly number[]): this {
    for (const n of [time, end, ...numbers]) if (!Number.isFinite(n)) throw new Fail('TypeError', `${this.label}.${method} was given ${n}`);
    if (time < 0) throw new Fail('RangeError', `${this.label}.${method} at negative time ${time}`);
    for (const e of this.events) {
      if (e.curve && time > e.time && time < e.end) throw new Fail('NotSupportedError', `${this.label}.${method} at ${time} falls inside a value curve`);
      if (curve && e.time > time && e.time < end) throw new Fail('NotSupportedError', `${this.label}.${method} would overlap an event at ${e.time}`);
    }
    // An event of the same kind at the same time takes the place of the one before it.
    this.events = this.events.filter((e) => e.method !== method || e.time !== time);
    this.events.push({ method, time, end, curve });
    // Events well behind the clock are spent: forget them, as a real timeline does.
    if (this.events.length > 32) this.events = this.events.filter((e) => e.end >= this.ctx.currentTime - 1);
    if (this.events.length > this.ctx.longestTimeline) this.ctx.longestTimeline = this.events.length;
    this.ctx.note(`${this.label}.${method}`, [time, end, ...numbers]);
    return this;
  }

  setValueAtTime(value: number, time: number): this {
    return this.add('setValueAtTime', time, time, false, [value]);
  }

  linearRampToValueAtTime(value: number, time: number): this {
    return this.add('linearRampToValueAtTime', time, time, false, [value]);
  }

  exponentialRampToValueAtTime(value: number, time: number): this {
    if (value === 0) throw new Fail('RangeError', `${this.label}.exponentialRampToValueAtTime to zero`);
    return this.add('exponentialRampToValueAtTime', time, time, false, [value]);
  }

  setTargetAtTime(value: number, time: number, timeConstant: number): this {
    if (timeConstant < 0) throw new Fail('RangeError', `${this.label}.setTargetAtTime with a negative time constant`);
    return this.add('setTargetAtTime', time, time, false, [value, timeConstant]);
  }

  setValueCurveAtTime(values: Numbers, time: number, duration: number): this {
    if (values.length < 2) throw new Fail('InvalidStateError', `${this.label}.setValueCurveAtTime needs two values`);
    if (!(duration > 0)) throw new Fail('RangeError', `${this.label}.setValueCurveAtTime over ${duration} s`);
    return this.add('setValueCurveAtTime', time, time + duration, true, Array.from(values));
  }

  cancelScheduledValues(time: number): this {
    if (!Number.isFinite(time) || time < 0) throw new Fail('RangeError', `${this.label}.cancelScheduledValues(${time})`);
    this.events = this.events.filter((e) => (e.curve ? e.end < time : e.time < time));
    this.ctx.note(`${this.label}.cancelScheduledValues`, [time]);
    return this;
  }
}

export class FakeNode {
  readonly inputs = new Set<FakeNode>();
  readonly outputs = new Set<FakeNode>();
  /** Most connections this node's input ever had at one time. */
  peakInputs = 0;
  readonly params: FakeParam[] = [];
  started = false;
  stopped = false;
  /** When the source was asked to start. */
  startedAt = -1;
  // Fields the engine sets on one kind of node or another.
  type = '';
  loop = false;
  normalize = true;
  buffer: unknown = null;
  curve: unknown = null;

  constructor(
    readonly ctx: FakeContext,
    readonly kind: string,
    readonly serial: number,
  ) {}

  param(name: string, initial: number): FakeParam {
    const p = new FakeParam(this.ctx, `${this.kind}.${name}`, initial);
    this.params.push(p);
    return p;
  }

  connect(dest: FakeNode): FakeNode {
    if (!(dest instanceof FakeNode)) throw new Fail('TypeError', `${this.kind}.connect to something that is not a node`);
    if (this.outputs.size === 0) this.ctx.wired++;
    this.outputs.add(dest);
    dest.inputs.add(this);
    if (dest.inputs.size > dest.peakInputs) dest.peakInputs = dest.inputs.size;
    this.ctx.note(`${this.kind}.connect`, [dest.serial]);
    return dest;
  }

  disconnect(): void {
    if (this.outputs.size > 0) this.ctx.wired--;
    for (const dest of this.outputs) dest.inputs.delete(this);
    this.outputs.clear();
  }

  setPeriodicWave(wave: unknown): void {
    if (!wave) throw new Fail('TypeError', 'setPeriodicWave without a wave');
  }

  start(when = 0, offset = 0, duration?: number): void {
    for (const n of [when, offset, duration ?? 0]) if (!Number.isFinite(n) || n < 0) throw new Fail('RangeError', `${this.kind}.start(${when}, ${offset}, ${duration})`);
    if (this.started) throw new Fail('InvalidStateError', `${this.kind} started twice`);
    if (when < this.ctx.currentTime - 1e-9) this.ctx.lateStarts++;
    this.started = true;
    this.startedAt = when;
    this.ctx.note(`${this.kind}.start`, [when, offset, duration ?? -1]);
  }

  stop(when = 0): void {
    if (!Number.isFinite(when) || when < 0) throw new Fail('RangeError', `${this.kind}.stop(${when})`);
    if (!this.started) throw new Fail('InvalidStateError', `${this.kind} stopped before it started`);
    this.stopped = true;
    this.ctx.note(`${this.kind}.stop`, [when]);
  }
}

export class FakeBuffer {
  private readonly channels: Float32Array[];

  constructor(
    readonly numberOfChannels: number,
    readonly length: number,
    readonly sampleRate: number,
  ) {
    if (!(numberOfChannels >= 1) || !(length >= 1) || !(sampleRate > 0)) throw new Fail('NotSupportedError', `createBuffer(${numberOfChannels}, ${length}, ${sampleRate})`);
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }

  copyToChannel(data: Float32Array, channel: number): void {
    const target = this.channels[channel];
    if (!target) throw new Fail('IndexSizeError', `copyToChannel(${channel})`);
    for (const v of data) if (!Number.isFinite(v)) throw new Fail('TypeError', 'a buffer was given a sample that is not finite');
    target.set(data.subarray(0, this.length));
  }

  getChannelData(channel: number): Float32Array {
    return this.channels[channel]!;
  }
}

export class FakeContext {
  currentTime = 0;
  readonly sampleRate = 8000;
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  readonly nodes: FakeNode[] = [];
  readonly destination: FakeNode;
  /** How often resume(), suspend() and close() were called. */
  resumes = 0;
  suspends = 0;
  closes = 0;
  /** resume() rejects, as when a browser will not start audio. */
  refuseResume = false;
  /** resume() resolves but the state never becomes "running". */
  stuck = false;
  /** resume() and suspend() take effect only when finishResume() and finishSuspend() are called. */
  lateResume = false;
  lateSuspend = false;
  private readonly waiting: { resume: (() => void)[]; suspend: (() => void)[] } = { resume: [], suspend: [] };
  /** Calls made on nodes and params, and a running digest of them. */
  calls = 0;
  digest = 0x811c9dc5;
  /** Sources asked to start before the current time. */
  lateStarts = 0;
  longestTimeline = 0;
  buffers = 0;
  /** Nodes with at least one outgoing connection. */
  wired = 0;

  constructor() {
    this.destination = new FakeNode(this, 'destination', 0);
  }

  note(what: string, numbers: readonly number[]): void {
    this.calls++;
    const text = `${what}(${numbers.map((n) => n.toPrecision(12)).join(',')})`;
    let h = this.digest;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    this.digest = h >>> 0;
  }

  /** Move the clock on, as rendering would. */
  advance(seconds: number): void {
    this.currentTime += seconds;
  }

  /** Nodes still wired to something. */
  get connected(): number {
    return this.wired;
  }

  private make(kind: string, params: Record<string, number>): FakeNode & Record<string, unknown> {
    const node = new FakeNode(this, kind, this.nodes.length + 1) as FakeNode & Record<string, unknown>;
    for (const [name, initial] of Object.entries(params)) node[name] = node.param(name, initial);
    this.nodes.push(node);
    this.note(`create ${kind}`, []);
    return node;
  }

  created(kind: string): FakeNode[] {
    return this.nodes.filter((n) => n.kind === kind);
  }

  createGain = (): FakeNode => this.make('gain', { gain: 1 });
  createOscillator = (): FakeNode => this.make('oscillator', { frequency: 440, detune: 0 });
  createBufferSource = (): FakeNode => this.make('source', { playbackRate: 1, detune: 0 });
  createBiquadFilter = (): FakeNode => this.make('filter', { frequency: 350, Q: 1, gain: 0, detune: 0 });
  createStereoPanner = (): FakeNode => this.make('panner', { pan: 0 });
  createConvolver = (): FakeNode => this.make('convolver', {});
  createWaveShaper = (): FakeNode => this.make('shaper', {});
  createDynamicsCompressor = (): FakeNode => this.make('compressor', { threshold: -24, knee: 30, ratio: 12, attack: 0.003, release: 0.25 });

  createBuffer = (channels: number, length: number, sampleRate: number): FakeBuffer => {
    this.buffers++;
    return new FakeBuffer(channels, length, sampleRate);
  };

  createPeriodicWave = (real: Numbers, imag: Numbers): { harmonics: number } => {
    if (real.length !== imag.length || real.length < 2) throw new Fail('IndexSizeError', 'createPeriodicWave');
    return { harmonics: real.length - 1 };
  };

  resume = (): Promise<void> => {
    this.resumes++;
    if (this.state === 'closed') return Promise.reject(new Fail('InvalidStateError', 'resume() on a closed context'));
    if (this.refuseResume) return Promise.reject(new Fail('NotAllowedError', 'the browser will not start audio'));
    const take = (): void => {
      if (!this.stuck && this.state !== 'closed') this.state = 'running';
    };
    if (!this.lateResume) {
      take();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.waiting.resume.push(() => {
        take();
        resolve();
      });
    });
  };

  suspend = (): Promise<void> => {
    this.suspends++;
    if (this.state === 'closed') return Promise.reject(new Fail('InvalidStateError', 'suspend() on a closed context'));
    const take = (): void => {
      if (this.state !== 'closed') this.state = 'suspended';
    };
    if (!this.lateSuspend) {
      take();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.waiting.suspend.push(() => {
        take();
        resolve();
      });
    });
  };

  /** Let every resume() that was kept waiting take effect now. */
  finishResume(): void {
    for (const done of this.waiting.resume.splice(0)) done();
  }

  /** Let every suspend() that was kept waiting take effect now. */
  finishSuspend(): void {
    for (const done of this.waiting.suspend.splice(0)) done();
  }

  close = (): Promise<void> => {
    this.closes++;
    this.state = 'closed';
    return Promise.resolve();
  };
}

/** The fake, typed as the engine wants it. */
export const asContext = (fake: FakeContext): BaseAudioContext => fake as unknown as BaseAudioContext;
