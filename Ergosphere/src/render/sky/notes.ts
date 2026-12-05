// What the visitor is told about the sky (plan T05, architecture.md section 5.10): what it is,
// what is approximate, and whose data it is.
//
// The one thing to know before changing anything: the note 'sky-stars' carries the credit and
// licence the star data must be shown with (ESA's Hipparcos Catalogue, CC BY-NC 3.0 IGO). It is
// the visible half of the attribution; the other half is inside the data file's header. Do not
// shorten the credit line away.
import { type PhysicsNote, type Source } from '../../contracts/notes';

const HIPPARCOS: Source = {
  cite: 'ESA 1997',
  where: 'The Hipparcos and Tycho Catalogues, ESA SP-1200 (catalogue I/239 at the Strasbourg data centre). Credit: ESA. Licensed CC BY-NC 3.0 IGO',
  url: 'https://www.cosmos.esa.int/web/hipparcos/catalogues',
};
const BALLESTEROS: Source = {
  cite: 'Ballesteros 2012',
  where: 'New insights into black bodies, EPL 97, 34008 (equation 14)',
  arxiv: '1201.1809',
};
const OBLIQUITY: Source = {
  cite: 'Capitaine, Wallace and Chapront 2003',
  where: 'Expressions for IAU 2000 precession quantities, Astronomy and Astrophysics 412, 567 (the tilt of the Earth\'s axis used to turn the sky into the simulation\'s frame)',
  url: 'https://iau-a3.gitlab.io/NSFA/NSFA_cbe.html',
};

export const notes: PhysicsNote[] = [
  {
    id: 'sky-stars',
    feature: 'sky',
    title: 'The stars are the real ones',
    order: 10,
    body: [
      'The background is the real night sky: about 8,900 stars, every one that a good eye can see from a dark place, each where it really is and about as bright as it really is. Orion, the Southern Cross and the Plough are all there to find.',
      'The positions, brightnesses and colours were measured by the Hipparcos satellite of the European Space Agency, which mapped the sky from 1989 to 1993. *Credit: ESA.* The star data is from the Hipparcos Catalogue (ESA 1997), used under the Creative Commons licence CC BY-NC 3.0 IGO. For this site it was cut down to stars of magnitude 7.5 or brighter, about 25,700 of them, and each star was moved along its measured drift to where it stood in the year 2000. The stars fainter than 6.5, too faint for the eye, arrive a moment after the first picture: they thicken the Milky Way and the crowded star fields behind a black hole.',
      'This is the sky as seen from the Sun\'s neighbourhood. A black hole thousands of light years away has a different sky around it, which nobody has mapped. The familiar one is drawn round every hole here, so that you can recognise what the hole does to it.',
      'The stars are treated as infinitely far away: flying around does not shift them against each other.',
    ].join('\n\n'),
    approximations: [
      'Every black hole is shown against the sky of the Sun\'s neighbourhood, whatever its real place in the galaxy.',
      'Only stars are drawn: no Milky Way glow, no planets, no nebulae or galaxies.',
      'Stars closer together than about a tenth of a degree merge into one soft dot.',
      'A few close double stars that the satellite could not separate are placed a few arcseconds from where they stood in 2000.',
    ],
    sources: [HIPPARCOS, OBLIQUITY],
  },
  {
    id: 'sky-colour-and-brightness',
    feature: 'sky',
    title: 'How bright and what colour the stars are',
    order: 20,
    body: [
      'Astronomers give a star\'s brightness as a *magnitude*: five magnitudes fainter means a hundred times less light. Each star here sends light in proportion to that, so Sirius really is about 1,500 times brighter than the faintest stars shown.',
      'A star\'s colour comes from its temperature. The catalogue gives a colour index for each star, the difference between its brightness in blue and in yellow-green light. A published formula turns that index into a temperature, and the temperature into a colour the same way as for the disk: about 3,800 kelvin for orange Betelgeuse, about 5,800 for a star like the Sun, over 10,000 for blue-white Rigel.',
      'The stars are far too bright next to the disk. A camera set to show a glowing disk without burning out would record no stars at all, just as photographs taken on the sunlit Moon show a black sky. They are shown anyway, because without them you could not see space being bent.',
    ].join('\n\n'),
    approximations: [
      'Stars are drawn far brighter, compared with the disk, than a real exposure would show them.',
      'A star\'s colour is that of a perfect glowing body at one temperature; real stars differ a little, and dust between us and a star reddens it.',
      'The few stars the catalogue gives no colour for are drawn about as white as the Sun.',
    ],
    sources: [HIPPARCOS, BALLESTEROS],
  },
  {
    id: 'sky-lensed-stars',
    feature: 'sky',
    title: 'What a black hole does to a star\'s light',
    order: 30,
    body: [
      'The sky is stored as a picture wrapped round you, and each point of the screen looks up the direction its light ray ends in. Near a black hole those rays are bent, so the picture is stretched, flipped and wrapped into arcs and rings.',
      'Bending light does not change how bright a patch of sky looks, only how big it looks. So a star whose image is stretched into an arc sends you more light in total. That is how gravitational lensing brightens things, and it comes out here by itself.',
      'A real star is a point, and it is drawn as one: each point of the screen looks up the stars near the direction of its ray in the catalogue itself and draws them about as sharp as a pixel. A star stretched into an arc keeps that sharpness across the arc and gets longer. Very close to the edge of the shadow, where the ray of one pixel sweeps across a wide patch of sky, the stored picture is used instead, an average of the stars in that patch: there you see a soft glow where a true point would flare up and vanish in an instant.',
    ].join('\n\n'),
    approximations: [
      'Each star is drawn with the width of about half a pixel on the sky, not as a true point, so a magnified star stays the same brightness per pixel and grows; a true point would brighten without growing until its image was resolved.',
      'Very near the edge of the shadow the stars come from a stored picture of the sky, which is coarser on lower quality settings, so there they are smoother and less extreme than the real thing.',
    ],
    sources: [HIPPARCOS],
  },
];
