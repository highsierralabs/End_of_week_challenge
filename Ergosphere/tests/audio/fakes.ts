// Fakes for the tests of the sound's host and controller (plan T28): a Web Audio context, a
// worklet node and a gain that record what is done to them, the app's services as signals, and
// snapshots with holes and disks.
//
// The one thing to know before changing anything: this file is not named *.test.ts on purpose,
// so importing it registers no tests twice.
import { signal, type Signal } from '@preact/signals';
import { type SoundPage } from '../../src/audio/controller';
import { type SoundEnv } from '../../src/audio/host';
import { type FromSound, type ToSound } from '../../src/audio/protocol';
import { type GwHistory } from '../../src/contracts/gw';
import { type DiskSpec } from '../../src/contracts/physics';
import { DEFAULT_OBSERVER, type GwObserver } from '../../src/contracts/scene';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, type BodyMeta, type SimEvent, type SimSnapshot } from '../../src/contracts/sim';
import { type AppServices, type TimeState } from '../../src/contracts/ui';

export interface FakeAudio {
  readonly env: SoundEnv;
  readonly contexts: FakeContext[];
  readonly posted: ToSound[];
  /** Resolve the pending worklet load. */
  finishLoad(): Promise<void>;
  /** Deliver a message from the worklet to the host, as the newest node's port would. */
  report(msg: FromSound): void;
}

export interface FakeContext {
  state: string;
  currentTime: number;
  suspends: number;
  resumes: number;
  gainCalls: { value: number; tau: number }[];
}

export function fakeAudio(): FakeAudio {
  const contexts: FakeContext[] = [];
  const posted: ToSound[] = [];
  const ports: { onmessage: ((e: { data: FromSound }) => void) | null }[] = [];
  let release: (() => void) | null = null;
  const env: SoundEnv = {
    createContext() {
      const rec: FakeContext = { state: 'suspended', currentTime: 0, suspends: 0, resumes: 0, gainCalls: [] };
      contexts.push(rec);
      const ctx = {
        get state() {
          return rec.state;
        },
        get currentTime() {
          return rec.currentTime;
        },
        destination: {},
        onstatechange: null as null | (() => void),
        resume() {
          rec.resumes++;
          rec.state = 'running';
          return Promise.resolve();
        },
        suspend() {
          rec.suspends++;
          rec.state = 'suspended';
          return Promise.resolve();
        },
        close() {
          rec.state = 'closed';
          return Promise.resolve();
        },
        createGain() {
          return {
            gain: {
              value: 0,
              cancelScheduledValues() {},
              setTargetAtTime(value: number, _t: number, tau: number) {
                rec.gainCalls.push({ value, tau });
              },
            },
            connect() {},
            disconnect() {},
          };
        },
      };
      return ctx as unknown as AudioContext;
    },
    loadWorklet() {
      return new Promise<void>((resolve) => {
        release = resolve;
      });
    },
    createNode() {
      const port = { postMessage: (m: ToSound) => posted.push(m), onmessage: null };
      ports.push(port);
      const node = {
        port,
        onprocessorerror: null,
        connect() {},
        disconnect() {},
      };
      return node as unknown as AudioWorkletNode;
    },
  };
  return {
    env,
    contexts,
    posted,
    async finishLoad() {
      release?.();
      for (let i = 0; i < 5; i++) await Promise.resolve();
    },
    report(msg) {
      ports[ports.length - 1]?.onmessage?.({ data: msg });
    },
  };
}

export interface FakePage extends SoundPage {
  gesture(): void;
  setHidden(hidden: boolean): void;
  stored: string | null;
  active: boolean;
  clock: number;
}

export function fakePage(audio: FakeAudio, autostart = true): FakePage {
  let onGesture: (() => void) | null = null;
  let onVis: ((h: boolean) => void) | null = null;
  const page: FakePage = {
    env: audio.env,
    autostart,
    active: false,
    clock: 0,
    stored: null,
    hasBeenActive: () => page.active,
    listen(g, v) {
      onGesture = g;
      onVis = v;
      return () => {
        onGesture = null;
        onVis = null;
      };
    },
    now: () => page.clock,
    storage: {
      get: () => page.stored,
      set: (t) => {
        page.stored = t;
      },
    },
    gesture() {
      page.active = true;
      onGesture?.();
    },
    setHidden(h) {
      onVis?.(h);
    },
  };
  return page;
}

export interface FakeApp {
  readonly app: AppServices;
  readonly captions: string[];
  readonly snapshot: Signal<SimSnapshot | null>;
  readonly gw: Signal<GwHistory | null>;
  readonly time: Signal<TimeState>;
  readonly sound: Signal<{ muted: boolean; volume: number }>;
  emit(e: SimEvent): void;
}

export function fakeApp(muted = false): FakeApp {
  const snapshot = signal<SimSnapshot | null>(null);
  const gw = signal<GwHistory | null>(null);
  const observer = signal<GwObserver>(DEFAULT_OBSERVER);
  const time = signal<TimeState>({ paused: false, warp: 1, achieved: 1, limiter: 'none' });
  const sound = signal({ muted, volume: 0.7 });
  const captions: string[] = [];
  const listeners = new Set<(e: SimEvent) => void>();
  const app = {
    snapshot,
    gw,
    observer,
    time,
    sound,
    setSound(p: Partial<{ muted: boolean; volume: number }>) {
      sound.value = { ...sound.peek(), ...p };
    },
    caption: (t: string) => captions.push(t),
    onEvent(fn: (e: SimEvent) => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    openNote() {},
  } as unknown as AppServices;
  return { app, captions, snapshot, gw, time, sound, emit: (e) => listeners.forEach((fn) => fn(e)) };
}

export interface FakeBody {
  readonly id: string;
  readonly kind?: BodyMeta['kind'];
  readonly mass: number;
  readonly spin?: number;
  readonly disk?: DiskSpec | null;
}

/** A snapshot of these bodies at time t, with these extras. */
export function snapshotOf(t: number, bodies: readonly FakeBody[], extras: Record<string, unknown> = {}): SimSnapshot {
  const state = new Float64Array(bodies.length * BODY_STRIDE);
  const meta: BodyMeta[] = bodies.map((b, i) => {
    state[i * BODY_STRIDE + OFF_MASS] = b.mass;
    state[i * BODY_STRIDE + OFF_CHI + 2] = b.spin ?? 0;
    return { id: b.id, kind: b.kind ?? 'blackhole', name: b.id, color: null, disk: b.disk ?? null, temperature: null, polytrope: null, type: null, piloted: false, ghost: false };
  });
  return {
    t, rev: 1, n: bodies.length, state, meta, events: [], warpAchieved: 1, limiter: 'none',
    diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 },
    extras,
  } as unknown as SimSnapshot;
}

/** A wave history of a circular binary seen face on: Qdd_xx = -Qdd_yy = a cos, Qdd_xy = a sin. */
export function circularHistory(count: number, dt: number, t0: number, omega: number, amp = 1, extra: Record<string, unknown> = {}): GwHistory {
  const q2 = new Float32Array(count * 6);
  for (let k = 0; k < count; k++) {
    const p = omega * (t0 + k * dt);
    q2[k * 6] = amp * Math.cos(p);
    q2[k * 6 + 1] = amp * Math.sin(p);
    q2[k * 6 + 3] = -amp * Math.cos(p);
  }
  return { dt, t0, count, q2, origin: [0, 0, 0], ...extra } as GwHistory;
}
