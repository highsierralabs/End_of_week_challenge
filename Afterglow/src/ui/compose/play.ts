// Play or stop from inside the "Write this part" panel, the way the studio's own play button does
// (src/ui/shell/TopBar.tsx, togglePlay and ensureSound): start the sound first when it is not
// running, then toggle the transport. Kept apart from the panel so Node tests can check it.
//
// Before changing it: host.start() must run inside the visitor's key press, synchronously, before
// anything awaits; browsers refuse to start audio outside a gesture. After an engine fault the host
// is 'failed' or 'idle', and only start() builds it again: toggling the store alone would queue a
// play that nothing hears.

import { type AppLike } from './types';

/** The parts of the app this needs, so a test can pass small fakes. */
export interface PlayApp {
  store: Pick<AppLike['store'], 'togglePlay'>;
  host: Pick<AppLike['host'], 'state' | 'start'> & { readonly error?: string };
}

/**
 * Start the sound when it is neither running nor starting, then play or stop. `onFail` hears the
 * host's error when the start ends in 'failed'.
 */
export function playFromPanel(app: PlayApp, onFail?: (message: string) => void): void {
  const { host } = app;
  if (host.state !== 'running' && host.state !== 'starting') {
    void host.start().then(() => {
      if (host.state === 'failed') onFail?.(host.error || 'Sound could not start.');
    }, () => onFail?.(host.error || 'Sound could not start.'));
  }
  app.store.togglePlay();
}
