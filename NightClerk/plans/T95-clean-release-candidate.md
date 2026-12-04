# T95 · Rebuild the release from its tracked source and inspect the complete visitor package

Status: candidate verified for publication

Owns: release candidate verification, release documentation and this plan

Depends on: T75, T84, T85, T86, T87, T89, T90, T91, T94

## Goal

Verify the final combination of native accessibility, desktop and portable papers, public links, print styles, gallery images and offline resources using only the proposed public source.

## Approach

Export the tracked project into a new private directory whose path includes spaces and a non-ASCII character. Install the lockfile from scratch. Run source checks, build and smoke. Compare every dist byte with a second independent checkout and regenerate all five gallery files. Run the complete release verifier and practical assembled-site visits against that same product tree before publication.

## Acceptance

Two clean builds agree on exact resource paths and hashes. The offline catalogue and public reader use the current packed names. Media recapture matches the gallery assets. The full release verifier and final shared repository gate pass. State physical platform and native accessibility limits where relevant; do not publish private profiles or traces.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

A fresh Git archive of 2ec66c0 was extracted under a directory containing spaces and an accented character. A new lockfile install supplied 84 packages. Source checks passed all 145 tests. The complete release verifier passed 57 QA programs in 473.7 seconds, including prerequisites, source checks and production build. The checks exercised Chromium, Firefox and WebKit.

Two separate source exports built the same 21 deployment files, 847,496 bytes in all. The SHA-256 of the sorted path, length and file-hash list was `6eae180e6446a3aa5d12b40a40bb757ca3f466f7c99313767c0c88305500fc25`. A fresh capture of the production game reproduced all five tracked gallery files byte for byte, totaling 1,641,949 bytes. The corresponding gallery manifest digest was `0749f2fb0787cbbdd90e47cf08d2402f0a63042f056f5b11c986344670a9e594`.

An installation of the earlier station from 46727b2 upgraded to this product build in Chromium, Firefox and WebKit. Each browser recovered the signed shift after a disconnected process restart. A separate visitor run on the assembled gallery followed both motion preferences to the desk, checked every deployed resource, finished a shift, saved a signed handover, opened a second-reader worksheet and reopened the installed instrument bench offline. The final repository gate and public host are checked at publication.
