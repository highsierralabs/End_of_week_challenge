// PURPOSE: Smoke check: the size of a black hole's shadow in the picture. Opens Sagittarius A*
//          from the catalog, takes its spin to 0 and its disk off through the editor, looks at it
//          from 1,000 M, and measures the dark patch in the lens pass's 'branch' debug picture
//          (every ray that is not captured has a colour there) against 2 sqrt(27) M.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only shadow`.
// OUTPUT:  the measured diameter in gravitational radii and its difference from 2 sqrt(27).
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//
// The one thing to know before changing anything: the tolerance. A hole without spin captures
// every ray whose impact parameter is under sqrt(27) M (Bardeen 1973, in "Black Holes", Les
// Houches; Chandrasekhar 1983 section 20), so seen from far away its shadow is 2 sqrt(27) M =
// 10.3923 M across. Plan T04 measured 10.3627 M for this camera at 1,000 M on the development
// GPU, 0.29 percent small, and its Float64 reference tracer gives the same edge (5.18065 M) for
// the same camera, which rides the time slices and so falls inwards (plan T04's words): the
// 0.29 percent belongs to the camera, not to an error. The check allows 1 percent: three times
// that offset, which leaves room for the pixel edge (a 190-pixel disc measured by its area is
// good to about 0.2 percent). A wrong constant shows: 27 taken as 25 moves the diameter by 3.8
// percent.
import { inspectBody, openFromCatalog, typeInto } from '../harness.mjs';
import { brightness, captureFrame, measureDark } from '../image.mjs';

/** 2 sqrt(27): the shadow's diameter in gravitational radii, spin 0, seen from far away. */
const WANT_M = 2 * Math.sqrt(27);
/** Allowed relative difference; see the header. */
const TOLERANCE = 0.01;
const DISTANCE_M = 1000;
/** A field of view of 1.6 degrees, as plan T04 measured it; the shadow is then about 190 pixels across in 512. */
const FOV_Y = (1.6 * Math.PI) / 180;
const SIZE = 512;

export const check = {
  id: 'shadow',
  where: ['desktop'],
  needs: ['catalog', 'editor', 'lens'],
  async run(t) {
    const { page, hook } = t;
    if (!(await hook.hasProbe('lensDebug', 'off'))) {
      t.check(false, "the shadow's size: the page has no 'lensDebug' probe, so the shadow cannot be told from the dark sky");
      return;
    }
    const id = await openFromCatalog(page, 'Sagittarius A*');
    let scene = await hook.scene();
    const hole = scene.bodies.find((b) => b.kind === 'blackhole');
    t.check(Boolean(hole), `the catalog opened Sagittarius A* (${id}, ${scene.bodies.length} bodies)`);
    if (!hole) return;

    // Spin 0 and no disk, by the editor's own fields, as a visitor would.
    await inspectBody(page, hole.name);
    await typeInto(page, page.getByRole('spinbutton', { name: 'Spin', exact: true }).first(), '0');
    if (hole.disk) {
      const fold = page.getByRole('button', { name: 'Accretion disk', exact: true }).first();
      if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
      await page.getByRole('switch', { name: /^Accretion disk/ }).first().click();
      await hook.settle();
    }
    scene = await hook.scene();
    const now = scene.bodies.find((b) => b.id === hole.id);
    const spin = Math.hypot(...now.chi);
    t.check(spin === 0 && now.disk === null, `the editor set the spin to 0 and the disk off (spin ${spin}, disk ${now.disk === null ? 'off' : 'on'})`);

    try {
      await hook.probe('lensDebug', 'branch');
      await hook.probe('lookAt', { target: hole.id, distance: DISTANCE_M * hole.mass, azimuth: 0.3, elevation: 0.4, fovY: FOV_Y });
      await hook.frames(3);
      const frame = await captureFrame(page, SIZE, SIZE);
      // The edge is where the picture is halfway between the shadow's middle and the background
      // (the frame's border): bloom spreads a little of the bright background over the shadow's
      // rim, so a fixed "black" threshold would cut the shadow short.
      const inside = brightness(frame, { x0: SIZE / 2 - 4, y0: SIZE / 2 - 4, x1: SIZE / 2 + 4, y1: SIZE / 2 + 4 }).mean;
      const border = brightness(frame, { x0: 0, y0: 0, x1: SIZE, y1: 8 }).mean;
      const threshold = (inside + border) / 2;
      const dark = measureDark(frame, { threshold });
      // Pixels per gravitational radius at the hole: a pixel spans 2 tan(fovY / 2) / height radians at the centre.
      const perM = SIZE / (DISTANCE_M * 2 * Math.tan(FOV_Y / 2));
      const diameterM = dark.diameter / perM;
      const off = (diameterM - WANT_M) / WANT_M;
      const roundness = dark.width / Math.max(1, dark.height);
      const centred = Math.hypot(dark.centerX - SIZE / 2, dark.centerY - SIZE / 2);
      const ok = dark.found && !dark.clipped && Math.abs(off) <= TOLERANCE && Math.abs(roundness - 1) < 0.02 && centred < 3;
      if (!ok) t.note(`picture kept at ${t.save('shadow', frame)}`);
      t.check(ok, `the shadow at spin 0 is ${diameterM.toFixed(4)} M across (2 sqrt(27) = ${WANT_M.toFixed(4)}; ${(100 * off).toFixed(2)} percent, ${100 * TOLERANCE} allowed; T04 measured -0.29 for this camera)`);
      t.note(`shadow: ${dark.area} pixels, ${dark.width} by ${dark.height}, edge at level ${threshold.toFixed(1)} (middle ${inside.toFixed(1)}, background ${border.toFixed(1)}), centre ${centred.toFixed(2)} pixels from the middle, ${perM.toFixed(2)} pixels per M, ${frame.badTexels} bad texels`);
    } finally {
      // The debug picture is page state, not scene state: the next check must not inherit it.
      await hook.probe('lensDebug', 'off');
    }
  },
};
