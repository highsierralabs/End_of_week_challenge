import type { Astronomy, AtlasActions, AtlasState, Leaf, MountLeaf } from '../contracts.ts';
import { observationHash } from '../impressions/record.ts';
/** Supporting sheets share a clock, but some retain a reader's temporary notes on close. */
export function deferredLeaf(
  host: HTMLElement,
  astro: Astronomy,
  actions: AtlasActions,
  get: () => Readonly<AtlasState>,
  load: () => Promise<MountLeaf>,
  keep: boolean,
) {
  const dialog = host.closest('dialog')!;
  let leaf: Leaf | undefined,
    generation = 0;
  function announce(state: string) {
    host.dataset.editionState = state;
    host.dispatchEvent(new Event('atlas-leaf-settled'));
  }
  async function open() {
    if (leaf) {
      leaf.update(get());
      announce('ready');
      return;
    }
    const revision = ++generation;
    host.dataset.editionState = 'loading';
    host.textContent = 'Opening the plate…';
    try {
      const mount = await load();
      if (revision !== generation || !dialog.open) return;
      host.replaceChildren();
      leaf = mount(host, astro, actions);
      leaf.update(get());
      announce('ready');
    } catch {
      if (revision !== generation || !dialog.open) return;
      host.replaceChildren();
      const note = document.createElement('p');
      note.className = 'edition-error';
      note.textContent =
        'This sheet could not load. You can close it and continue using the orrery. ';
      const a = document.createElement('a');
      a.href = location.pathname + location.search + observationHash(get());
      a.textContent = 'Reload at this date';
      a.onclick = (e) => {
        e.preventDefault();
        history.replaceState(null, '', a.href);
        location.reload();
      };
      note.append(a);
      host.append(note);
      announce('unavailable');
    }
  }
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    generation++;
    if (!keep) {
      leaf?.destroy();
      leaf = undefined;
    }
    if (!leaf) host.replaceChildren();
    announce(leaf ? 'ready' : 'closed');
  });
  return {
    open,
    update(s: Readonly<AtlasState>) {
      if (dialog.open) leaf?.update(s);
    },
  };
}
/** Guide routes wait for a requested tab when the reader has a slow connection. */
export async function waitForSheet(dialog: HTMLDialogElement | null) {
  const host = dialog?.querySelector<HTMLElement>('[data-edition-state=loading]');
  if (!host) return;
  await new Promise<void>((ok) =>
    host.addEventListener('atlas-leaf-settled', () => ok(), { once: true }),
  );
}
