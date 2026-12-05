// The swarm engines share their programs (plan T33 Rev 4, the freeze investigation of 2026-12-05):
// the debris layer made an engine per torn planet and each linked the same programs again, and the
// two-attachment step program was built a second time at its first draw. Now the programs are made
// once per kit and handed to `gfx.prepare` once, and no engine steps before that has settled.
import { describe, expect, it } from 'vitest';
import { type Gfx } from '../../../src/gfx/index';
import { createSwarmEngine, swarmPreparing } from '../../../src/render/swarm/engine';
import { fakeGfx } from '../pipeline/helpers';

function counting(): { gfx: Gfx; made: string[]; prepared: string[][]; settle: () => void } {
  const base = fakeGfx(800, 600).gfx as unknown as Record<string, unknown>;
  const made: string[] = [];
  const prepared: string[][] = [];
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const gfx = {
    ...base,
    caps: { ...(base.caps as object), colorFloat32: true },
    program: (v: string, f: string, o?: { name?: string }) => {
      made.push(o?.name ?? '?');
      return (base.program as (v: string, f: string, o?: { name?: string }) => unknown)(v, f, o);
    },
    prepare: (list: { name: string }[]) => {
      prepared.push(list.map((p) => p.name));
      return gate;
    },
    doubleTarget: () => ({ read: {}, write: {}, swap: () => undefined, dispose: () => undefined }),
    points: () => ({ draw: () => undefined, dispose: () => undefined }),
  } as unknown as Gfx;
  return { gfx, made, prepared, settle: release };
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('swarm engines of one kit (Rev 4)', () => {
  it('link the three programs once and prepare them once, however many engines there are', async () => {
    const k = counting();
    const a = createSwarmEngine(k.gfx, 4096)!;
    const b = createSwarmEngine(k.gfx, 8192)!;
    const c = createSwarmEngine(k.gfx, 2048)!;
    expect(k.made).toEqual(['swarm step', 'swarm points', 'swarm pin']);
    expect(k.prepared).toEqual([['swarm step', 'swarm points', 'swarm pin']]);
    // Not ready, so no step is drawn, until the kit has linked and warmed them.
    expect([a.ready, b.ready, c.ready]).toEqual([false, false, false]);
    expect(swarmPreparing(k.gfx)).toBe(true);
    k.settle();
    await flush();
    expect([a.ready, b.ready, c.ready]).toEqual([true, true, true]);
    expect(swarmPreparing(k.gfx)).toBe(false);
    // An engine disposed leaves the shared programs to the others.
    a.dispose();
    expect(createSwarmEngine(k.gfx, 1024)!.ready).toBe(true);
    expect(k.made.length).toBe(3);
  });
});
