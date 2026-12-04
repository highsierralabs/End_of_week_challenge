# T46 · Defer the optional desk tools until needed

Status: complete

Owns: scripts/pack/**; narrow entry point changes after coordination; scripts/qa/load-boundaries.mjs; plan

Depends on: T25, T30, T40, T42, T43

## Goal

A first visitor currently downloads the entire manual, dawn rehearings, transfers and both numeric editions before reading the first event. Improve that visit while preserving desk interactions and offline availability.

## Approach

Measure the shipping production bundle by module and the most expensive optional modules first. Prototype demand loading using local relative chunks only if it materially reduces cold bytes. Preserve code and stable cache semantics, guard a switch or close while loading, and surface any request failure with retry. Avoid turning the normal first view into a request waterfall.

## Acceptance

Compare same hardware, throttle and seed before/after for actual body bytes, first usable desk and request count. Verify cold ordinary/comparison editions, optional modules, slow click/close/reopen, and all-three-engine offline restart/update. Reject a regression or overcomplicated change.

## Progress

The existing Chromium performance observer ran three uncached visits per seed per build on the same machine. The two seeds were 0000VSN (ordinary duty) and C-00SABLE (comparison). The viewport was 390 × 844, DPR 2, with 4× CPU throttling, 80 ms latency and 1.6 Mbps downstream. The local HTTP responses used identity encoding.

| Cold result | Before | After |
| --- | ---: | ---: |
| Body bytes, both seeds | 288,103 | 250,103 |
| JavaScript bytes | 200,611 | 162,515 |
| Requests including HTML | 4 | 5 |
| Median usable desk, ordinary | 1,912 ms | 1,680 ms |
| Median usable desk, comparison | 1,946 ms | 1,664 ms |

The first reading opened in a median 82 / 79 ms before / after on ordinary duty and 67 / 88 ms on comparison duty. Signing took 63 / 52 ms and 70 / 57 ms respectively. These measurements describe three emulated visits per build per seed. Production compression, phone hardware and the first use of an optional tool have different costs.

The browser check interrupted the optional module with HTTP 503 and held its retry while closing the manual, changing editions and opening a new manual. Chromium, Firefox and WebKit verified that all three cold editions could sign before requesting the optional tool and that only the current view received its content. In persistent browser profiles, each engine restored an installed station and its signature after a full browser process restart with the server refusing all requests. A second worker generation renamed the optional asset and updated its integrity entry. Each engine then restarted offline again, opened the new manual, finished the same shift and opened its dawn light table.

The existing production smoke, archive, transfer, rehearing, printable packet and downloadable commissioning bench checks passed on the split build.

## Decisions

The module measurements put the ledger, comparison forms and day-crew replies among the largest sources. Each is used to draw or review a desk across editions. Keep the edition models available on the first desk. One deferred entry contains the manual, shift transfer, second reader, handover export and dawn readings. An HTML module preload starts the static shared dependency without waiting for the entry to execute. The first optional opening requests 39,741 additional bytes in the measured build.

A manual-only prototype removed about 18 kB from the entry. Separate independently bundled tools duplicated shared code. Native ESM splitting with a single common optional entry preserved source reuse and saved 38,000 body bytes on the cold visit. The worker integrity catalogue includes the shared and optional modules. A failed import can be retried in place with a fresh module identity at the same HTTP resource, including on a desk held only in memory.
