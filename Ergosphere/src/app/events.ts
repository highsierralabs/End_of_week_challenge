// What the app says when the simulation reports that something happened (plan T14): one short
// sentence per event, for the caption line and for screen readers. Pure.
//
// The one thing to know before changing anything: only events nobody else explains are worded
// here. Mergers, disruptions and the ship have panels of their own (plans T19 to T27) that say
// more than a caption can, and they call `AppServices.caption` themselves; wording those here
// as well would say everything twice. A body that was just swallowed is no longer in the
// snapshot, so names come from a list the shell keeps for the life of a scene.
import { type SimEvent } from '../contracts/sim';

export interface EventLine {
  readonly text: string;
  /** 'caption' fades by itself; 'notice' stays until dismissed; 'warning' is a short-lived alert. */
  readonly kind: 'caption' | 'notice' | 'warning';
}

/** The sentence for an event, or null when this file leaves it to its own feature. */
export function eventLine(event: SimEvent, nameOf: (id: string) => string | null): EventLine | null {
  const name = (id: string, fallback: string): string => nameOf(id) ?? fallback;
  switch (event.type) {
    case 'capture':
      return { kind: 'caption', text: `${name(event.bodyId, 'A body')} fell into ${name(event.holeId, 'the black hole')}.` };
    case 'collision':
      return { kind: 'caption', text: `${name(event.absorbedId, 'A body')} merged into ${name(event.survivorId, 'another body')}.` };
    case 'escape':
      return { kind: 'caption', text: `${name(event.bodyId, 'A body')} left for good and was removed.` };
    case 'system-disabled':
      return { kind: 'notice', text: `The "${event.system}" part of the simulation stopped after an error and is off: ${event.reason}` };
    case 'refused':
      return { kind: 'warning', text: event.reason };
    // A notice is the worker's own sentence (CCR-5): a fallback taken, a state refused, a planet
    // torn apart (the roche system words its 'torn' event this way, so 'torn' itself is not
    // captioned twice).
    case 'notice':
      return { kind: 'caption', text: event.reason };
    default:
      return null;
  }
}

/** The sentence for a render layer the pipeline switched off. */
export function layerLine(id: string, error: unknown): string {
  const why = error instanceof Error ? error.message : String(error);
  const first = why.split('\n')[0] ?? '';
  return `The "${id}" part of the picture stopped after an error and is off${first ? `: ${first.slice(0, 160)}` : '.'}`;
}
