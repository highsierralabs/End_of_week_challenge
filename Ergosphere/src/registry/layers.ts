// Plug-in point: render layers. Every `src/render/<name>/layer.ts` exports
// `layers: RenderLayerDef[]`; the pipeline draws them stage by stage in `order`.
//
// The one thing to know before changing anything: the glob pattern must stay a literal string
// (Vite reads it at build time), and a layer file exists for everyone the moment it is saved.
import { type RenderLayerDef } from '../contracts/render';
import { collect } from './collect';

export const layers: RenderLayerDef[] = collect<RenderLayerDef>(import.meta.glob('../render/*/layer.ts', { eager: true }), 'layers');
