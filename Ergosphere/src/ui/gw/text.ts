// The words and numbers of the wave panel (plan T27): the status line, the live read-out, the
// remnant card with the published values beside ours, and the plots' text alternative. Pure:
// it takes what the snapshot says and a formatter, and returns strings, so tests can read
// exactly what a visitor reads.
//
// The one thing to know before changing anything: every number comes from model.ts (which
// passes T24's values through) or from plan T09's data table; this file only writes them out.
// Text is plain and in sentence case, and says "about" where a number is approximate.
import { type SimSnapshot } from '../../contracts/sim';
import { type Dimension, SIM_TIME_S } from '../../contracts/units';
import { source as dataSource } from '../../data/sources';
import { type KnownHole, type Measured } from '../../data/types';
import { type GwExtra } from '../../sim/systems/gw/wire';
import { type MergerExtra } from '../../sim/systems/merger/wire';
import { formatMeasured, hrefOf, shortCite } from '../catalog/measured';
import { formatNumber } from '../kit/quantity-core';
import { formatDuration, formatHertz, formatStrain } from './axis';
import { bandsAt } from './bands';
import { type LiveNumbers, MILKY_WAY_ESCAPE_KMS, lightDelaySeconds, liveNumbers, remnantCard } from './model';

export type Formatter = (value: number, dimension: Dimension, digits?: number) => string;

export interface TextSource {
  readonly label: string;
  readonly href: string | null;
}

export interface Row {
  readonly label: string;
  readonly value: string;
  readonly note?: string;
  readonly source?: TextSource;
}

export interface Readout {
  /** One sentence on what is happening. */
  readonly status: string;
  /** True when no pair of holes is radiating: the panel says so and still shows the faint trace. */
  readonly idle: boolean;
  readonly rows: readonly Row[];
  /** The remnant card, once a merger has finished. */
  readonly remnant: { readonly rows: readonly Row[]; readonly flags: readonly string[]; readonly published: string | null } | null;
  /** The plots' text alternative: peak strain, frequency, time to merger. */
  readonly summary: string;
  readonly live: LiveNumbers;
}

export interface ReadoutInput {
  readonly snapshot: SimSnapshot | null;
  readonly gw: GwExtra | null;
  readonly merger: MergerExtra | null;
  readonly distance: number;
  /** Largest |h+| the panel has drawn for this observer. */
  readonly peak: number;
  readonly known: KnownHole | null;
  readonly format: Formatter;
}

/** Smith et al. 2007, the Milky Way's escape speed (model.ts, MILKY_WAY_ESCAPE_KMS). */
const SMITH_2007: TextSource = { label: 'Smith et al. 2007', href: 'https://arxiv.org/abs/astro-ph/0611671' };

const sci = (x: number, digits = 2) => formatNumber(x, digits, { notation: 'times' });

function cite(key: string): TextSource {
  try {
    const s = dataSource(key);
    return { label: shortCite(s), href: hrefOf(s) };
  } catch {
    return { label: key, href: null };
  }
}

/** "published 63.1 (+3.4, −3.0) solar masses" for a value of the data table. */
function published(m: Measured | null | undefined): { note: string; source: TextSource } | null {
  if (!m) return null;
  return { note: `published ${formatMeasured(m)}`, source: cite(m.source) };
}

/** "a", "a and b", "a, b and c". */
function listOf(items: readonly string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]!}`;
}

function rowWith(label: string, value: string, extra: { note: string; source: TextSource } | null, note?: string): Row {
  if (extra) return { label, value, note: note ? `${note}; ${extra.note}` : extra.note, source: extra.source };
  return note ? { label, value, note } : { label, value };
}

/** Everything the panel writes, from one snapshot. */
export function readout(input: ReadoutInput): Readout {
  const { snapshot, gw, merger, format } = input;
  const live = liveNumbers(snapshot, gw, merger);
  const pair = live.pair;
  const record = input.known?.merger ?? null;
  const finished = merger?.last ?? null;
  const pairName = pair ? `${pair.names[0]} and ${pair.names[1]}` : '';

  let status: string;
  let idle = false;
  if (!gw) status = 'Waiting for the wave history. It starts when the simulation runs.';
  else if (live.stage === 'pair') status = 'Merger: the model has taken over the last orbits of the two holes.';
  else if (live.stage === 'ringdown') status = 'Ringdown: the new hole rings and settles.';
  else if (pair && pair.holes) status = `Inspiral: ${pairName} spiral together as the waves carry energy away.`;
  else if (finished) status = 'The merger is over. The trace shows what reaches the detector now.';
  else if (pair) {
    idle = true;
    status = `No merging pair here. The trace is the faint wave of ${pairName} orbiting, as it would reach a detector at this distance.`;
  } else {
    idle = true;
    status = 'Nothing here orbits, so there is no wave to show.';
  }

  const rows: Row[] = [];
  const bands = bandsAt(live.waveHz);
  if (live.waveHz > 0) rows.push({ label: 'Wave frequency', value: formatHertz(live.waveHz), note: bands.length ? `in the band of ${bands[0]!.instrument}` : 'outside every detector\'s band' });
  if (live.orbitalPeriodS !== null && live.stage !== 'ringdown') rows.push({ label: 'Orbital period', value: format(live.orbitalPeriodS / SIM_TIME_S, 'time', 3) });
  if (live.separationRg !== null && pair?.holes) rows.push({ label: 'Separation', value: `${formatNumber(live.separationRg, 3)} gravitational radii`, note: 'of the total mass' });
  else if (live.separation !== null && pair) rows.push({ label: 'Separation', value: format(live.separation, 'length', 3) });
  if (live.timeToMergerS !== null) {
    rows.push({ label: 'Time to merger', value: `about ${formatDuration(live.timeToMergerS)}`, note: live.timeToMergerBy === 'model' ? 'to the peak the merger model is playing towards' : 'an estimate: Peters\' formula at the orbit\'s frequency, worked out again as the orbit shrinks' });
  }
  if (live.chirpMass !== null && live.chirpMass > 0) rows.push({ label: 'Chirp mass', value: format(live.chirpMass, 'mass', 3), note: 'the mass the chirp measures' });
  if (live.powerW > 0) rows.push({ label: 'Radiated power', value: `${sci(live.powerW)} W`, note: `${sci(live.powerLsun)} times the Sun's light` });
  const strainNote = 'h+, at this distance and angle';
  rows.push(rowWith('Peak strain', formatStrain(input.peak), record?.peakStrain ? { note: `published ${formatStrain(record.peakStrain.value)} at detectors that were not face on`, source: cite(record.peakStrain.source) } : null, strainNote));
  rows.push({ label: 'Light travel time', value: `about ${formatDuration(lightDelaySeconds(input.distance))}`, note: 'left out of the time axis' });

  let remnant: Readout['remnant'] = null;
  if (finished) {
    const card = remnantCard(finished, input.known);
    const p = card.published;
    const r: Row[] = [
      { label: 'Masses in', value: `${formatNumber(card.massesIn[0], 4)} and ${format(card.massesIn[1], 'mass', 4)}` },
      rowWith('Mass out', format(card.massOut, 'mass', 4), published(p?.mass)),
      rowWith('Mass radiated', `${formatNumber(card.radiated, 3)} solar masses times c²`, published(p?.radiated), `${sci(card.radiatedJ)} J`),
      rowWith('Final spin', formatNumber(card.spin, 3), published(p?.spin)),
      {
        label: 'Kick',
        value: `${formatNumber(card.kickKmS, 3)} km/s`,
        note: card.beyondEscape
          ? `faster than the Milky Way's escape speed at the Sun, about ${MILKY_WAY_ESCAPE_KMS} km/s`
          : `slower than the Milky Way's escape speed at the Sun, about ${MILKY_WAY_ESCAPE_KMS} km/s`,
        source: SMITH_2007,
      },
      { label: 'Ringdown', value: `${formatHertz(card.ringdownHz)}, fading in ${formatDuration(card.ringdownTauS)}`, note: 'as emitted' },
      rowWith('Peak power', `${sci(card.peakLuminosityW)} W`, p?.peakLuminosity ? { note: `published ${formatMeasured(p.peakLuminosity)}`, source: cite(p.peakLuminosity.source) } : null, `${sci(card.peakLuminosityW * 1e7)} erg/s`),
    ];
    // Rev 6: the overtones' share of the energy, when the model carried any (T25 Rev 5).
    if (card.higherShare !== null) {
      const modes = card.higherModes.length ? `the ${listOf(card.higherModes)} ${card.higherModes.length > 1 ? 'waves' : 'wave'}` : 'the waves';
      r.push({ label: 'Overtones', value: `about ${formatNumber(card.higherShare * 100, 2)} percent of the energy`, note: `carried by ${modes} beside the main (2,2) one` });
    }
    const flags: string[] = [];
    if (card.outsideCalibration) flags.push('Outside the fits\' calibration: the masses or spins lie beyond the simulations the formulas were fitted to, so the numbers are extrapolated.');
    if (!card.energyMatched) flags.push('The wave model could not carry all the energy the fit asks for (as happens near a mass ratio of 1 to 10 and beyond): its loudness is held down, so the trace is weaker than the true signal.');
    if (!card.rateMatched) flags.push('The model\'s chirp could not be joined smoothly to the simulated orbit; its frequency jumps a little at the hand-over.');
    remnant = { rows: r, flags, published: p ? `Published values for ${p.name} are beside ours, with their 90 percent intervals.` : null };
  }

  const parts = [`Peak strain ${formatStrain(input.peak)}`];
  parts.push(live.waveHz > 0 ? `wave frequency ${formatHertz(live.waveHz)}` : 'no wave frequency');
  if (live.timeToMergerS !== null) parts.push(`about ${formatDuration(live.timeToMergerS)} to the merger`);
  else if (finished) parts.push('the merger is over');
  return { status, idle, rows, remnant, summary: `${parts.join(', ')}.`, live };
}

/** How far past a power of ten the factor must go before a new one is announced (Rev 5): no chatter at 99 and 101. */
const DECADE_MARGIN = 0.05;

/**
 * What the wave panel says aloud about the displays' exaggeration (Rev 5, accessibility audit):
 * a line only when the automatic factor moves into another power of ten, by a little margin, and
 * nothing while the visitor sets it by hand (the slider speaks for itself then). `before` is the
 * power of ten last announced, null at the start. Returns the power to remember and the line.
 */
export function exaggerationNews(before: number | null, factor: number, manual: boolean): { readonly decade: number | null; readonly line: string | null } {
  if (!Number.isFinite(factor) || !(factor >= 1)) return { decade: null, line: null };
  const log = Math.log10(factor);
  if (before === null) return { decade: Math.floor(log), line: null };
  if (log >= before + 1 + DECADE_MARGIN || log < before - DECADE_MARGIN) {
    const decade = Math.floor(log);
    return { decade, line: manual ? null : `Strain now shown at least ${formatNumber(10 ** decade, 2, { notation: 'times' })} times larger.` };
  }
  return { decade: before, line: null };
}
