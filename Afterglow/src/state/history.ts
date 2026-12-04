/** Stores immutable pre-edit snapshots. A drag retains the snapshot from before its first movement. */
import { type Song } from '../contracts';

interface Entry {
  song: Song;
  label: string;
  key?: string;
  time: number;
}

export function createHistory(limit = 200) {
  const past: Entry[] = [];
  const future: Entry[] = [];
  const capacity = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 200;
  let grouping = false;

  function step(from: Entry[], to: Entry[], current: Song): Song | null {
    grouping = false;
    const entry = from.pop();
    if (!entry) return null;
    to.push({ ...entry, song: current });
    return entry.song;
  }

  return {
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    push(song: Song, label: string, coalesceKey?: string) {
      const time = Date.now();
      const top = past[past.length - 1];
      if (grouping && top && coalesceKey !== undefined && top.key === coalesceKey && time >= top.time && time - top.time <= 800) {
        top.time = time;
        top.label = label;
      } else {
        past.push({ song, label, key: coalesceKey, time });
        if (past.length > capacity) past.shift();
      }
      grouping = coalesceKey !== undefined;
      future.length = 0;
    },
    undo(current: Song) { return step(past, future, current); },
    redo(current: Song) { return step(future, past, current); },
    clear() { past.length = future.length = 0; grouping = false; },
  };
}
