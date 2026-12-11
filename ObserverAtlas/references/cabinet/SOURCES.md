# Sources for the paper studies

Checked 11 December 2026.

## Light and shadow

The atlas ephemeris supplies the illuminated fraction for an observer at the centre of Earth. Astronomy Engine's IlluminationInfo uses the familiar projected-sphere relation k = (1 + cos α) / 2. The cabinet inverts this to recover the Sun–planet–observer angle. A movable paper eye can substitute a hypothetical angle. The sight is rotated for display so its bright limb faces right. The spherical silhouette and its shadow are independent of the engraved surface illustration. [Astronomy Engine](https://github.com/cosinekitty/astronomy)

## The reference plane

The paper model freezes inclination and ascending node at the J2000 values in JPL Table 1. Earth is placed in the reference plane. All other bodies have circular, equal-radius orbits in this diagram so their inclination can be compared. Only the longitude that sets the model's pointer follows the atlas date. For an ecliptic longitude λ, inclination i and node Ω, the argument measured in the orbital plane is atan2(sin(λ − Ω) / cos i, cos(λ − Ω)). The ecliptic latitude is asin(sin i × sin u). The optional fivefold enlargement applies to the drawn angle alone. [JPL approximate positions and Keplerian elements](https://ssd.jpl.nasa.gov/planets/approx_pos.html)

## The measure of worlds

The diameters use twice JPL's listed mean radii. That table defines these as the radii of spheres with the same volumes as the planets. All circles on a size plate use the same length scale, including the repeated measuring discs. A displayed kilometre value is rounded to the nearest kilometre. The giant planets are drawn as spheres, and Saturn's rings are excluded. [JPL planetary physical parameters](https://ssd.jpl.nasa.gov/planets/phys_par.html)
