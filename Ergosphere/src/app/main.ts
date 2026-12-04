// PLACEHOLDER entry point, written with the scaffold so that the build, the dev server and the
// smoke test have something real to load. Plan T14 (app shell) replaces this file.
//
// The one thing to keep when replacing it: the page must set `window.ergosphere` (the
// `ErgosphereHook` of src/contracts/hook.ts) with `ready` or `error` once it has booted,
// because the smoke test waits for exactly that (architecture.md section 10).
import { type HookState } from '../contracts/hook';

function hookState(stage: string, webgl2: boolean): HookState {
  return { stage, webgl2, tier: null, t: 0, bodies: 0, scenario: null, disabled: [] };
}

function boot(): void {
  const app = document.getElementById('app');
  if (!app) throw new Error('no #app element');

  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const gl = canvas.getContext('webgl2');

  const note = document.createElement('div');
  note.className = 'boot-note';
  const title = document.createElement('h1');
  title.textContent = 'Ergosphere';
  const text = document.createElement('p');
  text.textContent = gl
    ? 'A black-hole sandbox is being built here. This page is the scaffold it will grow from.'
    : 'This browser has no WebGL2, which the sandbox will need to draw a black hole.';
  note.append(title, text);
  app.append(note);

  window.ergosphere = { ready: true, error: null, state: () => hookState('scaffold', gl !== null) };
}

try {
  boot();
} catch (e) {
  window.ergosphere = { ready: false, error: e instanceof Error ? e.message : String(e), state: () => hookState('failed', false) };
}
