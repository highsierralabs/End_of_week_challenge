# T51 · Read the changeover from issued papers alone

Status: complete

Owns: scripts/qa/changeover-audit.mjs and plan findings

Depends on: T49, T50

## Goal

Check whether five connected incidents remain fair to someone who opened the desk without knowing the generator or future route changes.

## Approach

Extract masked evidence sheets from actual production visits covering every stage and outcome, publish no names or private data. Seal decisions before comparing them with authored outcomes. Examine whether a stale route, aborted patch or a missing clock can be mistaken for a new independent record. Report prior source exposure and correct any real mismatch.

## Acceptance

At minimum include file, watch and wake on repeated stage titles, signed vs proposed switches, a previous shift's same numeric seed, narrow phone and desktop, full shift handover and narrative consistency. Retain a reproducible readback audit and distinguish nonhuman validation from human playtesting.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

A fresh model reader received only the project conventions, the three standing orders, 25 shuffled source sheets and a blank judgment file. Its sealed calls matched all 25 crew rulings (8 file, 9 watch, 8 wake). It identified an ambiguous ticket on an isolated load and a missing ordered patch history. The revised paper now prints each known log line through that slip and explicitly names the connected or isolated destination. The same reader rechecked all 25 revised sheets before seeing the key and agreed on all 25. A final wording edit identified an intact selector seal independently of its input. The reader’s revised evidence sentences, both decision sets and both pairs of source/judgment digests are preserved in [the masked review record](T51-readings.json). Regenerate the order with `node scripts/qa/changeover-audit.mjs blind NEW first-courier`. The reviewed sheets were machine-read, with no claim of human playtesting.
The revised linked handover printed as 17 nonempty pages on Letter and A4 for J-0000020. Both covers retained the five call pairs. The consolidated log, including the selector history through relief, fit on the final page of each. Verified extracted text and visually inspected the rendered final page.
