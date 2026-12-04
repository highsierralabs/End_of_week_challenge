// Names for a few stars (plan T05, "Labels"): the twenty brightest and the stars of three
// figures a visitor will look for, Orion, the Southern Cross and the Plough. For an overlay
// that labels the sky, and for tests and the dev page that need to find a particular star.
//
// The one thing to know before changing anything: the star file knows stars only by Hipparcos
// number, and the catalogue it comes from carries no names. Each number here was matched on
// 2026-12-04 to the star's Bayer designation (for example HIP 27989 to Alpha Orionis) by
// position, against the designations of the Yale Bright Star Catalogue; the traditional name
// that goes with each designation is common usage and was not copied from any list. Add a star
// only after matching its number the same way: a wrong number labels the wrong star silently.

export interface StarName {
  /** Hipparcos number, the `id` of the star file. */
  readonly hip: number;
  /** Traditional name. */
  readonly name: string;
  /** Bayer designation: Greek letter and the constellation's genitive. */
  readonly designation: string;
}

export const STAR_NAMES: readonly StarName[] = [
  // The twenty brightest in the star file, in order of brightness.
  { hip: 32349, name: 'Sirius', designation: 'Alpha Canis Majoris' },
  { hip: 30438, name: 'Canopus', designation: 'Alpha Carinae' },
  { hip: 69673, name: 'Arcturus', designation: 'Alpha Bootis' },
  { hip: 71683, name: 'Rigil Kentaurus', designation: 'Alpha Centauri' },
  { hip: 91262, name: 'Vega', designation: 'Alpha Lyrae' },
  { hip: 24608, name: 'Capella', designation: 'Alpha Aurigae' },
  { hip: 24436, name: 'Rigel', designation: 'Beta Orionis' },
  { hip: 37279, name: 'Procyon', designation: 'Alpha Canis Minoris' },
  { hip: 7588, name: 'Achernar', designation: 'Alpha Eridani' },
  { hip: 27989, name: 'Betelgeuse', designation: 'Alpha Orionis' },
  { hip: 68702, name: 'Hadar', designation: 'Beta Centauri' },
  { hip: 97649, name: 'Altair', designation: 'Alpha Aquilae' },
  { hip: 60718, name: 'Acrux', designation: 'Alpha Crucis' },
  { hip: 21421, name: 'Aldebaran', designation: 'Alpha Tauri' },
  { hip: 65474, name: 'Spica', designation: 'Alpha Virginis' },
  { hip: 80763, name: 'Antares', designation: 'Alpha Scorpii' },
  { hip: 37826, name: 'Pollux', designation: 'Beta Geminorum' },
  { hip: 113368, name: 'Fomalhaut', designation: 'Alpha Piscis Austrini' },
  { hip: 62434, name: 'Mimosa', designation: 'Beta Crucis' },
  { hip: 102098, name: 'Deneb', designation: 'Alpha Cygni' },
  // Others worth a label.
  { hip: 49669, name: 'Regulus', designation: 'Alpha Leonis' },
  { hip: 36850, name: 'Castor', designation: 'Alpha Geminorum' },
  { hip: 11767, name: 'Polaris', designation: 'Alpha Ursae Minoris' },
  // The rest of Orion: shoulders, knee and belt.
  { hip: 25336, name: 'Bellatrix', designation: 'Gamma Orionis' },
  { hip: 27366, name: 'Saiph', designation: 'Kappa Orionis' },
  { hip: 26727, name: 'Alnitak', designation: 'Zeta Orionis' },
  { hip: 26311, name: 'Alnilam', designation: 'Epsilon Orionis' },
  { hip: 25930, name: 'Mintaka', designation: 'Delta Orionis' },
  // The rest of the Southern Cross.
  { hip: 61084, name: 'Gacrux', designation: 'Gamma Crucis' },
  // No traditional name is given for this one here; its designation stands in.
  { hip: 59747, name: 'Delta Crucis', designation: 'Delta Crucis' },
  // The Plough, from the bowl to the end of the handle.
  { hip: 54061, name: 'Dubhe', designation: 'Alpha Ursae Majoris' },
  { hip: 53910, name: 'Merak', designation: 'Beta Ursae Majoris' },
  { hip: 58001, name: 'Phecda', designation: 'Gamma Ursae Majoris' },
  { hip: 59774, name: 'Megrez', designation: 'Delta Ursae Majoris' },
  { hip: 62956, name: 'Alioth', designation: 'Epsilon Ursae Majoris' },
  { hip: 65378, name: 'Mizar', designation: 'Zeta Ursae Majoris' },
  { hip: 67301, name: 'Alkaid', designation: 'Eta Ursae Majoris' },
];
