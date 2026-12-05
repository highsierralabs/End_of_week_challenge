// `window.ergosphere`: the one way the smoke test and the capture scripts drive and read the
// page (plan T14; the contract is src/contracts/hook.ts, architecture.md section 10).
//
// The one thing to know before changing anything: the hook exists from the first line of the
// boot, long before there is anything to drive, because the smoke test waits on `ready` or
// `error` and a page that died early must still answer. So it is made empty by `createHook`
// and given its parts by `attach` when the boot has them. No part of the app may call the
// hook; it only reads what the app already has.
//
// Names `probe` answers (each resolves to plain data):
//   'stats'    the pipeline's statistics (tier, sizes, lens scale, layers, disabled layers)
//   'loop'     frames drawn, snapshots seen, advances sent, mean frame time in seconds
//   'time'     the store's time state and the newest snapshot's time
//   'diag'     the newest snapshot's diagnostics (energy, momentum, steps), with the momentum the
//              merger model booked as radiated and the sum of the two (`momentumWithRadiated`)
//   'pose'     the camera's pose; with args (a CameraPose) cuts to that pose first
//   'lookAt'   args { target, distance, azimuth, elevation, fovY? }: cuts the camera there
//   'anchors'  where each body is drawn (plan T16's label anchors), as plain objects
//   'layout'   which panels are open and whether the layout is the narrow one
//   'lensDebug' args: a view name of the lens pass such as 'grid' or 'branch', or 'off'; sets
//              the debug picture and returns the view in force (plan T04)
//   'fluid'    the gas (plan T22): whether it sets the pace of time, its time, and its statistics
//   'features' ids `AppServices.has` answers true for
//   'extra'    args: a system's id ('tde', 'merger', ...): that system's payload in the newest snapshot, or null
//   'view'     args: a patch of the view settings, applied first; returns the view settings
//   'observer' args: a patch of the wave observer, applied first; returns the observer
//   'settle'   waits for undo and redo to finish and for a frame drawn after every command sent
//   'frames'   args: a count; waits for that many frames to be drawn
//   'tier'     args: a tier name or 'auto'; sets the quality tier
import { type CapturedFrame, type ErgosphereHook, type HookState, type SelfTestResult } from '../contracts/hook';
import { type QualityTier } from '../contracts/render';
import { type CameraPose, type Scene } from '../contracts/scene';
import { type SimCommand } from '../contracts/sim';

/** What the boot hands the hook once it has it. Every function reads live state. */
export interface HookParts {
  tier(): QualityTier;
  time(): number;
  bodies(): number;
  scenario(): string | null;
  disabled(): readonly string[];
  /** Open a scenario; false when there is none with that id. */
  open(scenarioId: string): boolean;
  send(command: SimCommand): void;
  exportScene(): Promise<Scene>;
  selfTest(): Promise<SelfTestResult[]>;
  capture(width: number, height: number): Promise<CapturedFrame>;
  /** Resolves when undo and redo have nothing in flight. */
  settled(): Promise<void>;
  /** Resolves when a frame has been drawn from a snapshot newer than every command sent so far. */
  afterAnswer(): Promise<void>;
  afterFrames(count: number): Promise<void>;
  /** The named read-outs beyond the ones this file answers itself. Undefined for an unknown name. */
  probes: Readonly<Record<string, (args: unknown) => unknown>>;
}

export interface HookControl {
  readonly hook: ErgosphereHook;
  /** The app is up: fill in the optional members. */
  attach(parts: HookParts): void;
  /** The first frame is on screen. */
  ready(): void;
  /** The boot failed, or the app cannot run here. */
  fail(message: string): void;
  setWebgl2(present: boolean): void;
}

/** How long `load` and the waiting probes wait before they reject, milliseconds. */
export const HOOK_TIMEOUT_MS = 30_000;

function within<T>(promise: Promise<T>, what: string, ms = HOOK_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} did not finish within ${ms / 1000} seconds.`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

export function createHook(): HookControl {
  let parts: HookParts | null = null;
  let stage = 'booting';
  let webgl2 = false;

  const need = (): HookParts => {
    if (!parts) throw new Error('The app has not finished starting.');
    return parts;
  };

  const hook: ErgosphereHook = {
    ready: false,
    error: null,
    state(): HookState {
      return {
        stage,
        webgl2,
        tier: parts ? parts.tier() : null,
        t: parts ? parts.time() : 0,
        bodies: parts ? parts.bodies() : 0,
        scenario: parts ? parts.scenario() : null,
        disabled: parts ? parts.disabled() : [],
      };
    },
  };

  return {
    hook,
    attach(p) {
      parts = p;
      hook.load = async (scenarioId) => {
        const live = need();
        await within(live.settled(), 'The last undo');
        if (!live.open(scenarioId)) throw new Error(`There is no scenario "${scenarioId}".`);
        await within(live.afterAnswer(), `Loading "${scenarioId}"`);
      };
      hook.send = (command) => need().send(command);
      hook.exportScene = () => need().exportScene();
      hook.selfTest = () => need().selfTest();
      hook.capture = (width, height) => need().capture(width, height);
      hook.probe = async (name, args) => {
        const live = need();
        if (name === 'settle') {
          await within(live.settled(), 'The last undo');
          await within(live.afterAnswer(), 'The simulation');
          return true;
        }
        if (name === 'frames') {
          const count = typeof args === 'number' && args >= 1 ? Math.min(Math.floor(args), 10_000) : 1;
          await within(live.afterFrames(count), `${count} frames`);
          return count;
        }
        const probe = Object.prototype.hasOwnProperty.call(live.probes, name) ? live.probes[name] : undefined;
        if (!probe) throw new Error(`There is no probe "${name}".`);
        return probe(args);
      };
    },
    ready() {
      stage = 'running';
      hook.ready = true;
    },
    fail(message) {
      stage = 'failed';
      hook.ready = false;
      hook.error = message;
    },
    setWebgl2(present) {
      webgl2 = present;
    },
  };
}

/** True when `x` has the shape of a camera pose: enough to hand it to the camera, which checks the numbers itself. */
export function isPoseLike(x: unknown): x is CameraPose {
  if (typeof x !== 'object' || x === null) return false;
  const p = x as Record<string, unknown>;
  return typeof p.rig === 'string' && (p.target === null || typeof p.target === 'string') && Array.isArray(p.offset) && p.offset.length === 3
    && typeof p.distance === 'number' && Array.isArray(p.orientation) && p.orientation.length === 4 && typeof p.fovY === 'number';
}
