import {html} from '../desk/format.js';

export function traceFigure(slip) {
  const lines = slip.channels.map((c, i) => {
    const points = c.samples
      .map(
        (s, n) =>
          ((n * 600) / Math.max(1,c.samples.length - 1)).toFixed(1) + ',' + (i * 61 + 54 - s * 49).toFixed(1),
      )
      .join(' ');
    return (
      '<polyline points="' +
      points +
      '" fill="none" stroke="' +
      (i ? '#dcad6e' : '#86dbcf') +
      '" stroke-width="1.5"/>'
    );
  });
  return (
    '<figure><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 120" role="img" aria-label="' +
    html(slip.traceNote) +
    '"><rect width="600" height="120" fill="#132837"/>' +
    lines.join('') +
    '</svg><figcaption>' +
    html(slip.channels[0].label) +
    ' (upper) · ' +
    html(slip.channels[1].label) +
    ' (lower) · ' +
    slip.durationMs +
    ' ms. ' +
    html(slip.traceNote) +
    '</figcaption></figure>'
  );
}
