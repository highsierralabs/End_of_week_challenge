// Test fixture: a second well-formed plug-in file, to check ordering across files.
import { type RenderLayerDef } from '../../../../src/contracts/render';

export const layers: RenderLayerDef[] = [
  { id: 'beta', stage: 'scene', order: 1, create: () => ({ draw: () => undefined, dispose: () => undefined }) },
];
