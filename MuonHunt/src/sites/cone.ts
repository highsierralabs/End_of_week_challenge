// A made-up small cinder cone: 60 m across at the foot, 24 m high, with a crater. What fills the
// throat under the crater is not part of the known structure: the reference treats it as cinder.
import type { SiteDef } from '../contracts';

export const CONE: SiteDef = {
  id: 'cone',
  name: 'The cinder cone',
  blurb: 'A small volcano of loose cinder, 24 m high. What is in its throat?',
  altitudeM: 1600,
  known: [
    { id: 'cone', shape: { kind: 'frustum', base: [0, 0, 0], radiusBottom: 30, radiusTop: 9, height: 24 }, material: 'scoria', label: 'cinder' },
    { id: 'crater', shape: { kind: 'frustum', base: [0, 18, 0], radiusBottom: 4, radiusTop: 8, height: 6.5 }, material: 'air', label: 'crater' },
  ],
  // all outside the foot of the cone, a meter off the ground, tilted toward its middle
  pads: [
    { id: 'east', label: 'East foot', position: [36, 1, 0], azimuthDeg: 180, tiltDeg: 68, kind: 'ground' },
    { id: 'south', label: 'South foot', position: [0, 1, 36], azimuthDeg: 270, tiltDeg: 68, kind: 'ground' },
    { id: 'west', label: 'West foot', position: [-36, 1, 0], azimuthDeg: 0, tiltDeg: 68, kind: 'ground' },
    { id: 'north', label: 'North foot', position: [0, 1, -36], azimuthDeg: 90, tiltDeg: 68, kind: 'ground' },
  ],
  analysis: { min: [-12, 0, -12], max: [12, 24, 12], voxelM: 1 },
  view: { target: [0, 10, 0], distance: 105, azimuthDeg: 42, elevationDeg: 18 },
};
