// Sizes and places worked out from a SiteDef, so camera, ground and glows follow the site: the
// pyramid is hundreds of meters, the test block tens.
import { Vector3 } from 'three';
import type { Shape, SiteDef } from '../contracts';
import type { FlatSpot, Pit } from './ground';
import { classify, shapeBounds, v3, type Bounds } from './shapes';

export interface SiteLayout {
  /** the length everything else is measured in, m */
  scale: number;
  /** around the host solids */
  host: Bounds;
  /** horizontal reach of the known structure from the origin, m */
  footprint: number;
  flats: FlatSpot[];
  pit: Pit | null;
  /** the shape of the first host, which sets how the title view is turned */
  hostKind: Shape['kind'] | null;
}

export function layoutSite(site: SiteDef): SiteLayout {
  const parts = classify(site.known);
  const solids = parts.hosts.length ? parts.hosts : site.known;
  const host: Bounds = { min: new Vector3(Infinity, Infinity, Infinity), max: new Vector3(-Infinity, -Infinity, -Infinity) };
  for (const b of solids) {
    const box = shapeBounds(b.shape);
    host.min.min(box.min);
    host.max.max(box.max);
  }
  if (!solids.length) {
    host.min.copy(v3(site.analysis.min));
    host.max.copy(v3(site.analysis.max));
  }
  const half = Math.max(host.max.x - host.min.x, host.max.z - host.min.z) / 2;
  const scale = Math.max(half, host.max.y, 14);

  // dunes keep out of a circle round each known body and each pad
  const flats: FlatSpot[] = [];
  let footprint = half;
  for (const b of site.known) {
    const box = shapeBounds(b.shape);
    const x = (box.min.x + box.max.x) / 2;
    const z = (box.min.z + box.max.z) / 2;
    const r = Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2;
    flats.push({ x, z, r: r + scale * 0.07 });
    footprint = Math.max(footprint, Math.hypot(x, z) + Math.min(r, Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2));
  }
  for (const pad of site.pads) flats.push({ x: pad.position[0], z: pad.position[2], r: scale * 0.12 });

  // anything below ground gets an opening in the sand
  const below: Bounds[] = [];
  for (const b of [...parts.voids, ...parts.features]) {
    const box = shapeBounds(b.shape);
    if (box.min.y < -0.3) below.push(box);
  }
  for (const pad of site.pads) {
    if (pad.position[1] < -0.3) below.push({ min: v3(pad.position), max: v3(pad.position) });
  }
  let pit: Pit | null = null;
  if (below.length) {
    const margin = scale * 0.08;
    pit = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity, bottom: 0 };
    for (const b of below) {
      pit.minX = Math.min(pit.minX, b.min.x - margin);
      pit.minZ = Math.min(pit.minZ, b.min.z - margin);
      pit.maxX = Math.max(pit.maxX, b.max.x + margin);
      pit.maxZ = Math.max(pit.maxZ, b.max.z + margin);
      pit.bottom = Math.min(pit.bottom, b.min.y - margin * 0.5);
    }
  }
  return { scale, host, footprint, flats, pit, hostKind: parts.hosts[0]?.shape.kind ?? null };
}
