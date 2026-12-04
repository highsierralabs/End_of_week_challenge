import {extraAlternates,extraLead} from '../extra-duty/extra-duty.js';
import {instrumentReturns} from '../cases.js';
import {ledger} from '../library/ledger.js';

const leadReading = {
  'brass-key':'service', 'carbon-copy':'clock', 'saddle-triple':'outpost',
  'reference-hold':'service', 'shut-shutters':'outpost', 'stalled-spool':'health',
  'roof-drive':'health', 'unpaired-teeth':'outpost', 'two-combs':'clock',
  'gate-cycle':'service', 'unlogged-gap':'service', 'blind-gaps':'health',
  'brush-noise':'health', 'blind-saddle':'clock', 'live-ground':'health',
  'delay-line':'clock', 'offset-pair':'clock', 'paired-field':'outpost'
};

/** Preserve both acquisition channels and the original slot. Generate the sibling
 * records with the same receipt and delay settings the duty desk would have issued.
 * @param {import('../types.js').Slip} slip
 * @returns {import('../types.js').Slip[]}
 */
export function alternateHistories(slip) {
  if(slip?.extraDuty) return extraAlternates(slip);
  const slot = /^slip-([1-5])$/.exec(slip?.id);
  if (!slot || !Object.hasOwn(ledger,slip.family)) return [];
  const family = ledger[slip.family];
  if (!family.some(record=>record.key===slip.storyKey)) return [];
  const siblings = family.filter(record=>record.key!==slip.storyKey);
  // Vary the order of the two packs without assigning an outcome to A or B.
  const [hours,minutes] = slip.time.split(':').map(Number);
  if ((hours+minutes)%2) siblings.reverse();
  return siblings.map(record=>({
    ...slip, storyKey:record.key, expected:record.expected, finding:record.finding,
    decisive:record.decisive, checks:instrumentReturns(record,slip,Number(slot[1])-1)
  }));
}

/** @param {import('../types.js').Slip} slip */
export function decidingReading(slip) {
  if(slip?.extraDuty) return extraLead(slip);
  return slip.checks.find(reading=>reading.id===leadReading[slip.storyKey]);
}
