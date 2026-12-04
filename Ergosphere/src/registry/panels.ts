// Plug-in point: panels. Every `panel.tsx` anywhere under src/ exports `panels: PanelDef[]`;
// the app shell docks them in `order`.
//
// The one thing to know before changing anything: panels load eagerly, with the first chunk. A
// heavy panel should keep its weight behind a dynamic import inside its own component, not ask
// for this list to become asynchronous. The glob pattern must stay a literal string.
import { type PanelDef } from '../contracts/ui';
import { collect } from './collect';

export const panels: PanelDef[] = collect<PanelDef>(import.meta.glob('../**/panel.tsx', { eager: true }), 'panels');
