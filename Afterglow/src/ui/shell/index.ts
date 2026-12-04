// The app shell in one import: `import { Shell } from '../ui/shell'`.
//
// Before changing it: src/app/main.tsx renders Shell; other views may reuse NameInput for
// renaming in place and wideScreen for the layout breakpoint.

export { Shell, type ShellProps } from './Shell';
export { TopBar, ensureSound, togglePlay, type TopBarProps, type SongCommand } from './TopBar';
export { Start, type StartProps } from './Start';
export { NameInput, type NameInputProps } from './NameInput';
export { wideScreen, WIDE_QUERY } from './media';
export { NewSongDialog, DemosDialog, LibraryDialog, SettingsDialog, HelpDialog } from './dialogs';
