# T84 · Android native screen-reader visit

Status: complete

Owns: this plan, scripts/platform/android-talkback.mjs, the optional talkback mode in the existing isolated launcher, the disposition radio bounds in src/desk.css, and their 320px regression in scripts/qa/accessibility.mjs.

Depends on: T71

## Goal

Determine whether a mobile visitor using the screen reader supplied with the installed Android image can inspect the first slip, follow a specific piece of evidence and sign a call.

## Approach

Boot a new isolated guest with the same local Android 36.1 Play image and resource/network restrictions as T71. Inspect the package manager and Android accessibility service manager for actually installed spoken-feedback services, including services that start disabled. If available, activate a native screen reader only in the disposable guest and check its actual focus or spoken output. Keep host accessibility settings, other devices, profiles, network access and external packages outside the experiment.

## Acceptance

Record image identity and the installed accessibility service evidence. Report the native interaction path and any observed defect if the image offers a usable screen reader. If it lacks that facility, distinguish this from an application failure and stop. The optional probe is outside the regular release verifier.

## Progress

The fresh Android 16 guest supplied Android Accessibility Suite 16.0.0.777931756, including TalkBack, Select to Speak and a separate Switch Access service. The Android service manager showed TalkBack bound with spoken feedback and touch exploration active. Chrome was the bundled 134.0.6998.135.

On the original build, Android's green accessibility focus appeared on the “Three knocks” heading, the open Service log (“No injection”), the margin citation, the selected watch order, the sign button and the next title, “The missing ink.” Native keyboard input checked the open reading and signed WATCH. The saved slip contained the service citation and the signed order. The screenshot of the selected watchlist option showed the green native focus around a 32 × 34 physical-pixel box beside the left icon. The orange keyboard outline separately enclosed the full label. The native radio was transparent and absolutely positioned eight CSS pixels from the label's start.

A clean direct visit to the separate T85 browser worksheet candidate in the guest's Chrome started with five empty choices. Browser-controlled inputs produced the exact receipt “J-0000020 / WATCH FILE WAKE WAKE WATCH.” This companion observation exercises the ordinary Android browser URL; it does not measure TalkBack operation of the worksheet.

## Reproduction

After building the production station, run `pwsh -NoProfile -File scripts/platform/android-visit.ps1 -Mode talkback` from NightClerk. This uses the local T71 Windows/SDK prerequisites and creates a fresh private guest. The default launcher mode still exercises the original Android visit. The service check records native screenshots under ignored `shots/android-talkback/`. Android screenshot pixels include the accessibility overlay, while browser-only screenshots omit it. Inside the guest, the check queries Android’s package and accessibility managers, navigates with Android keys and compares the green native focus rectangle with the visible order. Its pixel threshold applies to this installed stock image, density and theme. The scripted case observes focus and activation. It does not measure synthesized audio, pronunciation, swipe-reading order or a physical handset.

## Outcome

The corrected radio input covers its paper label. In a new guest on the rebuilt station the selected Dawn watchlist order measured 584 × 173 physical pixels. TalkBack outlined 580 × 170 pixels, compared with 32 × 34 before the fix. The separate keyboard outline stayed visible. The first service record still said “No injection.” The visitor cited that record, selected WATCH with the Android arrow key, tabbed to Sign & continue and pressed Enter. The desk stored WATCH with its service citation and moved to “The missing ink.” Saved native screenshots include the evidence, citation, order, sign control and next title.

The browser accessibility gate passed at 320px with a geometry and edge-tap check for all three named native radios. Chromium, Firefox and WebKit also passed a separate check of full-row bounds, edge taps, arrow-key selection from a focused radio and subsequent visible focus on Sign. Type checking, lint and the 145-test project suite passed. The before/after native captures are stored under ignored `shots/android-talkback/` as `before-order.png` and `03-order.png`.
