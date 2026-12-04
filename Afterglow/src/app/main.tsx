// The page's entry point: the theme, the test hook, the app (store, audio host, song), and the
// shell with the views from wiring.ts. A boot failure is shown in plain words, not a blank page.
//
// Before changing it: the test hook is installed before anything can fail, so a script can read
// `window.afterglow.error` whatever happens; `ready` turns true only once the shell has rendered.

import { render } from 'preact';
import '../ui/kit/theme.css';
import { Shell } from '../ui/shell';
import { createApp } from './app';
import { attachHook, installHook } from './hook';
import { VIEWS } from './wiring';

const hook = installHook();
const mount = document.getElementById('app')!;

function showBootError(message: string): void {
  hook.error = message;
  const box = document.createElement('div');
  box.className = 'boot-error';
  box.setAttribute('role', 'alert');
  const h = document.createElement('h1');
  h.textContent = 'The studio could not start';
  const p = document.createElement('p');
  p.textContent = message;
  box.append(h, p);
  mount.replaceChildren(box);
}

createApp()
  .then((app) => {
    attachHook(hook, app);
    render(
      <Shell
        app={app}
        views={VIEWS}
        onReady={() => {
          hook.ready = true;
          document.documentElement.dataset.ready = '';
        }}
      />,
      mount,
    );
  })
  .catch((err: unknown) => {
    console.error(err);
    showBootError(err instanceof Error ? err.message : String(err));
  });
