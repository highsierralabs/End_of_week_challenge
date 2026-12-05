// Plug-in point of the orbit explorer (plan T35): the registry (src/registry/panels.ts) finds this
// file by its name and the app shell docks the panel it lists, loading its code on first use.
//
// The one thing to know before changing anything: the definition's id, title, order and dock
// stay plain literals, because the build-time scan reads them for the panel's tab (AGENTS.md,
// "Lazy loading"). The component is the panel's content only; the shell wraps it.
import { type AppServices, type PanelDef } from '../../contracts/ui';
import { OrbitView } from './OrbitView';

function OrbitPanel({ app }: { readonly app: AppServices }) {
  return <OrbitView app={app} />;
}

export const panels: PanelDef[] = [
  { id: 'orbit', title: 'Orbit explorer', order: 35, dock: 'right', icon: 'orbit', component: OrbitPanel },
];
