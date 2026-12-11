import type { Astronomy, AtlasActions, AtlasState, Sight, Leaf } from '../contracts.ts';
import { Constellation } from 'astronomy-engine';
import { mountMargins } from './margins.ts';
import { icon } from '../spread/icons.ts';
import './margins.css';
export function bindRegister(
  astro: Astronomy,
  actions: AtlasActions,
  get: () => Readonly<AtlasState>,
) {
  const margins = mountMargins(document.querySelector('.model-viewport')!, (p) =>
    actions.setPlanet(p),
  );
  const latin = document.getElementById('byline')!,
    parent = document.createElement('div'),
    link = document.createElement('button');
  parent.className = 'world-caption';
  latin.replaceWith(parent);
  parent.append(latin, link);
  link.id = 'openRegister';
  link.setAttribute('aria-label', 'Open the constellation register');
  link.title = 'Open the constellation register';
  const dlg = document.createElement('dialog');
  dlg.className = 'folio-dialog';
  dlg.id = 'register-dialog';
  dlg.innerHTML = `<header><div><span class="eyebrow">Imagines cæli &nbsp; · &nbsp; The figures of the sky</span><h2>The Constellation Register</h2></div><button class="small-tool" aria-label="Return to the observer’s leaf" id="closeRegister">${icon('close')}</button></header><div id="register-content"></div>`;
  document.getElementById('atlas')!.append(dlg);
  const host = dlg.querySelector<HTMLElement>('#register-content')!;
  let leaf: Leaf | undefined,
    revision = 0,
    last = '';
  const settled = (v: string) => {
    host.dataset.editionState = v;
    host.dispatchEvent(new Event('atlas-leaf-settled'));
  };
  link.onclick = async () => {
    actions.pause();
    leaf?.destroy();
    leaf = undefined;
    dlg.showModal();
    const v = ++revision;
    host.dataset.editionState = 'loading';
    host.textContent = 'Opening the register…';
    try {
      const { mountRegister } = await import('./index.ts');
      if (!dlg.open || v !== revision) return;
      leaf = mountRegister(host, astro, actions);
      leaf.update(get());
      settled('ready');
    } catch {
      if (dlg.open && v === revision) {
        host.textContent = 'This plate could not load. The main star chart is still available.';
        settled('failed');
      }
    }
  };
  dlg.querySelector('button')!.onclick = () => dlg.close();
  dlg.addEventListener('close', () => {
    if (dlg.open) return;
    revision++;
    leaf?.destroy();
    leaf = undefined;
    host.replaceChildren();
    settled('closed');
    if (!document.querySelector('dialog:modal')) link.focus({ preventScroll: true });
  });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) {
      const b = dlg.getBoundingClientRect();
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
        dlg.close();
    }
  });
  return {
    update(s: Readonly<AtlasState>, sight: Sight | null, hideIndex: boolean) {
      margins.update(s.planet, hideIndex);
      if (dlg.open && document.getElementById('globe-dialog')?.hasAttribute('open'))
        leaf?.update(s);
      const current = sight ? Constellation(sight.ra / 15, sight.dec).name : 'Sky register';
      if (current !== last) {
        last = current;
        link.textContent = current + ' ↗';
        link.setAttribute('aria-label', current + ' ↗ · Open the constellation register');
        link.title = sight
          ? 'Read the constellation plate for ' + current
          : 'Browse the figures of the sky';
      }
    },
    setPose(hide: boolean) {
      margins.update(get().planet, hide);
    },
  };
}
