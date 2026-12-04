// The free camera's two rigs, as the registry finds them (`src/**/rig.ts` exports `rigs`).
//
// The one thing to know before changing anything: the ids are written into saved scenes and
// share links as `CameraPose.rig`. Renaming one sends every pose that names it to whichever rig
// happens to be current when the scene is opened.
import { type CameraRigDef } from '../contracts/camera';
import { FLY_ID, createFlyRig } from './fly';
import { ORBIT_ID, createOrbitRig } from './orbit';

export const rigs: CameraRigDef[] = [
  { id: ORBIT_ID, title: 'Orbit', order: 10, create: createOrbitRig },
  { id: FLY_ID, title: 'Fly', order: 20, create: createFlyRig },
];
