// PURPOSE: Record a short clip of the built site as a WebM video: dist/ served under
//          /ergosphere/, GPU Chromium, Playwright's own screen recorder. For review and for the
//          README (convert to a GIF elsewhere if one is wanted).
// USAGE:   npm run build && node scripts/clip.mjs [options]
//            --url <query>      appended to the site's address ("?tier=phone", "#s=...")
//            --scenario <id>    open this scenario through the hook first ("gw150914")
//            --seconds <s>      how long to record after the page is ready (default 6)
//            --size <WxH>       window and video size in CSS pixels (default 1280x720)
//            --out <file>       where the WebM goes (default shots/clip.webm; relative to Ergosphere/)
//            --port <n>         port for the local server (default 5293)
// OUTPUT:  one ASCII line: the file written, or what went wrong; exit 0 / 1.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//
// The one thing to know before changing anything: Playwright writes the video only when the
// browser context closes, and records from the moment the page opens, so the boot is in the
// clip; the file is moved to --out afterwards. The recorder captures the composited window at
// its own pace (about 25 frames a second), which is fine for review and not a measure of speed.
import { mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { startServer } from './serve.mjs';
import { GPU_ARGS, arrive, hookOf, launch, sleep, watch } from './smoke/harness.mjs';

const argv = process.argv.slice(2);
const flag = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] ?? '' : null; };
const root = join(import.meta.dirname, '..');
const out = flag('--out') ?? 'shots/clip.webm';
const target = isAbsolute(out) ? out : join(root, out);
const [w, h] = (flag('--size') ?? '1280x720').split('x').map(Number);
const size = { width: w || 1280, height: h || 720 };
const scratch = join(root, 'shots', 'clip-tmp');

const server = await startServer(Number(flag('--port') ?? 5293));
const browser = await launch(GPU_ARGS);
let code = 0;
try {
  const ctx = await browser.newContext({ viewport: size, recordVideo: { dir: scratch, size } });
  const page = await ctx.newPage();
  const seen = watch(page, server.base);
  await arrive(page, server.base + (flag('--url') ?? ''));
  const hook = hookOf(page);
  const status = await hook.status();
  if (!status.ready) throw new Error(`the page did not boot: ${status.error}`);
  const scenario = flag('--scenario');
  if (scenario) await hook.load(scenario);
  await sleep(1000 * Number(flag('--seconds') ?? 6));
  const video = page.video();
  await ctx.close();
  mkdirSync(dirname(target), { recursive: true });
  renameSync(await video.path(), target);
  if (seen.errors.length) console.log(`note: the page reported ${seen.errors.length} errors, the first: ${seen.errors[0]}`);
  console.log(`clip: wrote ${out}`);
} catch (e) {
  console.log(`clip: FAIL ${e instanceof Error ? e.message.split('\n')[0] : e}`);
  code = 1;
} finally {
  await browser.close();
  await server.close();
  rmSync(scratch, { recursive: true, force: true });
}
process.exit(code);
