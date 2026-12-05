// What the wave grid and the wave slice show and what they leave out, in a visitor's words (plan
// T26; architecture.md section 5.10). The registry finds this file by its name.
//
// The one thing to know before changing anything: every shortcut of this folder has its
// sentence here (the far-field formula used near the source, the exaggeration, the straight
// lines of sight, the history's start). A new shortcut gets a new sentence in the same change.
import { type PhysicsNote, type Source } from '../../contracts/notes';

const BLANCHET: Source = {
  cite: 'Blanchet 2014, revised 2024',
  where: 'Post-Newtonian theory for gravitational waves. Living Reviews in Relativity 17, 2 (section 1.1.2, equations 2, 3 and 5; equations 109 and 183)',
  doi: '10.12942/lrr-2014-2',
  arxiv: '1310.1528',
};
const EINSTEIN_1918: Source = {
  cite: 'Einstein 1918',
  where: 'Über Gravitationswellen. Sitzungsberichte der Preussischen Akademie der Wissenschaften, 154',
  url: 'https://archive.org/details/sitzungsberichte1918preussi',
};

export const notes: PhysicsNote[] = [
  {
    id: 'waves-grid',
    feature: 'waves',
    title: 'The rippling grid',
    order: 20,
    body: [
      'Each short line of the grid stands for a pair of free particles floating in space, like the two mirrors at the ends of one arm of a detector. When a gravitational wave passes, the distance between them changes: lines one way are stretched while lines at right angles are squeezed, then the reverse, once per wave. The grid does not show space as a rubber sheet; it shows how far apart free things are.',
      'The wave only stretches and squeezes across its direction of travel, never along it. That is why a line pointing away from the merging pair never changes length while one across it does, and why the ripples run outward at the speed of light: each line shows what the pair did as long ago as light takes to get there from the pair.',
      'The strain is drawn hugely exaggerated, and the factor is printed beside the grid. Real waves are tiny. Even five thousand kilometres from GW150914 at the very peak of its merger, the lines would change by only about half a percent. By the time that wave reached Earth, 1.4 billion light years away, its strain was about 1e-21: it changed the four-kilometre arms of the LIGO detectors by a few thousandths of the width of a proton.',
      '- *Planes* (the default): a lattice in three planes through the source, the orbit\'s plane and two across it, out to about one and a half wavelengths. A plane seen edge on fades out, and so do lines very close to you, lines seen end on, and lines that would cross much of the screen. Seen from inside the lattice the grid fades away: zoom out to see it whole. With three or more bodies the grid is centred on the pair that sends the strongest waves and lies in the plane of its orbit.\n- *Rings* sit on a lattice all round the source, each turned to face it, the way textbooks draw the effect of a wave on a ring of particles.',
    ].join('\n\n'),
    approximations: [
      'The field is the quadrupole formula, which holds far from the source; within half a wavelength of the pair the true field is not a wave yet, so the grid fades out there.',
      'The exaggeration is chosen to make the stretch visible; at the printed factor of one nothing on the screen would move.',
      'The lines are drawn along straight lines of sight: they are not bent by the holes as the picture behind them is.',
      'Each line is stretched about its own middle, so neighbouring lines, which feel different parts of the wave, do not quite meet at the lattice\'s points; they are drawn a little short of them.',
      'Only the strongest part of the wave, the mass quadrupole, is included; the weaker octupole and current-quadrupole parts and the wave\'s own gravity (tails and memory) are left out.',
      'Before the wave history began there is no wave to show, so the outermost ripples appear only after the scene has run for a while.',
    ],
    sources: [EINSTEIN_1918, BLANCHET],
  },
  {
    id: 'waves-slice',
    feature: 'waves',
    title: 'The wavefront slice',
    order: 21,
    body: [
      'The coloured slice cuts through the orbit\'s plane. Orange marks where free particles are being stretched across the line from the source, blue where they are being squeezed. The colour is the strain multiplied by the distance, so the far ripples are as strong as the near ones; the true strain falls in proportion to distance.',
      'The pattern has two arms because the pair looks the same after half a turn: every half orbit it sends out one more crest, so the wave\'s frequency is twice the orbit\'s. As the holes spiral in, the orbit quickens and the arms wind tighter.',
      'The other setting shows where the wave carries its energy. It is a slice through the orbit\'s axis, turned to face you: the wave is strongest along the axis, about eight times stronger per direction than in the orbit\'s plane, which gives the "peanut" pattern.',
    ].join('\n\n'),
    approximations: [
      'The colour scale is relative to the strongest wave of the history so far, not an absolute strain.',
      'As for the grid, the slice fades out within half a wavelength of the source, where the far-field formula fails.',
      'The plane follows the orbit of all the massive bodies together; with several unrelated orbits it is a compromise.',
    ],
    sources: [BLANCHET],
  },
];
