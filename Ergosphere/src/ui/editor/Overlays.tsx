// The overlay switches (plan T15): one switch per science overlay, with the swatch of the line
// it draws, one line saying what the line means, and a way to its physics note.
//
// The one thing to know before changing anything: the colours and dash patterns are the kit's
// (src/ui/kit/overlays.ts), the same table the overlay render layer draws with, so a swatch here
// is the line in the picture. The switches change the view settings, which are not part of
// undo: showing a circle is not a change to the scene.
import { type OverlaySettings } from '../../contracts/scene';
import { type OverlayKey, OVERLAY_STYLES, OverlaySwatch, Toggle, useReadable } from '../kit';
import { type EditorContext } from './context';
import { Fine, NoteLink } from './fields';

interface OverlayRow {
  readonly key: keyof OverlaySettings;
  readonly label: string;
  /** One line: what the mark means. */
  readonly hint: string;
  /** The kit's swatch, for the overlays that are a line with a colour of their own. */
  readonly swatch?: OverlayKey;
  /** Id of the physics note that explains it. */
  readonly note?: string;
}

export const OVERLAY_ROWS: readonly OverlayRow[] = [
  { key: 'horizon', label: OVERLAY_STYLES.horizon.label, hint: 'The surface nothing comes back from.', swatch: 'horizon', note: 'kerr-horizon-ergosphere' },
  { key: 'ergosphere', label: OVERLAY_STYLES.ergosphere.label, hint: 'Inside it nothing can stand still: space is dragged round with the spin.', swatch: 'ergosphere', note: 'kerr-horizon-ergosphere' },
  { key: 'photonOrbit', label: OVERLAY_STYLES.photonOrbit.label, hint: 'Where light itself can circle the hole.', swatch: 'photonOrbit', note: 'kerr-photon-orbit' },
  { key: 'isco', label: OVERLAY_STYLES.isco.label, hint: 'The closest a body can circle without falling in.', swatch: 'isco', note: 'kerr-isco' },
  { key: 'tidalRadius', label: OVERLAY_STYLES.tidalRadius.label, hint: 'Inside it the selected star is pulled apart by the tide.', swatch: 'tidalRadius', note: 'editor-tidal-radius' },
  { key: 'orbitPaths', label: OVERLAY_STYLES.orbitPaths.label, hint: 'The path the selected body would keep to if only its centre pulled on it.', swatch: 'orbitPaths', note: 'motion-kepler' },
  { key: 'trails', label: 'Trails', hint: 'Where each body has been.' },
  { key: 'labels', label: 'Labels', hint: 'Each body’s name beside it.' },
  { key: 'grid', label: 'Grid plane', hint: 'A flat grid through the focused body, with a distance scale.' },
  { key: 'spinAxis', label: 'Spin axis', hint: 'An arrow along each hole’s spin.' },
];

export function OverlaysSection({ ctx }: { readonly ctx: EditorContext }) {
  const view = useReadable(ctx.app.view);
  return (
    <div class="ed-overlays">
      <ul class="ed-overlays__list">
        {OVERLAY_ROWS.map((row) => (
          <li key={row.key} class="ed-overlay">
            <Toggle
              label={row.label}
              hint={row.hint}
              adornment={row.swatch ? <OverlaySwatch overlay={row.swatch} /> : <span class="ed-overlay__noswatch" />}
              checked={view.overlays[row.key]}
              onChange={(on) => ctx.app.setView({ overlays: { [row.key]: on } })}
            />
            <NoteLink ctx={ctx} note={row.note} about={row.label.toLowerCase()} />
          </li>
        ))}
      </ul>
      <Fine>Overlays are diagrams. They are drawn where the numbers put them and are not bent by the hole as the picture is.</Fine>
    </div>
  );
}
