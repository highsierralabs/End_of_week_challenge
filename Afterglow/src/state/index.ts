/** Public state API for the studio. Field-level repair helpers stay internal. */
export { newId } from './ids';
export { defaultArp, defaultMix, emptySong, newClip, newSection, newTrack } from './factory';
export { isSong, repairSong } from './validate';
export { MAX_CLIP_NOTES } from './normalize';
export * from './ops';
export { createHistory } from './history';
export { decodeShare, encodeShare, packSong, readShareFromHash, shareUrl, songFromFile, songToFile, unpackSong } from './codec';
export { createStorage, type SongStorage } from './storage';
export { createStore, type Selection, type Store, type View } from './store';
