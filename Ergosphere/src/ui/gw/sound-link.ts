// Where the sound (plan T28) tells the wave panel how far it has shifted the chirp's pitch, so
// the panel can print the factor beside the sound switch (architecture.md section 9: "when the
// true frequency times the warp is outside hearing, the worklet shifts it by a power of two and
// the panel shows the factor").
//
// The one thing to know before changing anything: this is the panel's side of the hand-off and
// T28 writes to it; nothing else does. Null means no sound is playing or the sound is not built.
import { signal } from '@preact/signals';
import { type Readable } from '../../contracts/ui';

const shift = signal<number | null>(null);

/** The factor the chirp's pitch is multiplied by to be heard (a power of two), or null. */
export const pitchShift: Readable<number | null> = shift;

/** Called by the sound with the factor it applies now, or null when it stops. */
export function setPitchShift(factor: number | null): void {
  shift.value = factor !== null && Number.isFinite(factor) && factor > 0 ? factor : null;
}
