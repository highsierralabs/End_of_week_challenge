// The export and share dialog (architecture section 8): four cards, each with one clear action.
// Sound (a WAV), video (the scene with the music), link (the song inside a URL) and song file.
//
// Mount it once, anywhere: `<ExportDialog app={app} open={open} onClose={() => setOpen(false)} />`.
// `focus` puts the keyboard on one card's main button when the dialog opens (the scene view opens
// it on "video").
//
// Before changing: the WAV and video jobs belong to this component, not to the dialog box, so a
// render goes on when the dialog is closed (the file is saved and a toast says so). A recording is
// different: it plays the song aloud and holds the transport, so closing the dialog cancels it.

import { useEffect, useMemo } from 'preact/hooks';
import { Sheet, toast } from '../kit';
import { type AppLike } from '../scene/app';
import { FileCard } from './FileCard';
import { createVideoJob, createWavJob } from './jobs';
import { LinkCard } from './LinkCard';
import { SoundCard } from './SoundCard';
import { VideoCard } from './VideoCard';
import './export.css';

export type ExportFocus = 'sound' | 'video' | 'link' | 'file';

export interface ExportDialogProps {
  app: AppLike;
  open: boolean;
  onClose: () => void;
  /** Which card's main button takes the keyboard on open; the sound card's by default. */
  focus?: ExportFocus;
}

export function ExportDialog({ app, open, onClose, focus = 'sound' }: ExportDialogProps) {
  const jobs = useMemo(() => ({ wav: createWavJob(app), video: createVideoJob(app) }), [app]);
  useEffect(() => () => {
    jobs.wav.cancel();
    jobs.video.cancel();
  }, [jobs]);

  // Scroll the focused card into view on a phone, where the cards stack.
  useEffect(() => {
    if (!open || focus === 'sound') return;
    const el = document.getElementById(`ag-export-${focus}`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [open, focus]);

  const close = (): void => {
    const phase = jobs.video.state.peek().phase;
    if (phase === 'preparing' || phase === 'recording' || phase === 'tail') {
      jobs.video.cancel();
      toast('Recording cancelled. Nothing was saved.', { tone: 'warn' });
    }
    onClose();
  };

  return (
    <Sheet open={open} onClose={close} title="Export and share" size="lg" closeLabel="Close export and share">
      <div class="ag-export">
        <SoundCard app={app} job={jobs.wav} autofocus={focus === 'sound'} />
        <LinkCard app={app} autofocus={focus === 'link'} />
        <VideoCard app={app} job={jobs.video} autofocus={focus === 'video'} />
        <FileCard app={app} video={jobs.video} autofocus={focus === 'file'} />
      </div>
    </Sheet>
  );
}
