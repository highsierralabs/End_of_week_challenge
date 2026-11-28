// Weave structures from their definitions: threading orders, twill and satin tie-ups, and the
// small arithmetic behind satins.

/** Straight draw: 1, 2, 3 ... n, 1, 2 ... over `count` ends (0-based shafts). */
export function straight(shafts: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => i % shafts);
}

/** Point draw: 1, 2 ... n, n-1 ... 2, 1, 2 ... (period 2n - 2). */
export function point(shafts: number, count: number): number[] {
  const per = Math.max(1, 2 * shafts - 2);
  return Array.from({ length: count }, (_, i) => {
    const k = i % per;
    return k < shafts ? k : per - k;
  });
}

/** Repeat a written sequence to `count` threads. */
export function repeat<T>(seq: readonly T[], count: number): T[] {
  return Array.from({ length: count }, (_, i) => seq[i % seq.length]!);
}

/** Reverse a sequence and drop the turning thread, so a run can be mirrored without doubling it. */
export function mirror<T>(seq: readonly T[]): T[] {
  return [...seq, ...seq.slice(1, -1).reverse()];
}

/**
 * Twill tie-up for one shaft rotation: treadle t lifts `over` consecutive shafts starting at t,
 * then leaves `under` down, so the lifts step by one shaft each treadle. Shafts = over + under.
 * Pressed in order, the interlacings move one end per pick and draw a diagonal.
 */
export function twillTieup(over: number, under: number): number[][] {
  const n = over + under;
  return Array.from({ length: n }, (_, t) => Array.from({ length: over }, (_, k) => (t + k) % n).sort((a, b) => a - b));
}

/** A general tie-up from a lift pattern, e.g. [2, 1, 1, 2] = up 2, down 1, up 1, down 2. */
export function patternTieup(pattern: readonly number[]): number[][] {
  const n = pattern.reduce((a, b) => a + b, 0);
  const base: boolean[] = [];
  pattern.forEach((len, i) => { for (let k = 0; k < len; k++) base.push(i % 2 === 0); });
  return Array.from({ length: n }, (_, t) => {
    const out: number[] = [];
    for (let s = 0; s < n; s++) if (base[(s - t + n * 4) % n]) out.push(s);
    return out;
  });
}

function gcd(a: number, b: number): number {
  a = Math.abs(a); b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

/**
 * The moves (counters) that give a regular satin on n shafts: one interlacing per end and per
 * pick, stepping `move` ends from pick to pick, where no two interlacings touch, even at a corner.
 * That needs 1 < move < n - 1 and gcd(move, n) = 1. There are none for n = 4 and n = 6.
 */
export function satinMoves(n: number): number[] {
  const out: number[] = [];
  for (let m = 2; m <= n - 2; m++) if (gcd(m, n) === 1) out.push(m);
  return out;
}

/**
 * Satin tie-up: treadle t lifts every shaft except one (a warp-faced satin), the one stepping by
 * `move`; or only that one (`weftFaced`, the sateen on the other face).
 */
export function satinTieup(n: number, move: number, weftFaced = false): number[][] {
  return Array.from({ length: n }, (_, t) => {
    const s = (t * move) % n;
    if (weftFaced) return [s];
    return Array.from({ length: n }, (_, k) => k).filter((k) => k !== s);
  });
}

/** Design matrix (1 = warp up) of one repeat of a regular satin: n by n, the up/down marks stepping by move. */
export function satinDesign(n: number, move: number): Uint8Array {
  const dd = new Uint8Array(n * n).fill(1);
  for (let p = 0; p < n; p++) dd[p * n + ((p * move) % n)] = 0;
  return dd;
}

/** True if no two marks of a single-mark-per-row-and-column design are neighbours, edges or corners, on the torus. */
export function marksIsolated(design: Uint8Array, n: number, mark = 0): boolean {
  for (let p = 0; p < n; p++) for (let e = 0; e < n; e++) {
    if (design[p * n + e] !== mark) continue;
    for (const [dp, de] of [[0, 1], [1, 0], [1, 1], [1, -1]] as const) {
      if (design[((p + dp + n) % n) * n + ((e + de + n) % n)] === mark) return false;
    }
  }
  return true;
}

/** Treadle in order 1..n, `times` round. */
export function inOrder(n: number, count: number): number[][] {
  return Array.from({ length: count }, (_, i) => [i % n]);
}

/** Treadle a written order (0-based treadles), repeated to `count` picks. */
export function treadleOrder(order: readonly number[], count: number): number[][] {
  return Array.from({ length: count }, (_, i) => [order[i % order.length]!]);
}
