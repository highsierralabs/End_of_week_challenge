// The simulation worker: the core behind a message port (plan T08, architecture.md section 4).
// The client (client.ts) starts this file with
// `new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })`.
//
// The one thing to know before changing anything: nothing reachable from here may touch the DOM
// when it loads, and that includes every `system.ts` the registry finds. This build's
// TypeScript has the DOM library and not the worker one, so `self` is typed as a window:
// messages go out through a cast to `Worker`, whose `postMessage` has the worker's signature.
import { type SimCommand } from '../../contracts/sim';
import { systems } from '../../registry/systems';
import { SimCore } from './core';
import { createShell, type FromCore } from './shell';

const port = self as unknown as Worker;
const post = (message: FromCore, transfer: Transferable[]): void => port.postMessage(message, transfer);

const core = new SimCore({ now: () => performance.now(), systems });
const handle = createShell(core, post);

self.onmessage = (ev: MessageEvent<SimCommand>): void => handle(ev.data);

post({ type: 'ready', systems: systems.map((s) => s.id) }, []);
