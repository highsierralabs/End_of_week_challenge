import './access.css';
/** Preserve the public hash for dated observations when using a skip link. */
export function bindAccess() {
  const skip = document.createElement('nav');
  skip.className = 'atlas-skip';
  skip.setAttribute('aria-label', 'Skip to atlas controls');
  document.body.prepend(skip);
  for (const [title, target] of [
    ['Skip to the orrery', 'instrument'],
    ['Skip to the clock', 'play'],
    ['Skip to the star chart', 'expandChart'],
  ]) {
    const a = document.createElement('button');
    a.type = 'button';
    a.textContent = title;
    a.onclick = (e) => {
      e.preventDefault();
      const t = document.getElementById(target)!;
      t.focus({ preventScroll: true });
      t.scrollIntoView({ block: 'center', behavior: 'instant' });
    };
    skip.append(a);
  }
  const label = (d: HTMLDialogElement) => {
    const h = d.querySelector<HTMLElement>('header h2');
    if (!h || d.hasAttribute('aria-label') || d.hasAttribute('aria-labelledby')) return;
    h.id ||= d.id + '-heading';
    d.setAttribute('aria-labelledby', h.id);
  };
  document.querySelectorAll('dialog').forEach(label);
  let keyboard = false;
  function reveal(target: EventTarget | null) {
    if (!(target instanceof HTMLElement) || target.closest('header')) return;
    const d = target.closest<HTMLDialogElement>('dialog.folio-dialog[open]');
    const head = d?.querySelector<HTMLElement>(':scope > header');
    if (!d || !head) return;
    requestAnimationFrame(() => {
      if (!keyboard || !d.open || document.activeElement !== target) return;
      const top = target.getBoundingClientRect().top,
        limit = head.getBoundingClientRect().bottom + 6;
      if (top < limit) d.scrollTop += top - limit;
    });
  }
  document.addEventListener(
    'pointerdown',
    () => {
      keyboard = false;
    },
    true,
  );
  document.addEventListener(
    'keydown',
    () => {
      keyboard = true;
      reveal(document.activeElement);
    },
    true,
  );
  document.addEventListener('focusin', (event) => {
    if (keyboard) reveal(event.target);
  });
  document.addEventListener(
    'beforetoggle',
    (e) => {
      if (e.target instanceof HTMLDialogElement) label(e.target);
    },
    true,
  );
}
