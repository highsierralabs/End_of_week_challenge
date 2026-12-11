export interface XY {
  x: number;
  y: number;
}
export type Quad = readonly [XY, XY, XY, XY];
/** Map a screen point through the inverse homography of the tilted square.
 * Corners are top left, top right, bottom right, bottom left, in the
 * instrument frame. The result is in that square's unit coordinates.
 */
export function unproject(point: XY, [a, b, c, d]: Quad): XY | null {
  const dx1 = b.x - c.x,
    dx2 = d.x - c.x,
    dy1 = b.y - c.y,
    dy2 = d.y - c.y;
  const sx = a.x - b.x + c.x - d.x,
    sy = a.y - b.y + c.y - d.y;
  const determinant = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(determinant) < 1e-9) return null;
  const g = (sx * dy2 - dx2 * sy) / determinant,
    h = (dx1 * sy - sx * dy1) / determinant;
  const A = b.x - a.x + g * b.x - point.x * g,
    B = d.x - a.x + h * d.x - point.x * h;
  const C = b.y - a.y + g * b.y - point.y * g,
    D = d.y - a.y + h * d.y - point.y * h;
  const det = A * D - B * C;
  if (Math.abs(det) < 1e-9) return null;
  const x = point.x - a.x,
    y = point.y - a.y;
  return { x: (x * D - y * B) / det, y: (A * y - C * x) / det };
}
export function paperBearing(p: XY, corners: Quad): number | null {
  const q = unproject(p, corners);
  return q ? (Math.atan2(q.y - 0.5, q.x - 0.5) * 180) / Math.PI : null;
}
export function instrumentFiducials(svg: SVGSVGElement): () => Quad {
  const pins = [
    [40, 40],
    [600, 40],
    [600, 600],
    [40, 600],
  ].map(([x, y]) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    el.setAttribute('x', String(x));
    el.setAttribute('y', String(y));
    el.setAttribute('width', '.002');
    el.setAttribute('height', '.002');
    el.setAttribute('fill', 'none');
    el.setAttribute('pointer-events', 'none');
    el.setAttribute('aria-hidden', 'true');
    svg.append(el);
    return el;
  });
  return () =>
    pins.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }) as unknown as Quad;
}
