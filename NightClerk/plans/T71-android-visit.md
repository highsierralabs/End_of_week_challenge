# T71 · Return to duty in Android's own browser

Status: complete, with platform limits recorded below

Owns: optional scripts/platform Android visit tooling and this plan

Depends on: T56, T67

## Goal

Exercise the built station in Chrome running inside a freshly booted Android OS image, including the phone keyboard, physical orientation state and a disconnected process restart.

## Approach

Create an isolated, disposable AVD with the installed SDK and system image. Check host resources and hardware acceleration first. Use a dedicated serial and ADB endpoint, limited memory and cores, software rendering, a hidden emulator window and no saved snapshots. Expose the local production build through ADB reverse. Use synthetic desk notes and local visitor controls. Attempt a local launcher shortcut if Chrome offers an account-free path. Remove only the temporary guest and its files.

## Acceptance

Record the OS and browser versions, five calls, native keyboard edit, rotation, background/return and offline process recovery from a fresh Chrome process. Bound shortcut claims to what the guest actually creates. Identify any blockers precisely. This is an optional platform experiment outside the release verifier.

## Progress

The host had 24 logical CPUs, 43.6 GiB free RAM and 142 GiB free space on the temporary volume at preflight. WHPX reported hardware acceleration available. The SDK emulator (36.4.10) booted the installed Android 16, API 36 Google Play x86_64 image with its bundled Chrome 134.0.6998.135. The temporary phone was configured for two vCPUs, 2 GiB RAM, 720 × 1280 pixels at 320 dpi, SwiftShader rendering, a private ADB server and a local socket with no upstream network. The guest ran with airplane mode on, Wi-Fi and mobile data off, and an empty routing table. Chrome was used without an account.

The optional Windows run requires the installed SDK emulator, platform tools, Android 36.1 Google Play x86_64 image, WHPX, PowerShell 7 and the pinned project dependencies. Run `npm run build`, then `pwsh -NoProfile -File scripts/platform/android-visit.ps1` from the project directory. Each invocation creates its own guest and app data. The launcher refuses a collision on its dedicated ports. Native launcher and document-picker automation targets the English labels of this image.

## Observed on Android

On Juniper changeover J-0000020, Android taps opened the field check and selected each order. The Android input method was visibly active while the visitor typed a note and deleted its final character. Both landscape and portrait retained the draft. The first two signed orders were WATCH and FILE. At that point the active and archive entries each held those calls, the Juniper identity and the signed words “Juniper timing.”

An ordinary Home and Chrome return kept the original Chrome process and displayed two signed slips. In a second return, Chrome spent 6.5 seconds in the background before the test removed the reverse connection, closed the HTTP source and force-stopped the browser. The Chrome process had exited. A new Chrome process opened the clean station URL from its service worker, returned to J-0000020 with two signed slips, and reopened the original note. The visitor signed WAKE, WATCH and FILE while disconnected. Dawn and all five signed orders survived another reload.

An earlier pilot force-stop without that settling interval reopened the offline station at the default posting with no signatures. It lacked a pre-stop comparison of both stored records. The difference remains unresolved. The controlled run establishes recovery in its observed sequence and gives no minimum time for Chrome to persist a write.

Chrome and the Android launcher accepted the account-free Create shortcut and Add actions. Android registered a pinned Night Clerk shortcut for the tested origin. The OS diagnostic redacted its path, and the run did not observe the desk launching directly from its icon. The clean manifest launch address and the clean offline return through Chrome were checked separately.

Android Chrome saved the private five-slip JSON file into guest Downloads. A fresh origin displayed zero signed slips and had no shelf entry for J-0000020. The visitor selected the downloaded JSON in the Android system document picker and chose Open this shift. The resulting dawn contained the original five calls and signed note in both active and archive records. Chrome also saved the separate blank worksheet HTML in Downloads. After its entry was tapped, the browser exposed no inspectable content-URI page, so interactive worksheet use through that Android route remains unverified.

The core visit, fresh-origin import and worksheet download were exercised in consecutive segments on the same temporary guest while stabilizing the automation. The optional runner puts them in that order. No physical phone, user profile, remote server or store installation participated.

## Decisions

Use only a new temporary guest and a local build. Retain no browser profile or personal data in the project.

