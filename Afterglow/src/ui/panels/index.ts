// The instrument, mixer and effects panels (plan T16) in one import. Each takes `{ app }`, an
// object with the studio's store and audio host (AppLike).
//
// Before changing it: the app shell (T14) mounts these three by name; add, do not rename.

export { InstrumentPanel } from './InstrumentPanel';
export { MixerPanel } from './MixerPanel';
export { FxPanel } from './FxPanel';
export { type AppLike, type PanelProps } from './types';
