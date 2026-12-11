export const figures = [
  ['Ari', 'Aries', 'The Ram', 'Look for Hamal at the head of the ram.'],
  [
    'Tau',
    'Taurus',
    'The Bull',
    'Aldebaran marks one eye of the bull. Elnath stands at the tip of a horn.',
  ],
  ['Gem', 'Gemini', 'The Twins', 'Castor and Pollux give the twin figures their heads.'],
  ['Cnc', 'Cancer', 'The Crab', 'Look for Acubens on one side of this faint figure.'],
  ['Leo', 'Leo', 'The Lion', 'Regulus marks the lion’s heart. Denebola stands at the tail.'],
  ['Vir', 'Virgo', 'The Maiden', 'Spica marks the ear of grain held by the maiden.'],
  ['Lib', 'Libra', 'The Scales', 'The principal stars frame the beam and pans of the scales.'],
  ['Sco', 'Scorpius', 'The Scorpion', 'Antares glows at the heart of the scorpion.'],
  ['Sgr', 'Sagittarius', 'The Archer', 'The archer’s bow points toward the scorpion.'],
  ['Cap', 'Capricornus', 'The Sea-goat', 'A horned goat ends in a winding fish’s tail.'],
  ['Aqr', 'Aquarius', 'The Water-bearer', 'A stream pours from the water-bearer’s jar.'],
  ['Psc', 'Pisces', 'The Fishes', 'A long ribbon joins the two fishes across the sky.'],
  [
    'Oph',
    'Ophiuchus',
    'The Serpent-bearer',
    'The ecliptic crosses this modern region between Scorpius and Sagittarius.',
  ],
  ['Cet', 'Cetus', 'The Sea Monster', 'The sea monster lies south of the Fishes.'],
  ['Ori', 'Orion', 'The Hunter', 'Three bright stars in a row form the hunter’s belt.'],
  ['Aur', 'Auriga', 'The Charioteer', 'Capella marks the bright goat carried by the charioteer.'],
] as const;
export const entry = (sym: string) => figures.find((v) => v[0] === sym);
