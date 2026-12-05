// PURPOSE: Smoke check: the accretion disk's approaching side is the brighter one. Opens TON 618
//          (a spinning hole with a disk), puts the camera 80 degrees from the spin axis with the
//          picture's up along the spin, works out from the geometry alone which half of the
//          picture holds the gas coming towards the camera, and compares the light in the two
//          halves. Also: the picture is not black, not saturated, and has no bad texels.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only disk`.
// OUTPUT:  the brightness of the two halves and their ratio.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//
// The one thing to know before changing anything: what is asserted is the sign and a modest
// size of the asymmetry, in the tone-mapped 8-bit picture. Gas in a thin disk goes round with the
// hole's spin (prograde; Novikov and Thorne 1973, Page and Thorne 1974), so at a point p of the
// disk it moves along spin x p; the side whose gas moves towards the camera is brightened by the
// Doppler factor to a high power (g^4 for total brightness; Cunningham 1975). Plan T04 measured
// 30.7 times in linear brightness for spin 0.6 at 75 degrees and 8 M; tone mapping and the
// camera's exposure squeeze that to a far smaller ratio of 8-bit sums, so the bound below is set
// from what this picture gives with a wide margin: 5.61, 3.96 and 3.29 at 8, 12 and 17 M on
// 2026-12-04, with bloom off, the exposure 2.4 stops down and 90 frames for the automatic
// exposure to settle (with 4 frames it read 3.46, 3.26 and 2.98). With the Doppler sign flipped
// in the shader on purpose it read 0.18, 0.25 and 0.30, which no margin hides.
import { cross, dot, norm, poseFacing } from '../geometry.mjs';
import { brightness, captureFrame } from '../image.mjs';

/** The approaching half must hold at least this many times the receding half's light (8-bit sums). */
const MIN_RATIO = 2;
const INCLINATION = (80 * Math.PI) / 180;
/** Where on the middle row the two sides are compared, gravitational radii from the hole on screen. */
const OFFSETS_M = [8, 12, 17];

/** Mean of R + G + B (0 to 765) over a box: the channels that are not yet clipped still show the difference. */
function channelSum(frame, box) {
  let sum = 0;
  let n = 0;
  for (let y = Math.floor(box.y0); y < Math.ceil(box.y1); y++) {
    for (let x = Math.floor(box.x0); x < Math.ceil(box.x1); x++) {
      const i = 4 * (y * frame.width + x);
      sum += frame.data[i] + frame.data[i + 1] + frame.data[i + 2];
      n++;
    }
  }
  return sum / Math.max(1, n);
}
const WIDTH = 640;
const HEIGHT = 400;

export const check = {
  id: 'disk',
  where: ['desktop'],
  needs: ['lens'],
  async run(t) {
    const { page, hook } = t;
    await hook.load('known-ton-618');
    const scene = await hook.scene();
    const hole = scene.bodies.find((b) => b.kind === 'blackhole' && b.disk && norm(b.chi) > 0.1);
    if (!t.check(Boolean(hole), `TON 618 opens with a spinning hole and a disk (${scene.bodies.length} bodies)`)) return;

    // Far enough that the whole disk is in the picture, close enough that it fills it.
    const outer = hole.disk.outer;
    const distanceM = 3 * outer;
    const fovY = 2 * Math.atan((1.15 * outer) / (distanceM * (WIDTH / HEIGHT)));
    // In the settings, as a visitor would: no bloom and no decorative pattern (they would mix
    // light between the two sides), and the exposure 2.4 stops down so that the bright side is
    // not clipped at 255 (three presses of Page Down on a -4 to +4 stop slider).
    await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
    for (const name of ['Bloom', 'Disk pattern']) {
      const sw = page.getByRole('switch', { name: new RegExp(`^${name}`) }).first();
      if ((await sw.getAttribute('aria-checked')) === 'true') await sw.click();
    }
    const exposure = page.getByRole('slider', { name: 'Exposure', exact: true }).first();
    await exposure.focus();
    for (let i = 0; i < 3; i++) await exposure.press('PageDown');
    await page.keyboard.press('Escape');
    const view = (await hook.scene()).view;
    t.check(view.bloom === false && view.diskTexture === false && view.exposureTrim < -2, `the settings dialog turned bloom and the disk pattern off and the exposure down (${view.exposureTrim} stops)`);

    const { pose, right, back } = poseFacing({ target: hole.id, axis: hole.chi, inclination: INCLINATION, distance: distanceM * hole.mass, fovY });
    await hook.probe('pose', pose);
    // The automatic exposure follows the picture over many frames; let it settle on this view.
    await hook.frames(90);

    // Gas at a point p of the disk moves along spin x p. At p on the picture's right, it comes
    // towards the camera when that velocity has a part along `back` (which points at the camera).
    const towards = dot(cross(hole.chi, right), back);
    const approachingLeft = towards < 0;
    const frame = await captureFrame(page, WIDTH, HEIGHT);
    const all = brightness(frame);
    // Small boxes on the picture's middle row at the same distance either side of the hole, as
    // plan T04 compared them: the disk crosses that row on both sides at these offsets.
    const perM = HEIGHT / (distanceM * 2 * Math.tan(fovY / 2));
    const level = (x) => channelSum(frame, { x0: x - 2, y0: HEIGHT / 2 - 2, x1: x + 3, y1: HEIGHT / 2 + 3 });
    const pairs = OFFSETS_M.map((m) => {
      const dx = m * perM;
      const [l, r] = [level(WIDTH / 2 - dx), level(WIDTH / 2 + dx)];
      const [near, far] = approachingLeft ? [l, r] : [r, l];
      return { m, near, far, ratio: near / Math.max(far, 1e-6) };
    });
    const ok = pairs.every((p) => p.ratio >= MIN_RATIO);
    if (!ok) t.note(`picture kept at ${t.save('disk', frame)}`);
    t.check(ok, `the disk's approaching side (the ${approachingLeft ? 'left' : 'right'}) is brighter: ${pairs.map((p) => `${p.ratio.toFixed(2)} at ${p.m} M`).join(', ')} (at least ${MIN_RATIO})`);
    t.note(`disk: ${pairs.map((p) => `${p.near.toFixed(0)}/${p.far.toFixed(0)}`).join(', ')} (R+G+B of 765); spin ${norm(hole.chi).toFixed(2)}, 80 degrees, ${distanceM} M, field ${((fovY * 180) / Math.PI).toFixed(1)} degrees`);
    t.check(frame.badTexels === 0 && all.max > 100 && all.black < 0.98 && all.saturated < 0.05,
      `the disk picture is drawn and sane (brightest ${all.max}, ${(100 * all.saturated).toFixed(2)} percent saturated, ${(100 * all.black).toFixed(1)} percent black, ${frame.badTexels} bad texels)`);
  },
};
