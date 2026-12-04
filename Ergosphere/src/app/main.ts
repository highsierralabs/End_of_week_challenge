// PLACEHOLDER entry point, written with the scaffold so that the build, the dev server and the
// smoke test have something real to load. Plan T14 (app shell) replaces this file.
//
// The one thing to keep when replacing it: the page must set `window.ergosphere` with `ready`
// or `error` once it has booted, because the smoke test waits for exactly that
// (architecture.md section 10).
import { SIM_LENGTH_M } from '../contracts/units';

interface Hook {
  ready: boolean;
  error: string | null;
  state: () => { stage: string; webgl2: boolean; simLengthMetres: number };
}

declare global {
  interface Window {
    ergosphere?: Hook;
  }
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

  window.ergosphere = {
    ready: true,
    error: null,
    state: () => ({ stage: 'scaffold', webgl2: gl !== null, simLengthMetres: SIM_LENGTH_M }),
  };
}

try {
  boot();
} catch (e) {
  window.ergosphere = { ready: false, error: e instanceof Error ? e.message : String(e), state: () => ({ stage: 'failed', webgl2: false, simLengthMetres: SIM_LENGTH_M }) };
}
