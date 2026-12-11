import { bindSupplement } from './supplement.ts';
import type { Astronomy, AtlasActions, AtlasState } from '../contracts.ts';
export function bindReturns(
  astro: Astronomy,
  actions: AtlasActions,
  get: () => Readonly<AtlasState>,
) {
  const slot = document.createElement('nav');
  slot.className = 'study-instruments';
  slot.id = 'returns-shelf';
  slot.setAttribute('aria-label', 'Other planetary passages');
  slot.innerHTML = '<span class="eyebrow">From the chart room</span>';
  document.querySelector('#wide-chart > header')!.after(slot);
  return bindSupplement(astro, actions, get, {
    id: 'returns-dialog',
    host: 'returns',
    open: 'openReturns',
    close: 'closeReturns',
    parent: '#returns-shelf',
    label: 'Compare retrograde passages',
    eyebrow: 'The chart room · A catalogue of planetary returns',
    title: 'A Catalogue of Retrogradations',
    glyph: 'book',
    returnTo: 'the star chart',
    wide: true,
    mount: async () => (await import('../returns/index.ts')).mountReturns,
  });
}
