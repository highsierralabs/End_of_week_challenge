// The URL of the bundled worklet (plan T28). Vite's `?worker&url` emits worklet.ts as one
// self-contained script and gives its URL relative to the page, as ../Afterglow/src/audio does.
//
// The one thing to know before changing anything: only env.ts imports this file, and only with a
// dynamic `import()` after the visitor's gesture, so the worklet's code is not in the first load
// and Node tests, which load the panel through the registry, never resolve the `?worker&url`.
import workletUrl from './worklet.ts?worker&url';

export { workletUrl };
