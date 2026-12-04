---
id: T12
title: Presets and kits
status: planned
owner: Opus
owns:
  - src/presets/
  - tests/presets/
depends: [T00, T02, T03, T04, T05]
updated: 2026-12-03
---

# T12 Presets and kits

## Goal

Named patches for the two synths, kits for the drum machine and settings for the rack (architecture section 4): data keyed by ParamSpec id, grouped by what a track is for (bass, lead, pad, pluck, keys, bells, brass, arp), each checked by rendering it (level, tuning, no clipping, decays to silence) and described by its measured spectrum, since nobody building this can hear it.

## Approach

To be written in full by the orchestrator before this task starts, from what the tasks it depends
on actually exported (their final reports and plan Interfaces sections).

## Checks

To be written with the approach. Always: `npm run check:task -- T12` passes.

## Progress

- [ ] plan detailed
- [ ] built
- [ ] checked

## Decision log
