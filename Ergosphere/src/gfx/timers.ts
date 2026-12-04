// GPU time per named pass through EXT_disjoint_timer_query_webgl2 where it exists, and the wall
// time between frames always. The adaptive-resolution controller (T06) reads these.
//
// The one thing to know before changing anything: a timer query's result arrives some frames
// after the pass was drawn, only one query can be open at a time, and a "disjoint" event (the
// GPU was throttled or interrupted) makes every result still waiting meaningless, so those are
// thrown away. Queries are reused from a pool: nothing here allocates once a frame is running.
import { type Kit } from './kit';
import { type Timers } from './types';

interface Pass {
  /** Queries issued and not yet read, oldest first. */
  readonly waiting: WebGLQuery[];
  last: number | null;
  mean: number | null;
}

/** Queries of one pass that may be waiting at once; a GPU that falls further behind is not asked again until it catches up. */
const MAX_WAITING = 6;
/** Weight of a new sample in the running means. */
const BLEND = 0.1;

export class TimersImpl implements Timers {
  frameMs = 0;
  frameMeanMs = 0;
  private previous: number | null = null;
  private readonly passes = new Map<string, Pass>();
  private readonly pool: WebGLQuery[] = [];
  /** The pass whose query is open, if one is. */
  private open: Pass | null = null;
  /** `begin` calls since the outermost one, so that an ignored `begin` swallows its own `end`. */
  private depth = 0;

  constructor(private readonly kit: Kit) {}

  get gpu(): boolean {
    return this.kit.ext.timer !== null;
  }

  frame(nowMs: number): void {
    if (this.previous !== null) {
      const delta = Math.max(0, nowMs - this.previous);
      this.frameMs = delta;
      this.frameMeanMs = this.frameMeanMs === 0 ? delta : this.frameMeanMs + BLEND * (delta - this.frameMeanMs);
    }
    this.previous = nowMs;
    this.collect();
  }

  private collect(): void {
    const ext = this.kit.ext.timer;
    if (!ext || this.kit.lost) return;
    const gl = this.kit.gl;
    // Asked at most once per frame, and only when a result has arrived to be judged by it.
    let disjoint: boolean | null = null;
    for (const pass of this.passes.values()) {
      while (pass.waiting.length > 0) {
        const query = pass.waiting[0]!;
        if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
        pass.waiting.shift();
        this.pool.push(query);
        disjoint ??= gl.getParameter(ext.GPU_DISJOINT_EXT) === true;
        if (disjoint) continue;
        const ms = (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6;
        pass.last = ms;
        pass.mean = pass.mean === null ? ms : pass.mean + BLEND * (ms - pass.mean);
      }
    }
  }

  begin(name: string): void {
    this.depth++;
    if (this.depth > 1) return;
    const ext = this.kit.ext.timer;
    if (!ext || this.kit.lost) return;
    let pass = this.passes.get(name);
    if (!pass) {
      pass = { waiting: [], last: null, mean: null };
      this.passes.set(name, pass);
    }
    if (pass.waiting.length >= MAX_WAITING) return;
    const gl = this.kit.gl;
    const query = this.pool.pop() ?? gl.createQuery();
    if (!query) return;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    pass.waiting.push(query);
    this.open = pass;
  }

  end(): void {
    if (this.depth === 0) return;
    this.depth--;
    if (this.depth > 0 || !this.open) return;
    this.open = null;
    const ext = this.kit.ext.timer;
    if (ext && !this.kit.lost) this.kit.gl.endQuery(ext.TIME_ELAPSED_EXT);
  }

  last(name: string): number | null {
    return this.passes.get(name)?.last ?? null;
  }

  mean(name: string): number | null {
    return this.passes.get(name)?.mean ?? null;
  }

  /** After a lost context every query object is dead: forget them and keep the numbers. */
  reset(): void {
    for (const pass of this.passes.values()) pass.waiting.length = 0;
    this.pool.length = 0;
    this.open = null;
    this.depth = 0;
  }
}
