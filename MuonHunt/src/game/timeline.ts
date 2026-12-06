// The time machine's memory: the radiographs as they looked after earlier days of counting, so the
// visitor can slide back and watch the picture sharpen (the story of the par, and of level 11).
//
// While counting, the store hands every state the engine reports to `record`. A picture is kept for
// every day up to 14, then every 2nd, 4th, 8th ... day (`keepsDay`), and the whole memory is held to
// about a megabyte by dropping the pictures whose neighbors are nearest in days. It is dropped
// whenever the counts are: a reset, a retry, the barometer, a lab edit. A telescope that is taken away,
// moved or turned takes its own pictures with it (the engine counts it from nothing again) and no
// one else's: a picture is kept with the telescope it came from, as it stood (`placementKey`), and
// `sync` drops the ones whose telescope is no longer so. Pure apart from its signals: no DOM, no clocks.
import { batch, signal, type ReadonlySignal } from '@preact/signals';
import type { DetectorImage, ExposureState, Peak, Placement } from '../contracts';

/** A telescope as the engine tells it apart: its letter, size, aim and spot. Counts belong to one. */
export const placementKey = (p: Placement): string =>
  `${p.id}|${p.size}|${p.azimuthDeg}|${p.tiltDeg}|${p.position.join(',')}`;

/** about this many bytes of arrays are kept */
export const TIMELINE_BYTES = 1_000_000;

/** A picture is kept for day 1 to 14, then for every 2nd day to 31, every 4th to 63, and so on. */
export function keepsDay(day: number): boolean {
  if (!Number.isInteger(day) || day < 1) return false;
  const step = Math.max(1, 2 ** Math.floor(Math.log2(day / 8)));
  return day % step === 0;
}

export interface TimelineRecord {
  /** days since the engine's counts began (`ExposureState.day`) */
  day: number;
  /** one picture per telescope, in placement order */
  images: DetectorImage[];
  /** which telescope, as it stood, each picture is of (`placementKey`) */
  keys: string[];
  peaks: Peak[];
}

export interface Timeline {
  /** the days with a stored picture, ascending */
  readonly days: ReadonlySignal<number[]>;
  /** the day being replayed, or null: the picture is live */
  readonly replay: ReadonlySignal<number | null>;
  /** keep this state if its day is one to keep; `placements` are the telescopes the engine counted with */
  record(state: ExposureState, placements: readonly Placement[]): void;
  /** forget the pictures of any telescope that is no longer as it was in `placements` (gone, moved, turned) */
  sync(placements: readonly Placement[]): void;
  /** the days with a picture of this telescope, ascending */
  daysOf(detectorId: string): number[];
  /** the stored pictures of a day, if there are any */
  at(day: number): TimelineRecord | null;
  /** replay a stored day (any other value goes back to live) */
  show(day: number | null): void;
  /** forget everything */
  clear(): void;
  /** bytes of arrays held (tests) */
  bytes(): number;
}

const sizeOf = (image: DetectorImage): number =>
  image.counts.byteLength + image.expected.byteLength + image.sigma.byteLength + image.impliedOpacity.byteLength;


export function createTimeline(limit = TIMELINE_BYTES): Timeline {
  let records: TimelineRecord[] = [];
  // The rock above a telescope does not change with the days: one array for all its pictures. It is the rock
  // above THAT telescope as it stands (`placementKey`: letter, size, aim and spot), not above a letter: a
  // telescope moved to another spot is another telescope with another rock, and its pictures must not borrow
  // the old one's. Entries go when the last picture that uses them goes (`dropUnusedRock`).
  let rock = new Map<string, Float32Array>();
  let held = 0;
  const days = signal<number[]>([]);
  const replay = signal<number | null>(null);

  const weigh = (record: TimelineRecord): number => record.images.reduce((sum, image) => sum + sizeOf(image), 0);

  function publish(): void {
    batch(() => {
      days.value = records.map((r) => r.day);
      if (replay.peek() !== null && !records.some((r) => r.day === replay.peek())) replay.value = null;
    });
  }

  /** forget the rock of a telescope none of the kept pictures belongs to any more */
  function dropUnusedRock(): void {
    if (rock.size === 0) return;
    const used = new Set<string>();
    for (const r of records) for (const key of r.keys) used.add(key);
    for (const key of [...rock.keys()]) if (!used.has(key)) rock.delete(key);
  }

  /** Drop pictures until the memory fits. Always the one whose neighbors are nearest, counted on a
   *  log scale: early days, where the picture changes fastest, keep their detail longest. The first
   *  and the last are never dropped. */
  function thin(): void {
    while (held > limit && records.length > 2) {
      let drop = 1;
      let best = Infinity;
      for (let i = 1; i < records.length - 1; i++) {
        const gap = Math.log(records[i + 1]!.day) - Math.log(records[i - 1]!.day);
        if (gap < best) {
          best = gap;
          drop = i;
        }
      }
      held -= weigh(records[drop]!);
      records.splice(drop, 1);
    }
    dropUnusedRock();
  }

  return {
    days,
    replay,
    record(state, placements) {
      const day = state.day;
      if (!keepsDay(day) || state.images.length === 0) return;
      if (records.length > 0 && records[records.length - 1]!.day > day) {
        // the day counter went down (the engine counted again from nothing): what came before is another run
        records = [];
        rock = new Map();
        held = 0;
      }
      const keyOf = new Map(placements.map((p) => [p.id, placementKey(p)]));
      const keys = state.images.map((i) => keyOf.get(i.detectorId) ?? '');
      const images = state.images.map((image, i): DetectorImage => {
        const key = keys[i]!;
        // a picture of a telescope that is not one of the engine's has nothing to share its rock with
        if (key === '') return image;
        const known = rock.get(key);
        if (!known) {
          rock.set(key, image.opacity);
          return image;
        }
        return { ...image, opacity: known };
      });
      const record: TimelineRecord = { day, images, keys, peaks: [...state.peaks] };
      const last = records.at(-1);
      if (last && last.day === day) {
        // the same day reported again (the run's last report): the later one is the truer
        held -= weigh(last);
        records[records.length - 1] = record;
      } else {
        records.push(record);
      }
      held += weigh(record);
      thin();
      publish();
    },
    sync(placements) {
      const keys = new Set(placements.map(placementKey));
      let changed = false;
      records = records.flatMap((record) => {
        const keep = record.images.map((_, i) => keys.has(record.keys[i]!));
        if (keep.every(Boolean)) return [record];
        changed = true;
        if (!keep.some(Boolean)) return [];
        return [{
          ...record,
          images: record.images.filter((_, i) => keep[i]),
          keys: record.keys.filter((_, i) => keep[i]),
          peaks: record.peaks.filter((p) => record.images.some((im, i) => keep[i] && im.detectorId === p.detectorId)),
        }];
      });
      if (!changed) return;
      held = records.reduce((sum, r) => sum + weigh(r), 0);
      dropUnusedRock();
      publish();
    },
    daysOf(detectorId) {
      return records.filter((r) => r.images.some((i) => i.detectorId === detectorId)).map((r) => r.day);
    },
    at(day) {
      return records.find((r) => r.day === day) ?? null;
    },
    show(day) {
      replay.value = day !== null && records.some((r) => r.day === day) ? day : null;
    },
    clear() {
      if (records.length === 0 && replay.peek() === null) return;
      records = [];
      rock = new Map();
      held = 0;
      publish();
      replay.value = null;
    },
    bytes: () => held,
  };
}
