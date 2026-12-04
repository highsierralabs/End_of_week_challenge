# T49 · Write one five-slip night with a continuous station history

Status: complete

Owns: src/changeover/** (records and replies only), tests/changeover-records.test.js

Depends on: T00, T28, T34, T35

## Goal

An ordinary posting deals independent incidents. On this posting the duty clerk follows one crew through a changeover at Juniper. The route in service on a previous slip can change, and the next call must depend on the route that actually supplied its evidence.

## Approach

Implement makeChangeoverNight(seed) and changeoverReply(slip,call). Five chronological recurring beats cover baseline, signed patch or aborted request, reel change, acceptance and relief. Each slip owns two normalized hut channels, four printable exhibits and the visible change log up to that instant. Derive all times and any mark positions from actual records. Vary which route carried the return, coverage, matched service injections and ongoing faults across seeds so a title cannot uniquely predict its call. The standing orders remain unchanged. Each slip is independently decidable from its own cumulative copies. Use only fictional original records. Add changeover:true, changeLog [{time,entry}], stable canonical field names, clock times in chronological overnight order, and all base Slip fields. Each crew reply returns {author,note}. No changes to existing editions, public navigation or shared bindings in this unit.

## Acceptance

Check that every issued route follows its authorized changes, missed or pending work does not switch it, copy vs local evidence and brackets match the papers and no slip includes a future entry. Check repeatability, variation by stage, all three calls, five distinct times and trace bounds across many seeds. Include a visitor-visible independently derivable ruling and hand-inspected sample.

## Progress

Implemented the five-slip night, four printable checks per slip, cumulative signed log, two sampled hut traces and call-specific crew replies. One crew follows the same selector, spool and continuous archive through sign-on, a transfer request, the paper splice, drive acceptance and relief.

The unit tests independently read the printed papers and signed log for 384 seeds (1,920 slips). They verify all three dispositions at each stage, chronology across midnight, distinct copies of preceding entries, a missing reel, a timed quiet reel, an unbounded comparison, repair after repeated live loss, and a current fault despite an accounted hut signal. Trace extrema were checked against the clock paper at six seeds including both unsigned endpoints. Two additional fixtures exercise the inclusive 12 ms clock allowance and a raw 12 ms difference whose uncertainty puts it outside. JavaScript typecheck, lint and the full Node suite passed at the unit boundary.

Hand-inspected seed 72. J-28 prints the hut replay at 20:39 and 22:21. The empty drum at 00:22 still leaves a connected work ticket for both hut marks. By 02:39 the signed seal places J-29 on the field pickup. Its four clock-adjusted differences of 8 ms plus 4 ms uncertainty meet the inclusive 12 ms limit. At 04:42 each independent tap counted four lamps while the running drawer returned one in each trial.

## Decisions

The source of locally printed paper follows the last sealed plug. A held or withdrawn request, a drive acceptance stamp and a change of duty clerk cannot change that source. The fast hut recorder and the continuous archive are separate. A scheduled drawer replacement after a failed audit has an acceptance record before the next incident. An earlier repair cannot certify the current audit. Crew responses describe the signed decision at its docket without changing subsequent records.
