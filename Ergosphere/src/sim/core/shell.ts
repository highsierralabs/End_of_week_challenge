// The thin layer between a message port and the simulation core: commands in, answers out
// (plan T08). The worker runs it against `postMessage`; the main-thread fallback and the tests
// run the very same function against a plain callback.
//
// The one thing to know before changing anything: the body list (`meta`) is sent only with the
// first snapshot of each revision, because it is the one part of a snapshot that is not a flat
// array and would be copied object by object every frame. The client keeps the last list and
// puts it back, so nobody downstream sees a snapshot without one.
import { type Scene } from '../../contracts/scene';
import { type BodyMeta, type SimCommand, type SimSnapshot } from '../../contracts/sim';
// `import type`, not `import { type ... }`: with this build's settings the second form leaves an
// empty import of core.ts behind, and that was enough to pull the whole core into the page's
// main bundle (plan T08 Rev 3). The client reaches this file statically; the core it must not.
import type { SimCore } from './core';
import { EXTRA_TRAILS, type TrailsExtra } from './trails';

/** A snapshot as it crosses the port: `meta` is null when the revision is one already sent. */
export type WireSnapshot = Omit<SimSnapshot, 'meta'> & { readonly meta: readonly BodyMeta[] | null };

/** What the core's side of the port says. */
export type FromCore =
  /** The core exists and will answer. Sent once, first. */
  | { readonly type: 'ready'; readonly systems: readonly string[] }
  | { readonly type: 'snapshot'; readonly reply: 'advance' | 'load'; readonly snapshot: WireSnapshot }
  | { readonly type: 'scene'; readonly scene: Scene }
  /** A command could not be carried out because of a defect, not because of its content. */
  | { readonly type: 'fault'; readonly reply: SimCommand['type']; readonly message: string };

export type Post = (message: FromCore, transfer: Transferable[]) => void;

const describe = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * The function that takes each command in turn. Every `advance` and `load` is answered by
 * exactly one `snapshot` or `fault`, every `exportScene` by one `scene` or `fault`, in order.
 */
export function createShell(core: SimCore, post: Post): (command: SimCommand) => void {
  let sentRev = -1;
  return (command) => {
    try {
      const answer = core.handle(command);
      if (command.type === 'exportScene') {
        post({ type: 'scene', scene: answer as Scene }, []);
      } else if (command.type === 'advance' || command.type === 'load') {
        const snapshot = answer as SimSnapshot;
        const wire: WireSnapshot = snapshot.rev === sentRev ? { ...snapshot, meta: null } : snapshot;
        const message: FromCore = { type: 'snapshot', reply: command.type, snapshot: wire };
        const transfer: Transferable[] = [snapshot.state.buffer as ArrayBuffer];
        const trails = snapshot.extras[EXTRA_TRAILS] as TrailsExtra | undefined;
        if (trails) transfer.push(trails.points.buffer as ArrayBuffer);
        try {
          post(message, transfer);
        } catch (e) {
          // Something a system put in `extras` cannot cross the port. The world itself can.
          post({ type: 'snapshot', reply: command.type, snapshot: { ...wire, extras: {}, events: [...wire.events, { type: 'notice', t: wire.t, reason: `A system's data could not be sent: ${describe(e)}` }] } }, [snapshot.state.buffer as ArrayBuffer]);
        }
        sentRev = snapshot.rev;
      }
    } catch (e) {
      post({ type: 'fault', reply: command.type, message: describe(e) }, []);
    }
  };
}
