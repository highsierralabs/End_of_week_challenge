# T24 · Compare two independent night desks

Status: complete

Owns: src/second-reader/**, tests/second-reader.test.js, scripts/qa/second-reader.mjs; T04 handover host and T22 print footer routed by integrator

Depends on: T09, T12, T22

## Goal

Two people can work a shared night separately and at dawn see where their decisions differed without sharing free-text notes or opening an account.

## Approach

Use a legible, printable short receipt containing only the exact night identity and five decisions in order. Generate or accept it only on a completed desk. Verify both the edition and seed before comparison and label each person's calls using standing orders. Keep the seed-only link spoiler free. Make the optional worksheet available behind a single dawn disclosure, separate from choosing another posting.

## Acceptance

Check mismatched seeds/editions, malformed codes and incomplete shifts, exact matching rows, one disagreement, keyboard/phone use, no save mutation and no additional network requests.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Four independently played comparison and ordinary shifts covered agreement and disagreement, wrong night and edition, editable input, phone and keyboard use, portable receipts and seed-only links. The comparison made no network requests and changed no saved calls.
