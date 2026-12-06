// The entry point (index.html loads this). Everything is in boot.ts.
import { boot, type MuonHuntHook } from './boot';

declare global {
  interface Window {
    /** the smoke test's way in: the store, the scene and a promise for "the first frame is up" */
    __muonhunt?: MuonHuntHook;
  }
}

performance.mark('mh:main');
const hook = boot();
window.__muonhunt = hook;

// keep a dev-server edit from stacking a second app on the first
import.meta.hot?.dispose(() => {
  hook.dispose();
  delete window.__muonhunt;
});
