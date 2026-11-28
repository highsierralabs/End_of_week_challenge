// Yarns and the dyes they come in. Diameters are those of the yarn lying in cloth, a little
// flattened; twist is the direction and turns per metre of the final (plying) twist.

import { type Yarn } from './draft';

export const DYES = {
  natural: '#ece3cf',
  bleached: '#f5f2ea',
  flax: '#c9b994',
  indigo: '#24385f',
  blue: '#4a6c9b',
  madder: '#9a2f2b',
  rose: '#c0746a',
  weld: '#d6ad3f',
  green: '#4f6b3a',
  walnut: '#5a3e2b',
  black: '#1e1c1b',
  grey: '#8b8a86',
  denim: '#2b466f',
  rust: '#a5512a',
  plum: '#5e3150',
  teal: '#2f6b6a',
} as const;

export type Dye = keyof typeof DYES;

export const YARN_KINDS = {
  cotton: { name: 'Cotton 8/2', fibre: 'cotton', diameter: 0.42, twist: 'S', tpm: 520, plies: 2 },
  fineCotton: { name: 'Cotton 16/2', fibre: 'cotton', diameter: 0.3, twist: 'S', tpm: 700, plies: 2 },
  wool: { name: 'Wool, two-ply', fibre: 'wool', diameter: 0.85, twist: 'S', tpm: 180, plies: 2 },
  heavyWool: { name: 'Wool, coverlet weight', fibre: 'wool', diameter: 1.1, twist: 'S', tpm: 140, plies: 2 },
  linen: { name: 'Linen 16/2', fibre: 'linen', diameter: 0.45, twist: 'S', tpm: 380, plies: 2 },
  silk: { name: 'Silk 30/2', fibre: 'silk', diameter: 0.24, twist: 'S', tpm: 900, plies: 2 },
  worsted: { name: 'Worsted wool 2/18', fibre: 'wool', diameter: 0.5, twist: 'S', tpm: 420, plies: 2 },
} as const satisfies Record<string, Omit<Yarn, 'color'>>;

export type YarnKind = keyof typeof YARN_KINDS;

export function yarn(kind: YarnKind, dye: Dye | string, name?: string): Yarn {
  const k = YARN_KINDS[kind];
  const color = dye in DYES ? DYES[dye as Dye] : dye;
  const dyeName = dye in DYES ? String(dye) : 'dyed';
  return { ...k, color, name: name ?? `${k.name}, ${dyeName}` };
}
