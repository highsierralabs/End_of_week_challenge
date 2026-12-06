// Chapter 2 of the campaign: levels 9 to 11 (plan T03, revision 2). Every hidden body here is
// invented for the game. `parDetectorDays` is about 1.5 times what the scripted analyst of
// tests/sites/analyst.ts needs on the level's own seed (FNV-1a of its id) with the best telescopes
// the level allows; tests/sites/chapter2.test.ts checks it, and it must be measured again when a
// site, a body or the engine changes.
import type { Body, LevelDef } from '../contracts';
import { box, ramp } from './shapes';

const NO_BAROMETER = { toggle: false, offByDefault: false } as const;

/** Where the Grand Gallery's floor is, s metres up it from its lower end (rise 26.3 degrees). */
const galleryFloor = (s: number): [y: number, z: number] => [21.8 + 0.4431 * s, -40.5 + 0.8965 * s];

/** A door of granite across the whole Grand Gallery, 1.5 m thick, 29 to 31 m up it. */
const GRANITE_DOOR: Body = ramp('granite-door', 7, galleryFloor(29.25), galleryFloor(30.75), 2.1, 8.6, 'granite', 'granite door');

const sealedDoor: LevelDef = {
  id: 'sealed-door',
  order: 9,
  title: 'The sealed door',
  siteId: 'pyramid',
  briefing: [
    'Until now the hidden things were emptier than the stone. This time the hidden thing is heavier: a slab of granite that seals the Grand Gallery from wall to wall, like a door. The door is invented for the game.',
    'A door stops more muons than the empty gallery it fills, so it shows as a deficit: magenta. When you place your marker, switch it to "Something dense". It starts on "Empty space", and a marker of the wrong kind in the right place does not count.',
    'There is also an air pocket in the rock near the gallery. It shows as cyan. Do not take it for the door.',
    "The Grand Gallery is on the drawings, so one telescope is enough: its line of sight meets the gallery at one place. Four spots are on offer, and they do not all see the door equally well.",
  ],
  goal: 'Find the door across the Grand Gallery and mark it as something dense.',
  hints: [
    'Magenta means fewer muons than expected: something denser than what the drawings show.',
    'The door is across the Grand Gallery. Find where along the gallery the magenta patch lies.',
    "The passage to the Queen's Chamber is too far from the door: in two weeks it shows nothing above the speckle. The Queen's Chamber spot that looks straight up has the door at the edge of its view and is slower than the other two.",
    "The spot in the Grand Gallery is the closest, but it looks along the gallery, so it says less sharply where along it the door is. The Queen's Chamber spot aimed north looks across the gallery and places the door more sharply.",
    'The door is about 7 m east and 16 m north of the middle of the pyramid, and 39 m up. The cyan patch is the air pocket, not the door. Remember to switch the marker to "Something dense".',
  ],
  lesson: "Colors mean something: cyan is emptier than expected, magenta is denser, and a marker must say which. A passage on the drawings is a line you can lean on: one telescope's line of sight meets it at one point, so depth is no longer a guess, provided the telescope looks across the passage and not along it.",
  secrets: [GRANITE_DOOR, box('air-pocket', [-4, 44, -22], [5, 4, 5], 'air', 'air pocket')],
  pads: ['queen', 'queen-north', 'corridor', 'gallery'],
  maxDetectors: 1,
  sizes: ['small', 'standard'],
  parDetectorDays: 12,
  weather: false,
  barometer: NO_BAROMETER,
  meter: 'after',
  answer: { kind: 'locate', targetId: 'granite-door', sign: 'dense', toleranceM: 2.5, preciseM: 2.5 },
};

const howManyRooms: LevelDef = {
  id: 'how-many-rooms',
  order: 10,
  title: 'How many rooms?',
  siteId: 'block',
  briefing: [
    'Back at the test block. The quarry workers say it holds more than one hidden room, and nobody has counted them. All the rooms are invented for the game.',
    'Each telescope marks the strong patches in its picture and draws a sight line to each. A patch is a direction, not a room: two rooms one behind the other make one patch from one side, and two patches from another. A room shows itself where a sight line from one telescope crosses a sight line from the other.',
    'Chance makes patches too. A chance patch is weak, comes and goes as you count, and shows in one telescope only. A real room grows as you count and shows in both telescopes, where the lines cross.',
  ],
  goal: 'How many rooms are hidden in the block?',
  hints: [
    'Use two telescopes, one in the middle of the trench and one in the yard, south of the block. One telescope can only give a minimum.',
    'Look at the sight lines in the 3D view. Count the places where a line from one telescope crosses a line from the other.',
    'A patch that only one telescope shows, or that fades as you count, is chance. Count for about five days before you count rooms.',
    'The telescope in the middle of the trench marks fewer patches than the one in the yard, because two of the rooms lie one behind the other as it sees them.',
  ],
  lesson: 'A real room grows as you count and shows in both telescopes, where their sight lines cross; a chance patch is weak, comes and goes, and shows in one only. And a patch is a direction, not a room: two rooms in a row make one patch, so the count from one telescope is the least there can be.',
  secrets: [
    box('room-a', [0.5, 9.5, 0.5], [3, 3, 3], 'air', 'hidden room'),
    box('room-b', [-0.5, 26.5, -0.5], [3, 3, 3], 'air', 'hidden room'),
    box('room-c', [12.5, 17.5, -3], [3, 3, 3], 'air', 'hidden room'),
  ],
  pads: ['trench-mid', 'yard'],
  maxDetectors: 2,
  sizes: ['large'],
  parDetectorDays: 12,
  weather: false,
  barometer: NO_BAROMETER,
  meter: 'after',
  answer: {
    kind: 'choose',
    question: 'How many rooms are hidden in the block?',
    options: [
      { id: 'one', label: 'One room' },
      { id: 'two', label: 'Two rooms' },
      { id: 'three', label: 'Three rooms' },
    ],
    correct: 'three',
  },
};

const thickRock: LevelDef = {
  id: 'thick-rock',
  order: 11,
  title: 'Thick rock, patient count',
  siteId: 'pyramid',
  briefing: [
    'Near the top of the pyramid, high above everything on the drawings, a small chamber may be hidden. It is invented for the game.',
    'It is a long way up. More than 100 m of limestone lies over your head, so far fewer muons arrive than under the test block, and the chamber is small.',
    'A telescope twice as wide has four times the area and counts four times as many muons in a day, and every telescope costs the same per day. The picture sharpens only as the square root of the days: four times as long, twice as clear.',
  ],
  goal: 'Mark the hidden chamber.',
  hints: [
    'Use the largest telescopes you can: they cost no more days.',
    'Use two telescopes in different places, and be patient. A week gives a first guess at best, and it still moves. Wait until both pictures show the patch and the guess stops moving: a month or so.',
    "Put one in the Queen's Chamber and one in the Grand Gallery, and look where the sight lines cross.",
    'The chamber is high above the passages, west of them and north of the middle of the pyramid, about 74 m above the base.',
  ],
  lesson: 'The count rate sets the time. Through thick rock few muons arrive, and the picture sharpens only as the square root of the days, so a small thing under much rock takes weeks. Bigger telescopes shorten the wait; nothing else does.',
  secrets: [box('summit-chamber', [-6, 74, -8], [4, 4, 4], 'air', 'hidden chamber')],
  pads: ['queen', 'gallery'],
  maxDetectors: 2,
  sizes: ['small', 'standard', 'large'],
  parDetectorDays: 96,
  weather: false,
  barometer: NO_BAROMETER,
  meter: 'after',
  answer: { kind: 'locate', targetId: 'summit-chamber', sign: 'void', toleranceM: 4, preciseM: 4 },
};

/** Levels 9 to 11, in campaign order. */
export const CHAPTER2: LevelDef[] = [sealedDoor, howManyRooms, thickRock];
