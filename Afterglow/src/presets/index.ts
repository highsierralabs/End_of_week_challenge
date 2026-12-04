/** The public sound library is plain song data. Keep ids stable when editing display names. */
import { type ArpSettings, type InstrumentKind, type TrackRole } from '../contracts';
import { drumKits } from './kits';
import { rackSettings } from './rack';
import { fmPresets } from './fm';
import { subPresets } from './sub';

export interface Preset {
  id: string;
  name: string;
  kind: InstrumentKind;
  roles: TrackRole[];
  blurb: string;
  params: Record<string, number>;
  arp?: Partial<ArpSettings>;
}

export interface FxPreset {
  id: string;
  name: string;
  blurb: string;
  fx: Record<string, number>;
}

export const PRESETS: readonly Preset[] = [...subPresets, ...fmPresets, ...drumKits];
export const FX_PRESETS: readonly FxPreset[] = rackSettings;

export function presetsFor(kind: InstrumentKind, role?: TrackRole): Preset[] {
  const sounds = PRESETS.filter(preset => preset.kind === kind);
  return role ? [...sounds.filter(p => p.roles.includes(role)), ...sounds.filter(p => !p.roles.includes(role))] : sounds;
}

export function findPreset(id: string): Preset | undefined {
  return PRESETS.find(preset => preset.id === id);
}

const firstSound: Record<TrackRole, string> = {
  drums: 'bare-skins', bass: 'pocket-spring', chords: 'corner-brass', arp: 'wick',
  lead: 'wire-song', pad: 'wool-cloud', keys: 'felt-tines', fx: 'tide-line',
};

export function defaultPreset(role: TrackRole): Preset {
  return findPreset(firstSound[role])!;
}
