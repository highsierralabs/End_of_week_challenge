// Where popups render: the nearest open dialog when the trigger sits inside one, otherwise
// <body>. A Dialog makes everything else under <body> inert, so a Menu or Tooltip opened from a
// dialog must live inside it to stay usable.
//
// Before changing it: the dialog root carries the class `ag-modal`; Dialog.tsx sets it.

export function portalHost(from: Element | null): Element {
  return from?.closest('.ag-modal') ?? document.body;
}
