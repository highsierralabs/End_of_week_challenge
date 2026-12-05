// The catalog (plan T18): where a visit starts. "Build your own" and a search at the top, the
// size strip, the known black holes grouped by kind, then the ready-made scenes.
//
// The one thing to know before changing anything: this view is the content of a panel, not its
// frame. The app shell puts it inside the kit's `Panel` with the title, icon and dock side of
// the `PanelDef` (panel.tsx), so it renders sections only. It works with no scenario at all:
// a hole then opens as the plain scene of open.ts, and the scene lists appear by themselves
// when plans add `scenarios.ts` files. Scenarios whose `needs` are not all present are hidden.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { type ScenarioDef } from '../../contracts/scenario';
import { OFF_MASS, numOf, type SimSnapshot } from '../../contracts/sim';
import { type AppServices } from '../../contracts/ui';
import { type KnownHole } from '../../data/types';
import { Button, PanelSection } from '../kit';
import { groupHoles, holeCard } from './cards';
import { HoleCardView, ScenarioCardView } from './HoleCard';
import { OWN_HOLE_MASS, availableScenarios, openHole, openOwn, openScenario } from './open';
import { groupScenarios } from './scenario-list';
import { scrollWithin } from './scroll';
import { SearchField } from './SearchField';
import { openKnownHole } from './sizes';
import { SizeStrip } from './SizeStrip';
import '../notes/sources.css';
import './catalog.css';

/** Notes the catalog links to when they are in the build. */
const LABELS_NOTE = 'data-where-numbers-come-from';
const SIZES_NOTE = 'catalog-sizes';

export interface CatalogViewProps {
  app: AppServices;
  holes: readonly KnownHole[];
  scenarios: readonly ScenarioDef[];
  /** Ids of the notes in the build, so no button leads to a note that is not there. */
  noteIds: ReadonlySet<string>;
}

/** The known hole of the scene in this snapshot, or null (sizes.ts `openKnownHole`). */
const openIn = (holes: readonly KnownHole[], snap: SimSnapshot | null): string | null => (snap ? openKnownHole(holes, snap.meta, (i) => numOf(snap, i, OFF_MASS)) : null);

export function CatalogView({ app, holes, scenarios, noteIds }: CatalogViewProps) {
  const [query, setQuery] = useState('');
  // Visitor QA 3: the strip and the picked-out card start at the open scene's hole, and follow
  // it when another scene is opened; the first hole of the table only when no known hole is open.
  const [selected, setSelected] = useState<string | null>(() => openIn(holes, app.snapshot.peek()) ?? holes[0]?.id ?? null);
  useEffect(() => {
    let last = openIn(holes, app.snapshot.peek());
    let rev: number | null = app.snapshot.peek()?.rev ?? null;
    return app.snapshot.subscribe((snap) => {
      // The bodies change only with a new revision; most snapshots are only time moving on.
      if (!snap || snap.rev === rev) return;
      rev = snap.rev;
      const now = openIn(holes, snap);
      if (now !== null && now !== last) setSelected(now);
      last = now;
    });
  }, [app, holes]);
  const cards = useMemo(() => new Map(holes.map((h) => [h.id, holeCard(h)])), [holes]);
  const groups = useMemo(() => groupHoles(holes, query), [holes, query]);
  const available = availableScenarios(scenarios, (id) => app.has(id));
  const scenes = groupScenarios(available, holes.map((h) => h.id), query);
  const values = useMemo(() => [...cards.values()].reduce((n, c) => n + c.groups.reduce((m, g) => m + g.rows.filter((r) => r.measured).length, 0), 0), [cards]);
  const shown = groups.reduce((n, g) => n + g.holes.length, 0) + scenes.reduce((n, g) => n + g.scenarios.length, 0);
  const note = (id: string): (() => void) | undefined => (noteIds.has(id) ? () => app.openNote(id) : undefined);

  // Bring a hole's card into view from a scene that shows it: the search may be hiding it.
  const reveal = (id: string): void => {
    setQuery('');
    setSelected(id);
    requestAnimationFrame(() => {
      const card = document.getElementById(`ct-hole-${id}`);
      if (card) scrollWithin(card, 'nearest');
      card?.querySelector<HTMLElement>('.ct-card__name')?.focus({ preventScroll: true });
    });
  };

  return (
    <div class="ct">
      <PanelSection>
        <div class="ct-own">
          <p class="ct-text ct-text--dim">Start from one black hole of {OWN_HOLE_MASS} solar masses.</p>
          <Button variant="primary" icon="plus" onClick={() => openOwn(app, scenarios)}>Build your own</Button>
        </div>
        <SearchField value={query} onChange={setQuery} label="Search the catalog by name" placeholder="Search by name" />
        <p class="ek-sr" role="status">{query.trim() ? `${shown} ${shown === 1 ? 'entry matches' : 'entries match'}.` : ''}</p>
      </PanelSection>

      {shown === 0 && (
        <PanelSection>
          <p class="ct-text">Nothing in the catalog is called “{query.trim()}”.</p>
          <div class="ct-actions"><Button onClick={() => setQuery('')}>Show everything</Button></div>
        </PanelSection>
      )}

      {groups.length > 0 && (
        <PanelSection title="How big they are">
          <SizeStrip holes={holes} selectedId={selected} onSelect={setSelected} onNote={note(SIZES_NOTE)} />
        </PanelSection>
      )}

      {groups.map((group) => (
        <PanelSection key={group.kind} title={group.title}>
          <p class="ct-fine">{group.about}</p>
          <ul class="ct-list" aria-label={group.title}>
            {group.holes.map((hole) => (
              <HoleCardView
                key={hole.id}
                card={cards.get(hole.id)!}
                selected={hole.id === selected}
                onOpen={() => openHole(app, hole, scenarios)}
                onSelect={() => setSelected(hole.id)}
                onMethodNote={note(cards.get(hole.id)!.methodNote)}
              />
            ))}
          </ul>
        </PanelSection>
      ))}

      {scenes.map((group) => (
        <PanelSection key={group.id} title={group.title}>
          <ul class="ct-list" aria-label={group.title}>
            {group.scenarios.map((scenario) => {
              const hole = holes.find((h) => h.id === scenario.knownHole);
              return (
                <ScenarioCardView
                  key={scenario.id}
                  scenario={scenario}
                  onOpen={() => openScenario(app, scenario)}
                  hole={hole ? { name: hole.name, reveal: () => reveal(hole.id) } : undefined}
                />
              );
            })}
          </ul>
        </PanelSection>
      ))}

      <PanelSection>
        <p class="ct-fine">
          {holes.length} known black holes, {values} values, each with the paper it was read from. A quantity nobody has measured is left empty and says so.
        </p>
        {note(LABELS_NOTE) && (
          <div class="ct-actions">
            <Button variant="quiet" icon="notes" onClick={note(LABELS_NOTE)}>Where the numbers come from</Button>
          </div>
        )}
      </PanelSection>
    </div>
  );
}
