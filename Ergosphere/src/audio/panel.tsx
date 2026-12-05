// Plug-in point of the sound (plan T28): the registry (src/registry/panels.ts) finds this file by
// its name and the shell docks the panel. Its id `audio` is also how the rest of the app learns
// that sound is in the build (`AppServices.has('audio')`; the notes page files the sound's notes
// under it).
//
// The one thing to know before changing anything: this module loads with the first chunk and in
// Node tests (the registry's test imports every panel), so it may import nothing that touches the
// browser at load. The worklet itself is fetched only when sound starts (env.ts).
import { type AppServices, type PanelDef } from '../contracts/ui';
import { SoundControls } from './SoundView';

function SoundPanel({ app }: { readonly app: AppServices }) {
  return <SoundControls app={app} />;
}

export const panels: PanelDef[] = [
  { id: 'audio', title: 'Sound', order: 70, dock: 'right', icon: 'sound', component: SoundPanel },
];
