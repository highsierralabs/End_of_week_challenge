// Names for things, in one place.
import { isChallengeLevel } from '../challenge';
import { DETECTORS, type Body, type DetectorSize, type LevelDef, type Placement, type SiteDef } from '../contracts';

export function padLabel(site: SiteDef, placement: Placement): string {
  const pad = site.pads.find((p) => p.id === placement.padId);
  return pad ? pad.label : 'Free placement';
}

export const sizeLabel = (size: DetectorSize): string => DETECTORS[size].label;

export const sizeShort: Record<DetectorSize, string> = { small: '0.5 m', standard: '1 m', large: '2 m' };

export function bodyName(body: Body): string {
  const kind = body.material === 'air' ? 'Room' : 'Dense block';
  return `${kind}, ${body.shape.kind === 'box' ? 'box' : 'ball'}`;
}

export function levelEyebrow(level: LevelDef, total: number): string {
  if (isChallengeLevel(level)) return 'Challenge';
  if (level.order > 0) return `Expedition ${level.order} of ${total}`;
  return level.id.startsWith('daily-') ? 'Today' : 'Laboratory';
}
