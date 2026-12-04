// `window.ergosphere`: the one hook the smoke test and the capture scripts use to drive and read
// the page (architecture.md section 10). FROZEN: a change here is a contract change request
// recorded in plans/T00-foundation.md.
//
// The one thing to know before changing anything: the page must set `ready` or `error` once it
// has booted, because the smoke test waits for exactly that. The hook is for tests; no part of
// the app may call it. New read-outs go through `probe(name)` so they need no contract change.
import { type QualityTier } from './render';
import { type Scene } from './scene';
import { type SimCommand } from './sim';

export interface HookState {
  /** 'scaffold' until the app shell exists; then 'running' or 'failed'. */
  readonly stage: string;
  readonly webgl2: boolean;
  readonly tier: QualityTier | null;
  /** Simulation time and body count of the newest snapshot. */
  readonly t: number;
  readonly bodies: number;
  /** Id of the scenario last opened, if any. */
  readonly scenario: string | null;
  /** Layers and systems that were disabled after an error. */
  readonly disabled: readonly string[];
}

/** One comparison of a GLSL function with its Float64 reference, made on the GPU. */
export interface SelfTestResult {
  readonly name: string;
  readonly cases: number;
  /** Largest error over the cases, relative where the reference is not near zero. */
  readonly worstError: number;
  readonly tolerance: number;
  readonly pass: boolean;
}

export interface CapturedFrame {
  readonly width: number;
  readonly height: number;
  /** RGBA, 8 bits, top row first, after tone mapping. */
  readonly data: Uint8ClampedArray;
  /** Texels of the HDR picture that were NaN or infinite before tone mapping. Must be zero. */
  readonly badTexels: number;
}

export interface ErgosphereHook {
  ready: boolean;
  error: string | null;
  state(): HookState;
  /** Open a scenario and resolve when its first frame is drawn. */
  load?(scenarioId: string): Promise<void>;
  send?(command: SimCommand): void;
  exportScene?(): Promise<Scene>;
  /** Run the shader self-tests. */
  selfTest?(): Promise<SelfTestResult[]>;
  /** Draw one frame at exactly this size, independent of adaptive resolution. */
  capture?(width: number, height: number): Promise<CapturedFrame>;
  /** A named read-out for a test: each plan documents the names it adds. Unknown names reject. */
  probe?(name: string, args?: unknown): Promise<unknown>;
}

declare global {
  interface Window {
    ergosphere?: ErgosphereHook;
  }
}
