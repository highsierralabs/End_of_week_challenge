// The ready-made scenes of the catalog (plan T10). The registry finds this file by its name
// (src/registry/scenarios.ts) and the catalog panel lists what it exports; nothing else has to
// be told that a scenario exists.
//
// The one thing to know before changing anything: every number in a caption or a blurb below is
// a statement about what the scene does, and tests/scenarios checks each one against the scene
// itself: the dates, the distances, the times at the scene's own warp. Change a parameter in
// solar.ts or orbits.ts and the text here must change with it, or those tests fail. The texts
// of the known black holes are assembled in known.ts from plan T09's data and the choices made
// there.
import { type ScenarioDef } from '../contracts/scenario';
import { type Scene } from '../contracts/scene';
import { type DiskSpec } from '../contracts/physics';
import { DEG, START_DATE_TEXT, defaultView, sceneOf, viewFrom } from './helpers';
import { DISK_OUTER_M, DISPLAY_KELVIN, ILLUSTRATIVE_MDOT, knownHoleScenarios } from './known';
import { aimThroughField } from './sky';
import { buildCloseOrbit, buildSStars } from './orbits';
import { buildIntruder, buildJupiterAsHole, buildKuiperHole, buildSolarSystem, buildSunAsHole } from './solar';

/** Mass of the hole "Build your own" starts from, solar masses: the value plan T10 names. */
export const OWN_HOLE_MASS = 10;

/**
 * The disk "Build your own" starts with (QA rev, 2026-12-05): the known holes' illustrative thin
 * disk. A hole alone on a dark sky showed a first-time visitor nothing but black; the editor turns
 * the disk off.
 */
export const OWN_DISK: DiskSpec = { mdot: ILLUSTRATIVE_MDOT, outer: DISK_OUTER_M, displayKelvin: DISPLAY_KELVIN.stellar };
/** The view's angle from the spin axis, degrees: low enough to see the top of the disk, high enough that the light bent over the hole shows as a hump. */
export const OWN_VIEW_DEG = 75;

/** One hole of ten solar masses with no spin and a thin disk, for a visitor to change; the camera looks through a rich star field. */
export function buildYourOwn(): Scene {
  const bodies = [{ id: 'hole', kind: 'blackhole', name: 'Black hole', mass: OWN_HOLE_MASS, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: OWN_DISK } as const];
  const polar = OWN_VIEW_DEG * DEG;
  const { azimuth } = aimThroughField(polar);
  return sceneOf('Your own black hole', bodies, 'hole', viewFrom({ target: 'hole', distance: 3 * DISK_OUTER_M * OWN_HOLE_MASS, polar, azimuth }), defaultView(bodies));
}

/** The scenes that are not a known black hole. Warps are simulation seconds per wall second, on the time bar's 1, 2, 5 ladder. */
const setPieces: ScenarioDef[] = [
  {
    id: 'build-your-own',
    title: 'Build your own',
    caption: 'One black hole of 10 solar masses with a disk of glowing gas. Change anything.',
    blurb: 'A black hole of 10 solar masses with no spin, and a thin disk of gas round it, fed at a tenth of the Eddington rate: an illustration, as for the known holes. You look at it from 75 degrees off its axis, through the star clouds of Sagittarius. In the editor, give it a spin, turn the disk off to see the hole bend the starlight alone, throw stars and planets at it, or add a second hole. Time starts slowed down a thousand times: this close to so small a hole, an orbit takes about a hundredth of a second.',
    group: 'build',
    order: 0,
    needs: [],
    warp: 1e-3,
    build: buildYourOwn,
  },
  {
    id: 'solar-system',
    title: 'The solar system',
    caption: `The Sun and its planets on ${START_DATE_TEXT}. The scene to compare the others with.`,
    blurb: `The Sun and the planets from Mercury to Pluto where they stood on ${START_DATE_TEXT}, each pulled by all the others. A year passes in about three seconds. Nothing dramatic happens, and that is the point: open one of the other solar-system scenes and compare. The body called Earth is the Earth and the Moon taken as one.`,
    group: 'solar-system',
    order: 100,
    needs: [],
    warp: 1e7,
    build: buildSolarSystem,
  },
  {
    id: 'sun-black-hole',
    title: 'The Sun becomes a black hole',
    caption: 'Swap the Sun for a black hole of the same mass. The planets do not notice.',
    blurb: 'The Sun is replaced by a black hole of exactly its mass, about 6 km across. The planets carry on as before: a black hole pulls no harder than anything else of the same mass, and from this far away its gravity is the Sun\'s. Run this scene beside the undisturbed one and the planets stay in step: in this build\'s test their paths agree to better than a part in a million after ten years. The sky would go dark and the planets cold; the orbits would not change.',
    group: 'solar-system',
    order: 110,
    needs: [],
    warp: 1e7,
    build: buildSunAsHole,
  },
  {
    id: 'intruder',
    title: 'An intruder in the solar system',
    caption: 'A black hole of 10 solar masses flies through at 30 km/s. It passes the Sun after about 40 seconds.',
    blurb: 'A black hole ten times as heavy as the Sun comes in from about 50 au, on a path tilted 30 degrees to the planets\' plane, at 30 km/s before the Sun\'s pull speeds it up. Six years after the start, about 40 seconds at this scene\'s speed, it passes about 8 au from the Sun, inside Saturn\'s orbit. It is about 60 km across, far too small to see: follow its label and its trail. Watch the Sun itself be pulled off its place, and see which planets it manages to keep: in this build\'s test it leaves with the four inner ones and loses the other five. The hole is not a real object.',
    group: 'solar-system',
    order: 120,
    needs: [],
    warp: 5e6,
    build: buildIntruder,
  },
  {
    id: 'jupiter-black-hole',
    title: 'A black hole in Jupiter\'s place',
    caption: 'A hole as heavy as the Sun on Jupiter\'s orbit: the solar system becomes a double star.',
    blurb: 'Jupiter is replaced by a black hole about a thousand times heavier, one solar mass, on the same orbit. Now the Sun and the hole circle each other about every eight and a half years, and every planet has two masters. In this build\'s test Mercury, Venus and the Earth are still circling the Sun a century later; Mars and the planets from Saturn outward do not keep their old orbits. Which of them goes where depends on the smallest details, as in any crowded system: run it and see. The hole is not a real object.',
    group: 'solar-system',
    order: 130,
    needs: [],
    warp: 1e7,
    build: buildJupiterAsHole,
  },
  {
    id: 'kuiper-black-hole',
    title: 'A black hole in the Kuiper belt',
    caption: 'A hole of a tenth of a solar mass on a wide orbit beyond Neptune. Slow trouble.',
    blurb: 'A black hole of a tenth of a solar mass, about a hundred Jupiters, circles the Sun between 48 and 72 au on an orbit tilted 20 degrees. Nothing happens quickly: one of its orbits takes about 440 years, so about 16 years pass each second here. Watch Neptune and Pluto: pass after pass their orbits are pulled out of shape, while Jupiter and Saturn barely notice. The four inner planets are left out so that centuries can pass in seconds. The hole is not a real object.',
    group: 'solar-system',
    order: 140,
    needs: [],
    warp: 5e8,
    build: buildKuiperHole,
  },
  {
    id: 's-stars',
    title: 'The stars around Sagittarius A*',
    caption: 'Eight stars on their measured orbits round the black hole at the centre of our galaxy.',
    blurb: `The black hole at the centre of the Milky Way and eight stars whose orbits round it have been measured, where they stand on ${START_DATE_TEXT}. You look from our side: north is up and east is to the left, as on a star chart. The star S2 goes round in about 16 years, about 25 seconds here, and next swings past the hole in 2034. Each drawn ellipse is the orbit a star would keep under Newton's gravity; its trail is where it really goes. S2's ellipse turns by about a fifth of a degree each orbit, as general relativity predicts. The stars' own masses and sizes are not in this build's data, so each is drawn as the same typical hot star. The hole's spin is not measured and is left at zero in this scene.`,
    group: 'orbits',
    order: 200,
    needs: [],
    warp: 2e7,
    build: buildSStars,
  },
  {
    id: 'precessing-orbit',
    title: 'A precessing orbit close in',
    caption: 'A white dwarf loops round a fast-spinning hole, coming within about 10 gravitational radii.',
    blurb: 'A white dwarf on a tilted, stretched orbit round a black hole of a million solar masses that spins at 0.9 of the most a hole can. It starts at its closest point, about 10 gravitational radii or 15 million km from the centre, and swings out to about 38. Each loop takes a little over an hour, about 8 seconds here. The orbit never closes: each loop the closest point lands about 67 degrees further round, drawing a rosette, and the spin of the hole drags the tilted plane of the orbit round the spin axis by about 11 degrees a loop. Nothing here is added by hand: it is the path of a small body through the spinning hole\'s spacetime. The hole and the star are not real objects.',
    group: 'orbits',
    order: 210,
    needs: [],
    warp: 5e2,
    build: buildCloseOrbit,
  },
];

export const scenarios: ScenarioDef[] = [...knownHoleScenarios(), ...setPieces];
