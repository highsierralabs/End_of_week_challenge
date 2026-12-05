// Warming a program (plan T01 Rev 3, backlog D4): its first draw, made on purpose into a target of
// one texel at a moment the caller picks, so that the real first draw does not stall the page.
//
// The one thing to know before changing anything: on ANGLE's Direct3D 11 back end (Chrome and
// Edge on Windows) a link builds the pixel shader for one colour attachment only. A program that
// writes two or more attachments is built again, synchronously, at its first draw into a
// framebuffer with that many attachments, and that build blocks the browser's GPU process: no
// frame of any page is drawn until it is done (observed 2026-12-05: 4.4 s for the one-hole lens
// shader, 4.5 to 6.3 s for the several-hole one on a busy development GPU; about 0.4 s for a 15 kB
// two-output shader). What decides the rebuild is which attachments are bound, not their formats:
// a probe of 1 x 1 `rgba8` attachments, as many as the real draw binds, builds the same shader.
// KHR_parallel_shader_compile moves the link off the page's path, never this second build.
// So warm one program per frame, after `ready()`, and only programs the scene is about to use.

/**
 * The value of a preprocessor condition built from `defined`: `X` after #ifdef or #ifndef, or
 * `defined(X)`, `defined X`, `!defined(X)` after #if and #elif. Null for anything else: the caller
 * then counts every branch (Rev 4).
 */
function conditionOf(word: string, rest: string, defined: ReadonlySet<string>): boolean | null {
  const text = rest.replace(/\/\/.*$/, '').trim();
  if (word === 'ifdef' || word === 'ifndef') {
    const m = /^(\w+)$/.exec(text);
    if (!m) return null;
    return defined.has(m[1]!) === (word === 'ifdef');
  }
  const m = /^(!?)\s*defined\s*(?:\(\s*(\w+)\s*\)|\s(\w+))$/.exec(text);
  if (!m) return null;
  return defined.has((m[2] ?? m[3])!) !== (m[1] === '!');
}

/**
 * How many colour attachments a fragment shader writes: one past the highest
 * `layout(location = n) out`, or 1 for a shader with outputs but no locations (or none at all).
 * Rev 4: outputs in a branch the preprocessor leaves out do not count (`#ifdef`, `#ifndef`, and
 * `#if` / `#elif` of `defined(X)`, from the `#define` lines above them); a branch whose condition
 * it cannot read counts, as every line did before. One shader text with variants chosen by
 * defines (the lens's) would otherwise be warmed with attachments its variant never writes.
 */
export function countOutputs(fragmentText: string): number {
  const defined = new Set<string>();
  // Per open #if: whether the lines round it are kept, and whether a branch has been taken
  // ('taken'), none yet ('open'), or a condition could not be read ('unknown': all kept).
  const stack: { parent: boolean; state: 'taken' | 'open' | 'unknown' }[] = [];
  let active = true;
  let highest = -1;
  for (const raw of fragmentText.split('\n')) {
    const directive = /^\s*#\s*(\w+)(.*)$/.exec(raw);
    if (directive) {
      const word = directive[1]!;
      const rest = directive[2] ?? '';
      const top = stack[stack.length - 1];
      if (word === 'define' || word === 'undef') {
        const name = /^\s+(\w+)/.exec(rest)?.[1];
        if (active && name) {
          if (word === 'define') defined.add(name);
          else defined.delete(name);
        }
      } else if (word === 'if' || word === 'ifdef' || word === 'ifndef') {
        const c = conditionOf(word, rest, defined);
        stack.push({ parent: active, state: c === null ? 'unknown' : c ? 'taken' : 'open' });
        active = active && c !== false;
      } else if (word === 'elif' && top) {
        if (top.state === 'unknown') active = top.parent;
        else if (top.state === 'taken') active = false;
        else {
          const c = conditionOf('if', rest, defined);
          if (c !== false) top.state = c === null ? 'unknown' : 'taken';
          active = top.parent && c !== false;
        }
      } else if (word === 'else' && top) {
        active = top.parent && top.state !== 'taken';
        if (top.state === 'open') top.state = 'taken';
      } else if (word === 'endif' && top) {
        stack.pop();
        active = top.parent;
      }
      continue;
    }
    if (!active) continue;
    for (const m of raw.matchAll(/layout\s*\(\s*location\s*=\s*(\d+)\s*\)\s*out\b/g)) {
      highest = Math.max(highest, Number(m[1]));
    }
  }
  return highest >= 0 ? highest + 1 : 1;
}

/** The attachments a warm-up binds: what was asked (default: what the shader writes), within what the GPU allows. */
export function warmAttachments(outputs: number, maxDrawBuffers: number, asked?: number): number {
  const want = asked !== undefined && Number.isFinite(asked) ? Math.round(asked) : outputs;
  return Math.max(1, Math.min(want, Math.max(1, maxDrawBuffers)));
}

/**
 * Resolves on the next animation frame, after that frame's callbacks (or in about 16 ms where
 * there are no animation frames). In a hidden page it waits until the page is shown: a warm-up
 * stalls the whole GPU process, which would freeze the tab the visitor went to instead.
 */
export function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(resolve, 0));
    else setTimeout(resolve, 16);
  });
}
