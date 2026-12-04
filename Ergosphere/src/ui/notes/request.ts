// The way into the notes panel from anywhere else (plan T18): a request to show one note.
//
// The one thing to know before changing anything: this is how `AppServices.openNote(id)` is
// meant to be wired. The app shell (plan T14) implements `openNote` by calling `requestNote(id)`
// and then showing the panel whose id is 'notes'; the panel, whenever it is mounted, reads the
// request and opens that note. A request is a new object each time, so asking for the same
// note twice opens it twice, and it is taken once: a panel that is closed and shown again later
// does not jump back to a note asked for long ago. An id no note has is shown to the visitor as
// "not found", never ignored.
import { signal } from '@preact/signals';

export interface NoteRequest {
  readonly id: string;
  /** Counts up with every request. */
  readonly seq: number;
}

/** The latest request, or null before the first. The notes panel subscribes to it. */
export const noteRequest = signal<NoteRequest | null>(null);

/** Ask the notes panel to show this note. */
export function requestNote(id: string): void {
  noteRequest.value = { id, seq: (noteRequest.peek()?.seq ?? 0) + 1 };
}

let taken = 0;

/** The latest request if no panel has acted on it yet, else null. Taking it uses it up. */
export function takeNoteRequest(): NoteRequest | null {
  const request = noteRequest.peek();
  if (!request || request.seq <= taken) return null;
  taken = request.seq;
  return request;
}
