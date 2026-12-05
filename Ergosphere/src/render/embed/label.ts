// The words printed on the picture while the embedding diagram is on (plan T36). Pure, so the
// tests can read them.
//
// The one thing to know before changing anything: the first line must say that this is a
// diagram and not a view, whatever else changes; a visitor who has not opened the note sees only
// this.

/** Text for an exaggeration: "10", "1,000", "3,700". */
function times(n: number): string {
  return n >= 10 ? Math.round(n).toLocaleString('en-US') : String(Math.round(n * 10) / 10);
}

/** The label's lines for the depth scale and the number of funnels drawn; empty when nothing is drawn. */
export function embedLabelLines(exaggeration: number, holes: number, requested = exaggeration): string[] {
  if (!(holes > 0)) return [];
  const lines = ['Shape of space: a diagram, not what a camera sees'];
  lines.push(
    exaggeration > 1
      ? `Curvature of space at one instant, drawn ${times(exaggeration)} times deeper than true`
      : 'Curvature of space at one instant, depth to scale',
  );
  if (requested > exaggeration) lines.push(`${exaggeration > 1 ? `Held at ${times(exaggeration)} times` : 'Held at true depth'} so the funnel stays in view (${times(requested)} times asked)`);
  if (holes > 1) lines.push(`Depths of ${holes} holes added together: illustrative`);
  return lines;
}
