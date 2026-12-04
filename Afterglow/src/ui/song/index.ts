// The song view in one import: `import { SongView } from '../ui/song'`.
//
// Before changing it: the shell (src/ui/shell) imports SongView from here; the pure helpers are
// exported for tests and for any view that wants the same chord names or previews.

export { SongView, type SongViewProps } from './SongView';
export { ClipChooser, TrackDialog } from './dialogs';
export { ClipPreview, clipPath } from './preview';
export { KIND_LABELS, KIND_SHORT, chordLine, chordName, moveCell, newClipBars, previewPath, previewRects, suggestedKind } from './grid';
export { duplicateTrack, addedId } from './edits';
