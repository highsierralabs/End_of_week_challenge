// Khufu's Pyramid, simplified. Dimensions are rounded published figures: base 230 m, height 139 m;
// Queen's Chamber floor about 21 m above the base, King's Chamber floor about 43 m; Grand Gallery
// 46.7 m long, 8.6 m high, 2.1 m wide, rising southward at about 26 degrees; entrance on the north
// face about 17 m up. Not modelled: the granite lining, the gabled and corbelled roofs, the shafts,
// the passages and chamber below ground, and the stepped outer surface. Positions of rooms and
// passages are approximate to a few metres.
import type { Body, SiteDef } from '../contracts';
import { box, ramp } from './shapes';

/** The passages lie a few metres east of the north-south middle line. */
const PASSAGE_X = 7;

/** The floor of the descending passage: from the entrance (y 17) down southward to ground level. */
const descendingFloorY = (z: number): number => 17 - 0.4986 * (z + 100.9);
/** The floor of the Grand Gallery, rising southward from the end of the ascending passage. */
const galleryFloorY = (z: number): number => 21.8 + 0.4942 * (z + 40.5);

const known: Body[] = [
  { id: 'pyramid', shape: { kind: 'pyramid', base: [0, 0, 0], halfWidth: 115, height: 139 }, material: 'limestone', label: 'limestone' },
  ramp('descending', PASSAGE_X, [17, -100.9], [0, -66.8], 1.05, 1.2, 'air', 'descending passage'),
  ramp('ascending', PASSAGE_X, [4.5, -75.84], [21.8, -40.5], 1.05, 1.2, 'air', 'ascending passage'),
  ramp('gallery', PASSAGE_X, [21.8, -40.5], [42.5, 1.37], 2.1, 8.6, 'air', 'Grand Gallery'),
  box('queens-passage', [PASSAGE_X, 21.8, -21.5], [1.1, 1.2, 38], 'air', "passage to the Queen's Chamber"),
  box('queens-chamber', [4.5, 24.1, 0], [5.8, 5.8, 5.2], 'air', "Queen's Chamber"),
  box('antechamber', [PASSAGE_X, 43.5, 4.9], [1.1, 1.2, 7.2], 'air', 'antechamber'),
  box('kings-chamber', [2.5, 45.9, 11], [10.5, 5.8, 5.2], 'air', "King's Chamber"),
  box('relieving-1', [2.5, 50.4, 11], [10.5, 1, 5.2], 'air', 'relieving chambers'),
  box('relieving-2', [2.5, 52.9, 11], [10.5, 1, 5.2], 'air'),
  box('relieving-3', [2.5, 55.4, 11], [10.5, 1, 5.2], 'air'),
  box('relieving-4', [2.5, 57.9, 11], [10.5, 1, 5.2], 'air'),
];

export const PYRAMID: SiteDef = {
  id: 'pyramid',
  name: "Khufu's Pyramid",
  blurb: "The Great Pyramid of Giza, simplified: its main known chambers and passages, placed to within a few meters.",
  altitudeM: 60,
  known,
  pads: [
    { id: 'queen', label: "Queen's Chamber", position: [4.5, 21.4, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'chamber' },
    // the same chamber, at its north wall and aimed up and north, over the Grand Gallery
    { id: 'queen-north', label: "Queen's Chamber, aimed north", position: [3, 21.4, -1.2], azimuthDeg: 285, tiltDeg: 38, kind: 'chamber' },
    { id: 'corridor', label: "Passage to the Queen's Chamber", position: [PASSAGE_X, 21.4, -30], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    { id: 'gallery', label: 'Grand Gallery, halfway', position: [PASSAGE_X, galleryFloorY(-20) + 0.3, -20], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    // looks up and north, over the Grand Gallery
    { id: 'king', label: "King's Chamber", position: [2.5, 43.2, 11], azimuthDeg: 270, tiltDeg: 40, kind: 'chamber' },
    { id: 'desc-high', label: 'Descending passage, upper', position: [PASSAGE_X, descendingFloorY(-90) + 0.3, -90], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    { id: 'desc-low', label: 'Descending passage, lower', position: [PASSAGE_X, descendingFloorY(-78) + 0.3, -78], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    // outside, looking up and south through the whole pyramid
    { id: 'north-ground', label: 'Sand before the north face', position: [PASSAGE_X, 1, -125], azimuthDeg: 90, tiltDeg: 55, kind: 'ground' },
  ],
  analysis: { min: [-35, 12, -100], max: [35, 84, 28], voxelM: 2 },
  view: { target: [0, 45, -8], distance: 390, azimuthDeg: 14, elevationDeg: 13 },
};
