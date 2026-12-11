import {
  BOARD,
  FORMATS,
  HUB_RADIUS,
  PAGE,
  PUNCH_RADIUS,
  RAD,
  RULE_HUB,
  RULE_LENGTH,
  SUN_CAP,
  TIP_RADIUS,
  WASHERS,
  builtOrder,
  fmt,
  formatInstant,
  handPath,
  longitudeText,
  partLocation,
  pieces,
  radial,
  ringLabelAngle,
  rulePath,
  wholeMark,
} from './geometry.ts';
import type { Format, Piece, Sheet, VPoint } from './geometry.ts';

export interface PrintAssets {
  images: Record<string, string>;
  display: string;
  book: string;
  licenses: string;
}
const INK = '#35392f',
  BLUE = '#3d5865',
  RED = '#944631',
  GOLD = '#a38a56',
  PALE = '#eee1bf';
const SIGNS = [
  'Aries',
  'Taurus',
  'Gemini',
  'Cancer',
  'Leo',
  'Virgo',
  'Libra',
  'Scorpio',
  'Sagittarius',
  'Capricorn',
  'Aquarius',
  'Pisces',
];
const BORDER = '#a79570';
const ESC: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);
const at = (a: VPoint) => `${fmt(a.x)},${fmt(a.y)}`;
const cx = (p: VPoint, r: number, attrs: string) =>
  `<circle cx="${fmt(p.x)}" cy="${fmt(p.y)}" r="${fmt(r)}" ${attrs}/>`;
const rect = (x: number, y: number, w: number, h: number, attrs: string) =>
  `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" ${attrs}/>`;
const line = (x: number, y: number, X: number, Y: number, attrs: string) =>
  `<path d="M${fmt(x)},${fmt(y)}L${fmt(X)},${fmt(Y)}" ${attrs}/>`;
const ink = (colour: string, width: number, extra = '') =>
  `fill="none" stroke="${colour}" stroke-width="${width}" ${extra}`;
const txt = (x: number, y: number, value: string, size: number, anchor = 'start', extra = '') =>
  `<text x="${fmt(x)}" y="${fmt(y)}" font-size="${size}" text-anchor="${anchor}" ${extra}>${esc(value)}</text>`;
const display = 'class="pk-display"';
const caps = 'class="pk-caps"';
const arts = (id: string, key: string, x: number, y: number, w: number, h = w) =>
  `<use href="#${id}-${key.toLowerCase()}" x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" pointer-events="none"/>`;
const radix = (a: number, r: number) => radial(BOARD, r, a);
const noworlds = ['sun', 'zephyr', 'pegasus', 'telescope', 'armillary'];
const worldnames = pieces.map((p) => p.planet.toLowerCase());
const css = (assets: PrintAssets) => `
@font-face{font-family:KitDisplay;src:url("${assets.display}") format("woff2");font-style:normal;font-weight:400}
@font-face{font-family:KitBook;src:url("${assets.book}") format("woff2");font-style:normal;font-weight:400}
.pk-page text,.pk-wheel text{font-family:KitBook,Georgia,'Times New Roman',serif;fill:${INK}}
.pk-page .pk-display,.pk-wheel .pk-display{font-family:KitDisplay,Georgia,'Times New Roman',serif}
.pk-caps{font-family:Georgia,'Times New Roman',serif;font-variant:small-caps;letter-spacing:.28px}
.pk-wheel .pk-coord,.pk-page .pk-coord{font-family:Georgia,'Times New Roman',serif;font-variant-numeric:tabular-nums}
.pk-page .pk-umber,.pk-wheel .pk-umber{fill:#74603e}
.pk-page .pk-red,.pk-wheel .pk-red{fill:${RED}}
.pk-page .pk-light,.pk-wheel .pk-light{fill:#f7e9c4}
`;

function definitions(id: string, a: PrintAssets, keys: readonly string[]) {
  return `<defs><style>${css(a)}</style><pattern id="${id}-hatch" width="1.1" height="1.1" patternUnits="userSpaceOnUse"><path d="M0 1.1L1.1 0" stroke="${GOLD}" stroke-width=".08"/></pattern>
  <linearGradient id="${id}-metal" x2=".8" y2="1"><stop stop-color="#826c42"/><stop offset=".27" stop-color="#e6d4a3"/><stop offset=".55" stop-color="#c4a66d"/><stop offset=".72" stop-color="#eddaaa"/><stop offset="1" stop-color="#947948"/></linearGradient>
  ${[...new Set(keys)].map((key) => `<symbol id="${id}-${key}" viewBox="0 0 100 100"><image href="${a.images[key]}" width="100" height="100" preserveAspectRatio="xMidYMid meet"/></symbol>`).join('')}</defs>`;
}

function punch(p: VPoint) {
  return (
    cx(p, PUNCH_RADIUS, 'fill="white" stroke="#883f30" stroke-width=".26"') +
    line(p.x - 1.55, p.y, p.x + 1.55, p.y, ink(RED, 0.17)) +
    line(p.x, p.y - 1.55, p.x, p.y + 1.55, ink(RED, 0.17))
  );
}

function rosette(x: number, y: number, r: number) {
  return (
    cx({ x, y }, r, ink(GOLD, 0.23)) +
    cx({ x, y }, r * 0.55, ink(GOLD, 0.16)) +
    [0, 90, 180, 270]
      .map((a) => {
        const p = radial({ x, y }, r * 1.35, a);
        return line(x, y, p.x, p.y, ink(GOLD, 0.15));
      })
      .join('')
  );
}

function frame(numeral: string, name: string, subtitle: string) {
  const out = [
    rect(2.5, 2.5, 185, 249, ink('#806b44', 0.43)),
    rect(3.6, 3.6, 182.8, 246.8, ink(BORDER, 0.18)),
  ];
  for (const [x, y] of [
    [4.8, 4.8],
    [185.2, 4.8],
    [4.8, 249.2],
    [185.2, 249.2],
  ])
    out.push(rosette(x, y, 0.85));
  out.push(
    txt(8, 9, 'The Observer’s Atlas · Instrument-maker’s plates', 2.8, 'start', caps),
    txt(182, 9, 'Sheet ' + numeral + ' of three', 2.8, 'end', caps),
    line(8, 11.1, 182, 11.1, ink(BORDER, 0.19)),
    txt(95, 20.1, name, 7.7, 'middle', display),
    txt(95, 26.6, subtitle, 3.64, 'middle'),
    line(14, 29.4, 176, 29.4, ink(BORDER, 0.19)),
  );
  return out.join('');
}

function calibration(x: number, y: number) {
  const out = [line(x, y, x + 50, y, ink(INK, 0.3, `data-length-mm="50"`))];
  for (let i = 0; i <= 10; i++)
    out.push(
      line(
        x + 5 * i,
        y - (i === 0 || i === 10 ? 1.7 : i % 2 === 0 ? 1 : 0.6),
        x + 5 * i,
        y + (i === 0 || i === 10 ? 1.7 : 0.55),
        ink(INK, 0.19),
      ),
    );
  out.push(txt(x, y + 4.6, '0', 2.75), txt(x + 50, y + 4.6, '50 mm', 2.75, 'end'));
  return out.join('');
}
function footer(n: string) {
  return (
    line(8, 244.5, 182, 244.5, ink(BORDER, 0.18)) +
    txt(8, 248.8, 'Print at actual size · one side only', 2.56, 'start', caps) +
    txt(182, 248.8, 'Volvelle  /  ' + n, 2.7, 'end', caps)
  );
}

/** The uncut dial is identical in the printed base sheet and the assembled preview. */
export function face(id: string, preview: boolean) {
  const out = [
    cx(BOARD, BOARD.r, `fill="#fbf7e9" stroke="#665735" stroke-width=".55"`),
    cx(BOARD, 87.3, ink(GOLD, 0.23)),
    cx(BOARD, 86.6, `fill="url(#${id}-hatch)" stroke="#a28e69" stroke-width=".22"`),
    cx(BOARD, 83.2, `fill="#fcf9ef" stroke="#8d7c59" stroke-width=".23"`),
    cx(BOARD, 80.65, ink('#908163', 0.2)),
    cx(BOARD, 76.45, ink('#9d8d6a', 0.26)),
    cx(BOARD, 75.9, `fill="#fffdf5" stroke="#8e7d5e" stroke-width=".14"`),
  ];
  for (let a = 0; a < 360; a++) {
    const major = a % 10 === 0,
      medium = a % 5 === 0;
    const p = radix(a, 79.8),
      q = radix(a, major ? 76.5 : medium ? 77.3 : 78.65);
    out.push(line(p.x, p.y, q.x, q.y, ink(INK, major ? 0.27 : medium ? 0.2 : 0.13)));
    if (a % 15 === 0) {
      const t = radix(a, 81.9);
      out.push(
        txt(
          t.x,
          t.y + 0.66,
          String(a),
          2.75,
          'middle',
          `class="pk-coord" transform="rotate(${ringLabelAngle(a)} ${at(t)})"`,
        ),
      );
    }
    if (a % 30 === 0) {
      const p1 = radix(a, 83.25),
        q1 = radix(a, 86.5),
        t = radix(a + 15, 84.7);
      out.push(
        line(p1.x, p1.y, q1.x, q1.y, ink(GOLD, 0.23)),
        txt(
          t.x,
          t.y + 0.74,
          SIGNS[a / 30],
          2.98,
          'middle',
          `class="pk-display" transform="rotate(${ringLabelAngle(a + 15)} ${at(t)})"`,
        ),
      );
    }
    if (a % 10 === 0) {
      const p1 = radix(a, 8),
        p2 = radix(a, 75.6);
      out.push(
        line(
          p1.x,
          p1.y,
          p2.x,
          p2.y,
          ink(
            '#b3a27a',
            a % 30 === 0 ? 0.14 : 0.1,
            `stroke-dasharray="${a % 30 === 0 ? '1.8 .8' : '.32 1.3'}"`,
          ),
        ),
      );
    }
  }
  for (const part of pieces) {
    out.push(cx(BOARD, part.radius, `data-track="${part.planet}" ${ink(part.ink, 0.25)}`));
    for (let a = 0; a < 360; a += 15) {
      const p1 = radix(a, part.radius - 0.6),
        p2 = radix(a, part.radius + 0.6);
      out.push(line(p1.x, p1.y, p2.x, p2.y, ink(part.ink, 0.14)));
    }
    const t = radix(219, part.radius);
    out.push(
      txt(
        t.x - 1.2,
        t.y + 0.8,
        part.planet,
        2.85,
        'end',
        'paint-order="stroke" stroke="#fffdf5" stroke-width="1.2" stroke-linejoin="round"',
      ),
    );
  }
  out.push(arts(id, 'sun', BOARD.x - 8, BOARD.y - 8, 16));
  if (!preview) out.push(punch(BOARD));
  return out.join('');
}

function basePage(id: string) {
  return (
    frame('I', 'The Planetary Volvelle', 'A base for eight moving hands on a single solar pin.') +
    arts(id, 'zephyr', 6.4, 31.1, 23) +
    arts(id, 'pegasus', 161, 31.5, 22.5) +
    arts(id, 'telescope', 7, 182, 25) +
    arts(id, 'armillary', 159, 181, 24) +
    face(id, false) +
    line(9, 209.3, 181, 209.3, ink(BORDER, 0.26)) +
    txt(10, 215, 'The fixed plate', 5, 'start', display) +
    txt(10, 220, 'Keep this sheet whole. Mount it on card if it needs a firmer back.', 3.65) +
    txt(10, 224.7, 'Open the small cross at the Sun to fit your fastener. The coloured', 3.65) +
    txt(10, 229.4, 'circles mark the eight tracks. Longitude increases counterclockwise.', 3.65) +
    calibration(11, 236) +
    rect(155, 216, 20, 20, ink(INK, 0.28, `data-square-mm="20"`)) +
    txt(165, 241, '20 mm square', 2.85, 'middle') +
    footer('I')
  );
}

/** Draw in local millimetres about the centre that is actually pierced. */
export function hand(part: Piece, id: string, printed: boolean) {
  const r = part.radius;
  const stroke = printed ? INK : part.ink;
  const out = [
    `<path class="pk-cut" data-cut="${part.planet}" d="${handPath(r)}" fill="${part.wash}" stroke="${stroke}" stroke-width="${printed ? 0.42 : 0.29}" stroke-linejoin="round"/>`,
    line(5.35, 0, r - 3.5, 0, ink(part.ink, 0.19)),
    line(5.4, -1.65, r - 3.4, -1.3, ink('#fff8df', 0.2)),
    cx({ x: r, y: 0 }, TIP_RADIUS - 0.38, `fill="#fff9e7" stroke="${part.ink}" stroke-width=".22"`),
    arts(id, part.planet, r - 3.19, -3.19, 6.38),
    cx({ x: 0, y: 0 }, HUB_RADIUS - 0.7, ink(part.ink, 0.2)),
  ];
  const label = part.idx < 1 ? 'Me' : part.label;
  out.push(
    txt(
      (HUB_RADIUS + r - TIP_RADIUS) / 2,
      0.78,
      label,
      part.idx <= 1 ? 2.15 : 2.5,
      'middle',
      `paint-order="stroke" stroke="${part.wash}" stroke-width=".85"`,
    ),
  );
  if (printed) out.push(punch({ x: 0, y: 0 }));
  return out.join('');
}
export function rule(printed: boolean) {
  let out = `<path data-cut="rule" d="${rulePath()}" fill="#eadab3" stroke="${printed ? INK : '#816a43'}" stroke-width="${printed ? 0.42 : 0.27}" stroke-linejoin="round"/>`;
  for (let i = 8; i < 74; i += 2)
    out += line(i, -3.4, i, i % 10 === 0 ? -1.8 : -2.6, ink('#8f7142', 0.17));
  out +=
    line(6, -0.16, 78, -0.16, ink(RED, 0.22)) +
    txt(39, -0.68, 'S E T T I N G   R U L E', 1.94, 'middle');
  if (printed) out += punch({ x: 0, y: 0 });
  return out;
}
function cap(id: string, p: VPoint, pierced: boolean) {
  return (
    cx(
      p,
      7.4,
      `fill="#efe2b6" stroke="${pierced ? INK : GOLD}" stroke-width="${pierced ? 0.42 : 0.22}"`,
    ) +
    arts(id, 'sun', p.x - 6.85, p.y - 6.85, 13.7) +
    (pierced
      ? punch(p)
      : cx(p, 1.65, `fill="url(#${id}-metal)" stroke="#6e5737" stroke-width=".25"`))
  );
}
function handsPage(id: string) {
  let out = frame(
    'II',
    'The Moving Hands',
    'Pierce the marked holes, then cut the heavy outlines.',
  );
  out +=
    txt(11, 34.8, 'Stack from the base upwards', 2.9, 'start', caps) +
    txt(178, 34.8, 'Pivot to planet centre', 2.9, 'end', caps);
  for (const [layer, part] of builtOrder.entries()) {
    const p = partLocation(layer);
    out +=
      `<g data-piece="${part.planet}" transform="translate(${at(p)})">${hand(part, id, true)}</g>` +
      txt(116, p.y + 1.35, part.roman + ' · ' + part.planet, 4.15, 'start', display) +
      txt(178, p.y + 1.1, part.radius + ' mm', 3.55, 'end');
    if (layer < 7) out += line(110, p.y + 8.6, 178, p.y + 8.6, ink('#c6b998', 0.14));
  }
  out +=
    line(9, 182, 181, 182, ink(BORDER, 0.23)) +
    txt(11, 187.5, 'Set the hands with the straight edge', 3.5, 'start', display) +
    `<g transform="translate(${at(RULE_HUB)})">${rule(true)}</g>` +
    cap(id, SUN_CAP, true);
  for (const p of WASHERS)
    out += cx(p, 4.4, `fill="#f1e8d0" stroke="${INK}" stroke-width=".42"`) + punch(p);
  out +=
    txt(56, 207, 'Setting rule', 3.4, 'middle') +
    txt(SUN_CAP.x, 207, 'Sun collar', 3.2, 'middle') +
    txt(160, 207, 'Spare washers', 3.2, 'middle') +
    txt(11, 216, 'Cutting the parts', 4.8, 'start', display) +
    txt(11, 221, 'Keep the full hub round each hole. The nose carries the planet centre.', 3.65) +
    txt(
      11,
      225.8,
      'The rule has one straight sighting edge through its own pivot. Sheet III',
      3.65,
    ) +
    txt(11, 230.6, 'shows how to stack the hands and read their bearings.', 3.65) +
    calibration(11, 236) +
    footer('II');
  return out;
}

function exploded(id: string) {
  const x = 35;
  let out =
    txt(x, 155.6, 'Stack, from the side', 3.8, 'middle', display) +
    line(x, 158.3, x, 217.7, ink(RED, 0.23, 'stroke-dasharray="1.1 .9"'));
  const levels = [
    { label: 'Base', y: 212.5, reach: 24, colour: '#c4b289' },
    ...builtOrder.map((p, i) => ({
      label: p.roman,
      y: 207 - i * 4.8,
      reach: 6.3 + p.radius * 0.19,
      colour: p.wash,
    })),
    { label: 'Rule', y: 169.2, reach: 20, colour: '#d5bd7c' },
    { label: 'Collar', y: 162.6, reach: 5.9, colour: '#d9b968' },
  ];
  for (const l of levels) {
    out +=
      `<path d="M${x - 5.5},${l.y}l4 -1.3h${l.reach + 5.5}l-4 1.3z" fill="${l.colour}" stroke="#776850" stroke-width=".28"/>` +
      txt(9.3, l.y + 0.7, l.label, 2.65, 'start');
    out += cx({ x, y: l.y - 0.5 }, 0.56, `fill="#f9f4e6" stroke="${RED}" stroke-width=".16"`);
  }
  out += line(x, 157.1, x, 160, ink('#77603d', 0.8));
  out += txt(x, 220.5, 'One fastener through all pivots', 2.8, 'middle');
  return out;
}

function settingsPage(id: string, time: number, values: readonly number[]) {
  let out = frame(
    'III',
    'The Setting Card',
    'Set your paper planets for one instant of the moving atlas.',
  );
  out +=
    rect(8, 32.7, 174, 13.8, 'fill="#f4ecd7" stroke="#ac9a72" stroke-width=".22"') +
    txt(12, 38.2, 'Setting instant', 2.8, 'start', caps) +
    txt(12, 43.2, formatInstant(time), 4.35, 'start', display);
  const cols = [16, 28, 93, 129, 174];
  out +=
    txt(cols[1], 54, 'World', 3.2, 'start', caps) +
    txt(cols[2], 54, 'Track radius', 3.05, 'end', caps) +
    txt(cols[3], 54, 'Longitude', 3.05, 'end', caps) +
    txt(cols[4], 54, 'Nearest division', 3.05, 'end', caps);
  for (const [i, part] of pieces.entries()) {
    const y = 60.7 + i * 8.05;
    out +=
      line(11, y - 4.7, 179, y - 4.7, ink('#b2a07a', 0.16)) +
      arts(id, part.planet, 12.3, y - 3.9, 6.9) +
      txt(cols[1], y + 1.1, part.roman + ' · ' + part.planet, 3.8, 'start', display) +
      txt(cols[2], y + 1, part.radius + ' mm', 3.55, 'end') +
      txt(cols[3], y + 1, longitudeText(values[i]), 3.55, 'end') +
      txt(cols[4], y + 1, wholeMark(values[i]) + '°', 3.55, 'end');
  }
  out +=
    line(11, 122.1, 179, 122.1, ink(BORDER, 0.27)) +
    txt(11, 128.3, 'Setting Mars', 4.6, 'start', display) +
    txt(
      11,
      133.2,
      `Mars reads ${longitudeText(values[3])}. Turn the straight edge to the ${wholeMark(values[3])}° division.`,
      3.65,
    ) +
    txt(
      11,
      137.9,
      'Hold the rule there and place the centre of Mars on its edge. Swing the rule',
      3.65,
    ) +
    txt(
      11,
      142.5,
      'aside. Do this for each hand, supporting the other hubs with a fingertip.',
      3.65,
    ) +
    line(9, 147.2, 181, 147.2, ink(BORDER, 0.24)) +
    exploded(id) +
    txt(70, 155.7, 'Pierce, cut and bind', 4.9, 'start', display) +
    txt(70, 162, '1.  Use card that your printer accepts, or paste the sheets', 3.45) +
    txt(73.7, 166.4, 'onto light card and let them dry flat. Check the 50 mm', 3.45) +
    txt(73.7, 170.8, 'scale and the 20 mm square with a ruler.', 3.45) +
    txt(70, 177, '2.  On a cutting mat, open each marked centre to fit one', 3.45) +
    txt(73.7, 181.4, 'small paper fastener. The printed hole is 2 mm across.', 3.45) +
    txt(73.7, 185.8, 'Have an adult handle the punch for young makers.', 3.45) +
    txt(70, 192, '3.  Cut the heavy outlines on sheet II. Stack the longest', 3.45) +
    txt(73.7, 196.4, 'hand first and the shortest last, printed faces up. Add', 3.45) +
    txt(73.7, 200.8, 'the setting rule, then the Sun collar.', 3.45) +
    txt(70, 207, '4.  Pass the fastener through collar, rule, hands and base.', 3.45) +
    txt(73.7, 211.4, 'Add a washer on the back if needed. Spread the legs', 3.45) +
    txt(73.7, 215.8, 'loosely enough for each hand to turn independently.', 3.45) +
    txt(11, 226, 'Reading the dial', 4.5, 'start', display) +
    txt(
      11,
      230.7,
      'The signs divide fixed J2000 longitude. Distances and globe sizes are schematic.',
      3.45,
    ) +
    txt(
      11,
      235.2,
      'The table gives geometric positions from the Sun. Turn the hands again for a new date.',
      3.45,
    ) +
    footer('III');
  return out;
}

export function sheetSvg(
  which: Sheet,
  assets: PrintAssets,
  time: number,
  values: readonly number[],
  prefix = 'kit',
) {
  const id = prefix + '-' + which.toLowerCase();
  const keys =
    which === 'Base' ? noworlds : which === 'Hands' ? [...worldnames, 'sun'] : worldnames;
  const content =
    which === 'Base'
      ? basePage(id)
      : which === 'Hands'
        ? handsPage(id)
        : settingsPage(id, time, values);
  return `<svg class="pk-page" xmlns="http://www.w3.org/2000/svg" xml:lang="en" width="190mm" height="254mm" viewBox="0 0 190 254" role="img" aria-labelledby="${id}-title"><title id="${id}-title">The Paper Volvelle — ${which} · ${esc(formatInstant(time))}</title>
  <metadata>The Observer's Atlas. Original engravings for this edition. Planet positions calculated with Astronomy Engine by Don Cross. Embedded typefaces and licensing:\n${esc(assets.licenses)}</metadata>${definitions(id, assets, keys)}${rect(0, 0, 190, 254, 'fill="white"')}${content}</svg>`;
}

export function assembled(assets: PrintAssets, id: string, values: readonly number[]) {
  const arms = builtOrder
    .map(
      (part) =>
        `<g data-kit-hand="${part.planet}" transform="translate(${at(BOARD)}) rotate(${fmt(-values[part.idx])})">${hand(part, id, false)}</g>`,
    )
    .join('');
  return `<svg class="pk-wheel" xmlns="http://www.w3.org/2000/svg" viewBox="3 27 184 184" role="img" aria-label="Assembled paper volvelle. Use the controls to turn individual hands.">${definitions(id, assets, [...worldnames, 'sun'])}${face(id, true)}${arms}
  <g data-kit-rule transform="translate(${at(BOARD)})">${rule(false)}</g>${cap(id, BOARD, false)}</svg>`;
}

export function printDocument(format: Format, sheets: readonly string[]) {
  const paper = FORMATS[format];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>The Paper Volvelle · ${paper.name}</title><style>
  @page{size:${paper.width}mm ${paper.height}mm;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0}body{color:#35392f;background:white}
  .pk-leaf{position:relative;width:${paper.width}mm;height:${paper.height}mm;break-inside:avoid;page-break-inside:avoid;page-break-after:always;break-after:page}
  .pk-leaf:last-child{break-after:auto;page-break-after:auto}.pk-leaf>svg{position:absolute;display:block;left:${(paper.width - PAGE.width) / 2}mm;top:${(paper.height - PAGE.height) / 2}mm;width:190mm;height:254mm;print-color-adjust:exact;-webkit-print-color-adjust:exact}
  </style></head><body>${sheets.map((s) => '<div class="pk-leaf">' + s + '</div>').join('')}</body></html>`;
}
