# The relief model

The articulated folio is built from mesh geometry. Each carrier has a pierced centre, an independently rotating outer rim, a hand-coloured paper face, a cut edge and a reverse. The pierced windows on the larger carriers reveal their radial arms. Eight brass sleeves surround the pivot. Separating the carriers also lifts the split fastener so its prongs can be seen.

At the selected UTC instant the renderer turns each carrier about its vertical axis by the geometric heliocentric longitude on the J2000 ecliptic. The right edge of the wheel is zero and longitude advances counterclockwise when viewed from above. Fabricated track radii, heights and medallion sizes make the mechanism readable. They do not represent astronomical distance, inclination or diameter. [Ephemeris conventions and checks](../sky/README.md)

The hinged sheet has its own star map. Its points come from the atlas's fixed-star catalogue and its connecting lines use catalogue positions. The trail and the raised sight pin use the apparent geocentric right ascension and declination on J2000 axes. The dated sight moves across the same chart until the field changes. The Earth sheet identifies the observer's location. [Star catalogue and reference frame](../sky/README.md)

The portrait badges, corner vignettes and gilded Sun reuse the original atlas illustrations in `public/art/`. The walnut surface uses an original generated diffuse texture in `src/relief/walnut.webp`. Paper fibres, lettering, graduations, tooling and prick marks are drawn into local textures. The renderer calculates highlights and directional shadows from geometry. Model dimensions and hardware are an illustrative construction.

The model opens only when the visitor lifts the instrument. The static atlas and the accessible sectional plate work without a graphics context. Three.js resources belong to the mounted relief and are released when it closes.
