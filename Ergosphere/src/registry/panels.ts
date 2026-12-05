// Plug-in point: panels. Every `panel.tsx` anywhere under src/ exports `panels: PanelDef[]`;
// the app shell docks them in `order`.
//
// The one thing to know before changing anything: this list loads every panel eagerly, so the app
// shell does not use it. Since Rev 2 the shell takes its panels from lazy.ts (the manifest's tabs,
// each component loaded when first opened); this list stays for the tests. The glob pattern must
// stay a literal string, the same as in scan.ts and lazy.ts.
import { type PanelDef } from '../contracts/ui';
import { collect } from './collect';

export const panels: PanelDef[] = /* @__PURE__ */ collect<PanelDef>(import.meta.glob('../**/panel.tsx', { eager: true }), 'panels');
