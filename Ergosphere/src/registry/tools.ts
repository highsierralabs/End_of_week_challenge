// Plug-in points: pointer tools and camera rigs. Every `src/interact/<name>/tool.ts` exports
// `tools: ToolDef[]`; every `rig.ts` anywhere under src/ exports `rigs: CameraRigDef[]`.
//
// The one thing to know before changing anything: both lists load eagerly where imported; the
// app shell takes the tools from lazy.ts instead (Rev 2). The glob patterns
// must stay literal strings.
import { type CameraRigDef } from '../contracts/camera';
import { type ToolDef } from '../contracts/ui';
import { collect } from './collect';

// Marked pure (Rev 2): a module that imports only `rigs` (the camera) leaves the tools' code out of
// its bundle; the app shell loads the tools lazily (lazy.ts).
export const tools: ToolDef[] = /* @__PURE__ */ collect<ToolDef>(import.meta.glob('../interact/*/tool.ts', { eager: true }), 'tools');

export const rigs: CameraRigDef[] = collect<CameraRigDef>(import.meta.glob('../**/rig.ts', { eager: true }), 'rigs');
