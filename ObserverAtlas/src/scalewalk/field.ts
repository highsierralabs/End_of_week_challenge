import { dateStamp, length, numbers, significant, type Walk } from './model.ts';

const ink = '#243f49',
  rust = '#913f2c',
  gold = '#aa8950';
function words(x: number, y: number, body: string, size = 3.4, align = 'start', colour = ink) {
  return `<text x="${x}" y="${y}" font-family="Georgia,serif" font-size="${size}" fill="${colour}" text-anchor="${align}">${body}</text>`;
}
function rule(x: number, y: number, to: number, colour = gold) {
  return `<path d="M${x} ${y}H${to}" fill="none" stroke="${colour}" stroke-width=".24"/>`;
}
export function fieldSheet(walk: Walk, time: number, step: number): string {
  const blocks = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="190mm" height="249mm" viewBox="0 0 190 249" role="img" aria-labelledby="field-title"><title id="field-title">The Scale Walk — field itinerary and Earth gauge</title>',
    '<rect x="1" y="1" width="188" height="247" fill="#fffdf4" stroke="#716043" stroke-width=".3"/><rect x="2.5" y="2.5" width="185" height="244" fill="none" stroke="#ae965f" stroke-width=".18"/>',
    words(10, 12, 'THE OBSERVER’S ATLAS     ·     CABINET OF PROPORTIONS', 2.8),
    words(180, 12, 'FIELD COPY', 2.8, 'end'),
    rule(10, 16, 180),
    words(10, 29, 'The Scale Walk', 10),
    words(180, 26, dateStamp(time) + ' UTC', 4.4, 'end'),
    words(180, 31, 'HELIOCENTRIC RADII', 2.7, 'end'),
    words(10, 40, 'Plant the Sun at zero. Carry a tape and mark each distance from its centre.'),
    words(
      10,
      46,
      'All radii lie along one straight route. Each gap is measured from the preceding mark.',
    ),
    words(10, 55, 'Earth bead   ' + length(walk.stations[3].diameter, 4), 4.3),
    words(77, 55, 'Route   ' + length(walk.end, 5), 4.3),
    words(180, 55, 'Step   ' + length(step), 3.8, 'end'),
    rule(10, 59, 180),
    ...[
      [11, 'Mark'],
      [26, 'World'],
      [83, 'From Sun'],
      [118, 'Gap'],
      [143, 'Steps*'],
      [179, 'Diameter'],
    ].map(([x, t], i) => words(Number(x), 66, String(t), 3.4, i < 2 ? 'start' : 'end', rust)),
    rule(10, 69, 180),
  ];
  walk.stations.forEach((s, i) => {
    const y = 76 + i * 8.4;
    blocks.push(
      `<rect x="10" y="${y - 2.6}" width="2.7" height="2.7" fill="none" stroke="${gold}" stroke-width=".25"/>`,
      words(15, y, numbers[i], 2.9),
      words(26, y, s.world, 4),
      words(83, y, length(s.mark, 5), 3.7, 'end'),
      words(118, y, length(s.gap, 4), 3.7, 'end'),
      words(143, y, i ? significant(Math.round(s.gap / step), 6) : '—', 3.7, 'end'),
      words(179, y, length(s.diameter, 4), 3.7, 'end'),
      rule(10, y + 2.6, 180, '#cfbea0'),
    );
  });
  blocks.push(
    words(
      10,
      154,
      '*Approximate steps per gap, rounded individually. Use the tape for small gaps.',
    ),
    words(10, 161, 'Write a landmark for the Sun and Neptune before setting out.'),
    rule(10, 172, 180),
    words(10, 182, 'A gauge for the Earth bead', 5.5),
    words(10, 189, 'Print at 100% and measure the 50 mm rule.'),
    words(10, 195, 'The inked disc has the model Earth’s diameter.'),
    words(10, 201, 'Very fine marks depend on printer resolution.'),
  );
  const diameter = walk.stations[3].diameter * 1000;
  blocks.push(
    `<rect x="129" y="177" width="49" height="34" rx="2" fill="none" stroke="${gold}" stroke-width=".3"/>`,
  );
  if (diameter <= 30)
    blocks.push(`<circle cx="153.5" cy="194" r="${diameter / 2}" fill="${ink}"/>`);
  else
    blocks.push(
      words(153.5, 192, 'Bead exceeds', 3.8, 'middle'),
      words(153.5, 198, 'the 30 mm gauge.', 3.8, 'middle'),
    );
  for (let i = 0; i <= 50; i += 1)
    blocks.push(
      `<path d="M${10 + i} 212v-${i % 10 === 0 ? 3 : i % 5 === 0 ? 2 : 1}" stroke="${ink}" stroke-width=".25"/>`,
    );
  blocks.push(
    rule(10, 212, 60, ink),
    words(10, 217, '0', 2.8),
    words(60, 217, '50 mm', 2.8, 'end'),
    rule(10, 222, 180),
    words(
      10,
      229,
      'Scale 1 ∶ ' +
        significant(1 / walk.scale, 6) +
        '   ·   Mars, Earth and the other planets use mean diameters.',
      3.05,
    ),
    words(
      10,
      235,
      'Distances are dated Sun-centre radii. Planet directions, rings and terrain are omitted.',
      3.05,
    ),
    words(
      10,
      241,
      'Dated radii: Astronomy Engine, checked against JPL Horizons. Sizes: JPL planets and IAU nominal Sun.',
      2.8,
    ),
    '</svg>',
  );
  return blocks.join('');
}
