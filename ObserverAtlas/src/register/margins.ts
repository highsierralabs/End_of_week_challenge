import { PLANETS, type Planet } from '../contracts.ts';
export function mountMargins(host: HTMLElement, select: (p: Planet) => void) {
  const lists = [PLANETS.slice(0, 4), PLANETS.slice(4)],
    nodes: HTMLButtonElement[] = [];
  for (const [j, group] of lists.entries()) {
    const nav = document.createElement('nav');
    nav.className = 'margin-worlds ' + (j ? 'outer-list' : 'inner-list');
    const name = j ? 'Outer worlds' : 'Inner worlds';
    nav.setAttribute('aria-label', name);
    const head = document.createElement('small');
    head.textContent = name;
    nav.append(head);
    for (const [i, world] of group.entries()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.world = world;
      btn.innerHTML =
        '<span>' +
        ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][i + 4 * j] +
        '</span> ' +
        world;
      btn.addEventListener('click', () => select(world));
      nav.append(btn);
      nodes.push(btn);
    }
    host.append(nav);
  }
  const size = () => {
    const gap = (host.clientWidth - Math.min(host.clientWidth, host.clientHeight) * 1.03) / 2;
    host.classList.toggle('has-index', gap >= 94 && host.clientWidth >= 560);
    host.style.setProperty('--margin-width', Math.min(122, Math.max(gap - 15, 60)) + 'px');
  };
  const obs = new ResizeObserver(size);
  obs.observe(host);
  size();
  return {
    update(p: Planet, expanded: boolean) {
      for (const b of nodes) {
        const on = b.dataset.world === p;
        if (b.getAttribute('aria-pressed') !== String(on))
          b.setAttribute('aria-pressed', String(on));
      }
      host.classList.toggle('hide-index', expanded);
    },
    destroy() {
      obs.disconnect();
      host.querySelectorAll('.margin-worlds').forEach((n) => n.remove());
    },
  };
}
