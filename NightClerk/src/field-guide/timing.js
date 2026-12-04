// The source describes the ordinary seconds marker at the transmitter, in milliseconds.
export const WWV = Object.freeze({beforeMs:10, toneMs:5, afterMs:25, frequencyHz:1000});
export const exercises = Object.freeze([6, -4, 9, -7]);
export const timingSource = 'https://www.nist.gov/pml/time-and-frequency-division/time-distribution/radio-station-wwv/wwv-and-wwvh-digital-time-code';
export const technicalSource = 'https://doi.org/10.6028/NIST.SP.250-67';
export const rightsSource = 'https://www.nist.gov/copyrights-disclaimers';

/** The recorded burst moves on the displayed strip. Its shape is unchanged. */
export function pulseAt(time, offset) {
  const t = time - offset;
  if (t < 0 || t >= WWV.toneMs) return 0;
  return Math.sin(2 * Math.PI * WWV.frequencyHz * t / 1000);
}
export function signedMs(value) {
  return (value < 0 ? '−' : value > 0 ? '+' : '') + Math.abs(value) + ' ms';
}
export function leadingEdge(offset, adjustment) {
  return offset + adjustment;
}
export function timingFeedback(offset, adjustment) {
  const remaining = leadingEdge(offset, adjustment);
  if (remaining === 0) return 'Aligned. Both bursts begin on the same mark. You moved the comparison strip ' + signedMs(adjustment) + ' to cancel its recorded offset.';
  return 'The comparison still starts ' + Math.abs(remaining) + ' ms ' + (remaining > 0 ? 'late. Move it left.' : 'early. Move it right.');
}

// Zoomed strip, with a wider view box than the largest possible adjusted offset.
export const plotRange = Object.freeze({min:-24, max:32, left:10, right:550});
export function xAt(time) {
  return plotRange.left + (time - plotRange.min) / (plotRange.max - plotRange.min) * (plotRange.right - plotRange.left);
}
export function wavePath(baseline, offset) {
  const start = Math.max(plotRange.min,offset - WWV.beforeMs);
  const end = Math.min(plotRange.max,offset + WWV.toneMs + WWV.afterMs);
  const points = ['M' + xAt(start).toFixed(2) + ',' + baseline, 'H' + xAt(offset).toFixed(2)];
  // 20 points per 1 ms cycle make the leading edge clear on a high-density display.
  for(let i = 0; i <= WWV.toneMs * 20; i++) {
    const time = offset + i / 20;
    points.push('L' + xAt(time).toFixed(2) + ',' + (baseline - 13 * pulseAt(time, offset)).toFixed(2));
  }
  points.push('H' + xAt(end).toFixed(2));
  return points.join(' ');
}
