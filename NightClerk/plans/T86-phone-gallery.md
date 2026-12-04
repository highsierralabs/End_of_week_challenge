# T86 · Read the phone screenshot at phone width

Status: complete

Owns: scripts/media, docs/screenshots and the phone-image line of README.md.

Depends on: T43, existing gallery capture and release manifest.

## Goal

Measure how much screen width a desk panel actually gets when the three-view montage appears in a narrow README. If panel content is too small to read there, offer a single real phone screenshot at that viewport while preserving the desktop montage and gallery contract.

## Approach and acceptance

Use a local rendered README image with realistic content padding and inspect it at 320, 390 and desktop widths. Inspect the original screenshot and compare the revised legibility, selected file, byte size and actual image dimensions. Capture from a current isolated production build and verify the release colors, game state and framing. Keep generated proof files under ignored shots. Report the limits of the local rendering.

## Findings and change

The 1190 × 844 montage contains three 390 CSS-pixel-wide views. In a locally rendered README image column with 16 px side padding, a 320 px viewport displayed it at 288 × 204 and each view occupied 94.4 px. At 390 the montage was 358 × 254 and each view occupied 117.3 px. At those scales, a 14 px game entry was only about 3.4 or 4.2 px tall. Inspection of actual rendered screenshots confirmed the headings were recognizable while the entry and detector labels were too small to read comfortably.

Captured the live first slip of night 0000VSN in a 360 px phone layout at 2× density. Its 720 × 1440 WebP shows the real jump buttons, event, full entry, both detector traces and recorder controls. The capture finds the jump bar and bottom of the recorder in the production DOM. The README uses this image through 640 px viewport width and retains the existing montage above it. The new file is 67,498 bytes, compared with 214,395 bytes for the montage. No asset was added to the game download.

## Verification

The actual edited README image element rendered through a local HTTP server selected and requested exactly one expected image in Chromium, Firefox and WebKit at 320, 390, 640, 641 and 1280 px. At 320 and 390 it displayed the single view at 288 × 576 and 358 × 716. Its entry now appears at about 11.2 and 13.9 CSS px, respectively. At 640 the single view retained its native 360 CSS px width. At 1280 the unchanged desktop montage displayed at 980 × 695 in the fixture. Visually inspected the two narrow references, a before image and the desktop montage. GitHub documents HTML picture support and relative repository image paths in its [Markdown documentation](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax#the-picture-element).

Regenerated all five media files from a freshly built isolated copy of the current Night Clerk source. The four existing media matched their shipped bytes exactly, including the 1200 × 675 cover, 832 × 468 GIF (87 frames, 10.88 seconds), mobile montage and comparison. The manifest continues to select the same cover and GIF. Type checking, lint and all 143 unit tests passed. The release owner can run the same capture again after assembling the final source.

Viewport and image-selection checks used a local README column with 16 px padding and 1012 px maximum outside width. The GitHub-hosted README and physical devices were not tested.
