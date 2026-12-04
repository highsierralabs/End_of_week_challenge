# T76 · Give a printed second reader room to record the deciding clue

Status: complete

Owns: src/second-reader/worksheet-style.js and one print-only element inside the signing group in worksheet.js, scoped blank worksheet QA

Depends on: T70, T74

## Goal

The printed signature now sits with its source, but the boxes use a small glyph and the paper offers no labeled place to record why that call was made. The play desk provides a pencil margin.

## Approach

Give pen marks a defined physical box size independent of available fonts. Add a short optional pencil margin alongside each printed signature. Keep recipient reasoning on the paper, separate from the five-call receipt. Avoid adding a field to the on-screen decision path.

## Acceptance

Print on A4 and Letter at 100% from a frozen release. Inspect actual dimensions and grouped content. The new area is hidden on screen, remains visible without scripts or background printing, and carries no author text. Recheck all five sheets and automatic reader receipt.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Print-only 3.5 mm boxes and two 6 mm lines appeared on all five worksheets per edition under the browser gate. The signature, its public ID and the blank pencil margin shared a page in 20 independently extracted signature sheets across four A4/Letter PDFs. A rasterized Letter sheet showed three clearly outlined boxes and two ruled writing lines. The screen version kept the ordinary five-call receipt and omitted the paper margin.
