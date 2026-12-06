// The engine's module worker (plan T02): the local engine behind messages. Typed arrays are
// copied with each message; nothing the engine still uses is transferred away.
import { createLocalEngine } from './local';
import { serve, type EngineReply, type EngineRequest } from './serve';

const scope = self as unknown as {
  postMessage(reply: EngineReply): void;
  onmessage: ((event: { data: EngineRequest }) => void) | null;
};

const handle = serve(createLocalEngine(), (reply) => scope.postMessage(reply));
scope.onmessage = (event) => handle(event.data);
