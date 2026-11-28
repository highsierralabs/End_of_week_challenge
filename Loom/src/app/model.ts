// The app's state: the draft on the loom, and the cloth woven so far. The cloth is a record of
// what was actually woven, pick by pick, so it can differ from the draft: press a treadle the
// draft did not ask for and that is what the cloth will show.

import { type Draft, clone, drawdown, ends, liftMasks, picks, problems, shaftsOf } from '../core/draft';
import { type FloatReport, floats } from '../core/draft';
import { type HangReport, hangs } from '../core/fabric';
import { LIBRARY, entry } from '../core/library';

export interface WovenPick {
  /** Shafts lifted (bit mask). */
  mask: number;
  /** Weft yarn (index into the draft's yarns). */
  yarn: number;
  /** The draft pick it followed, or -1 when it was woven off the draft. */
  from: number;
}

export interface Analysis {
  masks: Uint32Array;
  dd: Uint8Array;
  floats: FloatReport;
  hang: HangReport;
  problems: string[];
}

export class Model extends EventTarget {
  draft: Draft;
  entryId: string | null;
  /** The cloth, oldest pick first. */
  cloth: WovenPick[] = [];
  /** The draft pick to weave next. */
  next = 0;
  /** Bumped whenever the threading or the yarns change (the loom must be re-warped). */
  warpVersion = 0;
  private cache: Analysis | null = null;

  constructor(id = 'twill22') {
    super();
    const e = entry(id) ?? entry('twill22') ?? LIBRARY[0]!;
    this.draft = e.make();
    this.entryId = e.id;
  }

  get analysis(): Analysis {
    if (!this.cache) {
      const masks = liftMasks(this.draft);
      const dd = drawdown(this.draft, masks);
      this.cache = { masks, dd, floats: floats(this.draft, dd), hang: hangs(this.draft, dd), problems: problems(this.draft) };
    }
    return this.cache;
  }

  private emit(kind: 'draft' | 'cloth' | 'warp' | 'next') {
    this.dispatchEvent(new CustomEvent('change', { detail: kind }));
  }

  /** Put a new draft on the loom. The old cloth is cut off. */
  load(d: Draft, id: string | null = null) {
    this.draft = clone(d);
    this.entryId = id;
    this.cloth = [];
    this.next = 0;
    this.warpVersion++;
    this.cache = null;
    this.emit('warp');
  }

  loadEntry(id: string) {
    const e = entry(id);
    if (e) this.load(e.make(), id);
  }

  /** Any edit to the draft. `rewarp` when the threading or warp yarns changed. */
  edit(fn: (d: Draft) => void, rewarp = false) {
    fn(this.draft);
    this.cache = null;
    this.entryId = null;
    if (rewarp) { this.warpVersion++; this.cloth = []; this.next = Math.min(this.next, Math.max(0, picks(this.draft) - 1)); this.emit('warp'); }
    else { this.next = Math.min(this.next, Math.max(0, picks(this.draft) - 1)); this.emit('draft'); }
  }

  /** The lift and weft of the draft's pick p. */
  draftPick(p: number): { mask: number; yarn: number } {
    const P = picks(this.draft);
    const k = ((p % P) + P) % P;
    return { mask: this.analysis.masks[k] ?? 0, yarn: this.draft.weft[k] ?? 0 };
  }

  /** The treadles the draft presses at pick p (empty for a liftplan). */
  draftTreadles(p: number): number[] {
    if (this.draft.liftplan) return [];
    const P = picks(this.draft);
    return this.draft.treadling[((p % P) + P) % P] ?? [];
  }

  /**
   * Weave the next pick of the draft; or record a pick exactly as the loom threw it: `from` is
   * the draft pick it followed (the draft then continues after it), or -1 for a pick of your own.
   */
  weave(p?: { mask: number; yarn?: number; from?: number }) {
    if (p) {
      const from = p.from ?? -1;
      this.cloth.push({ mask: p.mask >>> 0, yarn: p.yarn ?? this.draftPick(this.next).yarn, from });
      if (from >= 0) this.next = (from + 1) % picks(this.draft);
    } else {
      const p = this.draftPick(this.next);
      this.cloth.push({ mask: p.mask, yarn: p.yarn, from: this.next });
      this.next = (this.next + 1) % picks(this.draft);
    }
    if (this.cloth.length > 60000) this.cloth.splice(0, this.cloth.length - 60000);
    this.emit('cloth');
  }

  /** Take out the last pick (weavers call it unweaving). */
  unweave() {
    const last = this.cloth.pop();
    if (!last) return;
    if (last.from >= 0) this.next = last.from;
    this.emit('cloth');
  }

  cutOff() {
    this.cloth = [];
    this.emit('cloth');
  }

  setNext(p: number) {
    const P = picks(this.draft);
    this.next = ((p % P) + P) % P;
    this.emit('next');
  }

  /** Is the cloth exactly what the draft asked for so far? */
  onDraft(): boolean {
    return this.cloth.every((c) => c.from >= 0);
  }

  summary(): string {
    const d = this.draft;
    return `${ends(d)} ends on ${d.shafts} shafts, ${d.liftplan ? 'liftplan' : `${d.treadles} treadles`}, ${picks(d)} picks in the treadling`;
  }

  liftedShafts(mask: number): number[] {
    return shaftsOf(mask).filter((s) => s < this.draft.shafts);
  }
}
