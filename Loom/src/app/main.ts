// Boot: the model, the room and the loom, the page around them.

import './style.css';
import { Model } from './model';
import { Stage } from './view/stage';
import { Loom, type LoomPart } from './view/loom3d';
import { App } from './ui/app';
import { Sound } from './sound';
import { Tour, type TourActions } from './ui/tour';
import { renderAbout } from './ui/about';
import { OffLoom } from './view/offloom';

interface LoomGlobal {
  ready: boolean;
  error?: string;
  model: Model;
  stage?: Stage;
  loom?: Loom;
  app?: App;
  sound: Sound;
  tour?: Tour;
  offLoom?: OffLoom;
}

declare global {
  interface Window { loom: LoomGlobal }
}

function quality(): 'high' | 'low' {
  const q = new URLSearchParams(location.search).get('q');
  if (q === 'low' || q === 'high') return q;
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const coarse = matchMedia('(pointer: coarse)').matches;
  return small || coarse ? 'low' : 'high';
}

function webgl2(): boolean {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

async function boot() {
  const root = document.getElementById('app')!;
  const params = new URLSearchParams(location.search);
  const model = new Model(params.get('d') ?? 'twill22');
  const sound = new Sound();
  const g: LoomGlobal = { ready: false, model, sound };
  window.loom = g;
  let stage: Stage | null = null;
  let loom: Loom | null = null;
  let off: OffLoom | null = null;
  const app = new App(root, model, () => stage, () => loom, sound, {
    showOffLoom: (k) => { app?.toggleRun(false); off?.show(k); },
    showMacro: () => { app?.toggleRun(false); off?.macro(); },
    backToLoom: () => off?.hide(),
  });
  g.app = app;
  if (!webgl2()) {
    root.classList.add('nogl');
    app.stageHost.append(Object.assign(document.createElement('p'), { className: 'nogl', textContent: 'This browser has no WebGL2, so the loom cannot be drawn. The draft, the pattern book and WIF files still work.' }));
    g.error = 'no webgl2';
    g.ready = true;
    return;
  }
  const q = quality();
  stage = new Stage(app.stageHost, { quality: q });
  loom = new Loom(model.draft, q);
  stage.scene.add(loom.group);
  stage.adjust = (id, def) => {
    const z = loom!.fellZ;
    if (id === 'fell') return { ...def, pos: [0.06, 0.95, z + 0.2], target: [0, 0.79, z - 0.03] };
    if (id === 'top') return { ...def, pos: [0, 1.1, z * 0.5 + 0.04], target: [0, 0.8, z * 0.5] };
    return def;
  };
  off = new OffLoom(stage, model, loom, q);
  const offLoom = off;
  off.onShow = () => app.toggleRun(false);
  app.offPanel = (host) => offLoom.panel(host);
  g.stage = stage; g.loom = loom; g.offLoom = off;
  // Record each pick exactly as the loom threw it.
  loom.onCommit = (p) => model.weave({ mask: p.mask, yarn: p.yarn, from: p.own ? -1 : p.from });
  loom.onCue = (c, s) => sound.cue(c, s);
  let warp = model.warpVersion;
  model.addEventListener('change', (ev) => {
    const kind = (ev as CustomEvent).detail as string;
    if (kind === 'warp' || model.warpVersion !== warp) {
      warp = model.warpVersion;
      loom!.halt();
      loom!.rebuild(model.draft, model.cloth);
    } else if (kind === 'next') {
      // Choosing where to weave from cancels the picks already on their way.
      loom!.halt();
      loom!.sync(model.cloth);
    } else if (kind === 'cloth') {
      loom!.sync(model.cloth);
    } else if (kind === 'draft') {
      loom!.draft = model.draft;
    }
    // The address names the draft from the pattern book, so a link opens it.
    if (kind === 'warp') {
      const url = new URL(location.href);
      if (model.entryId) url.searchParams.set('d', model.entryId); else url.searchParams.delete('d');
      history.replaceState(null, '', url);
    }
  });
  stage.onFrame = (dt) => { loom!.update(dt); off!.update(dt); app.tick(); };

  // Hover and click on the loom.
  let downAt: { x: number; y: number } | null = null;
  const partAt = (x: number, y: number): LoomPart | null => {
    if (!loom!.group.visible) return null; // off the loom, the loom is put away
    const hit = stage!.pick(x, y, loom!.pickables);
    return (hit?.object.userData.part as LoomPart | undefined) ?? null;
  };
  stage.canvas.addEventListener('pointerdown', (ev) => { downAt = { x: ev.clientX, y: ev.clientY }; });
  stage.canvas.addEventListener('pointerup', (ev) => {
    if (!downAt || Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y) > 5) return;
    const p = partAt(ev.clientX, ev.clientY);
    // On a touch screen there is no hover: a tap names the part, for a moment.
    if (p && ev.pointerType === 'touch') { app.showTip(loom!.describe(p), ev.clientX, ev.clientY); window.setTimeout(() => app.hideTip(), 2600); }
    if (p?.kind === 'treadle') app.pressTreadle(p.index);
    else if (p?.kind === 'beater' || p?.kind === 'shuttle') app.weaveOne();
  });
  stage.canvas.addEventListener('pointermove', (ev) => {
    if (ev.pointerType === 'touch') return;
    if (ev.buttons) { app.hideTip(); return; }
    const p = partAt(ev.clientX, ev.clientY);
    if (p) app.showTip(loom!.describe(p), ev.clientX, ev.clientY); else app.hideTip();
  });
  stage.canvas.addEventListener('pointerleave', () => app.hideTip());

  // The tour and the about page.
  const actions: TourActions = {
    load: (id) => { loom!.halt(); app.toggleRun(false); if (model.entryId !== id || model.cloth.length) model.loadEntry(id); offLoom.hide(); },
    view: (id) => { stage!.setView(id); app.markView(); },
    weave: (n) => { for (let i = 0; i < n; i++) model.weave(); },
    weaveSlowly: () => { app.weaveOne(); app.weaveOne(); },
    tab: (t) => app.setTab(t),
    untie: (s) => { model.edit((d) => { d.tieup = d.tieup.map((sh) => sh.filter((x) => x !== s)); }); loom!.rebuild(model.draft, model.cloth); },
    offLoom: (kind) => { app.toggleRun(false); offLoom.show(kind); app.markView(); },
    macro: () => { app.toggleRun(false); offLoom.macro(); app.markView(); },
    designer: () => { app.setTab('book'); document.querySelector('.blocks')?.scrollIntoView({ block: 'center' }); },
  };
  const tour = new Tour(actions, () => { if (app.tab === 'tour') app.renderTab(true); });
  g.tour = tour;
  app.tourPanel = (host) => tour.render(host);
  app.aboutPanel = (host) => renderAbout(host);

  stage.start();
  g.ready = true;
}

boot().catch((err: unknown) => {
  console.error(err);
  if (window.loom) window.loom.error = String(err);
});
