// The weaving draft: how a loom is threaded, which shafts each treadle lifts, and the order the
// treadles are pressed. Everything else in Loom (the drawdown, the cloth, the loom's motion, the
// WIF file) is computed from this one object.
//
// Conventions, used everywhere:
// - Ends (warp threads) are numbered from 0 at the weaver's left. Picks (weft passes) are
//   numbered from 0, the first one woven.
// - Shafts are numbered from 0 at the front of the loom (nearest the weaver).
// - The shed is rising: a tie-up lists the shafts a treadle LIFTS. A warp end on a lifted shaft
//   lies on top of that pick.
// - A pick's weft yarn is also its shuttle: two picks with the same weft yarn are the same
//   continuous thread, turning at the selvedges.

export interface Yarn {
  name: string;
  color: string; // '#rrggbb'
  fibre: Fibre;
  /** Diameter of the yarn in the cloth, millimetres. */
  diameter: number;
  /** Direction of the final twist. */
  twist: 'S' | 'Z';
  /** Turns of the final twist per metre. */
  tpm: number;
  plies: number;
}

export const FIBRES = ['wool', 'cotton', 'linen', 'silk'] as const;
export type Fibre = (typeof FIBRES)[number];

export interface Draft {
  name: string;
  notes?: string;
  shafts: number;
  treadles: number;
  /** Per end: the shaft it is threaded on, or -1 for an empty place in the reed. */
  threading: number[];
  /** Per treadle: the shafts it lifts. */
  tieup: number[][];
  /** Per pick: the treadles pressed together (usually one). */
  treadling: number[][];
  /** Per pick: the shafts lifted. When present it replaces tie-up and treadling (a dobby, or a table loom). */
  liftplan?: number[][];
  yarns: Yarn[];
  /** Per end: index into yarns. */
  warp: number[];
  /** Per pick: index into yarns. */
  weft: number[];
  /** Ends per centimetre (the sett) and picks per centimetre (the beat). */
  epc: number;
  ppc: number;
}

export const MAX_SHAFTS = 24;
export const MAX_TREADLES = 24;

export function ends(d: Draft): number {
  return d.threading.length;
}
export function picks(d: Draft): number {
  return d.liftplan ? d.liftplan.length : d.treadling.length;
}

/** Bit mask of the shafts lifted at each pick. */
export function liftMasks(d: Draft): Uint32Array {
  const n = picks(d);
  const out = new Uint32Array(n);
  if (d.liftplan) {
    for (let p = 0; p < n; p++) out[p] = maskOf(d.liftplan[p]!);
    return out;
  }
  const tie = d.tieup.map(maskOf);
  for (let p = 0; p < n; p++) {
    let m = 0;
    for (const t of d.treadling[p]!) m |= tie[t] ?? 0;
    out[p] = m >>> 0;
  }
  return out;
}

export function maskOf(shafts: readonly number[]): number {
  let m = 0;
  for (const s of shafts) if (s >= 0 && s < 32) m |= 1 << s;
  return m >>> 0;
}

export function shaftsOf(mask: number): number[] {
  const out: number[] = [];
  for (let s = 0; s < 32; s++) if (mask & (1 << s)) out.push(s);
  return out;
}

/**
 * The drawdown: for every crossing, 1 if the warp end lies on top of the pick, else 0.
 * Indexed [pick * ends + end]. An unthreaded end (-1) is never lifted, but it is also not
 * there: see `present`.
 */
export function drawdown(d: Draft, masks = liftMasks(d)): Uint8Array {
  const E = ends(d), P = picks(d);
  const out = new Uint8Array(E * P);
  for (let p = 0; p < P; p++) {
    const m = masks[p]!;
    const row = p * E;
    for (let e = 0; e < E; e++) {
      const s = d.threading[e]!;
      out[row + e] = s >= 0 && m & (1 << s) ? 1 : 0;
    }
  }
  return out;
}

/** Ends that are actually threaded. */
export function present(d: Draft): boolean[] {
  return d.threading.map((s) => s >= 0);
}

export interface Float {
  /** Length in threads crossed. */
  length: number;
  /** 'warp' floats lie along an end, crossing picks; 'weft' floats lie along a pick, crossing ends. */
  kind: 'warp' | 'weft';
  face: 'front' | 'back';
  /** The end (warp float) or pick (weft float), and where the float starts along it. */
  thread: number;
  start: number;
}

export interface FloatReport {
  front: { warp: Float | null; weft: Float | null };
  back: { warp: Float | null; weft: Float | null };
  /** The longest float on either face, in threads. */
  longest: number;
  /** Its length in millimetres, from the sett or the beat. */
  longestMm: number;
}

/**
 * Longest floats on each face. A warp float on the front is a run of picks an end stays up over;
 * on the back, a run it stays down under. Weft floats likewise along a pick, over unthreaded
 * places skipped. With `cyclic` the cloth is treated as one repeat of an endless fabric.
 */
export function floats(d: Draft, dd = drawdown(d), cyclic = false): FloatReport {
  const E = ends(d), P = picks(d);
  const live = present(d);
  const best = {
    front: { warp: null as Float | null, weft: null as Float | null },
    back: { warp: null as Float | null, weft: null as Float | null },
  };
  const consider = (f: Float) => {
    const slot = best[f.face];
    const cur = slot[f.kind];
    if (!cur || f.length > cur.length) slot[f.kind] = f;
  };
  // Along each end.
  for (let e = 0; e < E; e++) {
    if (!live[e]) continue;
    const seq: number[] = [];
    for (let p = 0; p < P; p++) seq.push(dd[p * E + e]!);
    for (const run of runs(seq, cyclic)) consider({ length: run.length, kind: 'warp', face: run.value ? 'front' : 'back', thread: e, start: run.start });
  }
  // Along each pick, over threaded ends only.
  const idx: number[] = [];
  for (let e = 0; e < E; e++) if (live[e]) idx.push(e);
  for (let p = 0; p < P; p++) {
    const seq = idx.map((e) => dd[p * E + e]!);
    for (const run of runs(seq, cyclic)) consider({ length: run.length, kind: 'weft', face: run.value ? 'back' : 'front', thread: p, start: idx[run.start]! });
  }
  const all = [best.front.warp, best.front.weft, best.back.warp, best.back.weft].filter((f): f is Float => !!f);
  let longest = 0, longestMm = 0;
  for (const f of all) {
    const mm = f.kind === 'warp' ? (f.length / d.ppc) * 10 : (f.length / d.epc) * 10;
    if (f.length > longest || (f.length === longest && mm > longestMm)) { longest = f.length; longestMm = mm; }
  }
  return { ...best, longest, longestMm };
}

interface Run { value: number; start: number; length: number }

/** Maximal runs of equal values. Cyclic runs may wrap past the end; a constant sequence is one run of its full length. */
export function runs(seq: readonly number[], cyclic: boolean): Run[] {
  const n = seq.length;
  if (n === 0) return [];
  const out: Run[] = [];
  if (cyclic) {
    let k = 0;
    while (k < n && seq[k] === seq[0]) k++;
    if (k === n) return [{ value: seq[0]!, start: 0, length: n }];
    // Start at a boundary so wrapped runs are counted once.
    let i = k;
    while (i < k + n) {
      const v = seq[i % n]!;
      let j = i;
      while (j < k + n && seq[j % n] === v) j++;
      out.push({ value: v, start: i % n, length: j - i });
      i = j;
    }
    return out;
  }
  let i = 0;
  while (i < n) {
    let j = i;
    while (j < n && seq[j] === seq[i]) j++;
    out.push({ value: seq[i]!, start: i, length: j - i });
    i = j;
  }
  return out;
}

/** Smallest period of a sequence (the length of one repeat), compared by `key`. */
export function period<T>(seq: readonly T[], key: (t: T) => string | number = (t) => JSON.stringify(t)): number {
  const n = seq.length;
  const k = seq.map(key);
  for (let p = 1; p <= n; p++) {
    let ok = true;
    for (let i = p; i < n && ok; i++) if (k[i] !== k[i - p]) ok = false;
    if (ok) return p;
  }
  return n;
}

/**
 * Turn a liftplan into a tie-up and treadling for a floor loom: one treadle per distinct lift.
 * Returns null if that needs more than `maxTreadles` treadles.
 */
export function treadlesFor(liftplan: readonly number[][], maxTreadles = MAX_TREADLES): { tieup: number[][]; treadling: number[][] } | null {
  const seen = new Map<number, number>();
  const tieup: number[][] = [];
  const treadling: number[][] = [];
  for (const lift of liftplan) {
    const m = maskOf(lift);
    let t = seen.get(m);
    if (t === undefined) {
      t = tieup.length;
      if (t >= maxTreadles) return null;
      seen.set(m, t);
      tieup.push(shaftsOf(m));
    }
    treadling.push([t]);
  }
  return { tieup, treadling };
}

/** Problems that make a draft unusable, in plain words. Empty when it is sound. */
export function problems(d: Draft): string[] {
  const out: string[] = [];
  if (!(d.shafts >= 1 && d.shafts <= MAX_SHAFTS)) out.push(`The loom has ${d.shafts} shafts; it can have 1 to ${MAX_SHAFTS}.`);
  if (!d.liftplan && !(d.treadles >= 1 && d.treadles <= MAX_TREADLES)) out.push(`The loom has ${d.treadles} treadles; it can have 1 to ${MAX_TREADLES}.`);
  if (d.threading.length === 0) out.push('There are no warp ends.');
  if (picks(d) === 0) out.push('There are no picks.');
  d.threading.forEach((s, e) => { if (!(Number.isInteger(s) && s >= -1 && s < d.shafts)) out.push(`End ${e + 1} is threaded on shaft ${s + 1}, which the loom does not have.`); });
  if (!d.liftplan) {
    if (d.tieup.length !== d.treadles) out.push(`The tie-up has ${d.tieup.length} treadles but the loom has ${d.treadles}.`);
    d.tieup.forEach((sh, t) => sh.forEach((s) => { if (!(s >= 0 && s < d.shafts)) out.push(`Treadle ${t + 1} is tied to shaft ${s + 1}, which the loom does not have.`); }));
    d.treadling.forEach((ts, p) => ts.forEach((t) => { if (!(t >= 0 && t < d.treadles)) out.push(`Pick ${p + 1} presses treadle ${t + 1}, which the loom does not have.`); }));
  } else {
    d.liftplan.forEach((sh, p) => sh.forEach((s) => { if (!(s >= 0 && s < d.shafts)) out.push(`Pick ${p + 1} lifts shaft ${s + 1}, which the loom does not have.`); }));
  }
  if (d.warp.length !== d.threading.length) out.push('Every end needs a warp yarn.');
  if (d.weft.length !== picks(d)) out.push('Every pick needs a weft yarn.');
  for (const y of [...d.warp, ...d.weft]) if (!(y >= 0 && y < d.yarns.length)) { out.push('A thread names a yarn that is not in the list.'); break; }
  if (!(d.epc > 0 && d.ppc > 0)) out.push('The sett and the beat must be positive.');
  return out.slice(0, 12);
}

/** A deep copy, so edits never reach a library draft. */
export function clone(d: Draft): Draft {
  return structuredClone(d);
}

/** A draft's picks taken `count` times round its treadling (or liftplan), with weft yarns repeating too. */
export function extendPicks(d: Draft, count: number): Draft {
  const out = clone(d);
  const P = picks(d);
  if (P === 0) return out;
  const idx = Array.from({ length: count }, (_, i) => i % P);
  if (out.liftplan) out.liftplan = idx.map((i) => [...d.liftplan![i]!]);
  else out.treadling = idx.map((i) => [...d.treadling[i]!]);
  out.weft = idx.map((i) => d.weft[i]!);
  return out;
}

/** The same draft with its threading (and warp yarns) repeated to `count` ends. */
export function extendEnds(d: Draft, count: number): Draft {
  const out = clone(d);
  const E = ends(d);
  out.threading = Array.from({ length: count }, (_, i) => d.threading[i % E]!);
  out.warp = Array.from({ length: count }, (_, i) => d.warp[i % E]!);
  return out;
}
