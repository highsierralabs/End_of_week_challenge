// Plug-in point of the missions panel (plan T30): the registry (src/registry/panels.ts) finds
// this file by its name and the app shell docks the panel it lists.
//
// The one thing to know before changing anything: the component is the panel's content only;
// the shell wraps it in the kit's `Panel`. The missions themselves keep playing while the panel
// is closed: their controller is made once per app (controller.ts), not per panel.
import { type AppServices, type PanelDef } from '../contracts/ui';
import { MissionsView } from './MissionsView';

function MissionsPanel({ app }: { readonly app: AppServices }) {
  return <MissionsView app={app} />;
}

export const panels: PanelDef[] = [
  { id: 'missions', title: 'Missions', order: 20, dock: 'left', icon: 'target', component: MissionsPanel },
];
