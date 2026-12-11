# Reading the wheel under glass

The brass instrument frames a second live SVG view of the engraved wheel. As the date changes, the original letters, degree marks, calendar, medallions and movable tracing all update in the glass. The full-size planet portraits are requested when the glass opens. Putting it away restores the artwork size appropriate to the tabletop zoom and device pixel ratio.

## Registering the glass

Four invisible points on the paper lie at the corners of the 560-unit square from (40, 40) to (600, 600). Their measured display positions define the projective transformation of the page. Inverting that transformation places the glass under a finger or pointer even when CSS perspective foreshortens the wheel. The cross on the paper and at the centre of the glass indicate the same source position. The outline shows the edge of the sampled disc projected back onto the tilted paper.

The glass presents a front-on view. Tilt stretches a small paper patch by different factors along different directions. For a local Jacobian **J** mapping paper units to screen pixels, the displayed power uses the area-equivalent linear scale √|det **J**|. At 4×, each paper unit under the glass occupies four times that local scale. The browser proof checks the value with independently placed SVG probes. The wheel can extend beyond its frame at high tabletop zoom. The readout then says how to bring the mark back into view.

## Reading a mark

- A world gives its dated heliocentric ecliptic longitude. The Sun marks the origin. The ordinary wheel compresses orbital radii and its distances cannot be measured in astronomical units. [Ephemeris and checked positions](../sky/README.md)
- The engraved compass reads the nearest whole degree. The zodiac band gives the bearing in the corresponding 30° sector. The calendar reads the nearest engraved UTC day using the actual length and current rotation of the displayed year. Stepping through marks lets a reader scan the wheel while holding the clock still.
- On the true-scale sighting rule, the glass follows the visible medallions and captions on the tracing. The compass witness gives the selected world’s geometric ecliptic longitude as seen from Earth. Sliding the alidade parallel to itself preserves that angle. The enlarged centre detail is labelled separately. Selecting Earth itself yields no observer-to-target direction. [Vector geometry and independent Mars bearings](../sightline/MEASUREMENT.md)

Keyboard users can follow the selected world with End, return to the Sun with Home, nudge the glass with arrows and use Shift for larger steps. Brackets scan adjacent calendar, compass or zodiac marks. The power selector covers 2×, 3×, 4×, 6× and 8×. Escape puts the glass away and returns focus to its button.
