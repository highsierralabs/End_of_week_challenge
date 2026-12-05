// Whether the lens is preparing its program for several holes (plan T04 Rev 8, backlog D4), for
// the app shell to tell the visitor. Kept apart from layer.ts so the shell can listen without
// importing the layer.
//
// The one thing to know before changing anything: "preparing" covers two waits. The program is
// still compiling (the picture meanwhile shows the heaviest hole alone), and then its first draw,
// which on ANGLE's Direct3D 11 back end stalls the browser for a few seconds (src/gfx/warm.ts). The
// layer holds the flag for a moment before that draw so that the caption is on screen when the
// picture stops.

type Listener = (preparing: boolean) => void;

let preparing = false;
const listeners = new Set<Listener>();

/** True while the lens is preparing its program for several holes. */
export function lensPreparing(): boolean {
  return preparing;
}

/** Be told when the lens starts or stops preparing. Returns a function that removes the listener. */
export function onLensPreparing(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The lens layer's side. */
export function setLensPreparing(on: boolean): void {
  if (on === preparing) return;
  preparing = on;
  for (const listener of [...listeners]) listener(on);
}
