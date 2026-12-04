// Dev page for the visualizer: the stage full-window on synthetic frames, with buttons and keys
// for scene (S), palette (P), play/stop (space), reduced motion (M) and hiding the bar (H).
// URL parameters set the start: scene, palette, playing=0, still=1, start=<song seconds>,
// post=<0..1>, clean=1 (no bar). The browser checks in shots/ drive it through window.__viz.
//
// Before changing: this page is served by the dev server only and never built for release.

import { PALETTES, SCENES, createFakeFrames, createStage } from '../src/viz';

const q = new URLSearchParams(location.search);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const $ = (id: string): HTMLElement => document.getElementById(id)!;

const clock = (): number => performance.now() / 1000;
const fake = createFakeFrames({ bpm: Number(q.get('bpm') ?? 112), seed: Number(q.get('seed') ?? 1), playing: true });
fake.seek(clock(), Number(q.get('start') ?? 0));
if (q.get('playing') === '0') fake.stop(clock());

const errors: string[] = [];
let paletteIndex = Number(q.get('palette') ?? 0);
const stage = createStage(canvas, () => fake(clock()), {
  scene: q.get('scene') ?? undefined,
  palette: paletteIndex,
  still: q.get('still') === '1' ? true : null,
  post: q.has('post') ? Number(q.get('post')) : 1,
  onError: (e) => {
    errors.push(e.message);
    console.error(e);
  },
});
if (q.get('clean') === '1') document.body.classList.add('clean');

function label(): void {
  $('scene').textContent = SCENES.find((s) => s.id === stage.sceneId)?.label ?? stage.sceneId;
  $('palette').textContent = stage.palette.label;
  $('play').textContent = fake.playing ? 'Stop' : 'Play';
  $('still').textContent = stage.still ? 'Motion off' : 'Motion on';
}

function nextScene(): void {
  const i = SCENES.findIndex((s) => s.id === stage.sceneId);
  stage.setScene(SCENES[(i + 1) % SCENES.length]!.id);
  label();
}
function nextPalette(): void {
  paletteIndex = (paletteIndex + 1) % PALETTES.length;
  stage.setPalette(paletteIndex);
  label();
}
function togglePlay(): void {
  if (fake.playing) fake.stop(clock());
  else fake.play(clock());
  label();
}
function toggleStill(): void {
  stage.setStill(!stage.still);
  label();
}

$('scene').addEventListener('click', nextScene);
$('palette').addEventListener('click', nextPalette);
$('play').addEventListener('click', togglePlay);
$('still').addEventListener('click', toggleStill);
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return;
  const k = e.key.toLowerCase();
  if (k === 's') nextScene();
  else if (k === 'p') nextPalette();
  else if (k === ' ') { e.preventDefault(); togglePlay(); }
  else if (k === 'm') toggleStill();
  else if (k === 'h') document.body.classList.toggle('clean');
});
setInterval(() => { $('fps').textContent = `${stage.fps.toFixed(0)} fps`; }, 500);

label();
stage.start();

declare global {
  interface Window {
    __viz: {
      stage: typeof stage;
      fake: typeof fake;
      clock: typeof clock;
      errors: string[];
      label: typeof label;
    };
  }
}
window.__viz = { stage, fake, clock, errors, label };
