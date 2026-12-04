// Plug-in point of the physics notes (plan T18): the registry (src/registry/panels.ts) finds
// this file by its name and the app shell docks the panel it lists.
//
// The one thing to know before changing anything: the component is the panel's content only;
// the shell wraps it in the kit's `Panel`. The shell's `AppServices.openNote(id)` is expected
// to call `requestNote(id)` (request.ts) and then show the panel whose id is 'notes'. The
// notes themselves are everyone's: the registry collects every `notes.ts` of the build.
import { type AppServices, type PanelDef } from '../../contracts/ui';
import { notes } from '../../registry/notes';
import { NotesView } from './NotesView';

function NotesPanel({ app }: { readonly app: AppServices }) {
  return <NotesView app={app} notes={notes} />;
}

export const panels: PanelDef[] = [
  { id: 'notes', title: 'Physics notes', order: 90, dock: 'right', icon: 'notes', component: NotesPanel },
];
