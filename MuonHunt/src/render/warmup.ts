// A tiny made-up site that uses every kind of thing the scene draws, so createScene can draw it
// once, before any real site, and find out on the spot whether this device compiles all the shaders.
import type { Body, ClaimMarker, Peak, Placement, ReconResult, SiteDef } from '../contracts';

export const WARM_SITE: SiteDef = {
  id: 'block',
  name: 'warm-up',
  blurb: 'drawn once at start, never shown',
  altitudeM: 0,
  known: [
    { id: 'host', shape: { kind: 'box', center: [0, 5, 0], size: [12, 10, 12] }, material: 'limestone' },
    { id: 'room', shape: { kind: 'box', center: [0, 1.5, 0], size: [6, 3, 3] }, material: 'air' },
    { id: 'plug', shape: { kind: 'cylinder', a: [3, 4, 3], b: [3, 8, 3], radius: 1 }, material: 'ore' },
  ],
  pads: [{ id: 'warm', label: 'Warm-up pad', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' }],
  analysis: { min: [-4, 2, -4], max: [4, 8, 4], voxelM: 2 },
  view: { target: [0, 4, 0], distance: 34, azimuthDeg: 50, elevationDeg: 20 },
};

export const WARM_PLACEMENT: Placement = {
  id: 'warm-d',
  padId: 'warm',
  position: [0, 0.2, 0],
  azimuthDeg: 90,
  tiltDeg: 0,
  size: 'standard',
};

export const WARM_PEAK: Peak = {
  detectorId: 'warm-d',
  origin: [0, 0.6, 0],
  direction: [0.2, 0.96, 0.1],
  sigma: 6,
  sign: 1,
  u: 0,
  v: 0,
};

export const WARM_RECON: ReconResult = (() => {
  const dims: [number, number, number] = [4, 3, 4];
  const n = dims[0] * dims[1] * dims[2];
  const delta = new Float32Array(n).map((_, i) => (i % 5 === 0 ? 1.2 : -0.6));
  const coverage = new Float32Array(n).fill(0.9);
  return { min: [-4, 2, -4], dims, voxelM: 2, delta, coverage, voidPeak: { center: [0, 4, 0], value: 1.2 }, densePeak: { center: [2, 4, 2], value: -0.6 } };
})();

export const WARM_CLAIM: ClaimMarker = { center: [0, 5, 0], radiusM: 1.2, sign: 'void' };

export const WARM_SECRET: Body = { id: 'warm-secret', shape: { kind: 'box', center: [-2, 5, 0], size: [2, 2, 2] }, material: 'air' };
