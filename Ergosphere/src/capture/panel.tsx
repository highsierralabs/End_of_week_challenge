// Plug-in point of photos, clips and the embed code (plan T32, backlog E6 to E8): the registry
// finds this file by its name, and the shell docks the panel and loads its code on first use.
//
// The one thing to know before changing anything: the build's manifest reads this file's id,
// title, order, dock and icon in Node at build time, so they stay plain literals, and this module
// (and what it imports) may not touch the page when it loads.
import { type AppServices, type PanelDef } from '../contracts/ui';
import { CaptureView } from './CaptureView';

function CapturePanel({ app }: { readonly app: AppServices }) {
  return <CaptureView app={app} />;
}

export const panels: PanelDef[] = [
  { id: 'capture', title: 'Photo and clip', order: 75, dock: 'right', icon: 'target', component: CapturePanel },
];
