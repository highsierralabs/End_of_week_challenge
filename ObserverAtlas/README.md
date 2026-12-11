# The Observer’s Atlas

Turn the graduated rim of a hand-coloured paper orrery. Eight planets move around the Sun while a hinged star chart draws what an observer on Earth would see. Start with Mars on 8 December 2022 and trace the turn in its path as Earth overtakes it.

![The paper worlds travel around the Sun while the chart follows Mars](docs/screenshots/atlas.gif)

[Open the atlas](https://highsierralabs.github.io/End_of_week_challenge/observer-atlas/) · [Design](architecture.md) · [Coordinate checks](references/sky/README.md) · [Cabinet sources](references/cabinet/SOURCES.md)

## At the table

Drag the blue rim clockwise to advance the calendar, or focus the rim and use the arrow keys. Play the clock at a signed rate, step a day, choose a date or scrub through the year. Select a planet on the instrument or from the observer’s leaf. The inner-orbit view opens up the four terrestrial planets. Tilt and drag the tabletop, magnify the print, or return it to its original pose.

The foldout charts a planet against real catalogue stars. East is left, north is up. A solid line records the elapsed part of the plotted interval. Dots run ahead of the clock. Select a point on the path to visit its date. The station buttons jump to a reversal in apparent ecliptic longitude. Earth has its own explanatory plate because it is the observing point. The reader’s guide can return you to the opening observation.

## In the cabinet

Swing a paper observer to see the changing illuminated fraction. Carry a planet across a line of nodes and compare the true inclination with an enlarged drawing. Lay measuring discs against another world to compare mean diameters. The studies take their initial date and specimen from the main instrument. Moving parts in an experiment leaves the main clock alone.

## Reading the numbers

The date range is 1800 through 2050. Concentric tracks compress distances and the portraits enlarge the planets. Longitude comes from the geometric heliocentric vector. The star chart uses light-time- and aberration-corrected geocentric directions on J2000 axes. Stars stay fixed at their J2000 catalogue positions. The chart describes a direction from Earth’s centre, with no local horizon or atmosphere.

Independent JPL Horizons fixtures cover 13 dates. Across these samples the largest angular differences were 19.23 arcseconds for the Sun-centred direction and 21.55 arcseconds for the direction from Earth. These figures describe the tested samples. [Planet-by-planet results and fixture recipes](references/sky/README.md)

## How it was made and checked

The illustrations were generated for this edition, cut from two original print sheets and set around native SVG instruments. Type and astronomy data ship with the page. The root [third-party notices](../THIRD-PARTY-NOTICES.md) describe the astronomy code, star catalogue and fonts.

From this folder, `npm ci` installs the locked dependencies. Run `npm run check` for type checking and model tests, `npm run build` for production, and `npm run smoke` for Chromium desktop and touch interaction checks on a private copy under the Pages prefix. The cabinet also has a three-engine test in tests/cabinet/. `npm run dev` serves the atlas during development.
