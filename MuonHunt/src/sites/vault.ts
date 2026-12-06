// A made-up concrete storage vault: 28 m long (east to west), 16 m deep, 11 m high, with four
// sealed bays above a service duct.
import type { Body, SiteDef } from '../contracts';
import { box } from './shapes';

/** Middles of the four bays, west to east. */
const BAY_X = [-9.75, -3.25, 3.25, 9.75] as const;

const bays: Body[] = BAY_X.map((x, i) => box(`bay-${i + 1}`, [x, 5.6, 0], [5.5, 4.8, 12], 'air', `bay ${i + 1}`));

export const VAULT: SiteDef = {
  id: 'vault',
  name: 'The sealed vault',
  blurb: 'A thick concrete store with four sealed bays above a service duct.',
  altitudeM: 300,
  known: [
    box('bunker', [0, 5.5, 0], [28, 11, 16], 'concrete', 'concrete'),
    box('duct', [0, 1.1, 0], [30, 2.2, 3.2], 'air', 'service duct'),
    ...bays,
  ],
  pads: [
    { id: 'duct-1', label: 'Duct, under bay 1 (west end)', position: [-10, 0.15, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    { id: 'duct-2', label: 'Duct, under bay 2', position: [-5, 0.15, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    { id: 'duct-3', label: 'Duct, under the wall between bays 2 and 3', position: [0, 0.15, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    { id: 'duct-4', label: 'Duct, under bay 3', position: [5, 0.15, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    { id: 'duct-5', label: 'Duct, under bay 4 (east end)', position: [10, 0.15, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    { id: 'yard-south', label: 'Yard, south wall', position: [0, 1, 13], azimuthDeg: 270, tiltDeg: 55, kind: 'ground' },
    { id: 'yard-east', label: 'Yard, east wall', position: [19, 1, 0], azimuthDeg: 180, tiltDeg: 55, kind: 'ground' },
  ],
  analysis: { min: [-14, 3, -8], max: [14, 8, 8], voxelM: 0.5 },
  view: { target: [0, 5, 0], distance: 58, azimuthDeg: 62, elevationDeg: 25 },
};
