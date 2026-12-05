// PURPOSE: Take a screenshot of the built site the way a visitor sees it: dist/ served under
//          /ergosphere/, GPU Chromium, a chosen window size, optionally a scenario opened and a
//          camera pose set through window.ergosphere. For review and for the README.
// USAGE:   npm run build && node scripts/shot.mjs [options]
//            --url <query>      appended to the site's address ("?tier=phone", "#s=...")
//            --scenario <id>    open this scenario through the hook first ("known-m87-star")
//            --out <file>       where the PNG goes (default shots/shot.png; relative to Ergosphere/)
//            --size <WxH>       window size in CSS pixels (default 1440x900)
//            --phone            a phone window (412x915, touch, pixel ratio 2.6)
//            --wait <ms>        wait this long after the page is ready (default 1500)
//            --picture          only the picture (window.ergosphere.capture at the window's size), no interface
//            --software         Chromium's software renderer instead of the GPU
//            --port <n>         port for the local server (default 5293)
// OUTPUT:  one ASCII line: the file written, or what went wrong; exit 0 / 1.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//
// The one thing to know before changing anything: this leaves nothing running. The server and
// the browser are closed in `finally`, also when the page fails to boot.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { startServer } from './serve.mjs';
import { GPU_ARGS, SIZES, SOFTWARE_ARGS, hookOf, launch, openPage, sleep } from './smoke/harness.mjs';
import { captureFrame, encodePng } from './smoke/image.mjs';

const argv = process.argv.slice(2);
const flag = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] ?? '' : null; };
const root = join(import.meta.dirname, '..');
const out = flag('--out') ?? 'shots/shot.png';
const target = isAbsolute(out) ? out : join(root, out);
const [w, h] = (flag('--size') ?? '1440x900').split('x').map(Number);
const options = argv.includes('--phone') ? SIZES.phone : { viewport: { width: w || 1440, height: h || 900 } };

const server = await startServer(Number(flag('--port') ?? 5293));
const browser = await launch(argv.includes('--software') ? SOFTWARE_ARGS : GPU_ARGS);
let code = 0;
try {
  const opened = await openPage(browser, server.base, options, flag('--url') ?? '');
  const hook = hookOf(opened.page);
  const status = await hook.status();
  if (!status.ready) throw new Error(`the page did not boot: ${status.error}`);
  const scenario = flag('--scenario');
  if (scenario) await hook.load(scenario);
  await sleep(Number(flag('--wait') ?? 1500));
  mkdirSync(dirname(target), { recursive: true });
  if (argv.includes('--picture')) {
    const vp = opened.page.viewportSize();
    const frame = await captureFrame(opened.page, vp.width, vp.height);
    writeFileSync(target, encodePng(frame.width, frame.height, frame.data));
  } else {
    await opened.page.screenshot({ path: target });
  }
  if (opened.errors.length) console.log(`note: the page reported ${opened.errors.length} errors, the first: ${opened.errors[0]}`);
  console.log(`shot: wrote ${out}`);
} catch (e) {
  console.log(`shot: FAIL ${e instanceof Error ? e.message.split('\n')[0] : e}`);
  code = 1;
} finally {
  await browser.close();
  await server.close();
}
process.exit(code);
