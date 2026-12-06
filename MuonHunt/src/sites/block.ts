// The test block: a made-up limestone block to practice on, with a trench under it.
// 40 m wide (east to west), 30 m high, 40 m deep (north to south).
import type { SiteDef } from '../contracts';
import { box } from './shapes';

export const BLOCK: SiteDef = {
  id: 'block',
  name: 'The test block',
  blurb: 'A solid limestone block, 40 m wide and 30 m high, built to practice on. A trench runs under it.',
  // the elevation of the Nevada station whose pressure record the game replays
  altitudeM: 1539,
  known: [
    box('block', [0, 15, 0], [40, 30, 40], 'limestone', 'limestone block'),
    box('trench', [0, 1.1, 0], [14, 2.2, 3], 'air', 'the trench'),
  ],
  pads: [
    { id: 'trench-mid', label: 'Trench, middle', position: [-0.5, 0.2, 0.5], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    { id: 'trench-west', label: 'Trench, west end', position: [-5, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    { id: 'trench-east', label: 'Trench, east end', position: [5, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    { id: 'yard', label: 'Yard, south of the block', position: [0, 1, 22], azimuthDeg: 270, tiltDeg: 55, kind: 'ground' },
  ],
  analysis: { min: [-14, 8, -10], max: [14, 28, 10], voxelM: 0.5 },
  view: { target: [0, 13, 0], distance: 95, azimuthDeg: 55, elevationDeg: 22 },
};
