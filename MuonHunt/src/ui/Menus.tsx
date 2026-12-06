// The title screen and the list of expeditions.
import type { JSX } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { GameStore, LevelDef, SiteId } from '../contracts';
import { campaignLine, chaptersOf } from './chapters';
import { Icon, IconButton, Stars } from './widgets';

interface MenuProps {
  store: GameStore;
  compact: boolean;
  onHow: () => void;
}

/** The first sentence of a blurb: what an expedition's line says when its title is its site's name. */
const firstSentence = (text: string): string => /^.*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;

const SITE_ORDER: SiteId[] = ['block', 'pyramid', 'cone', 'mine', 'vault'];

/** One name, "Sound", and a pressed state (pressed: it is on): a label that flipped as well would
 *  read as the opposite of what the state says. */
export function SoundButton({ store }: { store: GameStore }): JSX.Element {
  const muted = store.view.value.muted;
  return (
    <IconButton icon={muted ? 'muted' : 'sound'} label="Sound" pressed={!muted}
      title={muted ? 'Sound is off. Press to turn it on.' : 'Sound is on. Press to mute it.'}
      onClick={() => store.actions.setView({ muted: !muted })} />
  );
}

function totalStars(store: GameStore): { got: number; of: number } {
  const stars = store.progress.value.stars;
  return {
    got: store.levels.reduce((sum, l) => sum + (stars[l.id] ?? 0), 0),
    of: store.levels.length * 3,
  };
}

export function Title({ store, compact, sideways, onHow, onTour }: MenuProps & { sideways: boolean; onTour: () => void }): JSX.Element {
  const [choosingSite, setChoosingSite] = useState(false);
  const stars = totalStars(store);
  const sites = SITE_ORDER.map((id) => store.sites[id]).filter(Boolean);
  const screen = useRef<HTMLElement>(null);
  const column = useRef<HTMLDivElement>(null);
  // On a tall narrow window the words stand at the foot and the scene shows above them: the shade that holds the words
  // up (styles.css) is as tall as the column, whatever the size of the type or the list shown, and fades out above it.
  useLayoutEffect(() => {
    const node = screen.current;
    const col = column.current;
    if (!node || !col) return;
    const measure = (): void => node.style.setProperty('--title-col-h', `${col.offsetHeight || 0}px`);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    watch.observe(col);
    return () => watch.disconnect();
  }, []);
  return (
    <main class="title-screen" ref={screen}>
      <div class="title-col" ref={column} data-inset={compact && !sideways ? 'bottom' : 'left'}>
        <p class="eyebrow">A game of looking through stone</p>
        <h1 class="wordmark" tabIndex={-1}>Muon Hunt</h1>
        <p class="lede">
          Particles from space fall through everything. Rock stops some of them. Count what gets through, and a
          hidden room shows itself.
        </p>
        {choosingSite ? (
          <div class="site-pick">
            <div class="row spread">
              <h2>Choose a site for the lab</h2>
              <button type="button" class="link" onClick={() => setChoosingSite(false)}>
                <Icon name="back" size={14} /> Back
              </button>
            </div>
            <ul>
              {sites.map((site) => (
                <li key={site.id}>
                  <button type="button" class="menu-card" onClick={() => store.actions.openLab(site.id)}>
                    <b>{site.name}</b>
                    <small>{site.blurb}</small>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <nav class="menu" aria-label="Main menu">
            <button type="button" class="menu-primary" onClick={() => store.actions.openCampaign()}>
              <span>
                <b>Campaign</b>
                <small>
                  {campaignLine(store.levels)}
                  {stars.got ? ` · ${stars.got} of ${stars.of} stars` : ''}
                </small>
              </span>
              <Icon name="next" size={24} />
            </button>
            <div class="menu-row">
              <button type="button" class="menu-card" onClick={() => store.actions.startDaily()}>
                <b>Daily hunt</b>
                <small>Today's hidden chamber</small>
              </button>
              <button type="button" class="menu-card" onClick={() => setChoosingSite(true)}>
                <b>Lab</b>
                <small>Hide a room, then find it</small>
              </button>
              <button type="button" class="menu-card" onClick={onTour}>
                <b>Tour</b>
                <small>A 90-second walk through the idea</small>
              </button>
            </div>
          </nav>
        )}
        <footer class="title-foot">
          {/* the links wrap among themselves; the Sound button stays on the first row and is never alone below them */}
          <div class="title-links">
            <button type="button" class="link" onClick={onHow}>How it works</button>
            <a href="./sky.html">Sky<span class="long">: muons and weather</span></a>
            <a href="./validation.html">Validation<span class="long">: checking the physics</span></a>
          </div>
          <SoundButton store={store} />
        </footer>
      </div>
    </main>
  );
}

/** The site's name, unless the level already has it as its title: then what the site is (an earlier QA
 *  pass asked for exactly this: a row must not say the same name twice). The two kinds of line come only
 *  from levels whose title is their site's name; when no title is, every row says the site's name. */
function placeOf(store: GameStore, siteId: SiteId, title: string): string {
  const site = store.sites[siteId];
  if (!site) return '';
  return site.name === title ? firstSentence(site.blurb) : site.name;
}

export function Campaign({ store, compact, onHow, today }: MenuProps & { today: string | null }): JSX.Element {
  const stars = store.progress.value.stars;
  const total = totalStars(store);
  const next = store.levels.find((l) => !stars[l.id]);
  const daily = today ? stars[`daily-${today}`] ?? 0 : 0;
  const chapters = chaptersOf(store.levels);
  const row = (level: LevelDef): JSX.Element => (
    <li key={level.id}>
      <button type="button" class={`expedition${level === next ? ' is-next' : ''}`}
        onClick={() => store.actions.startLevel(level.id)}>
        <span class="medal">{level.order}</span>
        <span class="expedition-text">
          <b>{level.title}</b>
          <small>{placeOf(store, level.siteId, level.title)}{level === next ? <em> {'·'} start here</em> : null}</small>
        </span>
        <Stars count={stars[level.id] ?? 0} />
      </button>
    </li>
  );
  return (
    <main class="campaign-screen">
      <div class="campaign panel" data-inset={compact ? undefined : 'left'}>
        <header class="panel-top">
          <button type="button" class="back" onClick={() => store.actions.openTitle()}>
            <Icon name="back" size={16} /> Title
          </button>
          <span class="grow" />
          <IconButton icon="help" label="How it works" onClick={onHow} />
          <SoundButton store={store} />
        </header>
        <div class="campaign-head">
          <h1 tabIndex={-1}>Expeditions</h1>
          <p>
            <Icon name="book" size={14} /> One idea at a time. Any order you like.
            <span class="total">{total.got} / {total.of} stars</span>
          </p>
        </div>
        <div class="expeditions panel-scroll">
          {chapters.length > 1
            ? chapters.map((chapter) => {
              const got = chapter.levels.reduce((sum, l) => sum + (stars[l.id] ?? 0), 0);
              return (
                <section key={chapter.number} class="chapter" aria-labelledby={`chapter-${chapter.number}`}>
                  <h2 id={`chapter-${chapter.number}`} class="chapter-title">
                    <span>{chapter.title}</span>
                    <small>{got} / {chapter.levels.length * 3} stars</small>
                  </h2>
                  <ol class="expedition-list">{chapter.levels.map(row)}</ol>
                </section>
              );
            })
            : <ol class="expedition-list">{store.levels.map(row)}</ol>}
          <ol class="expedition-list">
            <li>
              <button type="button" class="expedition is-daily" onClick={() => store.actions.startDaily()}>
                <span class="medal"><Icon name="dice" size={16} /></span>
                <span class="expedition-text">
                  <b>Daily hunt</b>
                  <small>A new hidden chamber each date, the same for everyone</small>
                </span>
                <Stars count={daily} />
              </button>
            </li>
          </ol>
        </div>
      </div>
    </main>
  );
}
