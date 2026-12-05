// The entry point (plan T14): makes the canvas and the test hook, shows the boot line, runs the
// boot, and hands the shell's view what it needs. Everything of substance is in boot.ts.
//
// The one thing to know before changing anything: `window.ergosphere` must end up with `ready`
// or `error` set whatever happens, because the smoke test waits for exactly that
// (architecture.md section 10). So the hook is made first, every way out of the boot goes
// through `fail`, and the page says in plain words why it cannot run instead of staying black.
import { render } from 'preact';
import { signal } from '@preact/signals';
import { Root } from '../ui/shell/Shell';
import { firstPictureShown } from '../ui/shell/lazy';
import { BootError, boot } from './boot';
import { type BootState, type ShellContext } from './context';
import { createHook } from './hook';

const control = createHook();
window.ergosphere = control.hook;

const status = signal<BootState>({ stage: 'starting', progress: null, message: 'Starting' });
const shell = signal<ShellContext | null>(null);

function fail(error: unknown): void {
  const message = error instanceof BootError
    ? error.message
    : `Ergosphere could not start: ${error instanceof Error ? error.message : String(error)}`;
  if (!(error instanceof BootError)) console.error(error);
  status.value = { stage: 'failed', progress: null, message };
  control.fail(message);
}

async function start(): Promise<void> {
  const host = document.getElementById('app');
  if (!host) throw new Error('The page has no #app element.');
  host.replaceChildren();

  const canvas = document.createElement('canvas');
  canvas.className = 'eg-view';
  // The picture takes keys of its own when it has the focus (plan T11), which is what "application" tells a screen reader.
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', 'The view from the camera. Drag to look around and scroll to move in and out; the arrow keys and W, A, S, D move the camera too.');
  const ui = document.createElement('div');
  host.append(canvas, ui);
  render(<Root boot={status} shell={shell} />, ui);

  const up = await boot(canvas, status, (present) => control.setWebgl2(present));
  control.attach(up.hookParts);
  shell.value = up.shell;
  await up.firstFrame;
  status.value = { stage: 'running', progress: 1, message: 'Ready' };
  control.ready();
  // Rev 5 (backlog D6): what the first picture did not need (panels, tools) may load from now on.
  firstPictureShown();
}

start().catch(fail);
