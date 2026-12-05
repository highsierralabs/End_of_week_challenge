// Plug-in point of the ship's panel (plan T19): the registry (src/registry/panels.ts) finds
// this file by its name and the app shell docks the panel it lists.
//
// The one thing to know before changing anything: the component is the panel's content only;
// the shell wraps it in the kit's `Panel` with this definition's title, icon and dock side. Its
// id is 'ship'; the worker system it talks to has the id 'probe', and a scenario names that
// one in `needs`.
import { type AppServices, type PanelDef } from '../../contracts/ui';
import { ShipView } from './ShipView';

function ShipPanel({ app }: { readonly app: AppServices }) {
  return <ShipView app={app} />;
}

export const panels: PanelDef[] = [
  { id: 'ship', title: 'Ship', order: 30, dock: 'right', icon: 'ship', component: ShipPanel },
];
