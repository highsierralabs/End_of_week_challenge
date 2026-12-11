import type { Planet } from '../contracts.ts';
export type Plate =
  | 'wheel'
  | 'field'
  | 'sights'
  | 'eyepiece'
  | 'transit'
  | 'register'
  | 'relief'
  | 'cabinet'
  | 'planes'
  | 'proportions'
  | 'walk'
  | 'almanac'
  | 'press'
  | 'kit'
  | 'globe'
  | 'returns'
  | 'saturn'
  | 'notebook';
export interface Stop {
  plate: Plate;
  title: string;
  try: string;
  reading: string;
  planet?: Planet;
  day?: string;
  control?: string;
}
export interface Itinerary {
  title: string;
  subject: string;
  image: string;
  stops: Stop[];
}
export const tours: Itinerary[] = [
  {
    title: 'Why does Mars turn back?',
    subject: 'Motion & perspective',
    image: 'mars',
    stops: [
      {
        plate: 'wheel',
        title: 'Begin above the Sun',
        planet: 'Mars',
        day: '2022-12-08',
        try: 'Find Earth and Mars. Follow each arm back to the brass pivot. Which world travels on the inside track?',
        reading:
          'Earth lies inside Mars’s orbit and takes less time to travel around the Sun. Here the two arms point in almost the same direction.',
      },
      {
        plate: 'field',
        title: 'Look out from Earth',
        planet: 'Mars',
        day: '2022-12-08',
        try: 'Read the direction of motion. On the enlarged chart, drag the date ruler past the January turning point. Watch the dated mark against the same stars.',
        reading:
          'The stars hold their pattern while the line of sight swings west, slows and turns east again. Each diamond marks a change of direction in ecliptic longitude.',
      },
      {
        plate: 'sights',
        title: 'Hold the observer still',
        control: '[data-reset]',
        try: 'Transfer the two sights to the compass. Now choose “Pin Earth at sight I” and compare the second bearing.',
        reading:
          'With Earth travelling, the second sight is about 9.4° west of the first. With Earth pinned, it is about 29.8° east. Mars continued along its orbit in both experiments.',
      },
    ],
  },
  {
    title: 'Why does Venus grow thinner?',
    subject: 'Light & apparent size',
    image: 'venus',
    stops: [
      {
        plate: 'eyepiece',
        planet: 'Venus',
        day: '2024-10-01',
        control: '[data-ey="atlas"]',
        title: 'Take the first diameter',
        try: 'Move the two wires until they touch opposite sides of the full circular outline. Check your reading and note the fraction in sunlight.',
        reading:
          'Only the lit part is bright, but the angular diameter spans the entire disc. On this date Venus is relatively far away and much of its sunlit hemisphere faces Earth.',
      },
      {
        plate: 'eyepiece',
        planet: 'Venus',
        day: '2025-03-17',
        control: '[data-ey="atlas"]',
        title: 'Measure the crescent',
        try: 'Keep the field at 80 arcseconds. Compare the width of the entire disc with the width of the bright crescent.',
        reading:
          'Venus comes closer, so its disc spans a larger angle. At the same time, more of its sunlit hemisphere faces away from Earth. The brass wires and the light fraction measure different things.',
      },
      {
        plate: 'transit',
        control: '[data-encounter="venus2025"]',
        title: 'Look beyond conjunction',
        try: 'Inspect the wider sky at closest approach in March 2025. Compare it with Venus in 2012. Where does the centre of the planet pass?',
        reading:
          'In 2025 Venus passed clear of the Sun’s disc. In 2012 it crossed the face of the Sun. A close approach to Earth alone cannot produce a transit.',
      },
    ],
  },
  {
    title: 'Can the planets fit on paper?',
    subject: 'Size & separation',
    image: 'neptune',
    stops: [
      {
        plate: 'proportions',
        planet: 'Jupiter',
        day: '2022-12-08',
        title: 'Compare solid worlds',
        try: 'Read the Earth and Jupiter diameters. Compare the planet discs using a common scale.',
        reading:
          'The sizes of the discs describe the worlds themselves. Their separations take a much larger sheet if they use the same scale.',
      },
      {
        plate: 'walk',
        title: 'Give Earth a bead',
        try: 'Choose a bead size for Earth, then read how far you would need to walk from the Sun to Neptune.',
        reading:
          'Every diameter and distance changes by the same factor. Making Earth twice as wide also doubles the walk.',
      },
      {
        plate: 'kit',
        title: 'Make a working compromise',
        try: 'Inspect the dated arm settings. Compare the longitude marks with the spacing of the paper arms before printing.',
        reading:
          'The cut-paper hands preserve each planet’s direction around the Sun on your chosen date. The compressed radii leave space for all eight hands on one page.',
      },
    ],
  },
];
export const contents: [Plate, string, string, string][] = [
  [
    'wheel',
    'Planetary orrery',
    'Turn the date rim and sight along eight moving arms.',
    'When do the planets move?',
  ],
  [
    'field',
    'The enlarged star chart',
    'Follow a trail, find its stations and measure to a star.',
    '',
  ],
  [
    'returns',
    'A catalogue of retrogradations',
    'Compare two complete passages at the same angular scale.',
    '',
  ],
  ['sights', 'The Two Sights', 'Compare a moving Earth with a pinned Earth.', ''],
  ['register', 'Constellation register', 'Open 88 measured regions and 16 engraved figures.', ''],
  [
    'globe',
    'The celestial globe',
    'Turn the star field and compare the view from its two sides.',
    '',
  ],
  ['almanac', 'Planetary almanac', 'Read the positions together and check them against JPL.', ''],
  [
    'cabinet',
    'Phases',
    'Turn a model world through sunlight and shadow.',
    'What can an observer measure?',
  ],
  ['planes', 'Orbital planes', 'Inspect an orbital tilt and its line of nodes.', ''],
  [
    'saturn',
    'Saturn’s ring plane',
    'Place the Earth and Sun on either side of the ring plane.',
    '',
  ],
  ['proportions', 'Planetary proportions', 'Compare planetary diameters on a common scale.', ''],
  ['eyepiece', 'The Dated Eyepiece', 'Take a wire reading and pin dated comparison slips.', ''],
  ['transit', 'Across the Sun', 'Time two transits and inspect a passage that missed.', ''],
  ['walk', 'The Scale Walk', 'Choose an Earth bead and lay out the planetary distances.', ''],
  [
    'relief',
    'The orrery in relief',
    'Lift the real layers of the virtual paper instrument.',
    'How is this atlas made?',
  ],
  ['press', 'The printing room', 'Pull a dated impression with a marginal note.', ''],
  ['notebook', 'My observing book', 'File, compare and print your own dated observations.', ''],
  ['kit', 'The paper volvelle', 'Print, cut and pin your own eight-hand instrument.', ''],
];
