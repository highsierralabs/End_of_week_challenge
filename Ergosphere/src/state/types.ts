// The small types the files of the store share: what the store needs from the simulation
// client, and the answer every "read a scene from outside" function gives.
//
// The one thing to know before changing anything: `SimClientLike` is written here, not imported
// from the worker's folder, so the store builds and is tested before the worker exists. The
// worker's client (plan T08) must keep satisfying it; `exportScene` has to answer with the world
// as it was when the call was made, before any command sent after it, because undo depends on
// that order.
import { type QualityTier } from '../contracts/render';
import { type Scene } from '../contracts/scene';
import { type SimCommand, type SimEvent, type SimSnapshot } from '../contracts/sim';
import { type Readable } from '../contracts/ui';

/** What the store uses of the simulation client. */
export interface SimClientLike {
  /** Commands are handled in the order they are sent. */
  send(command: SimCommand): void;
  readonly snapshot: Readable<SimSnapshot | null>;
  /** Hear events; returns the function that stops listening. */
  onEvent(fn: (event: SimEvent) => void): () => void;
  /** The live world as a scene, as it is after every command sent before this call and none sent after. */
  exportScene(): Promise<Scene>;
}

/** A scene read from a link, a file or storage: usable (perhaps repaired), or refused with a reason a visitor can read. */
export type SceneRead =
  | { readonly ok: true; readonly scene: Scene; readonly repairs: readonly string[] }
  | { readonly ok: false; readonly reason: string };

/** Why a scene was just sent to the worker. The shell applies the scene's camera for all but undo and redo. */
export type LoadReason = 'scenario' | 'scene' | 'link' | 'file' | 'session' | 'reset' | 'undo' | 'redo';

/** The quality tier the visitor chose, or 'auto' to let the graphics kit decide. */
export type TierChoice = QualityTier | 'auto';

export interface SoundPrefs {
  readonly muted: boolean;
  /** 0 to 1. */
  readonly volume: number;
}

/** What the undo and redo buttons show. */
export interface HistoryState {
  /** Label of the edit that undo would take back, or null when there is none. */
  readonly undoLabel: string | null;
  readonly redoLabel: string | null;
  readonly undoCount: number;
  readonly redoCount: number;
}
