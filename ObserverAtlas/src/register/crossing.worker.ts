import { astro } from '../sky/index.ts';
import { findCrossing } from '../register-map/geometry.ts';
import type { Planet } from '../contracts.ts';
self.onmessage = (e: MessageEvent<{ world: Planet; time: number; direction: 1 | -1 }>) => {
  try {
    const { world, time, direction } = e.data;
    self.postMessage({ result: findCrossing(astro, world, time, direction) });
  } catch {
    self.postMessage({ error: true });
  }
};
