// The one prop every panel takes. The app (T14) builds the real thing; the dev page builds one
// from its own store and a fake host.
//
// Before changing it: it is declared here, not imported from src/app, so the panels do not
// depend on the app shell; the app's object only has to have these two fields.

// Type-only imports, so nothing of the audio host's module is loaded by importing a panel.
import type { AudioHost } from '../../audio';
import type { Store } from '../../state';

export interface AppLike {
  store: Store;
  host: AudioHost;
}

export interface PanelProps {
  app: AppLike;
}
