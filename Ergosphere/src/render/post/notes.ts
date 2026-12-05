// What the notes panel says about the last steps of the picture (architecture.md section
// 5.10): exposure, glare, the tone curve, and the sharpening of a picture that holds still. In
// a visitor's words: what is done, what is not physics, and where the methods come from.
//
// The one thing to know before changing anything: the numbers in this text are the constants
// of bloom.ts, exposure.ts, tonemap.ts and ../pipeline/still.ts (a twentieth of the light, four
// stops, 32 frames). If one of those changes, bring the words back into line; a note that
// disagrees with the code is a defect. The registry finds this file by its name and needs the
// export to be called `notes`.
import { type PhysicsNote, type Source } from '../../contracts/notes';

const REINHARD: Source = {
  cite: 'Reinhard, Stark, Shirley and Ferwerda 2002',
  where: 'Photographic tone reproduction for digital images. ACM Transactions on Graphics 21, 267',
  doi: '10.1145/566654.566575',
};
const KHRONOS: Source = {
  cite: 'Khronos Group 2024',
  where: 'PBR Neutral tone mapping, specification',
  url: 'https://github.com/KhronosGroup/ToneMapping/tree/main/PBR_Neutral',
};
const JIMENEZ: Source = {
  cite: 'Jimenez 2014',
  where: 'Next generation post processing in Call of Duty: Advanced Warfare. SIGGRAPH 2014 course, Advances in Real-Time Rendering in Games',
  url: 'https://advances.realtimerendering.com/s2014/',
};
const SRGB: Source = {
  cite: 'IEC 61966-2-1:1999',
  where: 'Multimedia systems and equipment. Colour measurement and management. Part 2-1: Default RGB colour space, sRGB',
  url: 'https://webstore.iec.ch/en/publication/6169',
};

export const notes: PhysicsNote[] = [
  {
    id: 'post-exposure',
    feature: 'picture',
    title: 'Exposure: why the stars fade when something bright fills the view',
    order: 60,
    body: [
      'The light computed for this picture spans a far wider range than any screen can show. The glowing gas near a black hole can be millions of times brighter than the starry sky behind it. So the picture is exposed the way a camera exposes a photograph: when the frame is too bright, the whole of it is made darker until its typical brightness sits at a comfortable middle grey.',
      'That is done automatically, and it takes about a second to settle, a little like an eye adjusting. Fill the view with something bright, the face of a star or the hot inner part of a disk, and the exposure closes down. The stars behind fade, because an exposure that suits the bright thing is far too short for them. A real camera would do the same, only more so.',
      'It only ever closes down. With nothing bright in view the exposure rests at the level the night sky is drawn for and goes no higher: a dark sky stays dark, with the stars as points on it. A camera has such a limit too, its longest shutter time and its widest opening, and a photograph of the sky taken at that limit is black with stars on it, not grey.',
      'You can add to or take away from the automatic exposure with the exposure control, in *stops*: each stop doubles or halves the brightness.',
    ].join('\n\n'),
    approximations: [
      'The metering is a photographer\'s rule of thumb, not a model of an eye or of a particular camera.',
      'The level the exposure rests at is a choice: it shows the faintest stars the eye can see as just visible. If you raise the exposure yourself by several stops, the bright stars spread into discs, as they do in an over-exposed photograph.',
      'Parts of the frame more than four stops darker than its brightest region are counted as if they were four stops darker, so that a black sky does not make the exposure run away; this is a choice made for these pictures, not a standard.',
      'Stars are shown brighter against the disk than a real exposure would show them (see the note on the sky).',
    ],
    sources: [REINHARD],
  },
  {
    id: 'post-tone',
    feature: 'picture',
    title: 'Tone: how very bright things are shown',
    order: 62,
    body: [
      'After exposure, some of the picture is still brighter than the screen\'s white. Those parts are squeezed in under white by a *tone curve*: anything up to three quarters of the way to white is shown exactly as computed, and everything brighter is compressed smoothly into the last quarter.',
      'The curve is applied to the colour as a whole, not to red, green and blue one by one. That keeps the hue: an orange glow stays orange as it brightens, and then pales towards white, as a glowing object does in a photograph. Compressing each channel by itself would turn a bright orange yellow and then a flat block of colour.',
      'Finally the colours are encoded for the screen, and a very small amount of noise, less than one step of the screen\'s 256 levels, is added so that the dark sky does not break into visible bands.',
    ].join('\n\n'),
    approximations: [
      'Brightness above the screen\'s white cannot be shown at all; the curve and the paling towards white stand in for it.',
      'The colours are computed for a standard screen (sRGB). A screen that is set up differently, or a wide-gamut screen treated as a standard one, shows them differently.',
    ],
    sources: [KHRONOS, SRGB],
  },
  {
    id: 'post-bloom',
    feature: 'picture',
    title: 'Bloom: the glow around bright things is the camera, not the hole',
    order: 64,
    body: [
      'Around the brightest parts of the picture there is a soft glow. It is not gas and it is not gravity. It is *glare*: in any real camera, and in the eye, a little of the light from a bright object is scattered inside the lens and lands around it. Without it a picture of something very bright looks flat, because the screen cannot show how bright it really is, and the glow is what tells you.',
      'Here about a twentieth of the light is spread this way. No light is added: what glows around a bright spot is taken from the spot itself. You can switch the glow off in the settings, and nothing else about the picture changes.',
    ].join('\n\n'),
    approximations: [
      'The spread is a smooth shape chosen to look like a good lens. A real lens also makes streaks, rings and ghost images, which are left out.',
      'Light from just outside the edge of the picture does not glare into it.',
    ],
    sources: [JIMENEZ],
  },
  {
    id: 'post-refine',
    feature: 'picture',
    title: 'Why the picture sharpens when you stop moving',
    order: 66,
    body: [
      'Tracing light around a black hole is slow work, and it is done again for every frame. To keep the motion smooth, the picture of the bent light is drawn with fewer points than the screen has while anything is moving, and enlarged. How many fewer is decided moment by moment from how long the last frames took.',
      'When the view and the scene hold still, the picture is drawn at full detail, and then up to 32 frames are averaged, each traced through slightly different points inside every dot of the screen. Fine detail, such as the thin ring of light at the edge of the shadow, becomes smooth and stops shimmering. The moment anything moves, the averaging starts again.',
      'The quality setting changes only how much of this work is done. It never changes the physics.',
    ].join('\n\n'),
    approximations: [
      'While moving, detail finer than the reduced picture is missing or shimmers; it is not blurred light, only fewer samples.',
      'On a slower machine a ray may also be allowed fewer steps while moving, which can leave the thinnest rings of light near the shadow incomplete until the view rests.',
    ],
    sources: [],
  },
];
