import { PLANETS, type Planet, portrait } from '../contracts.ts';
export const miniature = (p: Planet | 'Sun') => './miniatures/' + p.toLowerCase() + '.webp';
export function setWheelDetail(svg: SVGSVGElement, scale: number) {
  const detailed = scale >= 1.5 || devicePixelRatio > 2.4;
  if (svg.dataset.detailed === String(detailed)) return;
  svg.dataset.detailed = String(detailed);
  for (const p of [...PLANETS, 'Sun'] as const) {
    const node = svg.querySelector<SVGImageElement>(
      p === 'Sun' ? '.oa-sun' : '.world[data-planet="' + p + '"] .oa-globe',
    );
    if (node) node.setAttribute('href', detailed ? portrait(p) : miniature(p));
  }
}
