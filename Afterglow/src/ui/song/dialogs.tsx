// The song grid's two dialogs. ClipChooser picks what a track plays in a section: one of its
// clips, a new empty clip, a copy, or silence. TrackDialog picks a track's role and instrument,
// for a new track or an existing one.
//
// Before changing it: every choice is one `store.edit`, so one undo step, and the dialog closes
// after it. "Edit notes" selects the clip the cell plays, never whichever clip was last edited.
// A change of instrument that changes notes says so before Apply, as the Sound panel does. Both are kit Sheets: centred on a wide screen, rising from the bottom on a phone.

import { useState } from 'preact/hooks';
import { INSTRUMENT_KINDS, TRACK_ROLES, type InstrumentKind, type TrackRole } from '../../contracts';
import {
  addClip, addTrack, assignClip, duplicateClip, findSection, findTrack, renameClip, setTrackKind, setTrackRole,
} from '../../state';
import { Button, ROLE_LABELS, Segmented, Select, Sheet, roleStyle, toast } from '../kit';
import { type App } from '../../app/app';
import { applySound, soundFor } from '../../app/content';
import { addedId, kindChangeNotes, kindChangeWarning } from './edits';
import { KIND_LABELS, newClipBars, suggestedKind } from './grid';
import { ClipPreview } from './preview';

export interface ClipChooserProps {
  app: App;
  trackId: string;
  sectionId: string;
  onClose: () => void;
  /** Show the chosen clip's notes (the phone switches to the Notes view). */
  onEditNotes: () => void;
}

export function ClipChooser({ app, trackId, sectionId, onClose, onEditNotes }: ClipChooserProps) {
  const { store } = app;
  const song = store.song.value;
  const track = findTrack(song, trackId);
  const section = findSection(song, sectionId);
  if (!track || !section) return null;
  const current = section.clips[track.id];
  const currentClip = track.clips.find((c) => c.id === current);

  const pick = (clipId: string | null) => {
    store.edit(clipId ? 'Choose clip' : 'Silence', (s) => assignClip(s, section.id, track.id, clipId));
    if (clipId) store.select({ trackId: track.id, sectionId: section.id, clipId });
    onClose();
  };

  /** Add a clip with `make`, name it, play it in this section and select it: one undo step. */
  const addAndAssign = (label: string, make: (s: typeof song) => typeof song, name?: string) => {
    let made: string | undefined;
    store.edit(label, (s) => {
      const before = findTrack(s, track.id)?.clips ?? [];
      let next = make(s);
      made = addedId(before, findTrack(next, track.id)?.clips ?? []);
      if (!made) return s;
      if (name) next = renameClip(next, track.id, made, name);
      return assignClip(next, section.id, track.id, made);
    });
    if (made) store.select({ trackId: track.id, sectionId: section.id, clipId: made });
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={`${track.name} in ${section.name}`}
      size="md"
      actions={
        <>
          <Button icon="plus" onClick={() => addAndAssign('New clip', (s) => addClip(s, track.id, newClipBars(section.bars)), `Pattern ${track.clips.length + 1}`)}>
            New empty clip
          </Button>
          <Button icon="copy" disabled={!currentClip} onClick={() => currentClip && addAndAssign('Copy clip', (s) => duplicateClip(s, track.id, currentClip.id))}>
            Copy this clip
          </Button>
          <Button
            variant="lit"
            icon="piano"
            onClick={() => {
              // The cell's own clip; a silent cell falls back to the track's first clip.
              store.select(current === undefined ? { trackId: track.id, sectionId: section.id } : { trackId: track.id, sectionId: section.id, clipId: current });
              onClose();
              onEditNotes();
            }}
          >
            Edit notes
          </Button>
        </>
      }
    >
      <div class="sg-choices" style={roleStyle(track.role)}>
        <p class="sg-choices__hint">What this track plays in this section.</p>
        <ul class="sg-choices__list">
          {track.clips.map((clip) => (
            <li key={clip.id}>
              <button type="button" class="sg-choice" aria-pressed={clip.id === current} onClick={() => pick(clip.id)}>
                <ClipPreview clip={clip} kind={track.kind} bars={section.bars} class="sg-choice__preview" />
                <span class="sg-choice__name">{clip.name}</span>
                <span class="sg-choice__meta ag-num">
                  {clip.bars} {clip.bars === 1 ? 'bar' : 'bars'}, {clip.notes.length} {clip.notes.length === 1 ? 'note' : 'notes'}
                </span>
              </button>
            </li>
          ))}
          <li>
            <button type="button" class="sg-choice sg-choice--silent" aria-pressed={current === undefined} onClick={() => pick(null)}>
              <span class="sg-choice__preview sg-choice__preview--silent" aria-hidden="true" />
              <span class="sg-choice__name">Silence</span>
              <span class="sg-choice__meta">The track rests here</span>
            </button>
          </li>
        </ul>
      </div>
    </Sheet>
  );
}

export interface TrackDialogProps {
  app: App;
  /** The track to change, or null to add a new one. */
  trackId: string | null;
  onClose: () => void;
}

const ROLE_OPTIONS = TRACK_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }));
const KIND_OPTIONS = INSTRUMENT_KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] }));

export function TrackDialog({ app, trackId, onClose }: TrackDialogProps) {
  const { store } = app;
  const track = trackId ? findTrack(store.song.peek(), trackId) : undefined;
  const [role, setRole] = useState<TrackRole>(track?.role ?? 'lead');
  const [kind, setKind] = useState<InstrumentKind>(track?.kind ?? suggestedKind('lead'));
  const [kindChosen, setKindChosen] = useState(track !== undefined);
  const adding = !trackId;
  const noteWarning = track ? kindChangeWarning(kindChangeNotes(store.song.peek(), track.id, kind)) : '';

  const apply = () => {
    if (adding) {
      let made: string | undefined;
      // The track and its default sound in one edit, so adding is one undo step.
      store.edit('Add track', (s) => {
        const next = addTrack(s, role, kind);
        made = addedId(s.tracks, next.tracks);
        const preset = made ? soundFor(role, kind) : null;
        return made && preset ? applySound(next, made, preset) : next;
      });
      if (made) {
        store.select({ trackId: made });
        toast(`Added a ${ROLE_LABELS[role].toLowerCase()} track`);
      }
    } else if (track) {
      store.edit('Track role and instrument', (s) => {
        const next = setTrackKind(setTrackRole(s, track.id, role), track.id, kind);
        // A new instrument starts from no preset; give it the default sound for its role.
        const preset = kind !== track.kind ? soundFor(role, kind) : null;
        return preset ? applySound(next, track.id, preset) : next;
      });
    }
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={adding ? 'Add a track' : `${track?.name ?? 'Track'}: role and instrument`}
      size="sm"
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="lit" tone={noteWarning ? 'warn' : role} icon={adding ? 'plus' : 'check'} onClick={apply}>
            {adding ? 'Add track' : 'Apply'}
          </Button>
        </>
      }
    >
      <div class="sg-trackform" style={roleStyle(role)}>
        <Select
          label="Role"
          options={ROLE_OPTIONS}
          value={role}
          tone={role}
          onChange={(r) => {
            setRole(r);
            if (!kindChosen) setKind(suggestedKind(r));
          }}
        />
        <Segmented
          label="Instrument"
          caption
          block
          options={KIND_OPTIONS}
          value={kind}
          tone={role}
          onChange={(k) => {
            setKind(k);
            setKindChosen(true);
          }}
        />
        <p class="sg-trackform__note">
          {adding
            ? 'The role sets the colour and what the composer writes for it. The new track starts silent: choose a clip for it in each section.'
            : track && kind !== track.kind
              ? 'A new instrument starts from the default sound for the role.'
              : 'The role sets the colour and what the composer writes for it.'}
        </p>
        {noteWarning && (
          <p class="sg-trackform__warn" role="status">
            {noteWarning} Undo brings them back.
          </p>
        )}
      </div>
    </Sheet>
  );
}
