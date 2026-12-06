// Models shared by the analysis and engine tests: a limestone pyramid with two known rooms, seen
// from inside near its base, and a hidden ball of air or ore above.
import type { Body, Placement, SiteDef, Vec3 } from '../../src/contracts';

export const pyramidSite: SiteDef = {
  id: 'pyramid',
  name: 'Test pyramid',
  blurb: 'A test model.',
  altitudeM: 60,
  known: [
    { id: 'pyramid', material: 'limestone', shape: { kind: 'pyramid', base: [0, 0, 0], halfWidth: 115, height: 139 } },
    { id: 'lower', material: 'air', shape: { kind: 'box', center: [0, 24, 0], size: [5, 6, 6] } },
    { id: 'upper', material: 'air', shape: { kind: 'box', center: [-10, 46, 8], size: [10, 6, 5] } },
  ],
  pads: [],
  analysis: { min: [-45, 10, -45], max: [45, 100, 45], voxelM: 3 },
  view: { target: [0, 40, 0], distance: 300, azimuthDeg: 45, elevationDeg: 20 },
};

/** A thin limestone block, 6 m of it overhead: few muons stopped, so the weather shows. */
export const blockSite: SiteDef = {
  id: 'block',
  name: 'Test block',
  blurb: 'A test model.',
  altitudeM: 0,
  known: [{ id: 'block', material: 'limestone', shape: { kind: 'box', center: [0, 5, 0], size: [20, 6, 20] } }],
  pads: [],
  analysis: { min: [-10, 2, -10], max: [10, 8, 10], voxelM: 1 },
  view: { target: [0, 5, 0], distance: 60, azimuthDeg: 45, elevationDeg: 20 },
};

export const VOID_AT: Vec3 = [6, 62, 4];
export const VOID_RADIUS = 5;

export const hidden = (center: Vec3 = VOID_AT, radius = VOID_RADIUS, material: Body['material'] = 'air'): Body => ({
  id: 'hidden',
  material,
  shape: { kind: 'ellipsoid', center, radii: [radius, radius, radius] },
});

export const telescope = (id: string, position: Vec3, patch: Partial<Placement> = {}): Placement => ({
  id,
  padId: null,
  position,
  azimuthDeg: 90,
  tiltDeg: 0,
  size: 'large',
  ...patch,
});

export const west = telescope('west', [-12, 21, 0]);
export const east = telescope('east', [14, 21, 10]);
export const north = telescope('north', [0, 12, -22]);

/** A cinder cone with a crater; telescopes stand beside it and look up at it. */
export const coneSite: SiteDef = {
  id: 'cone',
  name: 'Test cone',
  blurb: 'A test model.',
  altitudeM: 1500,
  known: [
    { id: 'cone', material: 'scoria', shape: { kind: 'frustum', base: [0, 0, 0], radiusBottom: 40, radiusTop: 11, height: 32 } },
    { id: 'crater', material: 'air', shape: { kind: 'frustum', base: [0, 26, 0], radiusBottom: 3.5, radiusTop: 10, height: 6.5 } },
  ],
  pads: [],
  analysis: { min: [-12, 0, -12], max: [12, 32, 12], voxelM: 1 },
  view: { target: [0, 16, 0], distance: 120, azimuthDeg: 45, elevationDeg: 20 },
};

/** A pipe up the middle of the cone: basalt plug below, open above. */
export const pipe: Body[] = [
  { id: 'plug', material: 'basalt', shape: { kind: 'cylinder', a: [0, 0, 0], b: [0, 13, 0], radius: 3.5 } },
  { id: 'open', material: 'air', shape: { kind: 'cylinder', a: [0, 13, 0], b: [0, 26, 0], radius: 3.5 } },
];

/** Looking at the cone from the east and from the south, tilted up. */
export const fromEast = telescope('east', [46, 0.3, 0], { azimuthDeg: 180, tiltDeg: 68 });
export const fromSouth = telescope('south', [0, 0.3, 46], { azimuthDeg: 270, tiltDeg: 68 });

/** A limestone slab with open ground beside it; the analysis box takes in both. */
export const yardSite: SiteDef = {
  id: 'block',
  name: 'Test yard',
  blurb: 'A test model.',
  altitudeM: 0,
  known: [{ id: 'slab', material: 'limestone', shape: { kind: 'box', center: [-12.5, 8, 0], size: [15, 16, 30] } }],
  pads: [],
  analysis: { min: [-10, 0, -10], max: [10, 12, 10], voxelM: 1 },
  view: { target: [0, 6, 0], distance: 60, azimuthDeg: 45, elevationDeg: 20 },
};
