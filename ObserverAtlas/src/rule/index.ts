import type { Astronomy, AtlasActions, AtlasState } from '../contracts.ts';
import './launcher.css';

export function bindRule(
  astro: Astronomy,
  actions: AtlasActions,
  getState: () => Readonly<AtlasState>,
) {
  const views = document.querySelector<HTMLElement>('.plate-tools .views')!;
  const all = views.querySelector('#all')!,
    inner = views.querySelector('#inner')!;
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'openRule';
  button.textContent = 'Earth sight';
  button.title = 'Lay the true-scale sighting rule on the orrery';
  button.setAttribute('aria-pressed', 'false');
  views.append(button);
  let generation = 0,
    active = false,
    instrument: ReturnType<typeof import('./instrument.ts').openRule> | undefined,
    notice: HTMLElement | undefined;
  function close() {
    generation++;
    active = false;
    instrument?.close();
    instrument = undefined;
    notice?.remove();
    notice = undefined;
    button.setAttribute('aria-pressed', 'false');
    button.removeAttribute('aria-busy');
    all.setAttribute('aria-pressed', String(getState().view === 'all'));
    inner.setAttribute('aria-pressed', String(getState().view === 'inner'));
  }
  function update(state: Readonly<AtlasState>) {
    if (active) {
      all.setAttribute('aria-pressed', 'false');
      inner.setAttribute('aria-pressed', 'false');
      instrument?.update(state);
    }
  }
  async function toggle() {
    if (active) {
      close();
      return;
    }
    active = true;
    const requested = ++generation;
    notice?.remove();
    notice = undefined;
    actions.pause();
    button.setAttribute('aria-pressed', 'true');
    button.setAttribute('aria-busy', 'true');
    update(getState());
    try {
      const mod = await import('./instrument.ts');
      if (!active || requested !== generation) return;
      instrument = mod.openRule(astro, actions, getState, button);
      button.removeAttribute('aria-busy');
    } catch {
      if (requested !== generation) return;
      close();
      notice = document.createElement('p');
      notice.setAttribute('role', 'status');
      notice.textContent = 'The tracing sheet could not open. Select Earth sight to try again.';
      views.closest('.plate-tools')?.after(notice);
    }
  }
  let touch: { id: number; x: number; y: number } | null = null,
    lastTouch = -Infinity;
  button.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' && e.isPrimary) {
      touch = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }
  });
  button.addEventListener('pointerup', (e) => {
    if (touch?.id === e.pointerId) {
      if (Math.hypot(e.clientX - touch.x, e.clientY - touch.y) < 8) {
        lastTouch = performance.now();
        e.preventDefault();
        button.focus({ preventScroll: true });
        void toggle();
      }
      touch = null;
    }
  });
  button.addEventListener('pointercancel', () => {
    touch = null;
  });
  button.addEventListener('click', (e) => {
    if (e.detail && performance.now() - lastTouch < 700) {
      lastTouch = -Infinity;
      return;
    }
    void toggle();
  });
  views.addEventListener(
    'click',
    (e) => {
      if ((e.target as Element).closest('#all,#inner')) close();
    },
    { capture: true },
  );
  return { update, close };
}
