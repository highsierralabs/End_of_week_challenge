import type { Astronomy, AtlasActions, AtlasState, Leaf, MountLeaf } from '../contracts.ts';
import { icon } from './icons.ts';
export interface Supplement {
  id: string;
  host: string;
  open: string;
  close: string;
  parent: string;
  label: string;
  eyebrow: string;
  title: string;
  glyph: string;
  returnTo: string;
  wide?: boolean;
  mount: () => Promise<MountLeaf>;
}
/** A deferred paper instrument with one shared clock and a fresh bench on each visit. */
export function bindSupplement(
  astro: Astronomy,
  actions: AtlasActions,
  get: () => Readonly<AtlasState>,
  config: Supplement,
) {
  const el = document.createElement('dialog');
  el.id = config.id;
  el.className = 'folio-dialog';
  el.setAttribute('aria-labelledby', config.id + '-title');
  if (config.wide) el.style.width = 'min(1100px,96vw)';
  el.innerHTML =
    '<header><div><span class="eyebrow">' +
    config.eyebrow +
    '</span><h2 id="' +
    config.id +
    '-title">' +
    config.title +
    '</h2></div><button id="' +
    config.close +
    '" class="small-tool" aria-label="Return to ' +
    config.returnTo +
    '">' +
    icon('close') +
    '</button></header><div id="' +
    config.host +
    '"></div>';
  document.querySelector('#atlas')!.append(el);
  const host = el.querySelector<HTMLElement>('#' + config.host)!;
  const button = document.createElement('button');
  button.type = 'button';
  button.id = config.open;
  button.innerHTML = icon(config.glyph, 17) + ' ' + config.label + ' ' + icon('arrow', 14);
  document.querySelector(config.parent)!.append(button);
  let leaf: Leaf | undefined,
    rev = 0;
  const settled = (v: string) => {
    host.dataset.editionState = v;
    host.dispatchEvent(new Event('atlas-leaf-settled'));
  };
  button.addEventListener('click', async () => {
    actions.pause();
    // A close event can arrive after the next opening. Release the preceding mount now.
    leaf?.destroy();
    leaf = undefined;
    el.showModal();
    const num = ++rev;
    host.dataset.editionState = 'loading';
    host.textContent = 'Opening the plate…';
    try {
      const mount = await config.mount();
      if (!el.open || num !== rev) return;
      host.replaceChildren();
      leaf = mount(host, astro, actions);
      leaf.update(get());
      settled('ready');
    } catch {
      if (el.open && num === rev) {
        host.textContent = 'This sheet could not load. Close it to return to the atlas.';
        settled('failed');
      }
    }
  });
  el.querySelector('header button')!.addEventListener('click', () => el.close());
  el.addEventListener('click', (e) => {
    if (e.target !== el) return;
    const b = el.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
      el.close();
  });
  el.addEventListener('close', () => {
    if (el.open) return;
    rev++;
    leaf?.destroy();
    leaf = undefined;
    host.replaceChildren();
    settled('closed');
    const parent = button.closest('dialog');
    if (
      button.isConnected &&
      (!parent || parent.open) &&
      button.getClientRects().length &&
      (!document.querySelector('dialog:modal') || parent?.matches(':modal'))
    )
      button.focus({ preventScroll: true });
  });
  return (state: Readonly<AtlasState>) => {
    if (el.open) leaf?.update(state);
  };
}
