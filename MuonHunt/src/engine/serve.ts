// The messages between the engine client and its worker, and the worker's side of them (plan T02).
// Kept apart from worker.ts so that tests can run the protocol without a Worker.
import type { Engine, ExposureState } from '../contracts';

export type EngineMethod = Exclude<keyof Engine, 'dispose'>;

export interface EngineRequest {
  id: number;
  method: EngineMethod;
  args: unknown[];
}

/** What an expose request carries instead of the callback. */
export interface WireExposeOptions {
  durationMs?: number;
  progress: boolean;
}

export type EngineReply =
  | { id: number; type: 'done'; value: unknown }
  | { id: number; type: 'progress'; state: ExposureState }
  | { id: number; type: 'error'; message: string };

/** Run requests on an engine and post the replies. Returns the message handler. */
export function serve(engine: Engine, post: (reply: EngineReply) => void): (request: EngineRequest) => void {
  return ({ id, method, args }) => {
    const fail = (error: unknown): void => post({ id, type: 'error', message: error instanceof Error ? error.message : String(error) });
    try {
      let result: unknown;
      if (method === 'expose') {
        const [days, options] = args as [number, WireExposeOptions];
        result = engine.expose(days, {
          durationMs: options.durationMs,
          onProgress: options.progress ? (state) => post({ id, type: 'progress', state }) : undefined,
        });
      } else {
        result = Reflect.apply(engine[method] as (...a: unknown[]) => unknown, engine, args);
      }
      Promise.resolve(result).then((value) => post({ id, type: 'done', value }), fail);
    } catch (error) {
      fail(error);
    }
  };
}
