// A request from the app shell to show one body's inspector (plan T15 Rev 6, visitor QA): the
// catalog's "Build your own" opens the editor on the scene's hole, ready to change.
//
// The one thing to know before changing anything: the shell must not import the editor's panel
// (its code loads on first use, plan T14 Rev 5), so the request is a signal in this small file,
// which both sides import. The editor acts on it only once the body asked for is the selected
// one, and clears it then; the shell clears it on any other load, so an old request can never
// pull the sheet to the inspector later.
import { signal } from '@preact/signals';

/** Id of the body whose inspector the editor should show once it is selected, or null. */
export const inspectorRequest = signal<string | null>(null);

/** Ask the editor to show this body's inspector once it is selected; null withdraws the request. */
export function requestInspector(id: string | null): void {
  inspectorRequest.value = id;
}
