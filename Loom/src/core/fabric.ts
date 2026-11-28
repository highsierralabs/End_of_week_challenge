// Does the cloth hang together, and if not, what comes off the loom?
//
// Draw a directed graph on the threads, with an edge at every crossing from the thread underneath
// to the thread on top. A set of threads can be lifted clean off the rest exactly when nothing
// outside the set lies on top of anything inside it, that is, when the set is closed under the
// edges. A nonempty closed set short of everything exists exactly when the graph is not strongly
// connected, so a fabric hangs together if and only if its crossing graph is strongly connected
// (the criterion of Clapham, 1980, for the doubly periodic fabrics of Grunbaum and Shephard).
//
// On a loom there is one more thing to know: the picks of one shuttle are a single thread that
// turns at the selvedges. Two layers that the cut-strand analysis separates may still be joined
// there, at one edge (cloth woven double width, which opens out flat) or at both (a tube).

import { type Draft, drawdown, ends, picks, present } from './draft';

export interface Layer {
  /** Ends and picks in this layer. */
  ends: number[];
  picks: number[];
}

export type Verdict =
  | { kind: 'one'; text: string }
  | { kind: 'loose'; text: string; looseEnds: number[]; loosePicks: number[] }
  | { kind: 'two'; text: string; layers: Layer[]; joined: 'none' | 'left' | 'right' | 'both' }
  | { kind: 'many'; text: string; layers: Layer[] };

export interface HangReport {
  /** Strongly connected pieces of the crossing graph, ordered from the top of the cloth down. */
  layers: Layer[];
  verdict: Verdict;
  /** True when the cut-strand graph is strongly connected. */
  hangs: boolean;
}

/**
 * Strongly connected components (iterative Tarjan). Returns the component id of every vertex,
 * numbered in reverse topological order: component 0 has no edges leaving it.
 */
export function scc(n: number, adj: Int32Array, start: Int32Array): { comp: Int32Array; count: number } {
  const index = new Int32Array(n).fill(-1);
  const low = new Int32Array(n);
  const onStack = new Uint8Array(n);
  const comp = new Int32Array(n).fill(-1);
  const stack: number[] = [];
  const call: number[] = []; // vertex
  const edge: number[] = []; // next edge offset
  let counter = 0, count = 0;
  for (let root = 0; root < n; root++) {
    if (index[root] !== -1) continue;
    call.push(root); edge.push(start[root]!);
    index[root] = low[root] = counter++;
    stack.push(root); onStack[root] = 1;
    while (call.length) {
      const v = call[call.length - 1]!;
      const k = edge[edge.length - 1]!;
      if (k < start[v + 1]!) {
        edge[edge.length - 1] = k + 1;
        const w = adj[k]!;
        if (index[w] === -1) {
          index[w] = low[w] = counter++;
          stack.push(w); onStack[w] = 1;
          call.push(w); edge.push(start[w]!);
        } else if (onStack[w]) {
          if (index[w]! < low[v]!) low[v] = index[w]!;
        }
        continue;
      }
      call.pop(); edge.pop();
      if (call.length) {
        const u = call[call.length - 1]!;
        if (low[v]! < low[u]!) low[u] = low[v]!;
      }
      if (low[v] === index[v]) {
        let w: number;
        do { w = stack.pop()!; onStack[w] = 0; comp[w] = count; } while (w !== v);
        count++;
      }
    }
  }
  return { comp, count };
}

/** Build a CSR graph from an edge list. */
function csr(n: number, from: number[], to: number[]): { adj: Int32Array; start: Int32Array } {
  const start = new Int32Array(n + 1);
  for (const f of from) start[f + 1]!++;
  for (let i = 0; i < n; i++) start[i + 1]! += start[i]!;
  const fill = start.slice(0, n);
  const adj = new Int32Array(from.length);
  for (let i = 0; i < from.length; i++) adj[fill[from[i]!]!++] = to[i]!;
  return { adj, start };
}

/**
 * Analyse a design matrix directly: `dd[p * E + e]` is 1 where end e lies on pick p. `live`
 * marks the ends that exist. With `cyclic`, the design is one repeat of a doubly periodic
 * fabric: the strands are the classes of ends and picks modulo the repeat, which is the graph
 * Clapham's criterion is stated for (each strand meets every crossing of its class).
 */
export function crossingComponents(dd: Uint8Array, E: number, P: number, live?: readonly boolean[]): { comp: Int32Array; count: number } {
  const n = E + P;
  const from: number[] = [], to: number[] = [];
  for (let p = 0; p < P; p++) {
    for (let e = 0; e < E; e++) {
      if (live && !live[e]) continue;
      const up = dd[p * E + e]!;
      // Edge from the lower thread to the upper one.
      if (up) { from.push(E + p); to.push(e); } else { from.push(e); to.push(E + p); }
    }
  }
  const g = csr(n, from, to);
  return scc(n, g.adj, g.start);
}

/** True if a doubly periodic design (one repeat, E by P) hangs together. */
export function designHangs(dd: Uint8Array, E: number, P: number): boolean {
  return crossingComponents(dd, E, P).count === 1;
}

export function hangs(d: Draft, dd = drawdown(d)): HangReport {
  const E = ends(d), P = picks(d);
  const live = present(d);
  const { comp, count } = crossingComponents(dd, E, P, live);
  // Group by component; skip unthreaded ends (they are isolated vertices).
  const groups = new Map<number, Layer>();
  for (let e = 0; e < E; e++) {
    if (!live[e]) continue;
    const c = comp[e]!;
    if (!groups.has(c)) groups.set(c, { ends: [], picks: [] });
    groups.get(c)!.ends.push(e);
  }
  for (let p = 0; p < P; p++) {
    const c = comp[E + p]!;
    if (!groups.has(c)) groups.set(c, { ends: [], picks: [] });
    groups.get(c)!.picks.push(p);
  }
  // Tarjan numbers sink components first; a sink has nothing above it, so it is the top.
  const ids = [...groups.keys()].sort((a, b) => a - b);
  const layers = ids.map((c) => groups.get(c)!);
  void count;
  if (layers.length <= 1) return { layers, hangs: true, verdict: { kind: 'one', text: 'The cloth hangs together: every thread is held by the others.' } };

  // Threads that are a layer on their own: an end over or under every pick, or a pick over or under every end.
  const looseEnds: number[] = [], loosePicks: number[] = [];
  const cloths: Layer[] = [];
  for (const l of layers) {
    if (l.ends.length && l.picks.length) cloths.push(l);
    else { looseEnds.push(...l.ends); loosePicks.push(...l.picks); }
  }
  if (looseEnds.length || loosePicks.length || cloths.length === 0) {
    const bits: string[] = [];
    if (looseEnds.length) bits.push(`${looseEnds.length === 1 ? 'end' : 'ends'} ${list(looseEnds)} ${looseEnds.length === 1 ? 'is' : 'are'} not woven in`);
    if (loosePicks.length) bits.push(`${loosePicks.length === 1 ? 'pick' : 'picks'} ${list(loosePicks)} ${loosePicks.length === 1 ? 'is' : 'are'} not woven in`);
    return {
      layers, hangs: false,
      verdict: { kind: 'loose', looseEnds, loosePicks, text: `It falls apart: ${bits.join(', and ')}. A thread that stays on one side of everything it crosses can be pulled straight out.` },
    };
  }
  if (cloths.length === 2) {
    const joined = selvedgeJoins(d, cloths);
    const text = {
      none: 'Two separate cloths, one above the other: each layer is woven only with itself.',
      left: 'One cloth woven double: the two layers are joined by the weft at the left selvedge, so it opens out to twice the width.',
      right: 'One cloth woven double: the two layers are joined by the weft at the right selvedge, so it opens out to twice the width.',
      both: 'A tube: the two layers are joined by the weft at both selvedges.',
    }[joined];
    return { layers, hangs: false, verdict: { kind: 'two', layers: cloths, joined, text } };
  }
  return { layers, hangs: false, verdict: { kind: 'many', layers: cloths, text: `${cloths.length} separate layers, one above another.` } };
}

/**
 * Where the two layers are joined by a continuous weft. Each shuttle's first pick is thrown from
 * the right, so it turns at the left after its 1st, 3rd, 5th ... pick and at the right after its
 * 2nd, 4th ... When consecutive picks of one shuttle lie in different layers, the turn joins them.
 */
export function selvedgeJoins(d: Draft, cloths: Layer[]): 'none' | 'left' | 'right' | 'both' {
  const layerOf = new Map<number, number>();
  cloths.forEach((l, i) => l.picks.forEach((p) => layerOf.set(p, i)));
  const byShuttle = new Map<number, number[]>();
  for (let p = 0; p < picks(d); p++) {
    const y = d.weft[p]!;
    if (!byShuttle.has(y)) byShuttle.set(y, []);
    byShuttle.get(y)!.push(p);
  }
  let left = false, right = false;
  for (const seq of byShuttle.values()) {
    for (let k = 0; k + 1 < seq.length; k++) {
      if (layerOf.get(seq[k]!) !== layerOf.get(seq[k + 1]!)) {
        if (k % 2 === 0) left = true; else right = true;
      }
    }
  }
  return left && right ? 'both' : left ? 'left' : right ? 'right' : 'none';
}

function list(xs: number[]): string {
  const ones = xs.map((x) => x + 1);
  if (ones.length <= 4) return ones.join(', ');
  return `${ones.slice(0, 3).join(', ')} and ${ones.length - 3} more`;
}
