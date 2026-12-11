// The public face of the simulation (architecture 5). The scene imports from here only.
export type { Falcon, Flock, Params, Vec3 } from './types';
export { DEFAULT_PARAMS, LIMITS, centroid, createFlock, defaultParams, resetFlock, setCount, stepFlock } from './flock';
export { createFalcon, stepFalcon } from './falcon';
