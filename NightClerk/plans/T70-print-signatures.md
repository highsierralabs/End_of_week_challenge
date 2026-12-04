# T70 · Keep the clerk’s paper signature with identifiable evidence

Status: complete

Owns: src/second-reader/worksheet-style.js, narrow print-only worksheet markup, scripts/qa/blank-worksheet.mjs and T70 verification

Depends on: T61, T64

## Goal

A physical read-through of the blind Juniper packet found complete pages containing only three call boxes. A loose sheet should identify its night and event and give the reader a source record by which to place the signature.

## Approach

Separate print spacing from touch target sizing, retain legibility on A4 and US Letter, and keep the signing area with the final instrument receipt where the paper size permits. Add night ID and event time to the printed signature where it can help reassemble an individual sheet. Preserve all text, table cells, plot endpoints and the existing screen workflow.

## Acceptance

Inspect downloaded blank packets from all five editions, print with scripts off in Chromium on A4 and Letter, and check actual PDF page text plus representative rasterized pages. Confirm that every signature sheet carries its identifying code, time and relevant paper; all five extractions have the same clerk-facing content and no key.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

The blind reader’s Juniper issue originally printed three choices alone on two A4 pages and on two Letter pages. After the change, all 70 signature areas in fourteen scripts-disabled Chromium PDFs included a full final source record plus night code, event number and station time. The cover carried the five-call return receipt. With 12 mm physical page margins the four unlinked editions used 11 pages each. Three tested changeover nights used 12–14 pages depending on their cumulative records and paper size. Text extraction found at least 419 characters on every printed page. Poppler-rendered Letter pages were inspected for margins, table widths and handwriting space.
