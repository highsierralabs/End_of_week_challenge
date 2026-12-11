# The celestial globe

The outside view depicts a hand-coloured paper celestial globe on a graduated brass meridian. The inside view is the observer’s north-up orthographic sky plate. The two views share the dated sight, aim, angular scale and visible hemisphere. Viewing the marked shell from the other side reverses the orientation of increasing right ascension across the page. The Earth, sightlines, shell mark and mapmaker’s eye are shown in section beside the instrument.

## Projection and orientation

For right ascension α and declination δ on the J2000 equator, the unit direction is **v** = (cos δ cos α, cos δ sin α, sin δ). At the centre (a, d), construct the east tangent **e** = (−sin a, cos a, 0), the north tangent **n** = (−sin d cos a, −sin d sin a, cos d) and the viewing direction **c** = (cos d cos a, cos d sin a, sin d).

The horizontal coordinate in sphere radii is **e**·**v** on the outside and −**e**·**v** on the inside. The downward screen coordinate is −**n**·**v** on both sides. The signed depth is **c**·**v**. A star is visible at zero or positive depth. For a short line segment that crosses the limb, intersect the chord with the zero-depth plane and normalise the resulting vector to the unit circle. This preserves the direction of the short spherical arc's limb intersection. Both hidden endpoints yield no stroke. The optional dotted grid traces the opposite hemisphere separately.

An inverse pick recovers the near depth from √(1 − x² − y²) and recombines the three basis vectors. Outside the projected disc it returns no direction. At either celestial pole the centre meridian sets the orientation and the compass caption describes the rotation of right ascension around the pole. The stand’s outer band supports the shell. The visible hemisphere depends on the chosen celestial direction, independent of terrestrial location.

## Measurements and artwork

The globe uses the atlas catalogue of 3,783 J2000 stars from HYG 4.1. Magnitude controls the printed star size. The retained magnitude limits depend on declination. Proper motions are held fixed. A tap can identify an unnamed star by its Hipparcos number. The 120 illustrative joins use existing catalogue endpoints. [Star selection, licence and reproducible source](../sky/README.md#the-fixed-stars)

The selected IAU region reuses the register's sampled B1875 outlines transformed to J2000, including both parts of Serpens. The ecliptic is the transformed unit J2000 ecliptic equator from the same Astronomy Engine rotation used by the atlas. [Region geometry and boundary source](../register/README.md) · [Ephemeris method and Horizons checks](../sky/README.md)

Daily samples trace the apparent direction seen from the centre of Earth. A solid stroke reaches the selected UTC date and a dotted stroke continues through the rest of the plotted interval. The chart's station calculation supplies the diamonds where apparent ecliptic longitude turns. The globe uses the chart's fixed date window so the observations can move while the globe remains still.

The traditional figures reuse the atlas's original sixteen illustrations in `public/figures/`. Each small decorative engraving lies on a local east/north tangent patch and foreshortens as the globe turns. The actual stars, constellation edges, ecliptic and trail are projected from their own coordinates. The case, brasswork, graduations, walnut foot, illumination and paper are drawn locally. The mounted ring and front of the cradle can cover a mark; tapping the brass leaves the selected measurement in place.
