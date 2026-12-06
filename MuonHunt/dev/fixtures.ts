// Made-up data for the dev page only: a site that uses all six shape kinds, and sight lines and a
// 3D picture shaped like what the analysis would hand over. Nothing here is physics.
import type { Body, Peak, Placement, ReconResult, SiteDef, Vec3 } from '../src/contracts';
import { detectorOrigin, shapeCentre } from '../src/geometry';

export const SHAPES_SITE: SiteDef = {
  id: 'block',
  name: 'All six shapes',
  blurb: 'dev only',
  altitudeM: 100,
  known: [
    { id: 'box', shape: { kind: 'box', center: [-34, 7, 0], size: [16, 14, 16], yaw: 0.35 }, material: 'concrete' },
    { id: 'pyr', shape: { kind: 'pyramid', base: [-12, 0, 0], halfWidth: 10, height: 15 }, material: 'limestone' },
    { id: 'fru', shape: { kind: 'frustum', base: [12, 0, 0], radiusBottom: 11, radiusTop: 4, height: 14 }, material: 'scoria' },
    { id: 'dom', shape: { kind: 'dome', base: [36, 0, 0], radii: [11, 12, 11] }, material: 'rock' },
    { id: 'ell', shape: { kind: 'ellipsoid', center: [-22, 7, 24], radii: [8, 6, 6] }, material: 'basalt' },
    { id: 'cyl', shape: { kind: 'cylinder', a: [18, 4, 24], b: [34, 9, 24], radius: 4 }, material: 'granite' },
    { id: 'v-box', shape: { kind: 'box', center: [-34, 7, 0], size: [6, 4, 10], pitch: 0.3 }, material: 'air' },
    { id: 'v-pyr', shape: { kind: 'pyramid', base: [-12, 2, 0], halfWidth: 3, height: 5 }, material: 'air' },
    { id: 'v-cyl', shape: { kind: 'cylinder', a: [12, 0, 0], b: [12, 14, 0], radius: 1.6 }, material: 'air' },
    { id: 'v-dom', shape: { kind: 'dome', base: [36, 2, 0], radii: [4, 4, 4] }, material: 'air' },
    { id: 'f-ell', shape: { kind: 'ellipsoid', center: [-22, 7, 24], radii: [3, 2, 2] }, material: 'ore' },
    { id: 'f-fru', shape: { kind: 'frustum', base: [-12, 8, 0], radiusBottom: 1.8, radiusTop: 0, height: 3 }, material: 'lead' },
  ],
  pads: [
    { id: 'a', label: 'Pad A', position: [-12, 0.3, 14], azimuthDeg: 270, tiltDeg: 45, kind: 'ground' },
    { id: 'b', label: 'Pad B', position: [12, 0.3, 14], azimuthDeg: 270, tiltDeg: 45, kind: 'ground' },
  ],
  analysis: { min: [-20, 0, -10], max: [20, 16, 10], voxelM: 1 },
  view: { target: [0, 6, 6], distance: 108, azimuthDeg: 78, elevationDeg: 20 },
};

/** A block with a cellar: shows the opening the scene cuts in the sand for anything below ground. */
export const PIT_SITE: SiteDef = {
  id: 'block',
  name: 'Block with a cellar',
  blurb: 'dev only',
  altitudeM: 100,
  known: [
    { id: 'block', shape: { kind: 'box', center: [0, 7, 0], size: [20, 14, 20] }, material: 'limestone' },
    { id: 'cellar', shape: { kind: 'box', center: [0, -2.5, 0], size: [12, 5, 8] }, material: 'air' },
    { id: 'shaft', shape: { kind: 'cylinder', a: [-6, -4, 2], b: [-6, 6, 2], radius: 1.2 }, material: 'air' },
  ],
  pads: [
    { id: 'cellar', label: 'Cellar floor', position: [0, -4.6, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'chamber' },
    { id: 'yard', label: 'Yard', position: [0, 0.2, 16], azimuthDeg: 270, tiltDeg: 55, kind: 'ground' },
  ],
  analysis: { min: [-8, 3, -8], max: [8, 13, 8], voxelM: 0.5 },
  view: { target: [0, 3, 0], distance: 52, azimuthDeg: 55, elevationDeg: 28 },
};

/** A hidden body to show for sites whose levels have none. */
export function stockSecret(site: SiteDef): Body {
  const { min, max } = site.analysis;
  const at = (i: 0 | 1 | 2, f: number) => min[i] + (max[i] - min[i]) * f;
  const size = Math.min(max[0] - min[0], max[2] - min[2]) * 0.16;
  return {
    id: 'dev-secret',
    shape: { kind: 'box', center: [at(0, 0.66), at(1, 0.55), at(2, 0.35)], size: [size * 1.3, size * 0.8, size] },
    material: 'air',
  };
}

export function fakePeaks(placements: Placement[], target: Vec3, sign: 1 | -1): Peak[] {
  return placements.map((p, i) => {
    const o = detectorOrigin(p);
    const d: Vec3 = [target[0] - o[0], target[1] - o[1], target[2] - o[2]];
    const len = Math.hypot(...d) || 1;
    const peaks: Peak = {
      detectorId: p.id,
      origin: o,
      direction: [d[0] / len, d[1] / len, d[2] / len],
      sigma: 6 + i * 2,
      sign,
      u: 0,
      v: 0,
    };
    return peaks;
  });
}

/** A blob at the target, drawn out along the first sight line as one viewpoint would. */
export function fakeRecon(site: SiteDef, target: Body, placements: Placement[]): ReconResult {
  const { min, max, voxelM } = site.analysis;
  const dims: Vec3 = [0, 1, 2].map((i) => Math.max(2, Math.round((max[i]! - min[i]!) / voxelM))) as Vec3;
  const [nx, ny, nz] = dims;
  const delta = new Float32Array(nx * ny * nz);
  const coverage = new Float32Array(nx * ny * nz);
  const c = shapeCentre(target.shape);
  const sign = target.material === 'air' ? 1 : -1;
  const from = placements[0] ? detectorOrigin(placements[0]) : ([c[0], 0, c[2]] as Vec3);
  const dir: Vec3 = [c[0] - from[0], c[1] - from[1], c[2] - from[2]];
  const dl = Math.hypot(...dir) || 1;
  const size = Math.max(voxelM * 2.5, Math.min(max[0] - min[0], max[2] - min[2]) * 0.09);
  let seed = 12345;
  const rnd = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    return ((seed >>> 8) & 0xffff) / 0xffff;
  };
  for (let iz = 0; iz < nz; iz++) {
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        const p = [min[0] + (ix + 0.5) * voxelM, min[1] + (iy + 0.5) * voxelM, min[2] + (iz + 0.5) * voxelM];
        const r = [p[0]! - c[0], p[1]! - c[1], p[2]! - c[2]];
        const along = (r[0]! * dir[0] + r[1]! * dir[1] + r[2]! * dir[2]) / dl;
        const across2 = Math.max(0, r[0]! ** 2 + r[1]! ** 2 + r[2]! ** 2 - along ** 2);
        const v = Math.exp(-across2 / (size * size) - along ** 2 / (size * size * (placements.length > 1 ? 1.4 : 7)));
        const k = ix + nx * (iy + ny * iz);
        delta[k] = sign * v * 1.8 + (rnd() - 0.5) * 0.22;
        coverage[k] = Math.max(0, 1 - Math.hypot((ix / nx - 0.5) * 1.3, (iz / nz - 0.5) * 1.3));
      }
    }
  }
  return {
    min,
    dims,
    voxelM,
    delta,
    coverage,
    voidPeak: sign > 0 ? { center: c, value: 1.8 } : null,
    densePeak: sign < 0 ? { center: c, value: -1.8 } : null,
  };
}
