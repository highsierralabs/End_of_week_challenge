// Dev page of plan T36: runs the embedding diagram's GPU self-test and prints the report.
// `window.embedDev.selfTest()` runs it again for a script.
//
// The one thing to know before changing anything: this page imports only the diagram's own
// modules and the kit, so it works whatever state the rest of the app is in.
import { createGfx } from '../src/gfx/index';
import { runEmbedSelfTest, type EmbedSelfTestReport } from '../src/render/embed/selftest';

const canvas = document.getElementById('gl') as HTMLCanvasElement;
const out = document.getElementById('out') as HTMLElement;
const gfx = createGfx(canvas);

async function selfTest(): Promise<EmbedSelfTestReport> {
  const report = await runEmbedSelfTest(gfx);
  out.textContent = JSON.stringify(report, null, 2);
  return report;
}

(window as unknown as { embedDev: { selfTest: typeof selfTest } }).embedDev = { selfTest };
selfTest().catch((e: unknown) => {
  out.textContent = `failed: ${String(e)}`;
});
