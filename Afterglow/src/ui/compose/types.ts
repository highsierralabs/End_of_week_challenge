// The part of the app the composer's buttons need: the store and the audio host. The app's own
// App type satisfies it, as it does the other views' copies of this shape.
//
// Before changing it: AudioHost is imported as a type only, so the Node tests and the dev page do
// not pull in the host's worklet and worker bundles through this file.

import type { AudioHost } from '../../audio';
import { type Store } from '../../state';

export interface AppLike {
  store: Store;
  host: AudioHost;
}
