// Plug-in point of the catalog (plan T18): the registry (src/registry/panels.ts) finds this
// file by its name and the app shell docks the panel it lists.
//
// The one thing to know before changing anything: the component is the panel's content only.
// The shell wraps it in the kit's `Panel` with this definition's title, icon and dock side. The
// catalog is where a visit starts, so the shell should show it open on a first visit; the
// panel contract has no field for that, and its id, 'catalog', is what the shell goes by.
import { type AppServices, type PanelDef } from '../../contracts/ui';
import { KNOWN_HOLES } from '../../data/blackholes';
import { notes } from '../../registry/notes';
import { scenarios } from '../../registry/scenarios';
import { CatalogView } from './CatalogView';

const NOTE_IDS: ReadonlySet<string> = new Set(notes.map((n) => n.id));

function CatalogPanel({ app }: { readonly app: AppServices }) {
  return <CatalogView app={app} holes={KNOWN_HOLES} scenarios={scenarios} noteIds={NOTE_IDS} />;
}

export const panels: PanelDef[] = [
  { id: 'catalog', title: 'Catalog', order: 10, dock: 'left', icon: 'catalog', component: CatalogPanel },
];
