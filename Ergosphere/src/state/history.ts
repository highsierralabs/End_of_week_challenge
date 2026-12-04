// Undo and redo: each entry is the whole scene as the worker exported it just before an edit.
// Undo loads that scene; nothing is replayed or inverted, so the worker and the store cannot
// come to disagree about what "before" was (plans/T13-state.md, decision log).
//
// The one thing to know before changing anything: order is everything here. The export that
// becomes an undo entry is requested before the edit is sent, and the worker answers in the
// order it was asked, so the entry is the world before the edit even though it arrives later.
// An undo may therefore find its entry still on the way; it waits, and everything asked for
// meanwhile (more edits, a scene load) waits behind it in one queue. Skipping the queue to send
// something "right now" would let a late undo overwrite it.
import { type Scene } from '../contracts/scene';
import { type EditCommand } from '../contracts/sim';
import { type HistoryState } from './types';

/** Entries kept. A scene is a few kilobytes. */
export const HISTORY_LIMIT = 100;
/** Edits of the same bodies under the same label no further apart than this are one entry: a drag. */
export const COALESCE_MS = 800;

/** How many single edits a command holds: 1, or for a batch the sum over what is in it. */
export function editCount(command: EditCommand): number {
  if (command.type !== 'batch') return 1;
  let n = 0;
  for (const edit of command.edits) n += editCount(edit);
  return n;
}

/**
 * What a command must share with the one before it to be part of the same drag: the bodies it
 * edits, in order. Null for anything that adds or removes a body, alone or inside a batch: two
 * showers thrown in quick succession are two undo steps, never one.
 */
function dragKey(command: EditCommand): string | null {
  if (command.type === 'editBody') return JSON.stringify([command.id]);
  if (command.type !== 'batch' || command.edits.length === 0) return null;
  const ids: string[] = [];
  for (const edit of command.edits) {
    if (edit.type !== 'editBody') return null;
    ids.push(edit.id);
  }
  return JSON.stringify(ids);
}

export interface HistoryDeps {
  /** The world as a scene, as it is before any command sent after this call. */
  exportScene(): Promise<Scene>;
  send(command: EditCommand): void;
  /** Send this stored scene to the worker as the new world. */
  load(scene: Scene, reason: 'undo' | 'redo'): void;
  /** A clock in milliseconds, for telling a drag from two edits. */
  now(): number;
  onChange(state: HistoryState): void;
  limit?: number;
  coalesceMs?: number;
}

export interface History {
  /**
   * Send an edit, first recording the world for undo. A batch is one command and one entry,
   * whatever is in it; an empty batch is nothing at all. Edits of one drag are coalesced.
   */
  edit(label: string, command: EditCommand): void;
  undo(): void;
  redo(): void;
  /** Forget everything, then run `then` (a scene load) in its place in the queue. */
  clear(then?: () => void): void;
  state(): HistoryState;
  /** Resolves when nothing is queued and every export asked for has arrived. For tests and for saving. */
  settled(): Promise<void>;
}

interface Entry {
  readonly label: string;
  /** Null until the export arrives. */
  scene: Scene | null;
  /** True when the scene arrived, false when the export failed. */
  readonly ready: Promise<boolean>;
}

export function createHistory(deps: HistoryDeps): History {
  const limit = deps.limit ?? HISTORY_LIMIT;
  const coalesceMs = deps.coalesceMs ?? COALESCE_MS;
  const undoStack: Entry[] = [];
  const redoStack: Entry[] = [];
  /** The entry the last edit made or joined, while a following edit may still join it. */
  let open: { readonly entry: Entry; readonly label: string; readonly key: string; at: number } | null = null;

  const queue: (() => void | Promise<void>)[] = [];
  let busy = false;
  let exports = 0;
  let waiters: (() => void)[] = [];

  const state = (): HistoryState => ({
    undoLabel: undoStack[undoStack.length - 1]?.label ?? null,
    redoLabel: redoStack[redoStack.length - 1]?.label ?? null,
    undoCount: undoStack.length,
    redoCount: redoStack.length,
  });
  const changed = (): void => deps.onChange(state());

  function wake(): void {
    if (busy || queue.length > 0 || exports > 0) return;
    const ready = waiters;
    waiters = [];
    for (const fn of ready) fn();
  }

  function drain(): void {
    while (!busy && queue.length > 0) {
      const op = queue.shift()!;
      let result: void | Promise<void>;
      try {
        result = op();
      } catch {
        // One failed step must not jam the queue: the visitor's next action still has to work.
        result = undefined;
      }
      if (result) {
        busy = true;
        const done = (): void => { busy = false; drain(); };
        result.then(done, done);
      }
    }
    wake();
  }

  function enqueue(op: () => void | Promise<void>): void {
    queue.push(op);
    drain();
  }

  /** Ask for the world now and put it on `stack` under `label`. An export that fails takes its entry away again. */
  function capture(label: string, stack: Entry[]): Entry {
    let asked: Promise<Scene>;
    try {
      asked = deps.exportScene();
    } catch (error) {
      asked = Promise.reject(error instanceof Error ? error : new Error('export failed'));
    }
    exports++;
    const entry: Entry = {
      label,
      scene: null,
      ready: asked.then(
        (scene) => { entry.scene = scene; return true; },
        () => {
          const at = stack.indexOf(entry);
          if (at >= 0) stack.splice(at, 1);
          if (open?.entry === entry) open = null;
          changed();
          return false;
        },
      ).finally(() => { exports--; wake(); }),
    };
    stack.push(entry);
    while (stack.length > limit) stack.shift();
    return entry;
  }

  /** Move the top of `from` to the world, putting the world as it is now on `to`. */
  function travel(from: Entry[], to: Entry[], reason: 'undo' | 'redo'): void | Promise<void> {
    open = null;
    const entry = from.pop();
    if (!entry) return;
    changed();
    const go = (ok: boolean): void => {
      if (!ok || !entry.scene) return;
      capture(entry.label, to);
      deps.load(entry.scene, reason);
      changed();
    };
    if (entry.scene) return go(true);
    return entry.ready.then(go);
  }

  return {
    edit(label, command) {
      // A batch with nothing in it changes nothing: an undo step that undid nothing would only puzzle.
      if (editCount(command) === 0) return;
      enqueue(() => {
        const now = deps.now();
        const key = dragKey(command);
        const joins = key !== null && open !== null && open.label === label && open.key === key
          && now - open.at <= coalesceMs && undoStack[undoStack.length - 1] === open.entry;
        if (joins && open) {
          open.at = now;
        } else {
          redoStack.length = 0;
          const entry = capture(label, undoStack);
          open = key !== null ? { entry, label, key, at: now } : null;
        }
        deps.send(command);
        changed();
      });
    },
    undo() {
      enqueue(() => travel(undoStack, redoStack, 'undo'));
    },
    redo() {
      enqueue(() => travel(redoStack, undoStack, 'redo'));
    },
    clear(then) {
      enqueue(() => {
        undoStack.length = 0;
        redoStack.length = 0;
        open = null;
        changed();
        then?.();
      });
    },
    state,
    settled() {
      if (!busy && queue.length === 0 && exports === 0) return Promise.resolve();
      return new Promise((resolve) => { waiters.push(resolve); });
    },
  };
}
