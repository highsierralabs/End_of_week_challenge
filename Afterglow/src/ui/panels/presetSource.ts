// Where the panels get their presets: the one seam between the panels (T16) and the preset
// library (T12, src/presets). The panels import presets from here and nowhere else.
//
// Before changing it: this file had two states. While src/presets was missing it held a few
// local sample presets built from the real parameter tables, with the shapes of
// plans/T12-presets.md "Interfaces"; now that the library exists it only re-exports it. Keep the
// exported names and shapes those of T12, so the panels never change when this file does.

export { FX_PRESETS, findPreset, presetsFor, type FxPreset, type Preset } from '../../presets';
