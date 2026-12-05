// Plug-in point of the disruption panel (plan T23): the registry (src/registry/panels.ts) finds
// this file by its name and the app shell docks the panel it lists.
//
// The one thing to know before changing anything: the id is 'disruption' (the tour and the
// missions ask `has('disruption')`); the worker system it reads is 'tde'.
import { type AppServices, type PanelDef } from '../../contracts/ui';
import { DisruptionView } from './DisruptionView';

function DisruptionPanel({ app }: { readonly app: AppServices }) {
  return <DisruptionView app={app} />;
}

export const panels: PanelDef[] = [
  { id: 'disruption', title: 'Disruption', order: 40, dock: 'right', icon: 'star', component: DisruptionPanel },
];
