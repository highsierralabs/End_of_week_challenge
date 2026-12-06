// A made-up hard-rock mine in a Nevada hill: a drift (level tunnel) runs west from a portal on the
// east side, with an older raise and stope that are on the maps.
import type { SiteDef } from '../contracts';
import { box } from './shapes';

export const MINE: SiteDef = {
  id: 'mine',
  name: 'The Nevada hill mine',
  blurb: 'An old hard-rock mine under a hill, with a level tunnel and mapped old workings.',
  altitudeM: 1700,
  known: [
    { id: 'hill', shape: { kind: 'dome', base: [0, 0, 0], radii: [70, 36, 55] }, material: 'rock', label: 'country rock' },
    box('drift', [29, 1.4, 0], [92, 2.8, 3], 'air', 'drift (the tunnel)'),
    { id: 'raise', shape: { kind: 'cylinder', a: [-10, 2.6, 0], b: [-13, 12.5, -4], radius: 1.1 }, material: 'air', label: 'raise' },
    box('old-stope', [-14, 14.5, -5], [9, 5, 7], 'air', 'old stope'),
  ],
  pads: [
    { id: 'adit', label: 'Drift, 8 m in from the portal', position: [67, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    { id: 'mouth', label: 'Drift, 17 m in from the portal', position: [58, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    { id: 'junction', label: 'Drift, 45 m in (the junction)', position: [30, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    { id: 'crosscut', label: 'Drift, 63 m in (the crosscut)', position: [12, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    { id: 'face', label: 'Drift, 87 m in (the far end)', position: [-12, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    { id: 'hillside', label: 'Foot of the hill, south', position: [0, 1, 62], azimuthDeg: 270, tiltDeg: 60, kind: 'ground' },
  ],
  analysis: { min: [-30, 4, -21], max: [66, 28, 21], voxelM: 1.5 },
  view: { target: [14, 12, 0], distance: 200, azimuthDeg: 68, elevationDeg: 19 },
};
