# Reading the sighting rule

On the main wheel choose **Earth sight**. The thin line joins the centres of Earth and the selected planet. Slide the brass alidade until its pivot reaches the Sun. Its direction stays parallel to the line and its tip points toward the red witness on the fixed longitude scale. The original calendar stays outside the tracing and turns the date in either direction.

## A measurement to try

Choose Mars and 30 October 2022 at 00:00 UTC. Pin the 85.30° bearing and advance to 8 December. The open circles preserve the former positions of Earth and Mars. The new bearing is 75.87°, a westward displacement of 9.43°. The pin reports the smaller signed arc between the endpoints. Multiple full turns between widely separated dates cannot be recovered from two endpoints. [Independent worked reference](../sightline/MEASUREMENT.md)

## Scale, coordinates and sources

The tracing looks down from the north ecliptic pole. Its horizontal coordinates are the simultaneous heliocentric J2000 ecliptic vector components in AU. The artwork maps (x, y) to (320 + sx, 320 − sy) using the same scale factor s for both axes and every body on the tracing. This includes the earlier open marks. The scale bar adapts when the selected planet changes. Symbols and the labelled close-up of tightly spaced centres are enlarged. The main sheet retains the original centre positions.

Subtract Earth's projected components from the target's and take the polar angle, increasing eastward from the right edge of the compass. Earth itself and coincident projected centres have no defined bearing. The apparent star-chart direction additionally includes light travel time and annual aberration. The sheet prints the signed difference between the two computed directions in arcseconds. Its decimal places describe that model difference. [Coordinate conventions and Horizons query](../sky/README.md)

The independent check subtracts 91 pairs of archived JPL Horizons heliocentric vectors, covering seven targets at thirteen epochs. The largest discrepancies among these samples were 16.72 arcseconds in longitude, 0.0158 sheet unit at a planet centre and 0.0209 sheet unit at the 258-unit compass radius. One sheet unit is 1/640 of the SVG viewBox width. Those sample maxima describe the inspected dates. [Raw Horizons samples](../../tests/sky/horizons.json) · [Geometry checks](../../tests/rule/geometry.test.ts)
