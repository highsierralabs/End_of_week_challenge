// One known black hole in the catalog, and one ready-made scene (plan T18): a name, a line of
// what it is, the values with their sources, and "Open".
//
// The one thing to know before changing anything: these components draw a `HoleCard` from
// cards.ts and decide nothing. No number, unit or citation is written in this file; a change
// to what a card says belongs in cards.ts or measured.ts, where the tests can see it. A value
// row is the kit's data row (its class names are used directly, with one more cell for the
// data's note), so the catalog and the editor's read-outs line up.
import { type ScenarioDef } from '../../contracts/scenario';
import { Button, DataList, Disclosure, cx, safeHref } from '../kit';
import { Citations } from '../notes/body';
import { type HoleCard, type ValueRow } from './cards';
import { STATUS_MEANING } from './measured';

/**
 * One value: what it is, the value, its status, where it is from, and (behind the expander) the
 * data's note. Rev 4: the source is a link only inside "All values and sources" (`detail`). In
 * the headline rows it is the same words as plain text, so a card costs two presses of Tab, not
 * five, and the catalog is no longer a run of about 220 before the panels on the right.
 */
function MeasuredRow({ row, detail = false }: { row: ValueRow; detail?: boolean }) {
  const href = detail ? safeHref(row.href) : null;
  return (
    <div class="ek-data__row ct-row">
      <dt class="ek-data__label">{row.label}</dt>
      <dd class="ek-data__value">
        <span class={cx(row.measured ? 'ek-num' : 'ct-absent')}>{row.value}</span>
        {row.status && row.statusLabel && (detail || row.status !== 'measured') && (
          <span class="ct-tag" data-status={row.status} title={STATUS_MEANING[row.status]}>{row.statusLabel}</span>
        )}
        {row.cite && (href
          ? <a class="ek-data__source" href={href} target="_blank" rel="noopener noreferrer">{row.cite}<span class="ek-sr"> (source, opens in a new tab)</span></a>
          : <span class="ek-data__source">{row.cite}</span>)}
      </dd>
      {detail && row.note && <dd class="ct-row__note">{row.note}</dd>}
    </div>
  );
}

export interface HoleCardViewProps {
  card: HoleCard;
  /** Picked out on the size strip. */
  selected: boolean;
  onOpen: () => void;
  /** The visitor showed interest in this hole (opened it, or unfolded its values). */
  onSelect: () => void;
  /** Present when the note on how the mass was found exists: opens it. */
  onMethodNote?: () => void;
}

export function HoleCardView({ card, selected, onOpen, onSelect, onMethodNote }: HoleCardViewProps) {
  return (
    <li class="ct-card" id={`ct-hole-${card.id}`} data-selected={selected ? 'true' : 'false'}>
      <div class="ct-card__head">
        <h4 class="ct-card__name" tabIndex={-1}>{card.name}</h4>
        <Button onClick={() => { onSelect(); onOpen(); }} label={`Open ${card.name}`}>Open</Button>
      </div>
      <p class="ct-card__line">{card.line}</p>
      <DataList label={`${card.name}: mass, distance and spin`}>
        {card.headline.map((row) => <MeasuredRow key={row.key} row={row} />)}
      </DataList>
      <Disclosure title="All values and sources" onToggle={(open) => { if (open) onSelect(); }}>
        {card.more && <p class="ct-text">{card.more}</p>}
        {card.aka.length > 0 && <p class="ct-text ct-text--dim">Also called: {card.aka.join('; ')}.</p>}
        {card.groups.map((group) => (
          <div class="ct-group" key={group.title}>
            <h5 class="ct-group__title">{group.title}</h5>
            {group.about && <p class="ct-text ct-text--dim">{group.about}</p>}
            <DataList label={`${card.name}: ${group.title.toLowerCase()}`}>
              {group.rows.map((row) => <MeasuredRow key={row.key} row={row} detail />)}
            </DataList>
          </div>
        ))}
        {onMethodNote && (
          <div class="ct-actions">
            <Button variant="quiet" icon="notes" onClick={onMethodNote} label={`How the mass of ${card.name} was measured`}>How this mass was measured</Button>
          </div>
        )}
        <div class="ct-group">
          <h5 class="ct-group__title">Sources</h5>
          <Citations items={card.citations} label={`Sources for ${card.name}`} />
        </div>
      </Disclosure>
    </li>
  );
}

export interface ScenarioCardViewProps {
  scenario: ScenarioDef;
  onOpen: () => void;
  /** Present when the scene shows a hole of the catalog: its name, and what brings its card into view. */
  hole?: { readonly name: string; readonly reveal: () => void };
}

export function ScenarioCardView({ scenario, onOpen, hole }: ScenarioCardViewProps) {
  return (
    <li class="ct-card" id={`ct-scene-${scenario.id}`}>
      <div class="ct-card__head">
        <h4 class="ct-card__name">{scenario.title}</h4>
        <Button onClick={onOpen} label={`Open ${scenario.title}`}>Open</Button>
      </div>
      <p class="ct-card__line">{scenario.caption}</p>
      <Disclosure title="What to look for">
        <p class="ct-text">{scenario.blurb}</p>
        {hole && (
          <div class="ct-actions">
            <Button variant="quiet" icon="hole" onClick={hole.reveal}>Measured values of {hole.name}</Button>
          </div>
        )}
      </Disclosure>
    </li>
  );
}
