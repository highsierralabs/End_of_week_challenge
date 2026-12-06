// A level or the lab. Desktop: field book left, instruments right, claim along the bottom, the
// middle clear. Phone: a header and one bottom sheet with tabs.
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { GameStore, LevelDef, LevelResult, SiteDef, SiteId } from '../contracts';
import { isChallengeLevel } from '../challenge';
import { ClaimBar } from './ClaimBar';
import { CountDock } from './CountDock';
import { Briefing, BriefingCard, Goal, Hints } from './FieldBook';
import { focusables } from './focus';
import { guideState, nextStep } from './guide';
import { Picture3D, RadiographPanel } from './Instruments';
import { LabEditor } from './LabEditor';
import { SoundButton } from './Menus';
import { levelEyebrow } from './names';
import { AfterDig, ResultGate } from './ResultCard';
import { reshown } from './reshow';
import { Telescopes } from './Telescopes';
import { Icon, IconButton, Section, Segmented } from './widgets';

interface ScreenProps {
  store: GameStore;
  onHow: () => void;
  onExpand: () => void;
}

const SITE_ORDER: SiteId[] = ['block', 'pyramid', 'cone', 'mine', 'vault'];

/** The result the visitor put away, so it can be brought back. */
function useResult(store: GameStore): {
  result: LevelResult | null; reshow: (() => void) | null; shown: LevelResult | null; last: LevelResult | null;
} {
  const result = store.result.value;
  const again = reshown.value;
  const kept = useRef<{ level: LevelDef | null; result: LevelResult } | null>(null);
  const level = store.level.value;
  if (result) kept.current = { level, result };
  if (kept.current && kept.current.level !== level) kept.current = null;
  // a card brought back belongs to this level and this result: a new one starts without it
  useEffect(() => {
    reshown.value = false;
  }, [level, result]);
  const last = kept.current?.result ?? null;
  const finished = store.screen.value === 'level' && store.revealed.value !== null;
  return {
    result,
    last,
    shown: result ?? (finished && again ? last : null),
    reshow: finished && last && !again ? () => { reshown.value = true; } : null,
  };
}

/** The claim bar, the result, or the bar that follows a put-away result. */
function Verdict({ store }: { store: GameStore }): JSX.Element {
  const { result, shown, reshow, last } = useResult(store);
  const finished = store.screen.value === 'level' && store.revealed.value !== null;
  if (shown) {
    // a card brought back by the visitor does not wait for the stone again
    return <ResultGate store={store} result={result ?? shown} instant={result === null} />;
  }
  if (finished) return <AfterDig store={store} onShow={reshow} missed={last ? !last.correct : false} />;
  return <ClaimBar store={store} />;
}

function Guide({ store, compact }: { store: GameStore; compact: boolean }): JSX.Element {
  const step = nextStep(guideState(store, compact));
  const busy = store.busy.value;
  return (
    <div class="guide">
      <span class="guide-dots" role="img" aria-label={`Step ${step.step} of 4`}>
        {[1, 2, 3, 4].map((n) => <i key={n} class={n === step.step ? 'on' : n < step.step ? 'done' : ''} />)}
      </span>
      <span class="guide-text">{step.text}</span>
      {busy ? <span class="spinner" aria-label="Working" /> : null}
    </div>
  );
}

function BackButton({ store }: { store: GameStore }): JSX.Element {
  // the lab and a friend's challenge hang off the title; a campaign level hangs off the expeditions
  const toTitle = store.screen.value === 'lab' || isChallengeLevel(store.level.value);
  return (
    <button type="button" class="back" onClick={() => (toTitle ? store.actions.openTitle() : store.actions.openCampaign())}>
      <Icon name="back" size={16} /> {toTitle ? 'Title' : 'Expeditions'}
    </button>
  );
}

function Heading({ store, level, site }: { store: GameStore; level: LevelDef; site: SiteDef }): JSX.Element {
  const isLab = store.screen.value === 'lab';
  return (
    <div class="level-head">
      <p class="eyebrow">
        {levelEyebrow(level, store.levels.length)}
        {/* a level named after its site would say the same thing twice */}
        {isLab || site.name === level.title ? '' : ` · ${site.name}`}
      </p>
      <h1 tabIndex={-1}>{isLab ? 'The lab' : level.title}</h1>
      <SkipButtons />
      {isLab ? (
        <label class="select site-select">
          <span>Site</span>
          <select value={site.id} onChange={(e) => store.actions.openLab(e.currentTarget.value as SiteId)}>
            {SITE_ORDER.filter((id) => store.sites[id]).map((id) => (
              <option key={id} value={id}>{store.sites[id].name}</option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  );
}

/** Two buttons that show only while they have the keyboard: a way past the field book's many controls to the
 *  radiograph or to the answer. They stand directly after the screen's heading in the page, because that is
 *  where focus lands when a screen opens (see `focusHeading`): the first Tab after a screen change reaches them.
 *  (Buttons, not links to #ids: the address belongs to the router.) */
function SkipButtons(): JSX.Element {
  const go = (selector: string) => (): void => {
    const target = document.querySelector<HTMLElement>(selector);
    const first = target ? focusables(target)[0] : undefined;
    (first ?? target)?.focus?.({ preventScroll: true });
  };
  return (
    <div class="skip-links">
      <button type="button" class="btn" onClick={go('#radiograph-heading')}>Jump to the radiograph</button>
      <button type="button" class="btn" onClick={go('#answer')}>Jump to your answer</button>
    </div>
  );
}

function Desktop({ store, onHow, onExpand }: ScreenProps): JSX.Element | null {
  const level = store.level.value;
  const site = store.site.value;
  const isLab = store.screen.value === 'lab';
  const [labTab, setLabTab] = useState<'hide' | 'scopes'>('hide');
  useEffect(() => setLabTab('hide'), [site?.id, isLab]);
  const placed = store.placements.value.length;
  // a telescope dropped in the scene should bring its controls into view
  useEffect(() => {
    if (placed > 0) setLabTab('scopes');
  }, [placed]);
  if (!level || !site) return null;
  return (
    <main class="level-screen">
      <section class="panel side left" data-inset="left" aria-label="Field book">
        <header class="panel-top">
          <BackButton store={store} />
          <span class="grow" />
          <IconButton icon="help" label="How it works" onClick={onHow} />
          <SoundButton store={store} />
        </header>
        <Heading store={store} level={level} site={site} />
        {isLab ? (
          <>
            <Segmented label="Lab panel" class="lab-tabs" value={labTab}
              options={[{ value: 'hide', label: 'Hide things' }, { value: 'scopes', label: 'Telescopes' }]}
              onChange={setLabTab} />
            <div class="panel-scroll grow">
              {labTab === 'hide' ? <LabEditor store={store} /> : <Telescopes store={store} free />}
            </div>
          </>
        ) : (
          <>
            <Goal store={store} />
            <BriefingCard key={level.id} store={store} />
            <Hints store={store} />
            <div class="panel-scroll tray-scroll"><Telescopes store={store} /></div>
          </>
        )}
        <CountDock key={level.id} store={store} />
      </section>

      <div class="top-center">
        <div class="guide-wrap" data-inset="top"><Guide store={store} compact={false} /></div>
      </div>

      <section class="panel side right" data-inset="right" aria-label="Instruments" id="instruments">
        <div class="panel-scroll grow">
          <RadiographPanel store={store} onExpand={onExpand} />
        </div>
        <div class="panel-foot">
          <Section title="3D picture"><Picture3D store={store} /></Section>
        </div>
      </section>

      <div class="bottom-center" id="answer">
        <div class="bottom-card" data-inset="bottom">
          <Verdict store={store} />
        </div>
      </div>
    </main>
  );
}

type Tab = 'book' | 'scopes' | 'picture' | 'dig';

function Phone({ store, onHow, onExpand, sideways }: ScreenProps & { sideways: boolean }): JSX.Element | null {
  const level = store.level.value;
  const site = store.site.value;
  const isLab = store.screen.value === 'lab';
  // the sheet starts on the Book tab, open, for every level: state tagged with its level, so a new
  // level resets it during the render and not a moment later
  const [sheet, setSheet] = useState<{ id: string | undefined; tab: Tab; open: boolean }>({ id: level?.id, tab: 'book', open: true });
  const current = sheet.id === level?.id ? sheet : { id: level?.id, tab: 'book' as Tab, open: true };
  const { tab, open } = current;
  const setOpen = (next: boolean): void => setSheet({ ...current, open: next });
  const claiming = store.claim.value !== null;
  useEffect(() => {
    if (claiming) setSheet((s) => ({ ...s, tab: 'dig', open: true }));
  }, [claiming]);
  const { result, shown, reshow, last } = useResult(store);
  if (!level || !site) return null;
  const finished = !isLab && store.revealed.value !== null;
  // the lab and a friend's challenge hang off the title; a campaign level off the expeditions
  const toTitle = isLab || isChallengeLevel(level);
  const tabs: [Tab, string, string][] = [
    ['book', isLab ? 'Hide' : 'Book', isLab ? 'eye' : 'book'],
    ['scopes', 'Telescopes', 'scope'],
    ['picture', 'Picture', 'image'],
    ['dig', 'Dig', 'pick'],
  ];
  const pick = (next: Tab): void => setSheet({ ...current, tab: next, open: true });
  return (
    <main class="level-screen">
      <header class="phone-top" data-inset="top">
        <div class="phone-bar">
          <IconButton icon="back" label={toTitle ? 'Title' : 'Expeditions'}
            onClick={() => (toTitle ? store.actions.openTitle() : store.actions.openCampaign())} />
          <div class="phone-title">
            <p class="eyebrow">{levelEyebrow(level, store.levels.length)}</p>
            <h1 tabIndex={-1}>{isLab ? site.name : level.title}</h1>
          </div>
          <IconButton icon="help" label="How it works" onClick={onHow} />
          <SoundButton store={store} />
        </div>
        <Guide store={store} compact />
      </header>

      <section class={`sheet panel ${shown ? 'is-result' : open ? `is-open tab-${tab}` : 'is-closed'}`}
        data-inset={sideways && open ? 'right' : 'bottom'} aria-label="Your tools">
        {shown ? (
          <div class="sheet-body">
            <ResultGate store={store} result={result ?? shown} instant={result === null} />
          </div>
        ) : (
          <>
            <div class="sheet-tabs">
              <div class="tab-row" role="tablist">
                {tabs.map(([id, label, icon]) => (
                  <button key={id} type="button" role="tab" aria-selected={open && tab === id} onClick={() => pick(id)}>
                    <Icon name={icon} size={16} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              {/* a word under the arrow, not the arrow alone: a visitor can tell that the sheet folds away and comes back */}
              <button type="button" class="sheet-fold" aria-label={open ? 'Hide the panel' : 'Show the panel'}
                onClick={() => setOpen(!open)}>
                <Icon name={open ? 'down' : 'up'} size={16} />
                <span>{open ? 'Hide' : 'Show'}</span>
              </button>
            </div>
            {open ? (
              <div class="sheet-body" role="tabpanel">
                {tab === 'book' ? (
                  isLab ? (
                    <>
                      <label class="select site-select">
                        <span>Site</span>
                        <select value={site.id} onChange={(e) => store.actions.openLab(e.currentTarget.value as SiteId)}>
                          {SITE_ORDER.filter((id) => store.sites[id]).map((id) => (
                            <option key={id} value={id}>{store.sites[id].name}</option>
                          ))}
                        </select>
                      </label>
                      <LabEditor store={store} />
                    </>
                  ) : (
                    <>
                      <Goal store={store} />
                      <Briefing store={store} />
                      <Hints store={store} />
                    </>
                  )
                ) : null}
                {tab === 'scopes' ? <Telescopes store={store} free={isLab} /> : null}
                {tab === 'picture' ? (
                  <>
                    <RadiographPanel store={store} onExpand={onExpand} />
                    <Section title="3D picture"><Picture3D store={store} /></Section>
                  </>
                ) : null}
                {tab === 'dig' ? (finished
                  ? <AfterDig store={store} onShow={reshow} missed={last ? !last.correct : false} />
                  : <ClaimBar store={store} />) : null}
              </div>
            ) : null}
            {/* the marker's sliders and a question's answers need the room the count buttons take */}
            {open && tab === 'dig' && (claiming || level.answer.kind === 'choose') ? null : (
              <CountDock key={level.id} store={store} compact onCount={() => pick('picture')} />
            )}
          </>
        )}
      </section>
    </main>
  );
}

export function LevelScreen(props: ScreenProps & { compact: boolean; sideways: boolean }): JSX.Element | null {
  return props.compact ? <Phone {...props} /> : <Desktop {...props} />;
}
