// Plug-in points: pointer tools and camera rigs. Every `src/interact/<name>/tool.ts` exports
// `tools: ToolDef[]`; every `rig.ts` anywhere under src/ exports `rigs: CameraRigDef[]`.
//
// The one thing to know before changing anything: both lists load eagerly. The glob patterns
// must stay literal strings.
import { type CameraRigDef } from '../contracts/camera';
import { type ToolDef } from '../contracts/ui';
import { collect } from './collect';

export const tools: ToolDef[] = collect<ToolDef>(import.meta.glob('../interact/*/tool.ts', { eager: true }), 'tools');

export const rigs: CameraRigDef[] = collect<CameraRigDef>(import.meta.glob('../**/rig.ts', { eager: true }), 'rigs');
