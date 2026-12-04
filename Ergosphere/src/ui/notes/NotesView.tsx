// The physics notes panel (plan T18): every note of the build under its feature, with a search,
// and the standing "About the physics" page that lists, feature by feature, what is only
// approximately right and which features have no note at all.
//
// The one thing to know before changing anything: this view is the content of a panel, not its
// frame; the app shell puts it inside the kit's `Panel`. It writes no physics: the notes are
// an argument (the registry's list, in panel.tsx) and the page is assembled from them by
// library.ts. A request from elsewhere to show a note (request.ts) switches to the notes,
// clears the search so the note cannot be hidden by it, unfolds the note and moves the focus
// to it.
import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import { type PhysicsNote } from '../../contracts/notes';
import { type AppServices } from '../../contracts/ui';
import { scrollWithin } from '../catalog/scroll';
import { SearchField } from '../catalog/SearchField';
import { Button, Disclosure, Icon, PanelSection, TabPanel, Tabs, useReadable } from '../kit';
import { Citations, NoteBody, citationOf } from './body';
import { type AboutRow, aboutPhysics, groupNotes, searchNotes, undocumented } from './library';
import { noteRequest, takeNoteRequest } from './request';
import './sources.css';
import './notes.css';

type Tab = 'notes' | 'about';
const TABS = [
  { value: 'notes', label: 'Notes' },
  { value: 'about', label: 'About the physics' },
] as const;

function NoteCard({ note, open, onToggle }: { note: PhysicsNote; open: boolean; onToggle: (open: boolean) => void }) {
  return (
    <li class="nt-note" id={`nt-note-${note.id}`}>
      <Disclosure title={note.title} open={open} onToggle={onToggle}>
        <NoteBody text={note.body} />
        {note.approximations.length > 0 && (
          <div class="nt-part">
            <h5 class="nt-part__title">What is approximate here</h5>
            <ul class="nt-approx">{note.approximations.map((a) => <li>{a}</li>)}</ul>
          </div>
        )}
        {note.sources.length > 0 && (
          <div class="nt-part">
            <h5 class="nt-part__title">Sources</h5>
            <Citations items={note.sources.map(citationOf)} label={`Sources for ${note.title}`} />
          </div>
        )}
      </Disclosure>
    </li>
  );
}

const STATE_WORDS = { undocumented: 'Undocumented', 'not-built': 'Not in this version' } as const;

function AboutPage({ rows, onNote }: { rows: readonly AboutRow[]; onNote: (id: string) => void }) {
  const gaps = undocumented(rows);
  return (
    <div class="nt-about">
      <p class="nt-text">
        Everything here is worked out from published physics, and none of it is exact. This page lists, part by part, what is only approximately right. Open a note for the full account and its sources.
      </p>
      {gaps.length > 0 && (
        <p class="nt-flag" data-testid="about-gaps">
          <Icon name="alert" />
          <span>{gaps.length === 1 ? 'One part of this build has' : `${gaps.length} parts of this build have`} no note yet: {gaps.map((g) => g.feature.title).join(', ')}.</span>
        </p>
      )}
      <ul class="nt-features" aria-label="The parts of the simulation">
        {rows.map((row) => (
          <li class="nt-feature" key={row.feature.id} data-feature={row.feature.id} data-state={row.state}>
            <div class="nt-feature__head">
              <h4 class="nt-feature__title">{row.feature.title}</h4>
              <span class="nt-state" data-state={row.state}>
                {row.state === 'documented' ? `${row.notes.length} ${row.notes.length === 1 ? 'note' : 'notes'}` : STATE_WORDS[row.state]}
              </span>
            </div>
            {row.feature.summary && <p class="nt-fine">{row.feature.summary}</p>}
            {row.state === 'undocumented' && (
              <p class="nt-flag">
                <Icon name="alert" />
                <span>This part is in the build, but no note yet says what it computes or what it approximates.</span>
              </p>
            )}
            {row.state === 'documented' && (
              <>
                {row.approximations.length > 0
                  ? <ul class="nt-approx">{row.approximations.map((a) => <li>{a.text}</li>)}</ul>
                  : <p class="nt-fine">Its notes list nothing approximate.</p>}
                <ul class="nt-notelinks" aria-label={`Notes on ${row.feature.title.toLowerCase()}`}>
                  {row.notes.map((n) => (
                    <li key={n.id}><Button variant="quiet" icon="notes" onClick={() => onNote(n.id)}>{n.title}</Button></li>
                  ))}
                </ul>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface NotesViewProps {
  app: AppServices;
  notes: readonly PhysicsNote[];
}

export function NotesView({ app, notes }: NotesViewProps) {
  const tabsId = useId();
  const root = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>('notes');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set<string>());
  /** The note to bring into view after the next render, and an id that was asked for and is not in the build. */
  const [target, setTarget] = useState<{ readonly id: string; readonly seq: number } | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const seq = useRef(0);

  const found = useMemo(() => searchNotes(notes, query), [notes, query]);
  const groups = useMemo(() => groupNotes(found), [found]);
  const about = aboutPhysics(notes, (id) => app.has(id));

  const show = (id: string): void => {
    if (!notes.some((n) => n.id === id)) {
      setMissing(id);
      setTab('notes');
      return;
    }
    setMissing(null);
    setTab('notes');
    setQuery('');
    setOpen((was) => new Set(was).add(id));
    setTarget({ id, seq: ++seq.current });
  };

  // A request from elsewhere (AppServices.openNote), taken once.
  const request = useReadable(noteRequest);
  useEffect(() => {
    const taken = takeNoteRequest();
    if (taken) show(taken.id);
    // `show` uses only state setters and the notes list, so the request alone decides when this runs.
  }, [request]);

  // After the note is unfolded: bring it to the top of the panel and put the focus on its title.
  useEffect(() => {
    if (!target) return;
    const item = root.current?.querySelector<HTMLElement>(`#nt-note-${CSS.escape(target.id)}`);
    if (!item) return;
    scrollWithin(item, 'start');
    item.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }, [target]);

  const toggle = (id: string, isOpen: boolean): void => {
    setOpen((was) => {
      const next = new Set(was);
      if (isOpen) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const searching = query.trim() !== '';
  return (
    <div class="nt" ref={root}>
      <Tabs id={tabsId} value={tab} onChange={setTab} tabs={TABS} label="Physics notes" />
      <TabPanel tabs={tabsId} value="notes" active={tab === 'notes'} class="nt-panel">
        <PanelSection>
          <SearchField value={query} onChange={setQuery} label="Search the notes" placeholder="Search the notes" />
          <p class="nt-fine" role="status">
            {searching ? `${found.length} of ${notes.length} notes ${found.length === 1 ? 'mentions' : 'mention'} “${query.trim()}”.` : `${notes.length} notes. Each says what is computed, what is approximate, and where it is from.`}
          </p>
          {missing !== null && <p class="nt-flag" role="status"><Icon name="alert" /><span>The note “{missing}” is not in this build.</span></p>}
          {searching && found.length === 0 && (
            <div class="nt-actions"><Button onClick={() => setQuery('')}>Show all notes</Button></div>
          )}
        </PanelSection>
        {groups.map((group) => (
          <PanelSection key={group.feature.id} title={group.feature.title}>
            <ul class="nt-list" aria-label={`Notes on ${group.feature.title.toLowerCase()}`}>
              {group.notes.map((note) => (
                <NoteCard key={note.id} note={note} open={open.has(note.id)} onToggle={(isOpen) => toggle(note.id, isOpen)} />
              ))}
            </ul>
          </PanelSection>
        ))}
      </TabPanel>
      <TabPanel tabs={tabsId} value="about" active={tab === 'about'} class="nt-panel">
        <AboutPage rows={about} onNote={show} />
      </TabPanel>
    </div>
  );
}
