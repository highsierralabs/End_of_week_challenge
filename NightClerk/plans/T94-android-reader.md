# T94 · Receive a public worksheet with Android TalkBack

Status: complete

Owns: this plan and a reader mode in the existing optional Android TalkBack probe.

Depends on: T84, T85, T90

## Goal

Test the recipient’s public worksheet using Android input and the stock TalkBack service on a fresh private emulator. Follow the night’s event index, inspect a named source, make independent calls and read the resulting receipt.

## Approach

Wait for the T90 owner’s corrected source, build it in isolation and serve only the built release over a guest loopback reverse connection. Reuse the T84 service binding, native focus capture and temporary guest cleanup. Check the initial blank worksheet and absence of a sender’s state, the public night identity and final receipt. Observe Android’s native overlay when focus changes. Keep any evidence screenshots under ignored shots.

## Acceptance

Record image, browser and service versions. Distinguish real Android keyboard or touch actions and observed native focus from DOM inspection. Verify the recipient’s five choices and receipt if the installed browser can complete the path. Record any measured defect and coordinate a correction with the worksheet owner. Do not claim spoken output unless actually measured.

## Progress

The earlier Android run verified the public HTTP route with browser-controlled inputs. T94 repeated receipt entry with Android input.

A fresh Android 16/API 36 guest ran the bundled Chrome 134.0.6998.135 with TalkBack 16.0.0.777931756. The service manager reported a bound spoken-feedback service and active touch exploration. The build contained the T90 link tab stops, focusable fragment targets and corrected trace styling supplied by the worksheet owner.

At the code-only J-0000020 URL the five radio groups were empty, the receipt had no value, and both Web Storage areas were empty. The page had no dawn-handover, crew-response or clerk-margin heading. Android Tab and Enter opened the first indexed event, “Taking the keys.” The visitor scrolled the printed Outpost return into view and long-pressed the word “retained” in “J-28 · retained roll.” The native selection showed the word and two selection handles. The reader did not supply a signed shift, note or sender file.

Android keys selected WATCH, FILE, WAKE, WAKE and WATCH in order. The back links returned focus to the event index, and the index receipt link landed on the named receipt section. Tab reached the selectable receipt field. Both the HTML value and the settled native display read “J-0000020 / WATCH FILE WAKE WAKE WATCH.” Local and session storage remained empty. The green TalkBack outline was visible on the selected first order and on the receipt field. The source evidence is a real Android text selection, not a measurement of the spoken wording.

The native compositor can finish scrolling to an accessibility target after HTML focus has already changed. The first index link showed the orange keyboard outline. The event acquired HTML focus, but a large green rectangle could still lie over the preceding index during the scroll. Its dimensions alone cannot identify the visible event text. Green matches on individual targets are diagnostic. The required checks cover the activated index and event, named source on screen, selected calls, focused receipt and recipient storage.

## Verification

The final run passed every required check. Android screenshots showed the orange index keyboard outline, the selected source word, the green outline on the checked WATCH radio and the green outline around the completed receipt text. The visual checks for those last two controls matched their screen bounds. The project type check, lint and 145 tests also passed.

## Reproduction

Build the station locally and run `pwsh -NoProfile -File scripts/platform/android-visit.ps1 -Mode reader` from NightClerk with the T71 SDK prerequisites. The mode starts from the public URL `reader.html?night=J-0000020` on a fresh origin. The existing T84 capture helper writes Android screenshots into ignored `shots/android-talkback/` under the `reader-` prefix. The desk and TalkBack desk modes are also available independently.
