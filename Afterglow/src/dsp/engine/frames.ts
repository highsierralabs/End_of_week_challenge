// The engine's outbox. `process` may not allocate, so the frames and 'ended' messages it produces
// are written into preallocated arrays here, and `drain` turns them into the plain message objects
// of contracts/engine.ts (drain may allocate).
//
// Before changing: when nobody drains (an export that only wants samples), the queue must not grow.
// A full queue merges each new frame into the last one (peaks by maximum, the rest replaced), and
// note-ons beyond the note buffer are dropped. One slot is kept free so 'ended' is never lost.
// The worklet drains after every 128-frame block and most of those drains find nothing: an empty
// drain returns one shared frozen array, so it allocates nothing (review finding 23).

import { type FromEngine, MAX_TRACKS, type NoteOnEvent } from '../../contracts';

const CAPACITY = 64;
const NOTE_CAPACITY = 1024;
const KIND_FRAME = 1;
const KIND_ENDED = 2;
/** What every drain that finds nothing returns. Frozen: a caller that tried to fill it would throw. */
const EMPTY: FromEngine[] = Object.freeze([]) as unknown as FromEngine[];

/** One frame's data, filled by the engine before `pushFrame`. */
export interface FrameData {
  playing: boolean;
  section: number;
  tick: number;
  songTick: number;
  trackCount: number;
  peaks: Float32Array;
  masterL: number;
  masterR: number;
  reduction: number;
  duck: number;
}

export class FrameQueue {
  private readonly kind = new Uint8Array(CAPACITY);
  private readonly playing = new Uint8Array(CAPACITY);
  private readonly section = new Int32Array(CAPACITY);
  private readonly tick = new Float64Array(CAPACITY);
  private readonly songTick = new Float64Array(CAPACITY);
  private readonly trackCount = new Uint8Array(CAPACITY);
  private readonly peaks = new Float32Array(CAPACITY * MAX_TRACKS);
  private readonly masterL = new Float32Array(CAPACITY);
  private readonly masterR = new Float32Array(CAPACITY);
  private readonly reduction = new Float32Array(CAPACITY);
  private readonly duck = new Float32Array(CAPACITY);
  private readonly noteEnd = new Int32Array(CAPACITY);
  private readonly notes = new Float64Array(NOTE_CAPACITY * 3);
  /** Frame offset of each note-on inside the block that started it, for ordering across tracks. */
  private readonly noteAt = new Int32Array(NOTE_CAPACITY);
  private noteCount = 0;
  private count = 0;

  /** Record a note-on for the next frame (a live or chased note, at the start of the next block). */
  addNote(track: number, pitch: number, velocity: number): void {
    if (this.noteCount >= NOTE_CAPACITY) return;
    const o = this.noteCount * 3;
    this.notes[o] = track;
    this.notes[o + 1] = pitch;
    this.notes[o + 2] = velocity;
    this.noteAt[this.noteCount] = 0;
    this.noteCount++;
  }

  /** Where the next note-on will be stored; the engine marks the start of each block with it. */
  noteMark(): number {
    return this.noteCount;
  }

  /**
   * Order the note-ons recorded since `mark` by their frame offset, keeping the recorded order
   * for equal offsets. The engine runs one track at a time through a block, so without this a
   * later note on track 0 would be listed before an earlier one on track 1 (review finding 28).
   * Insertion sort in place: a block holds a handful of notes, and nothing may allocate here.
   */
  sortNotesFrom(mark: number): void {
    const notes = this.notes;
    const at = this.noteAt;
    for (let i = mark + 1; i < this.noteCount; i++) {
      const a = at[i]!;
      if (at[i - 1]! <= a) continue;
      const t = notes[i * 3]!;
      const p = notes[i * 3 + 1]!;
      const v = notes[i * 3 + 2]!;
      let j = i;
      while (j > mark && at[j - 1]! > a) {
        at[j] = at[j - 1]!;
        notes[j * 3] = notes[(j - 1) * 3]!;
        notes[j * 3 + 1] = notes[(j - 1) * 3 + 1]!;
        notes[j * 3 + 2] = notes[(j - 1) * 3 + 2]!;
        j--;
      }
      at[j] = a;
      notes[j * 3] = t;
      notes[j * 3 + 1] = p;
      notes[j * 3 + 2] = v;
    }
  }

  /** The same, reading the velocity from a compiled list: a float passed as an argument to a call
   * V8 does not inline is boxed, and this runs inside process for every sequenced note. */
  addNoteFrom(track: number, pitch: number, velocities: Float32Array, index: number, frame: number): void {
    if (this.noteCount >= NOTE_CAPACITY) return;
    const o = this.noteCount * 3;
    this.notes[o] = track;
    this.notes[o + 1] = pitch;
    this.notes[o + 2] = velocities[index]!;
    this.noteAt[this.noteCount] = frame;
    this.noteCount++;
  }

  pushFrame(f: FrameData): void {
    let slot: number;
    let merge = false;
    if (this.count < CAPACITY - 1) {
      slot = this.count++;
    } else {
      slot = this.count - 1;
      if (this.kind[slot] !== KIND_FRAME) return;
      merge = true;
    }
    const n = Math.min(MAX_TRACKS, f.trackCount);
    const base = slot * MAX_TRACKS;
    for (let i = 0; i < n; i++) {
      const v = f.peaks[i]!;
      this.peaks[base + i] = merge ? Math.max(this.peaks[base + i]!, v) : v;
    }
    this.kind[slot] = KIND_FRAME;
    this.playing[slot] = f.playing ? 1 : 0;
    this.section[slot] = f.section;
    this.tick[slot] = f.tick;
    this.songTick[slot] = f.songTick;
    this.trackCount[slot] = n;
    this.masterL[slot] = merge ? Math.max(this.masterL[slot]!, f.masterL) : f.masterL;
    this.masterR[slot] = merge ? Math.max(this.masterR[slot]!, f.masterR) : f.masterR;
    this.reduction[slot] = f.reduction;
    this.duck[slot] = f.duck;
    this.noteEnd[slot] = this.noteCount;
  }

  pushEnded(): void {
    if (this.count >= CAPACITY) return;
    this.kind[this.count] = KIND_ENDED;
    this.noteEnd[this.count] = this.count > 0 ? this.noteEnd[this.count - 1]! : 0;
    this.count++;
  }

  drain(): FromEngine[] {
    if (this.count === 0) return EMPTY;
    const out: FromEngine[] = [];
    let noteStart = 0;
    for (let s = 0; s < this.count; s++) {
      if (this.kind[s] === KIND_ENDED) {
        out.push({ type: 'ended' });
        continue;
      }
      const n = this.trackCount[s]!;
      const peaks: number[] = [];
      for (let i = 0; i < n; i++) peaks.push(this.peaks[s * MAX_TRACKS + i]!);
      const noteOns: NoteOnEvent[] = [];
      const end = this.noteEnd[s]!;
      for (let j = noteStart; j < end; j++) {
        noteOns.push([this.notes[j * 3]!, this.notes[j * 3 + 1]!, this.notes[j * 3 + 2]!]);
      }
      noteStart = Math.max(noteStart, end);
      out.push({
        type: 'frame',
        pos: { playing: this.playing[s] === 1, section: this.section[s]!, tick: this.tick[s]!, songTick: this.songTick[s]! },
        peaks,
        master: [this.masterL[s]!, this.masterR[s]!],
        reduction: this.reduction[s]!,
        duck: this.duck[s]!,
        noteOns,
      });
    }
    // Note-ons after the last frame wait for the next one.
    if (noteStart > 0) {
      this.notes.copyWithin(0, noteStart * 3, this.noteCount * 3);
      this.noteAt.copyWithin(0, noteStart, this.noteCount);
      this.noteCount -= noteStart;
    }
    this.count = 0;
    return out;
  }
}
