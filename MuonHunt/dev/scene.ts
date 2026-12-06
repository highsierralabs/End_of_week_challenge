// Dev page for the scene (T04) and the sound (T06): a button for every API call.
// URL switches, for screenshots: site, mode, det (pad ids), select, exposing, peaks, recon, slice,
// threshold, claim (void|dense), reveal, insets (l,r,t,b), quality (high|low), adapt (auto|floor: the
// frame-time governor, or the cheapest level; the default is the full picture), ui=0, az/el/dist (camera).
import { createAudio } from '../src/audio/audio';
import type { Body, ClaimMarker, Placement, SiteDef, Sound, Vec3 } from '../src/contracts';
import { shapeCentre } from '../src/geometry';
import { createScene, type DevSceneApi } from '../src/render/scene';
import { LEVELS, SITES } from '../src/sites';
import { fakePeaks, fakeRecon, PIT_SITE, SHAPES_SITE, stockSecret } from './fixtures';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('stage') as HTMLCanvasElement;
const panel = document.getElementById('panel')!;
if (params.get('ui') === '0') panel.style.display = 'none';

const quality = params.get('quality') === 'low' ? 'low' : 'high';
const adapt = params.get('adapt') === 'auto' ? 'auto' : params.get('adapt') === 'floor' ? 'floor' : 'top';
let made: DevSceneApi;
try {
  made = createScene(canvas, { quality, adapt });
} catch (error) {
  // what the app does with a scene that cannot start: say so in plain words
  const e = error as Error & { detail?: string };
  document.body.insertAdjacentHTML('beforeend', `<p style="position:fixed;inset:40% 10% auto;text-align:center;font:16px system-ui">${e.name}: ${e.message}<br><small>${e.detail ?? ''}</small></p>`);
  (window as unknown as { __initError: unknown }).__initError = { name: e.name, message: e.message, detail: e.detail ?? '' };
  throw error;
}
const scene = made;
const audio = createAudio();

const sites: Record<string, SiteDef> = { ...SITES, shapes: SHAPES_SITE, pit: PIT_SITE };
let siteKey = params.get('site') && sites[params.get('site')!] ? params.get('site')! : 'pyramid';
let site = sites[siteKey]!;
let placements: Placement[] = [];
let selected: string | null = null;
let exposing = false;
let showPeaks = false;
let showRecon = false;
let slice: number | null = null;
let threshold = 0.35;
let claim: ClaimMarker | null = null;
let draggable = true;
let revealed = false;

const secretFor = (): Body => LEVELS.find((l) => sites[siteKey]?.id === l.siteId && l.secrets.length)?.secrets[0] ?? stockSecret(site);
const secret = (): Body => (siteKey === 'shapes' || siteKey === 'pit' ? stockSecret(site) : secretFor());

const logBox = document.createElement('div');
logBox.id = 'log';
const events: string[] = [];
const log = (text: string) => {
  events.unshift(text);
  events.length = Math.min(events.length, 8);
};

function place(padId: string): void {
  const pad = site.pads.find((p) => p.id === padId);
  if (!pad || placements.some((p) => p.padId === padId)) return;
  const id = `d${placements.length + 1}`;
  placements = [...placements, { id, padId, position: pad.position, azimuthDeg: pad.azimuthDeg, tiltDeg: pad.tiltDeg, size: 'standard' }];
  selected = id;
}

function sync(): void {
  scene.setDetectors(placements, selected);
  scene.setExposing(exposing);
  scene.setPeaks(fakePeaks(placements, shapeCentre(secret().shape), secret().material === 'air' ? 1 : -1), showPeaks);
  scene.setRecon(showRecon ? fakeRecon(site, secret(), placements) : null, { visible: showRecon, threshold, slice });
  scene.setClaim(claim, draggable);
}

function load(key: string): void {
  siteKey = key;
  site = sites[key]!;
  placements = [];
  selected = null;
  claim = null;
  revealed = false;
  scene.setSite(site, []);
  void scene.reveal(null);
  sync();
}

function toggleClaim(sign: 'void' | 'dense'): void {
  if (claim && claim.sign === sign) claim = null;
  else {
    const { min, max } = site.analysis;
    const centre: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const radius = Math.max(1, (max[0] - min[0]) * 0.09);
    claim = { center: centre, radiusM: radius, sign };
  }
  sync();
}

async function reveal(): Promise<void> {
  revealed = !revealed;
  const start = performance.now();
  await scene.reveal(revealed ? [secret()] : null);
  log(`reveal resolved after ${(performance.now() - start).toFixed(0)} ms`);
}

const allEvents: unknown[] = [];
scene.on((event) => {
  allEvents.push(event);
  if (event.type === 'muon-hit') {
    audio.tick();
    return;
  }
  log(JSON.stringify(event, (_k, v: unknown) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v)));
  if (event.type === 'pad') {
    place(event.padId);
    audio.play('place');
    sync();
  } else if (event.type === 'detector') {
    selected = event.id;
    audio.play('click');
    sync();
  } else if (event.type === 'claim-move' && claim) {
    claim = { ...claim, center: event.center };
    sync();
  }
});

// ---- controls ---------------------------------------------------------------------------------

function section(title: string): HTMLDivElement {
  const h = document.createElement('h2');
  h.textContent = title;
  const div = document.createElement('div');
  panel.append(h, div);
  return div;
}
function button(parent: HTMLElement, label: string, run: () => void): void {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = () => {
    audio.unlock();
    run();
  };
  parent.append(b);
}
function slider(parent: HTMLElement, label: string, value: number, run: (v: number) => void): void {
  const wrap = document.createElement('label');
  wrap.textContent = label;
  const input = document.createElement('input');
  input.type = 'range';
  input.min = '0';
  input.max = '1';
  input.step = '0.01';
  input.value = String(value);
  input.oninput = () => run(Number(input.value));
  wrap.append(input);
  parent.append(wrap);
}

const sitesDiv = section('Site');
for (const key of Object.keys(sites)) button(sitesDiv, key, () => load(key));
const modeDiv = section('Camera');
button(modeDiv, 'title', () => scene.setMode('title'));
button(modeDiv, 'play', () => scene.setMode('play'));
button(modeDiv, 'flyTo top', () => void scene.flyTo({ target: site.view.target, distance: site.view.distance, azimuthDeg: 90, elevationDeg: 80 }, 1500));
button(modeDiv, 'flyTo home', () => void scene.flyTo(site.view, 1500));
button(modeDiv, 'insets on', () => scene.setInsets({ left: 340, right: 360, top: 0, bottom: 90 }));
button(modeDiv, 'insets off', () => scene.setInsets({ left: 0, right: 0, top: 0, bottom: 0 }));
button(modeDiv, 'resize', () => scene.resize());
button(modeDiv, 'reset view', () => void scene.resetView());
let interactive = true;
button(modeDiv, 'focusable on/off', () => {
  interactive = !interactive;
  scene.setInteractive(interactive);
});
const detDiv = section('Detectors');
button(detDiv, 'add next', () => {
  const pad = site.pads.find((p) => !placements.some((q) => q.padId === p.id));
  if (pad) place(pad.id);
  audio.play('place');
  sync();
});
button(detDiv, 'remove', () => {
  placements = placements.filter((p) => p.id !== selected);
  selected = placements[0]?.id ?? null;
  sync();
});
button(detDiv, 'exposing', () => {
  exposing = !exposing;
  sync();
});
const picDiv = section('Picture');
button(picDiv, 'sight lines', () => {
  showPeaks = !showPeaks;
  sync();
});
button(picDiv, '3D picture', () => {
  showRecon = !showRecon;
  sync();
});
button(picDiv, 'slice', () => {
  slice = slice === null ? 0.5 : null;
  sync();
});
slider(picDiv, 'slice height', 0.5, (v) => {
  slice = v;
  sync();
});
slider(picDiv, 'threshold', threshold, (v) => {
  threshold = v;
  sync();
});
const claimDiv = section('Claim and reveal');
button(claimDiv, 'claim void', () => toggleClaim('void'));
button(claimDiv, 'claim dense', () => toggleClaim('dense'));
button(claimDiv, 'drag on/off', () => {
  draggable = !draggable;
  sync();
});
button(claimDiv, 'reveal', () => void reveal());
const soundDiv = section('Sound');
for (const s of ['click', 'place', 'find', 'miss', 'star', 'dig', 'page'] as Sound[]) button(soundDiv, s, () => audio.play(s));
button(soundDiv, 'tick', () => audio.tick());
let wind = false;
button(soundDiv, 'wind', () => {
  wind = !wind;
  audio.ambience(wind);
});
let muted = false;
button(soundDiv, 'mute', () => {
  muted = !muted;
  audio.setMuted(muted);
});
const statDiv = section('Stats');
button(statDiv, 'benchmark', () => log(`benchmark ${JSON.stringify(scene.dev.benchmark(60))}`));
button(statDiv, 'dispose', () => {
  scene.dispose();
  audio.dispose();
});
panel.append(logBox);
setInterval(() => {
  const s = scene.stats();
  logBox.textContent = `${scene.dev.renderer}\nframes ${s.frames}  gap ${s.frameMs.toFixed(1)} ms\n${events.join('\n')}`;
}, 500);

// ---- state from the URL -----------------------------------------------------------------------

const insets = params.get('insets')?.split(',').map(Number);
if (insets) scene.setInsets({ left: insets[0] ?? 0, right: insets[1] ?? 0, top: insets[2] ?? 0, bottom: insets[3] ?? 0 });
if (params.get('mode') === 'title') scene.setMode('title');
load(siteKey);
// what the app does after its first frame: get every site ready in the background
scene.prepare(Object.values(sites));
for (const pad of params.get('det')?.split(',') ?? []) place(pad);
if (params.has('select')) selected = params.get('select') || null;
exposing = params.has('exposing');
showPeaks = params.has('peaks');
showRecon = params.has('recon');
slice = params.has('slice') ? Number(params.get('slice')) : null;
threshold = Number(params.get('threshold') ?? threshold);
sync();
if (params.has('claim')) toggleClaim(params.get('claim') === 'dense' ? 'dense' : 'void');
if (params.has('az') || params.has('el') || params.has('dist') || params.has('ty')) {
  const view = site.view;
  void scene.flyTo(
    {
      target: [view.target[0], Number(params.get('ty') ?? view.target[1]), view.target[2]],
      distance: Number(params.get('dist') ?? view.distance),
      azimuthDeg: Number(params.get('az') ?? view.azimuthDeg),
      elevationDeg: Number(params.get('el') ?? view.elevationDeg),
    },
    0,
  );
}
if (params.has('reveal')) void reveal();

// for scripted checks
Object.assign(window, { __dev: { scene, audio, reveal, load, sync, events: allEvents, sites } });
