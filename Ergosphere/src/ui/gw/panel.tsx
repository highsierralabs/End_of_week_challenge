// Plug-in point of the wave panel (plan T27): the registry (src/registry/panels.ts) finds this
// file by its name and the app shell docks the panel it lists, along the bottom on a wide screen
// and as a sheet on a narrow one.
//
// The one thing to know before changing anything: the id is 'waves'. The tour and the missions
// open the panel by that id (`AppServices.openPanel('waves')`, CCR-8) and check for it with
// `app.has('waves')`, so it must not change.
import { type AppServices, type PanelDef } from '../../contracts/ui';
import { WaveView } from './WavePanel';

function WavesPanel({ app }: { readonly app: AppServices }) {
  return <WaveView app={app} />;
}

export const panels: PanelDef[] = [
  { id: 'waves', title: 'Waves', order: 40, dock: 'bottom', icon: 'wave', component: WavesPanel },
];
