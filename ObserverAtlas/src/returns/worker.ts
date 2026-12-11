import { sight } from '../sky/index.ts';
import { calculate, type Request, type Reply } from './model.ts';
self.addEventListener('message', (event: MessageEvent<Request>) => {
  const { id, side, planet, time, operation } = event.data;
  let reply: Reply;
  try {
    reply = { id, side, passage: calculate(sight, planet, time, operation) };
  } catch {
    reply = { id, side, passage: null, error: 'The ephemeris could not finish this search.' };
  }
  self.postMessage(reply);
});
