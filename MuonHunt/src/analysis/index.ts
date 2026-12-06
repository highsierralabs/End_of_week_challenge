// Analysis: radiograph statistics, peaks, hypothesis test, reconstruction, triangulation
// (plan T02). Pure: no DOM, no clocks, no randomness.
export * from './expectation';
export * from './hypothesis';
export * from './peaks';
export * from './reconstruct';
export * from './significance';
export { SIRT_DEFAULTS, type SirtOptions } from './sirt';
export { voxelCentre, voxelGrid, type VoxelGrid } from './system';
