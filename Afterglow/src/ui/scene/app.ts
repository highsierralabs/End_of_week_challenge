// What the scene and export views need from the studio: the store and the audio host. The app
// shell's own App type (src/app) has at least these two fields, so it can be passed as it is.
//
// Before changing: keep this a structural subset of the shell's App; the views must not import
// src/app, which is wired after them.

import { type AudioHost } from '../../audio';
import { type Store } from '../../state';

export interface AppLike {
  store: Store;
  host: AudioHost;
}
