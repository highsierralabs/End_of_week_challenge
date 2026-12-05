// PURPOSE: Smoke check: frame time at the desktop tier with a hole filling about a third of the
//          picture's height (TON 618 with its disk, from 33 M at a 50 degree field). Prints the
//          median and the 90th percentile of the page's own frame intervals and what the
//          pipeline reports; asserts only with a wide margin.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only frametime`.
// OUTPUT:  frame intervals in milliseconds, the GPU time, the lens resolution scale.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//
// The one thing to know before changing anything: the target is 16.7 ms (60 frames a second,
// architecture.md section 10), but the gate runs on a machine that other jobs may be using, and
// headless Chromium paces frames its own way. So 16.7 ms is printed as the target and the check
// fails only above MAX_MEDIAN_MS, which catches a page that has fallen over (a shader
// recompiling every frame, a stall on a read-back), not one that is merely busy.
const TARGET_MS = 1000 / 60;
const MAX_MEDIAN_MS = 50;
const SAMPLE_MS = 2500;

export const check = {
  id: 'frametime',
  where: ['desktop'],
  needs: ['lens'],
  async run(t) {
    const { page, hook } = t;
    await hook.load('known-ton-618');
    const hole = (await hook.scene()).bodies.find((b) => b.kind === 'blackhole');
    await hook.probe('lookAt', { target: hole.id, distance: 33 * hole.mass, azimuth: 0.5, elevation: 0.3, fovY: (50 * Math.PI) / 180 });
    await hook.frames(30);
    const gaps = await page.evaluate((ms) => new Promise((resolve) => {
      const out = [];
      let last = 0;
      const t0 = performance.now();
      const tick = (now) => {
        if (last) out.push(now - last);
        last = now;
        if (now - t0 < ms) requestAnimationFrame(tick); else resolve(out);
      };
      requestAnimationFrame(tick);
    }), SAMPLE_MS);
    gaps.sort((a, b) => a - b);
    const median = gaps[Math.floor(gaps.length / 2)] ?? Infinity;
    const p90 = gaps[Math.floor(gaps.length * 0.9)] ?? Infinity;
    const stats = await hook.probe('stats');
    t.check(median <= MAX_MEDIAN_MS, `frame time at the ${stats.tier} tier: median ${median.toFixed(1)} ms, 90th percentile ${p90.toFixed(1)} ms over ${gaps.length} frames (target ${TARGET_MS.toFixed(1)}; fails above ${MAX_MEDIAN_MS})`);
    t.note(`frametime: GPU ${Number(stats.gpuMs).toFixed(2)} ms a frame, ${stats.width} by ${stats.height}, lens ${stats.lensWidth} by ${stats.lensHeight} (scale ${Number(stats.lensScale).toFixed(2)}), at most ${stats.maxSteps} steps a ray`);
  },
};
