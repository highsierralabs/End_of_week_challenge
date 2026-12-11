import { bindSupplement } from './supplement.ts';
import type { Astronomy, AtlasActions, AtlasState } from '../contracts.ts';
export function bindSaturn(
  astro: Astronomy,
  actions: AtlasActions,
  get: () => Readonly<AtlasState>,
) {
  const shelf = document.createElement('nav');
  shelf.id = 'saturn-shelf';
  shelf.className = 'study-instruments';
  shelf.setAttribute('aria-label', 'Related study of orbital planes');
  shelf.innerHTML = '<span class="eyebrow">A further study of tilt</span>';
  document.getElementById('cabinet')!.after(shelf);
  return bindSupplement(astro, actions, get, {
    id: 'saturn-dialog',
    host: 'saturn',
    open: 'openSaturn',
    close: 'closeSaturn',
    parent: '#saturn-shelf',
    label: 'Unfold Saturn’s ring plane',
    eyebrow: 'Of the ringed planet · A study of aspect',
    title: 'Saturn’s Ring Plane',
    glyph: 'sight',
    returnTo: 'the cabinet',
    wide: true,
    mount: async () => (await import('../saturn/index.ts')).mountSaturn,
  });
}
