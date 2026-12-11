import { bindSupplement } from './supplement.ts';
import type { Astronomy, AtlasActions, AtlasState } from '../contracts.ts';
export function bindNotebook(
  astro: Astronomy,
  actions: AtlasActions,
  get: () => Readonly<AtlasState>,
) {
  return bindSupplement(astro, actions, get, {
    id: 'notebook-dialog',
    host: 'notebook',
    open: 'openNotebook',
    close: 'closeNotebook',
    parent: '#printing-room .study-instruments',
    label: 'My observing book',
    eyebrow: 'At the writing desk · A private observing record',
    title: 'The Observer’s Notebook',
    glyph: 'book',
    returnTo: 'the printing room',
    wide: true,
    mount: async () => {
      const h = document.getElementById('notebook')!;
      h.dataset.note =
        document.querySelector<HTMLTextAreaElement>('#press [name=note]')?.value ?? '';
      h.dataset.name =
        document.querySelector<HTMLInputElement>('#press [name=observer]')?.value ?? '';
      return (await import('../notebook/index.ts')).mountNotebook;
    },
  });
}
