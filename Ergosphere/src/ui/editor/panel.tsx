// Plug-in point of the editor (plan T15): the registry (src/registry/panels.ts) finds this file
// by its name and the app shell docks the panel it lists.
//
// The one thing to know before changing anything: the component is the panel's content only;
// the shell wraps it in the kit's `Panel` with this definition's title, icon and dock side. It
// takes the contract's `AppServices` and nothing more. Where the object the shell passes also
// carries the store's extras (the scene's name and rename, file and link functions), the Scene
// view uses them (scene-io.ts); it works without them, except that the scene cannot be renamed.
import { type AppServices, type PanelDef } from '../../contracts/ui';
import { notes } from '../../registry/notes';
import { scenarios } from '../../registry/scenarios';
import { EditorView } from './Editor';

const NOTE_IDS: ReadonlySet<string> = new Set(notes.map((n) => n.id));

function EditorPanel({ app }: { readonly app: AppServices }) {
  return <EditorView app={app} noteIds={NOTE_IDS} scenarios={scenarios} />;
}

export const panels: PanelDef[] = [
  { id: 'editor', title: 'Editor', order: 20, dock: 'right', icon: 'settings', component: EditorPanel },
];
