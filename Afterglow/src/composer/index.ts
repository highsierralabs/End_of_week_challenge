/**
 * Public composition API for demos and editors. Part times are straight ticks
 * local to the section. The engine applies swing and expands held arp chords.
 */
export { STYLES, type StyleId, type StyleInfo } from './styles';
export { composeProgression, type PartContext } from './harmony';
export { composeDrums, composeBass } from './rhythm';
export { composeChords, composePad, composeArp } from './voicing';
export { composeLead } from './lead';
export { composePart, varyPart } from './parts';
export { composeSong, suggestTitle, type SketchSection, type SongSketch } from './song';
