// The campaign (architecture section 5): eight levels, one idea each. Every hidden body here is
// invented for the game; where a level is inspired by a real discovery, its text says so.
//
// `parDetectorDays` is about 1.5 times what the scripted analyst of tests/sites/analyst.ts needs
// on the level's own seed (FNV-1a of the level id) with the best telescopes the level allows; the
// numbers are checked by tests/sites/solvable.test.ts and must be re-measured when a site, a body
// or the engine changes. The analyst looks at 1, 2, 4, 8 ... days, so its need is coarse.
//
// Sources for the two discoveries mentioned in the texts:
//   K. Morishima et al., "Discovery of a big void in Khufu's Pyramid by observation of cosmic-ray
//   muons", Nature 552, 386 (2017).
//   S. Procureur et al., "Precise characterization of a corridor-shaped structure in Khufu's
//   Pyramid by observation of cosmic-ray muons", Nature Communications 14, 1144 (2023).
import type { Body, LevelDef } from '../contracts';
import { box, shaft } from './shapes';

const NO_BAROMETER = { toggle: false, offByDefault: false } as const;

const testBlock: LevelDef = {
  id: 'test-block',
  order: 1,
  title: 'The hidden room',
  siteId: 'block',
  briefing: [
    'Muons are small charged particles made high in the air when cosmic rays from space strike it. They rain down all the time. About one goes through the palm of your hand every second.',
    'Rock stops some of them. The more rock a muon has to cross, the less likely it is to get through. A muon telescope notes the direction of each muon that reaches it. The map of those directions is a radiograph, like an X-ray of everything above the telescope.',
    'This limestone block has a trench under it, and someone has hidden a room inside. Put the telescope in the trench, let it count, and watch the picture form.',
    'Reading the colors: cyan means more muons than solid stone would give, so something there is emptier. Magenta means fewer, so something is denser. The top of the picture is north and its right side is west, as if you lay on your back with your head to the north.',
  ],
  goal: 'Find the hidden room. The old drawings put its middle 18 m above the ground.',
  hints: [
    'Count for a few days, then look at the "excess" picture. A bright cyan patch means extra muons.',
    'The patch gives a direction from your telescope, not a distance. The drawings give the missing piece: the height is 18 m.',
    'From the middle of the trench, the patch is above and left of the center of the picture: north and east of you.',
    'Put the marker 18 m up, about 4 m east and 3 m north of the middle of the block.',
  ],
  lesson: 'A muon telescope sees direction. Extra muons mean less rock that way. One view plus one outside fact, here the height, pins the place down.',
  secrets: [box('room', [4, 18, -3], [3, 2.5, 3], 'air', 'hidden room')],
  pads: ['trench-mid', 'trench-west', 'trench-east'],
  maxDetectors: 1,
  sizes: ['standard'],
  parDetectorDays: 3,
  weather: false,
  barometer: NO_BAROMETER,
  meter: 'after',
  answer: { kind: 'locate', targetId: 'room', sign: 'void', toleranceM: 1.5, preciseM: 1.5 },
};

/** Tilted like the Grand Gallery, and with about its cross-section. */
const BIG_VOID: Body = {
  id: 'big-void',
  shape: { kind: 'box', center: [7, 61, -16], size: [2.1, 8, 30], pitch: (26.3 * Math.PI) / 180 },
  material: 'air',
  label: 'hidden void',
};

const bigVoid: LevelDef = {
  id: 'big-void',
  order: 2,
  title: 'The big void',
  siteId: 'pyramid',
  briefing: [
    "In 2017 a team of physicists using muon detectors reported a large hidden space in Khufu's Pyramid, at least 30 m long. This level is a game inspired by that find, played in a simplified model of the pyramid.",
    "You are in the Queen's Chamber, about 21 m above the base. More than 100 m of limestone is over your head, so far fewer muons arrive than under the test block. Pictures here take days, not minutes.",
    'The rooms and passages already on the drawings are part of what is expected. The "excess" picture shows only what the drawings do not know about.',
  ],
  goal: 'Which way from your telescope is the hidden space?',
  hints: [
    'One day is too noisy here. Count for a few days: the streak is clear by about day 4 to 6.',
    'Each time you double the days, the picture gets clearer. Look again when it stops changing.',
    'Look at the "excess" picture. Its top is north and its right side is west.',
    'The cyan streak lies above the center of the picture: that is toward the north.',
  ],
  lesson: "One telescope gives a direction: up and to the north, over the Grand Gallery. The space reported in 2017 is above the gallery too, with a cross-section like the gallery's (Morishima et al., Nature 552, 386). How high a thing is takes a second viewpoint.",
  secrets: [BIG_VOID],
  pads: ['queen'],
  maxDetectors: 1,
  sizes: ['standard'],
  parDetectorDays: 6,
  weather: false,
  barometer: NO_BAROMETER,
  meter: 'after',
  answer: {
    kind: 'choose',
    question: "Where is the extra emptiness, seen from the Queen's Chamber?",
    options: [
      { id: 'zenith', label: "Straight up, right over the Queen's Chamber" },
      { id: 'north', label: 'Up and to the north, over the Grand Gallery' },
      { id: 'south', label: "Up and to the south, over the King's Chamber" },
      { id: 'west', label: 'Up and to the west, in what the drawings show as solid stone' },
    ],
    correct: 'north',
  },
};

const howFarUp: LevelDef = {
  id: 'how-far-up',
  order: 3,
  title: 'How far up?',
  siteId: 'pyramid',
  briefing: [
    'This hidden chamber is invented for the game. Somewhere above you there is one, and this time you must say exactly where, including how high.',
    'One telescope tells you which way a hole lies, but not reliably how far away it is: a small hole near you and a larger one farther off make much the same patch. Two telescopes in different places give two lines, and where they cross is the object. This is triangulation.',
    "You may use the Queen's Chamber and a spot halfway up the Grand Gallery, north of it and higher. Look at the sight lines in the 3D view.",
  ],
  goal: 'Mark the chamber, at the right height.',
  hints: [
    "Put one telescope in the Queen's Chamber and one in the Grand Gallery, and count with both.",
    'Look at the sight lines in the 3D view. Look for the place where the two beams cross.',
    'Look at the 3D picture. A single view draws a long streak; two views narrow it to a spot.',
    'Put the marker on the spot, or where the two beams cross.',
    'The chamber is west of the passages, a little north, about 55 m above the base.',
  ],
  lesson: 'Two views cross at the object. The farther apart the viewpoints, the better the depth is pinned down.',
  secrets: [box('upper-chamber', [-14, 55, -14], [7, 6, 7], 'air', 'hidden chamber')],
  pads: ['queen', 'gallery'],
  maxDetectors: 2,
  sizes: ['standard'],
  parDetectorDays: 24,
  weather: false,
  barometer: NO_BAROMETER,
  meter: 'after',
  answer: { kind: 'locate', targetId: 'upper-chamber', sign: 'void', toleranceM: 4, preciseM: 4 },
};

const narrowPassage: LevelDef = {
  id: 'narrow-passage',
  order: 4,
  title: 'The narrow passage',
  siteId: 'pyramid',
  briefing: [
    'Above the entrance on the north face is a set of large stones laid as chevrons. Muon teams found a short corridor behind them, and in 2023 measured it: about 9 m long and 2 m wide and high (Procureur et al., Nature Communications 14, 1144).',
    'The corridor in this game is a model of that find, not a survey of it. It is small, so it makes a small patch and needs a good many muons.',
    'Both spots are in the descending passage, about 12 m apart along one north-south line. Their sight lines cross at a shallow angle, so they fix the direction well and the height only roughly. The passage is about 1 m wide: the small and standard telescopes fit, the large one does not.',
  ],
  goal: 'Mark the corridor to within a few meters.',
  hints: [
    'Use both spots in the descending passage.',
    'Look for a small cyan stripe running from top to bottom of the picture, that is, north to south.',
    'Two spots in nearly one line cannot fix depth. The 3D spot can sit a few meters above or beside the corridor, so trust where the sight lines point more than how high the spot is.',
    'The corridor is level, in line with the passages: about 7 m east and 88 m north of the middle of the pyramid, and 23 m up, just inside the north face.',
  ],
  lesson: 'A small hole is a small patch of sky. It takes enough muons in that patch to see it, and viewpoints that are not in one line to place it: two spots in nearly one line leave the depth a few meters uncertain.',
  secrets: [box('north-corridor', [7, 23, -88.5], [2, 2, 9], 'air', 'hidden corridor')],
  pads: ['desc-high', 'desc-low'],
  maxDetectors: 2,
  sizes: ['small', 'standard'],
  parDetectorDays: 6,
  weather: false,
  barometer: NO_BAROMETER,
  meter: 'after',
  answer: { kind: 'locate', targetId: 'north-corridor', sign: 'void', toleranceM: 3.5, preciseM: 5 },
};

const rumor: LevelDef = {
  id: 'rumor',
  order: 5,
  title: 'The rumor',
  siteId: 'mine',
  briefing: [
    'An old mine in the hills of northern Nevada, 1700 m above sea level. A prospector swears there is a second chamber hidden in the rock above the tunnel, a little way in from the portal.',
    'He may be right and he may be wrong. "Nothing there" is a real result, and a survey has to be able to give it.',
    'Air has weight, and muons have to cross it. When the air pressure is high, a few fewer muons arrive; when it is low, a few more. This level replays a real record of daily air pressure from the RHACO citizen observatory in northern Nevada. Near the portal there is little rock, so the effect is easy to see.',
    'The barometer correction, which allows for the pressure in what is expected, starts switched off. Watch what happens when you switch it on.',
  ],
  goal: 'Is there a hidden chamber? Say so, either way.',
  hints: [
    'Use both telescopes and count for several days. Compare the muons counted with the muons expected.',
    'If a whole picture leans toward cyan or magenta, suspect the sky before you suspect the rock. Switch the barometer correction on.',
    'A blip in one picture is not a room. A real room shows at the same place from two viewpoints, and gets stronger the longer you count. Check the sight lines and the 3D picture. Moving the marker about always finds a few sigma by chance, and without the barometer correction the weather alone can give a large number.',
    'There is nothing there.',
  ],
  lesson: 'Muon counts rise and fall with the air pressure, so correct for it before you call a signal. Even then, looking at thousands of pixels turns up a few blips by chance. A real room shows at the same place from two viewpoints and keeps growing as you count. When neither happens, the right answer is that there is nothing.',
  secrets: [],
  pads: ['adit', 'mouth'],
  maxDetectors: 2,
  sizes: ['large'],
  parDetectorDays: 12,
  weather: true,
  barometer: { toggle: true, offByDefault: true },
  meter: 'live',
  answer: { kind: 'nothing' },
};

const lostStope: LevelDef = {
  id: 'lost-stope',
  order: 6,
  title: 'The lost stope',
  siteId: 'mine',
  briefing: [
    'Miners dig out ore in rooms called stopes. One stope in this hill was left off the maps.',
    'There is also a lens of heavy sulfide ore that was never mined. Both change the muon count, in opposite ways. The company wants the empty room found before it drills.',
    'The telescope spots are listed from the portal inwards, each with its distance from the portal along the tunnel.',
  ],
  goal: 'Mark the empty stope, not the ore.',
  hints: [
    'Emptier shows cyan. Denser shows magenta.',
    'A telescope sees only the rock near it: about as far to each side as the rock is thick over it. Two spots at the two ends of the tunnel have nothing in common. Choose two that share the same rock, and are far enough apart to cross their sight lines.',
    'The empty stope is about 20 m above the tunnel floor, about 60 m in from the portal, and a few meters south of the tunnel.',
    'Use the spots 45 m and 63 m in from the portal. The magenta patch is the ore: leave it.',
  ],
  lesson: 'The sign tells a cavity from a body of ore: more muons than expected means less rock in the way, fewer means denser rock.',
  secrets: [
    box('lost-stope', [14, 20, 7], [6, 4, 8], 'air', 'lost stope'),
    { id: 'ore-lens', shape: { kind: 'ellipsoid', center: [28, 19, -9], radii: [5.5, 3.5, 5] }, material: 'ore', label: 'ore lens' },
  ],
  pads: ['mouth', 'junction', 'crosscut', 'face'],
  maxDetectors: 2,
  sizes: ['small'],
  parDetectorDays: 12,
  weather: false,
  barometer: NO_BAROMETER,
  meter: 'after',
  answer: { kind: 'locate', targetId: 'lost-stope', sign: 'void', toleranceM: 3, preciseM: 3 },
};

const openPipe: LevelDef = {
  id: 'open-pipe',
  order: 7,
  title: 'Is the pipe open?',
  siteId: 'cone',
  briefing: [
    'A cinder cone is a heap of loose volcanic rock around the pipe that fed the eruption. Is the pipe under this crater still open, or has it filled with solid basalt? Walking on it will not tell you. Muons coming in from the side can.',
    'Set telescopes on the ground beside the cone, tilted toward it. In these sideways pictures the top is up, toward the summit.',
    'The expected picture assumes the throat holds the same cinder as the rest of the cone. Far fewer muons come from near the horizon than from overhead, so be patient, and do not trust the first colors you see.',
  ],
  goal: 'Find out what is inside the pipe.',
  hints: [
    'Keep the tilt that is offered: it covers the cone from the ground to the summit.',
    'Look for color down the middle of the cone, and compare high up with low down.',
    'There is more than one color, and the weaker one takes longer to show.',
    'Cyan high up means open space; magenta low down means something denser than cinder.',
  ],
  lesson: 'Muography works sideways too. The sign of the signal tells open space from a dense plug, even within one structure, and the weaker signal needs more time.',
  secrets: [
    shaft('pipe-plug', 0, 0, 0, 10, 4, 'basalt', 'basalt plug'),
    shaft('pipe-open', 0, 0, 10, 18, 4, 'air', 'open pipe'),
  ],
  pads: ['east', 'south'],
  maxDetectors: 2,
  sizes: ['standard', 'large'],
  parDetectorDays: 12,
  weather: false,
  barometer: NO_BAROMETER,
  meter: 'after',
  answer: {
    kind: 'choose',
    question: 'What is inside the pipe?',
    options: [
      { id: 'open', label: 'It is open: empty all the way down' },
      { id: 'plugged', label: 'It is plugged: solid basalt all the way up' },
      { id: 'open-over-plug', label: 'It is open at the top and plugged lower down' },
      { id: 'plug-over-open', label: 'It is plugged at the top and hollow below' },
    ],
    correct: 'open-over-plug',
  },
};

const sealedVault: LevelDef = {
  id: 'sealed-vault',
  order: 8,
  title: 'What is in the vault?',
  siteId: 'vault',
  briefing: [
    'A concrete store has four sealed bays. Inspectors need to know whether one of them holds something very dense, such as a lead-shielded cask, without opening anything. Muon imaging has been studied as a way to check sealed containers.',
    'A service duct runs under the bays. You have two telescopes and may move them. A moved telescope starts counting again from zero. A telescope sees only what is within about one bay-width of it, and to place something in 3D, two telescopes must both see it.',
    'The cask may not be the only heavy thing stored here, so do not stop at the first magenta patch.',
  ],
  goal: 'Mark the dense cask.',
  hints: [
    'Dense things stop muons: look for magenta.',
    'A telescope sees only the bays near it. Two telescopes in the duct can between them cover all four bays.',
    'Casks stand on the floor of a bay, so their middle is about 4.5 m up on the Height slider (the duct floor is 0 m). Lead stops far more muons than a stack of concrete, so the deeper patch is the cask.',
    'The cask is in the third bay from the west, toward the south wall.',
    'To place it in 3D, put one telescope in the duct under the wall west of that bay and the other under the bay itself: they see the cask from opposite sides, and their lines cross at it.',
  ],
  lesson: 'Muons can look inside a closed structure. Dense material casts a shadow, and how deep the shadow is says how much material is in the way.',
  secrets: [
    shaft('cask', 3.25, 2.5, 3.2, 5.6, 1.1, 'lead', 'dense cask'),
    box('block-stack', [-8.75, 4.1, -2], [2.5, 1.8, 2.5], 'concrete', 'stack of concrete blocks'),
  ],
  pads: ['duct-1', 'duct-2', 'duct-3', 'duct-4', 'duct-5'],
  maxDetectors: 2,
  sizes: ['small', 'standard'],
  parDetectorDays: 6,
  weather: false,
  barometer: NO_BAROMETER,
  meter: 'after',
  answer: { kind: 'locate', targetId: 'cask', sign: 'dense', toleranceM: 1, preciseM: 1.2 },
};

/** Campaign order 1..8. */
export const LEVELS: LevelDef[] = [testBlock, bigVoid, howFarUp, narrowPassage, rumor, lostStope, openPipe, sealedVault];
