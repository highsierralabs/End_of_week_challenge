// The editor panel's content (plan T15): three views behind tabs. Bodies: the list of what is
// in the scene, the add menu and the inspector of the selected body. Overlays: the science
// overlay switches. Scene: name, save, open, share, reset.
//
// The one thing to know before changing anything: on a narrow screen the list and the inspector
// are two steps of one sheet, and that is done with a `data-step` attribute and CSS alone
// (editor.css, the same 900 px as the kit's sheet). On a wide screen both are always shown and
// the step means nothing. The step only ever moves because the visitor did something here
// (chose a row, added a body, pressed Back), never because the selection changed elsewhere, so
// picking a body on the canvas does not yank the sheet to another view.
import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import { type ScenarioDef } from '../../contracts/scenario';
import { PLANET_TYPES } from '../../data/solarsystem';
import { STAR_TYPES } from '../../data/stars';
import { type ChoiceOption, Button, Disclosure, Icon, Select, TabPanel, Tabs, Toggle, useReadable } from '../kit';
import { type BodyItem, type EditorContext, createEditorContext } from './context';
import { Fine, useUnits } from './fields';
import { showQuantity } from './format';
import { Inspector, KIND_ICON, KIND_LABEL } from './Inspector';
import { type NewBodySpec, holeSpec, planetSpec, probeSpec, starSpec } from './model';
import { OverlaysSection } from './Overlays';
import { type EditorApp } from './scene-io';
import { inspectorRequest } from './request';
import { SceneSection } from './SceneSection';
import './editor.css';

type EditorTab = 'bodies' | 'overlays' | 'scene';

const TABS: readonly ChoiceOption<EditorTab>[] = [
  { value: 'bodies', label: 'Bodies' },
  { value: 'overlays', label: 'Overlays' },
  { value: 'scene', label: 'Scene' },
];

/** The view remembered while the panel is closed and shown again. */
let lastTab: EditorTab = 'bodies';

export interface EditorViewProps {
  readonly app: EditorApp;
  /** Ids of the physics notes in the build; a note link is drawn only for these. */
  readonly noteIds?: ReadonlySet<string>;
  /** The scenarios of the build; "New blank scene" opens the one the catalog's "Build your own" opens. */
  readonly scenarios?: readonly ScenarioDef[];
}

export function EditorView({ app, noteIds, scenarios }: EditorViewProps) {
  const id = useId();
  const [tab, setTab] = useState<EditorTab>(lastTab);
  const ctx = useMemo(() => createEditorContext(app, noteIds, scenarios), [app, noteIds, scenarios]);
  useEffect(() => () => ctx.dispose(), [ctx]);
  const choose = (next: EditorTab): void => { lastTab = next; setTab(next); };
  return (
    <div class="ed">
      <Tabs id={id} value={tab} onChange={choose} tabs={TABS} label="Editor views" class="ed-tabs" />
      <TabPanel tabs={id} value="bodies" active={tab === 'bodies'}><BodiesView ctx={ctx} /></TabPanel>
      <TabPanel tabs={id} value="overlays" active={tab === 'overlays'}><OverlaysSection ctx={ctx} /></TabPanel>
      <TabPanel tabs={id} value="scene" active={tab === 'scene'}><SceneSection ctx={ctx} /></TabPanel>
    </div>
  );
}

function BodiesView({ ctx }: { readonly ctx: EditorContext }) {
  const selected = useReadable(ctx.app.selection);
  const pauseOn = useReadable(ctx.pauseWhileEditing);
  const [step, setStep] = useState<'list' | 'inspector'>('list');
  const root = useRef<HTMLDivElement>(null);
  /** Where focus should go once the step has been drawn: only after the visitor moved it here. */
  const focusNext = useRef<'inspector' | 'list' | null>(null);
  const shown = selected !== null && step === 'inspector' ? 'inspector' : 'list';
  // Rev 6 (visitor QA): "Build your own" asks for the hole's inspector (request.ts). This is the
  // one time the step moves without a press here: the visitor pressed "Build your own" for it.
  const asked = useReadable(inspectorRequest);
  useEffect(() => {
    if (asked === null || asked !== selected) return;
    inspectorRequest.value = null;
    setStep('inspector');
  }, [asked, selected]);

  useEffect(() => {
    const want = focusNext.current;
    focusNext.current = null;
    const el = root.current;
    if (!want || !el) return;
    // On a narrow screen the step that had focus has just been hidden: move focus into the one
    // now shown, or the keyboard is left on nothing. On a wide screen only a delete needs this.
    const target = want === 'inspector'
      ? el.querySelector<HTMLElement>('.ed-back')
      : el.querySelector<HTMLElement>('.ed-row[aria-current="true"]') ?? el.querySelector<HTMLElement>('.ed-row') ?? el.querySelector<HTMLElement>('.ed-add button');
    if (target && target.getClientRects().length > 0) target.focus({ preventScroll: false });
  });

  const select = (id: string): void => {
    ctx.app.select(id);
    focusNext.current = 'inspector';
    setStep('inspector');
  };
  const back = (): void => {
    focusNext.current = 'list';
    setStep('list');
  };

  return (
    <div ref={root} class="ed-bodies" data-step={shown}>
      <div class="ed-listpane">
        <BodyList ctx={ctx} selected={selected} onSelect={select} />
        <AddBody ctx={ctx} onAdded={select} />
      </div>
      <div class="ed-inspectorpane">
        {selected !== null
          ? <Inspector key={selected} ctx={ctx} id={selected} onBack={back} onChanged={(next) => { if (next === null) back(); else select(next); }} />
          : <Fine>Choose a body in the list to change it, or add one.</Fine>}
      </div>
      <div class="ed-prefs">
        <Toggle
          label="Pause while I edit"
          hint="Time stops while you are in a field or dragging a slider, and starts again when you leave."
          checked={pauseOn}
          onChange={(on) => { ctx.pauseWhileEditing.value = on; }}
        />
      </div>
    </div>
  );
}

/** The key that moves along a list, as an index; null for any other key. */
function listKey(key: string, i: number, n: number): number | null {
  if (key === 'ArrowDown') return Math.min(n - 1, i + 1);
  if (key === 'ArrowUp') return Math.max(0, i - 1);
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  return null;
}

function BodyList({ ctx, selected, onSelect }: { readonly ctx: EditorContext; readonly selected: string | null; readonly onSelect: (id: string) => void }) {
  const items = useReadable(ctx.items);
  const units = useUnits(ctx);
  const list = useRef<HTMLUListElement>(null);
  if (items.length === 0) return <Fine>The scene is empty. Add a black hole to begin.</Fine>;
  // One stop for Tab; the arrow keys move along the rows.
  const current = Math.max(0, items.findIndex((b) => b.id === selected));
  const massOf = (b: BodyItem): string => (b.mass > 0 ? showQuantity(b.mass, 'mass', units.prefs, null, 3) : 'no mass');
  return (
    <ul ref={list} class="ed-list" aria-label="Bodies in the scene">
      {items.map((b, i) => (
        <li key={b.id}>
          <button
            type="button"
            class="ed-row"
            aria-current={b.id === selected ? 'true' : undefined}
            aria-label={`${b.name}, ${KIND_LABEL[b.kind].toLowerCase()}, ${massOf(b)}`}
            tabIndex={i === current ? 0 : -1}
            onClick={() => onSelect(b.id)}
            onKeyDown={(e) => {
              const next = listKey(e.key, i, items.length);
              if (next === null) return;
              e.preventDefault();
              list.current?.querySelectorAll<HTMLElement>('.ed-row')[next]?.focus();
            }}
          >
            <Icon name={KIND_ICON[b.kind]} class="ed-row__icon" />
            <span class="ed-row__name">{b.name}</span>
            <span class="ed-row__mass ek-num">{massOf(b)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function AddBody({ ctx, onAdded }: { readonly ctx: EditorContext; readonly onAdded: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [star, setStar] = useState('g-dwarf');
  const [planet, setPlanet] = useState(PLANET_TYPES[0]?.id ?? '');
  const add = (spec: NewBodySpec | null): void => {
    if (!spec) return;
    const alone = !ctx.items.peek().some((b) => b.mass > 0);
    const done = ctx.run(ctx.actions.add(spec));
    if (!done.ok || !done.id) return;
    ctx.app.caption(alone ? `${spec.name} added, at rest at the centre of the scene.` : `${spec.name} added. It starts on a circular orbit, clear of every horizon.`);
    onAdded(done.id);
  };
  const starType = STAR_TYPES.find((t) => t.id === star) ?? STAR_TYPES[0];
  const planetType = PLANET_TYPES.find((t) => t.id === planet) ?? PLANET_TYPES[0];
  return (
    <Disclosure title="Add a body" open={open} onToggle={setOpen} class="ed-add">
      <div class="ed-add__grid">
        <span class="ed-add__what">A stellar black hole, to change as you like</span>
        <Button icon="hole" onClick={() => add(holeSpec())}>Black hole</Button>
        <Select label="Kind of star to add" hideLabel value={starType?.id ?? ''} options={STAR_TYPES.map((t) => ({ value: t.id, label: t.name }))} onChange={setStar} />
        <Button icon="star" onClick={() => add(starType ? starSpec(starType) : null)}>Star</Button>
        <Select label="Kind of planet to add" hideLabel value={planetType?.id ?? ''} options={PLANET_TYPES.map((t) => ({ value: t.id, label: t.name }))} onChange={setPlanet} />
        <Button icon="planet" onClick={() => add(planetType ? planetSpec(planetType) : null)}>Planet</Button>
        <span class="ed-add__what">A probe: it feels gravity and pulls on nothing</span>
        <Button icon="probe" onClick={() => add(probeSpec())}>Probe</Button>
      </div>
      <Fine>A new body goes into a circular orbit around the body the camera is on, beside it in the view.</Fine>
    </Disclosure>
  );
}
