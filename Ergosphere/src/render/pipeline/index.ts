// The frame pipeline's front door (plan T06). Import from this file, not from the files beside
// it.
//
// The one thing to know before changing anything: other plans build on this list. The app
// shell (T14) calls `createPipeline` and drives it; the lens layer (T04) reads `lensJitter` and
// writes `LENS_SKY_DISTANCE`; every rasterized layer of the scene stage (T16, T23, T26) writes
// `gl_FragDepth = sceneDepth(d)` from the `scenedepth` chunk. Add freely; renaming breaks them.
//
// In short, for the app shell:
//
//   import { layers } from '../registry/layers';
//   const pipeline = createPipeline(gfx, layers, { tier, onLayerError: (id) => notice(id) });
//   await pipeline.compile((done, total) => progress(done / total));
//   pipeline.setSky(sky); pipeline.setFocus(scene.focus);
//   new ResizeObserver(() => pipeline.resize(box.clientWidth, box.clientHeight, devicePixelRatio)).observe(box);
//   // each animation frame:
//   pipeline.render(snapshot, camera, view, dtSeconds);
//
// For a layer: the target of its stage is bound, with its viewport set and blending, depth and
// culling off, when `draw(ctx)` is called. Lens stage: two outputs, colour at location 0 and
// the coordinate distance of the first opaque hit at location 1 (`LENS_SKY_DISTANCE` for sky),
// already cleared to black and sky; and since rev 6 a third, location 2, cleared to 0: the sky
// direction (xyz, the sky cube's axes) and the factor on its radiance (w), with w above 0 only
// where the texel is sky alone. The pipeline then looks the sky up again at full size there. Scene stage: the HDR target with the lens picture in it and
// a depth buffer filled from the hit distance; draw with `gfx.state({ depthTest: true,
// depthWrite: true })` and write `gl_FragDepth = sceneDepth(d)`. Post and overlay stages: the
// tone-mapped 8-bit picture (the canvas, or a capture's target). A post layer that draws that
// picture calls `markPresented(ctx)` after drawing; if none does, the pipeline draws a plain
// copy. `targets.lensDistance` holds 0 for sky (every format holds 0, the 8-bit fallback too):
// read it through `lensDistanceSafe`.
export { createPipeline, lensJitter, markPresented, type CaptureOptions, type LayerStatus, type Pipeline, type PipelineOptions, type PipelineStats } from './pipeline';
export { GPU_AIM, GPU_HIGH, GPU_LOW, createAdaptive, isFixedTier, restScale, stepFloor, updateAdaptive, type AdaptiveAction, type AdaptiveState, type TimeSource } from './adaptive';
export { HDR_MAX, LENS_SKY_DISTANCE, SCENE_DEPTH_NEAR, SCENE_DEPTH_OCTAVES, distanceSkyFrom, encodeLensDistance, hdrSafe, lensDistanceSafe, sceneDepth, type DistanceFormat } from './depth';
export { VIEW_ZONE_M, chooseFrame, chooseLensSpheres, createFrame, holeInView, type MutableFrame } from './frame';
export { HDR_SAFE_CHUNK, SCENE_DEPTH_CHUNK, SKY_RESOLVE_CHUNK } from './pipeline.glsl';
export { SKY_LOD_MAX, SKY_SPREAD_PIXELS, SKY_WEIGHT_RATIO, catmullRomWeights, skyMaxSpread, skyResolve, skyTexelPlace, type SkyResolved, type SkyTexel } from './resolve';
export { runPipelineSelfTest } from './selftest';
export { canvasSize, lensSide, type CanvasSize } from './sizes';
export { ACCUM_FRAMES, jitterAt } from './still';
