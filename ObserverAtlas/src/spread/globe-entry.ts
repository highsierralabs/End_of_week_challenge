import { bindSupplement } from './supplement.ts';
import type { Astronomy, AtlasActions, AtlasState } from '../contracts.ts';
export function bindGlobe(
  astro: Astronomy,
  actions: AtlasActions,
  get: () => Readonly<AtlasState>,
) {
  const slot = document.createElement('nav');
  slot.className = 'study-instruments';
  slot.id = 'globe-shelf';
  slot.setAttribute('aria-label', 'Instruments for this region');
  slot.innerHTML = '<span class="eyebrow">Companion plate</span>';
  document.querySelector('#register-dialog > header')!.after(slot);
  return bindSupplement(astro, actions, get, {
    id: 'globe-dialog',
    host: 'celestial-globe',
    open: 'openGlobe',
    close: 'closeGlobe',
    parent: '#globe-shelf',
    label: 'Turn the celestial globe',
    eyebrow: 'The figures of the sky · A study in perspective',
    title: 'The Celestial Globe',
    glyph: 'sight',
    returnTo: 'the constellation register',
    wide: true,
    mount: async () => {
      document.getElementById('celestial-globe')!.dataset.symbol =
        document.querySelector<HTMLSelectElement>('[data-rg=choose]')?.value ?? '';
      return (await import('../globe/index.ts')).mountGlobe;
    },
  });
}
