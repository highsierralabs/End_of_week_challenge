# T59 · Exercise the release on a case-sensitive nested static host

Status: complete

Owns: scripts/qa/pages-portability.mjs, scripts/qa-support/pages-host.mjs and the published navigation aliases in scripts/offline/worker.js

Depends on: T00, T34, T56

## Goal

Verify that the built desk, commissioning bench and opt-in offline copy work with ordinary static hosting at the repository’s nested Pages path.

## Approach

Serve the real dist inventory with exact-case lookups on every operating system. Model directory slash redirects, gzip content negotiation and conditional GET for selected files. Open a deep-link night through the browser redirect, follow the visitor path into the optional module and the bench, then reopen the installed desk offline. Check browser resource requests and the host’s responses. Probe the ordinary project preview separately for a missing file and an unrelated route. These are local compatibility checks. Record live deployment independently.

## Acceptance

Verify the canonical URL preserves the query and fragment, both real entry documents load their own assets, wrong-case and missing paths return 404, and an installed copy opens supported visitor URLs offline. Confirm equivalent bytes in identity and compressed responses, a bodyless conditional response for a matching representation, a cold optional-tool load and no unrequested external HTTP requests. Report any failure at its public entry point.

## Progress

The real build loaded through the slash redirect on the exact-case host with its night code and fragment intact. Both the linked bench document and its directory URL loaded their scripts and artwork. The optional field manual module had no request on a cold desk and loaded as gzip on demand. The browser revalidated an existing response. Independent wire checks covered gzip against identity bytes, variant-specific ETags, conditional GET with a weak matching validator and an empty 304 body, plus compressed HEAD metadata. Wrong-case files, wrong-case directory names and the wrong-case project prefix returned 404. The project preview returned 404 for missing assets, missing pages and an unrelated path. The browser requested only local URLs throughout this visit.

Before the fix, an installed Chromium station returned the explicit commissioning document offline, but a bookmark to its normal directory URL or to the same HTML with a query failed with ERR_INTERNET_DISCONNECTED. The worker now normalizes top-level navigation requests for the two published index documents, including their directory aliases. The URL visible to the visitor retains its original query. The test observed the saved worker serving each bench bookmark offline and a return to the desk with the first signature intact. An unrecognized commissioning path reached the host and retained its 404.

A fresh isolated production build passed the portability test and the existing offline shift check. Chromium, Firefox and WebKit passed the missing-resource repair regression and reopened disconnected. The project source gate passed 123 Node tests, TypeScript and ESLint. The release runner discovers this as a browser test. Run `node scripts/qa/pages-portability.mjs` after `npm run build`.

## Decisions

The compatibility host reads only dist and uses a case-sensitive map of published filenames. The suite can run without a public deployment or an account.
