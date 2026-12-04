// Test fixture: a well-formed plug-in file, found by a glob in registry.test.ts.
import { type RenderLayerDef } from '../../../../src/contracts/render';

export const layers: RenderLayerDef[] = [
  { id: 'alpha', stage: 'scene', order: 2, create: () => ({ draw: () => undefined, dispose: () => undefined }) },
  { id: 'alpha-early', stage: 'lens', order: 0, create: () => ({ draw: () => undefined, dispose: () => undefined }) },
];
