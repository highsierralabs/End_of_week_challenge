// The ship's camera rig, as the registry finds it (`src/**/rig.ts` exports `rigs`): plan T19.
//
// The one thing to know before changing anything: the id is written into saved scenes and share
// links as `CameraPose.rig`, and the ship scenarios open with it. Renaming it sends those poses
// to whichever rig happens to be current.
import { type CameraRigDef } from '../contracts/camera';
import { SHIP_RIG_ID } from './pilot';
import { createShipRig } from './shiprig';

export const rigs: CameraRigDef[] = [{ id: SHIP_RIG_ID, title: 'Ship', order: 30, create: () => createShipRig() }];
