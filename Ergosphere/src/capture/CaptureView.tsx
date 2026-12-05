// The photo and clip panel (plan T32): photo size and taking a photo, photo mode (the interface
// hidden, a small bar of its own), clip size, length and sound, and the embed code.
//
// The one thing to know before changing anything: photo mode and a recording outlive nothing but
// this panel's mount, and the panel stays mounted while the shell is hidden (hidden, not removed).
// The bar is rendered into document.body, outside the shell, so hiding the shell leaves it. Every
// change made to the app for a shot (paused time, a locked exposure, the hidden interface) is
// undone in a `finally` or an effect's cleanup, whatever happens to the shot.
import { createPortal } from 'preact/compat';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { type Scene } from '../contracts/scene';
import { type AppServices, type Readable } from '../contracts/ui';
import { SIM_TIME_S } from '../contracts/units';
import { Button, IconButton, Toggle } from '../ui/kit/Button';
import { Select } from '../ui/kit/Choice';
import { PanelSection } from '../ui/kit/Panel';
import { Progress } from '../ui/kit/Readouts';
import { toast } from '../ui/kit/Toast';
import { useReadable } from '../ui/kit/util';
import { recordClip, saveBlob } from './clip';
import { embedCode } from './embed';
import { captureHost, pictureCanvas } from './link';
import { clipFileName, photoFileName } from './names';
import { takePhoto } from './photo';
import { clipSizes, photoSizes, type PhotoSize } from './sizes';
import './capture.css';

type Busy = 'photo' | 'clip' | null;

/** Shared by the panel and the bar, for the life of the page. */
const photoMode = signal(false);
const busy = signal<Busy>(null);
const progress = signal(0);
const status = signal('');
let stopCurrent: AbortController | null = null;

const CLIP_SECONDS = ['3', '5', '10', '20', '30'] as const;
const CLIP_FPS = 30;

interface Extras {
  readonly loaded?: Readable<Scene | null>;
  shareLink?(): Promise<{ readonly url: string }>;
}

const sceneName = (app: AppServices): string => (app as AppServices & Extras).loaded?.peek()?.name ?? 'Scene';

/** Simulation seconds since the scene was opened, as the time bar counts them. */
function elapsedSeconds(app: AppServices): number {
  const t = app.snapshot.peek()?.t ?? 0;
  const t0 = (app as AppServices & Extras).loaded?.peek()?.t ?? 0;
  return Math.max(0, (t - t0) * SIM_TIME_S);
}

const coarsePointer = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const deviceMemory = (): number | null => {
  const m = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return typeof m === 'number' && Number.isFinite(m) ? m : null;
};

const describe = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const isAbort = (e: unknown): boolean => e instanceof DOMException && e.name === 'AbortError';
const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));

/** The view's pixel size: the picture canvas's drawing buffer. */
function viewSize(): { width: number; height: number } {
  const c = pictureCanvas();
  return { width: c?.width || 1280, height: c?.height || 720 };
}

function usePhotoSizes(): PhotoSize[] {
  const host = useReadable(captureHost);
  const [view, setView] = useState(viewSize);
  useEffect(() => {
    const c = pictureCanvas();
    if (!c || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setView(viewSize()));
    ro.observe(c);
    return () => ro.disconnect();
  }, [host]);
  return useMemo(
    () => photoSizes(view.width, view.height, {
      maxTextureSize: host?.gfx.caps.maxTextureSize ?? 4096,
      memoryGb: deviceMemory(),
      coarse: coarsePointer(),
      tiled: host?.pipeline.canCaptureWindows === true,
    }),
    [host, view.width, view.height],
  );
}

async function shoot(app: AppServices, size: PhotoSize, pause: boolean): Promise<void> {
  const host = captureHost.peek();
  if (!host || busy.peek() !== null) return;
  const wasPaused = app.time.peek().paused;
  const abort = new AbortController();
  stopCurrent = abort;
  busy.value = 'photo';
  progress.value = 0;
  status.value = 'Drawing the photo';
  try {
    if (pause && !wasPaused) {
      app.setPaused(true);
      // Two frames, so the frame the pipeline holds is one drawn after the pause took hold.
      await nextFrame();
      await nextFrame();
    }
    const name = sceneName(app);
    const seconds = elapsedSeconds(app);
    const result = await takePhoto({
      host,
      width: size.width,
      height: size.height,
      coarse: coarsePointer(),
      text: {
        Title: name,
        Software: 'Ergosphere',
        Comment: `Simulation time since the scene was opened: ${seconds.toPrecision(4)} s. Exposure ${host.post.exposureStops.toFixed(2)} stops.`,
      },
      onProgress: (done, total) => {
        progress.value = total > 0 ? done / total : 0;
        status.value = total > 1 ? `Drawing tile ${Math.min(done + 1, total)} of ${total}` : 'Drawing the photo';
      },
      signal: abort.signal,
    });
    const file = photoFileName(name, seconds, new Date(), result.width, result.height);
    saveBlob(result.blob, file);
    const mb = (result.blob.size / 1e6).toFixed(1);
    const how = result.tiled ? `${result.tiles} tiles` : 'one piece';
    toast(`Photo saved: ${file} (${mb} MB, ${how}, ${(result.milliseconds / 1000).toFixed(1)} s).`, { tone: 'ok' });
    if (result.badTexels > 0) console.warn(`Ergosphere photo: ${result.badTexels} bad HDR texels`);
  } catch (e) {
    toast(isAbort(e) ? 'The photo was cancelled.' : `The photo could not be taken: ${describe(e)}`, { tone: isAbort(e) ? 'info' : 'danger' });
  } finally {
    if (pause && !wasPaused) app.setPaused(false);
    busy.value = null;
    status.value = '';
    stopCurrent = null;
  }
}

async function record(app: AppServices, width: number, height: number, seconds: number, sound: boolean, holdExposure: boolean): Promise<void> {
  const canvas = pictureCanvas();
  if (!canvas || busy.peek() !== null) return;
  const abort = new AbortController();
  stopCurrent = abort;
  busy.value = 'clip';
  progress.value = 0;
  status.value = 'Recording';
  const host = captureHost.peek();
  const lock = holdExposure && host !== null && !host.post.locked;
  try {
    let audio: MediaStream | null = null;
    if (sound) {
      // The sound graph (plan T28) gives a stream to record when it offers one (requested of T28).
      const m = await import('../audio/controller');
      const controller = m.soundFor(app) as ReturnType<typeof m.soundFor> & { recordStream?(): MediaStream | null };
      audio = controller.recordStream?.() ?? null;
      if (!audio) toast('The sound cannot be recorded in this build, so the clip is silent.', { timeout: 6000 });
    }
    if (lock) host.post.lockExposure();
    const name = sceneName(app);
    const t = elapsedSeconds(app);
    const result = await recordClip({
      source: canvas,
      width,
      height,
      seconds,
      fps: CLIP_FPS,
      audio,
      signal: abort.signal,
      onProgress: (share) => {
        progress.value = share;
        status.value = `Recording, ${Math.min(seconds, Math.floor(share * seconds))} of ${seconds} s`;
      },
    });
    const file = clipFileName(name, t, new Date());
    saveBlob(result.blob, file);
    toast(`Clip saved: ${file} (${(result.blob.size / 1e6).toFixed(1)} MB, ${result.seconds.toFixed(1)} s${result.upscaled ? ', enlarged from the screen, so a little soft' : ''}).`, { tone: 'ok' });
  } catch (e) {
    toast(isAbort(e) ? 'The recording was stopped and not saved.' : `The clip could not be recorded: ${describe(e)}`, { tone: isAbort(e) ? 'info' : 'danger' });
  } finally {
    if (lock && host) host.post.unlockExposure();
    busy.value = null;
    status.value = '';
    stopCurrent = null;
  }
}

/** The bar shown over the picture in photo mode and while a clip records with the interface hidden. */
function CaptureBar({ app, sizes, sizeId, setSizeId, onLeave }: {
  readonly app: AppServices;
  readonly sizes: readonly PhotoSize[];
  readonly sizeId: string;
  readonly setSizeId: (id: string) => void;
  readonly onLeave: () => void;
}) {
  const now = busy.value;
  const time = useReadable(app.time);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Into the bar on the way in, so a keyboard user is where the controls are.
    root.current?.querySelector<HTMLElement>('button.ek-btn--primary, button')?.focus();
  }, []);
  const size = sizes.find((s) => s.id === sizeId && s.available) ?? sizes[0]!;
  return createPortal(
    <div ref={root} class="eg-capture__bar" role="toolbar" aria-label={now === 'clip' ? 'Recording' : 'Photo mode'}>
      {now === null && (
        <>
          <Select label="Photo size" hideLabel value={size.id} onChange={setSizeId} options={sizes.map((s) => ({ value: s.id, label: s.label, disabled: !s.available }))} />
          <IconButton icon={time.paused ? 'play' : 'pause'} label={time.paused ? 'Let time run' : 'Pause time'} onClick={() => app.setPaused(!time.paused)} />
          <Button variant="primary" onClick={() => void shoot(app, size, false)}>Take photo</Button>
          <IconButton icon="close" label="Leave photo mode" onClick={onLeave} />
        </>
      )}
      {now !== null && (
        <>
          <span class="eg-capture__status" role="status" aria-live="polite">{status.value}</span>
          <Progress label={now === 'clip' ? 'Recording' : 'Drawing the photo'} value={progress} />
          <Button onClick={() => stopCurrent?.abort()}>{now === 'clip' ? 'Stop' : 'Cancel'}</Button>
        </>
      )}
    </div>,
    document.body,
  );
}

function EmbedSection({ app }: { readonly app: AppServices }) {
  const [code, setCode] = useState('');
  const make = async (): Promise<void> => {
    let href = location.href;
    const share = (app as AppServices & Extras).shareLink;
    if (share) {
      try {
        href = (await share()).url;
      } catch {
        // The page's own address still opens the sandbox, at its first scene.
      }
    }
    setCode(embedCode(href, `${sceneName(app)} in Ergosphere`));
  };
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(code);
      toast('Embed code copied.', { tone: 'ok' });
    } catch {
      toast('The clipboard refused: select the code and copy it by hand.', { tone: 'danger' });
    }
  };
  return (
    <PanelSection title="Embed">
      <p class="eg-capture__note">Show this scene on another web page, with only its name and a link back here.</p>
      <div class="eg-capture__row">
        <Button onClick={() => void make()}>Make embed code</Button>
        {code && <Button icon="copy" onClick={() => void copy()}>Copy</Button>}
      </div>
      {code && <textarea class="eg-capture__code" readOnly aria-label="Embed code" value={code} onFocus={(e) => (e.currentTarget as HTMLTextAreaElement).select()} />}
    </PanelSection>
  );
}

export function CaptureView({ app }: { readonly app: AppServices }) {
  const host = useReadable(captureHost);
  const sizes = usePhotoSizes();
  const [sizeId, setSizeId] = useState('4k');
  const [pause, setPause] = useState(true);
  const [clipId, setClipId] = useState('screen');
  const [clipSeconds, setClipSeconds] = useState<(typeof CLIP_SECONDS)[number]>('5');
  const [sound, setSound] = useState(false);
  const [hideForClip, setHideForClip] = useState(true);
  const [holdExposure, setHoldExposure] = useState(true);
  const on = photoMode.value;
  const now = busy.value;
  const modeButton = useRef<HTMLDivElement>(null);
  const clipButton = useRef<HTMLDivElement>(null);
  const view = viewSize();
  const clips = useMemo(() => clipSizes(view.width, view.height), [view.width, view.height]);
  const size = sizes.find((s) => s.id === sizeId && s.available) ?? sizes.find((s) => s.available) ?? sizes[0]!;
  const chosen = sizes.find((s) => s.id === sizeId);
  const hidden = on || (now === 'clip' && hideForClip);

  // The interface is hidden while photo mode is on or a clip records with it hidden, and the
  // exposure is held at the screen's for as long as photo mode lasts.
  // Rev 2: a layout effect, so the mark is gone before the focus is put back below (a control
  // under the hidden interface cannot take the focus).
  useLayoutEffect(() => {
    if (!hidden) return undefined;
    document.documentElement.dataset.egPhoto = '';
    return () => { delete document.documentElement.dataset.egPhoto; };
  }, [hidden]);
  // Rev 2 (accessibility audit): when the interface comes back, the focus goes back to the button
  // that hid it, Photo mode or Record clip. Before, Escape out of photo mode left it on the page's
  // body, and a keyboard user had to start again from the top.
  const hiddenBy = useRef<'photo' | 'clip'>('photo');
  if (hidden) hiddenBy.current = on ? 'photo' : 'clip';
  const returnFocus = useRef(false);
  useLayoutEffect(() => {
    if (hidden) return;
    const a = document.activeElement;
    const lost = !a || a === document.body || !a.isConnected;
    if (!returnFocus.current && !lost) return;
    returnFocus.current = false;
    const row = hiddenBy.current === 'photo' ? modeButton.current : clipButton.current;
    row?.querySelector<HTMLElement>('button')?.focus();
  }, [hidden]);
  useEffect(() => {
    const h = captureHost.peek();
    if (!on || !h || h.post.locked) return undefined;
    h.post.lockExposure();
    return () => h.post.unlockExposure();
  }, [on]);
  useEffect(() => {
    if (!hidden) return undefined;
    const onKey = (ev: KeyboardEvent): void => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault();
      if (busy.peek() !== null) stopCurrent?.abort();
      else leave();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [hidden]);
  // Leaving photo mode puts the keyboard back on the button that entered it (the layout effect above).
  function leave(): void {
    returnFocus.current = true;
    photoMode.value = false;
  }
  // The panel going away ends photo mode.
  useEffect(() => () => { photoMode.value = false; }, []);

  const clip = clips.find((c) => c.id === clipId) ?? clips[0]!;
  const recordable = typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;
  return (
    <div class="eg-capture">
      <PanelSection title="Photo">
        {!host && <p class="eg-capture__note eg-capture__note--warn">Photos are not connected in this build: the app does not hand the picture to this panel yet.</p>}
        {/* Rev 2: "Photo size" and "Clip size", not two menus named "Size" (accessibility audit). */}
        <Select label="Photo size" value={size.id} onChange={setSizeId} options={sizes.map((s) => ({ value: s.id, label: s.label, disabled: !s.available }))} />
        {chosen && !chosen.available && <p class="eg-capture__note">{chosen.reason}</p>}
        {sizes.filter((s) => !s.available).length > 0 && (chosen?.available ?? true) && (
          <p class="eg-capture__note">Not offered here: {sizes.filter((s) => !s.available).map((s) => s.label.split(' (')[0]).join(', ')}. {sizes.find((s) => !s.available)?.reason}</p>
        )}
        <Toggle checked={pause} onChange={setPause} label="Pause time for the photo" hint="Time runs on afterwards." />
        <div class="eg-capture__row" ref={modeButton}>
          <Button icon="target" pressed={on} disabled={!host || now !== null} onClick={() => { photoMode.value = !on; }}>Photo mode</Button>
          <Button variant="primary" disabled={!host || now !== null} onClick={() => void shoot(app, size, pause)}>Take photo</Button>
        </div>
        <p class="eg-capture__note">Photo mode hides the interface and holds the exposure; press Escape to leave it. Large photos are drawn in tiles with the finest ray steps and can take a while.</p>
        {now === 'photo' && !on && <Progress label={status.value || 'Drawing the photo'} value={progress} showLabel />}
      </PanelSection>

      <PanelSection title="Clip">
        {!recordable && <p class="eg-capture__note eg-capture__note--warn">This browser cannot record video to a file.</p>}
        <Select label="Clip size" value={clip.id} onChange={setClipId} options={clips.map((c) => ({ value: c.id, label: c.label }))} />
        <Select label="Length" value={clipSeconds} onChange={setClipSeconds} options={CLIP_SECONDS.map((s) => ({ value: s, label: `${s} seconds` }))} />
        <Toggle checked={sound} onChange={setSound} label="Record the sound" hint="Only when sound is on." />
        <Toggle checked={hideForClip} onChange={setHideForClip} label="Hide the interface while recording" />
        <Toggle checked={holdExposure} onChange={setHoldExposure} label="Hold the exposure" hint="No brightening or dimming during the clip." />
        <div class="eg-capture__row" ref={clipButton}>
          {now === 'clip'
            ? <Button onClick={() => stopCurrent?.abort()}>Stop recording</Button>
            : <Button variant="primary" disabled={!recordable || now !== null} onClick={() => void record(app, clip.width, clip.height, Number(clipSeconds), sound, holdExposure)}>Record clip</Button>}
        </div>
        {now === 'clip' && !hideForClip && <Progress label={status.value || 'Recording'} value={progress} showLabel />}
        <p class="eg-capture__note">Clips are WebM video at {CLIP_FPS} frames a second. A size larger than the screen is enlarged from it.</p>
      </PanelSection>

      <EmbedSection app={app} />

      {hidden && <CaptureBar app={app} sizes={sizes} sizeId={size.id} setSizeId={setSizeId} onLeave={leave} />}
    </div>
  );
}
