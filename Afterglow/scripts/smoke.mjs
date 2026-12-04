// PURPOSE: Smoke-test the production build of Afterglow the way a visitor meets it: served from
//          a subfolder (/afterglow/), in GPU Chromium, at a desktop and a phone size. It goes
//          through the real controls where a visitor would (the start button, Play, the step
//          grid by keyboard, a knob, the song menu, the export dialog) and reads state through
//          the small hook the app exposes (window.afterglow). Checks: boot inside the subfolder;
//          audio starts only on the gesture; there are demo songs and the first one opens and
//          plays (position advances, the analyser hears it); a step edit and a knob turn each
//          change the song and undo in one step; the scene draws and moves; every control in the
//          export dialog has an accessible name; a copied link opens the same song in a new page;
//          a downloaded WAV is 48 kHz 16-bit stereo, as long as the song plus its tail, and not
//          silent; a short video and a song file download and are what they claim; the song
//          survives a reload; nothing overflows; no page error anywhere. Then it boots and plays
//          on the software renderer as a stand-in for a device without a usable GPU.
// USAGE:   npm run build && node scripts/smoke.mjs
// OUTPUT:  one ASCII line per check and "smoke: PASS" or "smoke: FAIL"; exit 0 / 1.
// VERSION HISTORY:
//   1.0  2026-12-03  Initial release.
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startServer } from './serve.mjs';

const { base, close } = await startServer(5232);
let failed = false;
const ascii = (s) => String(s).replace(/[^\x20-\x7e]/g, '?');
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${ascii(msg)}`); if (!ok) failed = true; return ok; };
const note = (msg) => console.log(`     ${ascii(msg)}`);

const GPU = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];
const SOUND = ['--autoplay-policy=no-user-gesture-required'];
const S = (page) => page.evaluate(() => window.afterglow.state());
const sleep = (page, ms) => page.waitForTimeout(ms);

async function open(browser, opts, url = base) {
  const ctx = await browser.newContext({ acceptDownloads: true, ...opts });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin });
  const page = await ctx.newPage();
  const errors = [];
  const outside = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.afterglow && (window.afterglow.ready || window.afterglow.error), null, { timeout: 30000 });
  return { ctx, page, errors, outside };
}

async function start(page) {
  await page.getByRole('button', { name: /^start/i }).first().click();
  await page.waitForFunction(() => ['running', 'failed'].includes(window.afterglow.state().audio), null, { timeout: 30000 });
  return (await S(page)).audio;
}

/** Every element of these roles inside `scope` has a name the browser can compute. */
async function unnamed(scope, roles) {
  const missing = [];
  for (const role of roles) {
    const all = await scope.getByRole(role).count();
    const named = await scope.getByRole(role, { name: /\S/ }).count();
    if (named !== all) missing.push(`${all - named} ${role}`);
  }
  return missing;
}

function readWav(buf) {
  if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WAVE') return null;
  let at = 12;
  let fmt = null;
  let data = null;
  while (at + 8 <= buf.length) {
    const id = buf.toString('latin1', at, at + 4);
    const size = buf.readUInt32LE(at + 4);
    if (id === 'fmt ') fmt = { format: buf.readUInt16LE(at + 8), channels: buf.readUInt16LE(at + 10), rate: buf.readUInt32LE(at + 12), bits: buf.readUInt16LE(at + 22) };
    if (id === 'data') { data = { at: at + 8, size: Math.min(size, buf.length - at - 8) }; break; }
    at += 8 + size + (size & 1);
  }
  if (!fmt || !data) return null;
  const frames = data.size / (fmt.channels * (fmt.bits / 8));
  let sum = 0;
  let peak = 0;
  const step = Math.max(1, Math.floor(data.size / 2 / 400000)) * 2;
  let n = 0;
  for (let i = 0; i + 1 < data.size; i += step) {
    const v = buf.readInt16LE(data.at + i) / 32768;
    sum += v * v; n++;
    if (Math.abs(v) > peak) peak = Math.abs(v);
  }
  return { ...fmt, seconds: frames / fmt.rate, rms: Math.sqrt(sum / Math.max(1, n)), peak };
}

async function visitor(browser, label, opts, phone) {
  console.log(`-- ${label}`);
  const { ctx, page, errors, outside } = await open(browser, opts);
  check((await page.evaluate(() => window.afterglow.error)) === null, `${label}: the studio boots`);
  check(outside.length === 0, `${label}: every request stays inside the subfolder${outside.length ? ` (${outside[0]})` : ''}`);
  check((await S(page)).audio !== 'running', `${label}: no sound before the visitor asks for it`);
  check((await start(page)) === 'running', `${label}: the start button starts the audio`);

  // Demo songs: the first is what a first-time visitor hears.
  const demos = await page.evaluate(() => {
    const { app } = window.afterglow;
    const list = app.content.demos();
    if (list.length) app.open(list[0].song);
    return list.map((d) => d.title);
  });
  check(demos.length >= 6, `${label}: there are at least six demo songs (${demos.length})`);
  await sleep(page, 200);
  const song = await S(page);
  if (demos.length) check(song.title === demos[0] && song.tracks >= 5 && song.sections >= 4, `${label}: the first demo opens: "${song.title}", ${song.tracks} tracks, ${song.sections} sections`);

  // Play with the button a visitor presses; stop with the space bar.
  await page.getByRole('button', { name: /^play$/i }).first().click();
  await sleep(page, 2500);
  const a = await S(page);
  const level = await page.evaluate(() => window.afterglow.host.vizFrame().level);
  check(a.playing && a.position.songTick > 20, `${label}: Play plays and the position advances (tick ${a.position.songTick.toFixed(0)}, ${a.position.barBeat})`);
  check(level > 0.02, `${label}: the analyser hears the song (level ${level.toFixed(3)})`);

  // The scene draws and moves while the song plays.
  if (phone) await page.getByRole('tab', { name: /scene/i }).click();
  await sleep(page, 400);
  // Found by its accessible name, as a screen reader finds it: the dock on a wide screen, the
  // scene view on a phone. (An earlier version guessed at class names and missed the phone's.)
  const canvas = page.getByRole('img', { name: /^the scene/i }).first();
  if (check((await canvas.count()) > 0 && (await canvas.isVisible()), `${label}: the scene is on screen`)) {
    const one = await canvas.screenshot();
    await sleep(page, 500);
    const two = await canvas.screenshot();
    check(one.length > 8000, `${label}: the scene is not blank (${one.length} bytes of picture)`);
    check(!one.equals(two), `${label}: the scene moves with the song`);
  }
  await page.keyboard.press('Space');
  await sleep(page, 400);
  check(!(await S(page)).playing, `${label}: the space bar stops it`);

  // Edit a step by keyboard, as the grid's own label describes, and undo it in one step.
  const sel = await page.evaluate(() => {
    const { store } = window.afterglow;
    const s = store.song.value;
    const t = s.tracks.find((x) => x.kind === 'drums');
    const sec = t && s.sections.find((x) => x.clips[t.id]);
    if (!t || !sec) return null;
    store.select({ trackId: t.id, sectionId: sec.id, clipId: sec.clips[t.id] });
    return { trackId: t.id, clipId: sec.clips[t.id] };
  });
  const notes = () => page.evaluate(({ trackId, clipId }) => window.afterglow.store.song.value.tracks.find((t) => t.id === trackId).clips.find((c) => c.id === clipId).notes.length, sel);
  if (check(sel !== null, `${label}: the song has a drum clip to edit`)) {
    if (phone) await page.getByRole('tab', { name: /notes/i }).click();
    const grid = page.getByRole('grid', { name: /^steps of/i });
    await grid.focus();
    const before = await notes();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await sleep(page, 150);
    const after = await notes();
    check(Math.abs(after - before) === 1, `${label}: Enter on the step grid toggles one step (${before} -> ${after} notes)`);
    await page.keyboard.press('Control+z');
    await sleep(page, 150);
    check((await notes()) === before, `${label}: one undo puts it back`);
  }

  // The space bar. The studio's rule: Space plays or stops the song, except in a text field and
  // except on a control that focus reached by keyboard, where it belongs to the control. So after
  // a click or a tap on the step grid Space plays and changes no step; after reaching the grid
  // with Tab it toggles a step and does not play.
  if (sel !== null) {
    const grid = page.getByRole('grid', { name: /^steps of/i });
    const box = await grid.boundingBox();
    const at = { x: Math.round(box.width * 0.6), y: Math.round(box.height * 0.5) };
    const beforePointer = await notes();
    // Come to the grid from another control that has keyboard focus, as a visitor does who has
    // been pressing keys elsewhere. The grid focuses itself on a pointer press, and that focus
    // must count as pointer focus whatever the control before it had (an earlier version of this
    // check clicked a grid that already had focus and missed exactly that case).
    await page.keyboard.press('Tab');
    await sleep(page, 100);
    if (phone) await grid.tap({ position: at }); else await grid.click({ position: at });
    await sleep(page, 200);
    const afterPointer = await notes();
    await page.keyboard.press('Space');
    await sleep(page, 500);
    const heard = await S(page);
    check(heard.playing && (await notes()) === afterPointer, `${label}: after a ${phone ? 'tap' : 'click'} on the step grid, Space plays and changes no step (${afterPointer} notes)`);
    await page.keyboard.press('Space');
    await sleep(page, 300);
    check(!(await S(page)).playing, `${label}: and Space stops it again`);
    // Leave the grid and come back by keyboard.
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('role'));
    await page.keyboard.press('Space');
    await sleep(page, 300);
    const afterKey = await notes();
    check(focused === 'grid' && Math.abs(afterKey - afterPointer) === 1 && !(await S(page)).playing, `${label}: reached by keyboard, Space toggles a step and does not play (${afterPointer} -> ${afterKey} notes, focus on ${focused})`);
    // Put the clip back: undo exactly the edits made here (the pointer press, if it landed on a
    // step, and the keyboard toggle), no more, or the undo would reach back past them.
    const made = (afterPointer !== beforePointer ? 1 : 0) + (afterKey !== afterPointer ? 1 : 0);
    for (let i = 0; i < made; i++) {
      await page.keyboard.press('Control+z');
      await sleep(page, 120);
    }
    check((await notes()) === beforePointer, `${label}: ${made} undo${made === 1 ? '' : 's'} put the clip back (${beforePointer} notes)`);
  }

  // The composer in the editor: "Write this part" writes a new part into the selected clip, and
  // one undo takes all of it back.
  if (sel !== null) {
    const songText = () => page.evaluate(() => JSON.stringify(window.afterglow.store.song.value));
    const before = await songText();
    await page.getByRole('button', { name: /^write this part$/i }).first().click();
    await page.getByRole('button', { name: /^write it$/i }).click({ timeout: 5000 });
    await sleep(page, 400);
    const written = await songText();
    check(written !== before, `${label}: Write this part writes a new part into the selected clip`);
    if (await page.getByRole('button', { name: /^write another$/i }).isVisible()) await page.keyboard.press('Escape');
    await sleep(page, 300);
    await page.keyboard.press('Control+z');
    await sleep(page, 300);
    check((await songText()) === before, `${label}: one undo takes the whole written part back`);
  }

  // Turn a knob by keyboard: the song changes, and one undo restores it.
  if (phone) await page.getByRole('tab', { name: /sound/i }).click();
  const knob = page.getByRole('slider').first();
  if (check((await knob.count()) > 0, `${label}: the sound panel has controls`)) {
    const params = () => page.evaluate(() => JSON.stringify(window.afterglow.store.song.value.tracks.map((t) => t.params)));
    const p0 = await params();
    const v0 = await knob.getAttribute('aria-valuenow');
    await knob.focus();
    // One press is one gesture and so one undo step. (Several presses are several steps: the
    // first version of this check pressed three times and passed only while separate gestures
    // were being merged, which a review found to be a defect.)
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Tab');
    await sleep(page, 500);
    const v1 = await knob.getAttribute('aria-valuenow');
    check(v1 !== v0 && (await params()) !== p0, `${label}: a knob turned by keyboard changes the song (${await knob.getAttribute('aria-label')}: ${v0} -> ${v1})`);
    await page.keyboard.press('Control+z');
    await sleep(page, 200);
    check((await params()) === p0, `${label}: one undo puts the knob back`);
  }

  // Nothing overflows.
  const box = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, iw: window.innerWidth, h: document.documentElement.scrollHeight, ih: window.innerHeight }));
  check(box.w <= box.iw + 1, `${label}: nothing overflows sideways (${box.w} of ${box.iw} px)`);
  if (!phone) check(box.h <= box.ih + 1, `${label}: the page itself does not scroll (${box.h} of ${box.ih} px)`);

  // The tour: the song menu starts it, it points at a control on screen, and Escape ends it.
  await page.getByRole('button', { name: /song menu/i }).click();
  await page.getByRole('menuitem', { name: /take the tour/i }).click();
  const tour = page.getByRole('region', { name: /^tour$/i });
  const tourShown = await tour.waitFor({ timeout: 5000 }).then(() => true, () => false);
  const tourBox = tourShown ? await tour.boundingBox() : null;
  check(tourShown && tourBox !== null && tourBox.x >= 0 && tourBox.x + tourBox.width <= (phone ? 390 : 1440) + 1, `${label}: the song menu starts the tour, and its card is inside the window`);
  await page.keyboard.press('Escape');
  const tourGone = await tour.waitFor({ state: 'hidden', timeout: 3000 }).then(() => true, () => false);
  check(tourGone, `${label}: Escape ends the tour`);

  // The export dialog.
  await page.getByRole('button', { name: /song menu/i }).click();
  await page.getByRole('menuitem', { name: /export and share/i }).click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor({ timeout: 5000 });
  const missing = await unnamed(dialog, ['button', 'radio', 'textbox', 'combobox', 'slider']);
  check(missing.length === 0, `${label}: every control in the export dialog has a name${missing.length ? ` (unnamed: ${missing.join(', ')})` : ''}`);

  if (!phone) {
    const now = await S(page);
    const songSeconds = (now.songTicks / 24 / now.bpm) * 60;

    // Link: copy it, open it in a new page, find the same song.
    await dialog.getByRole('button', { name: /copy link/i }).click();
    await sleep(page, 600);
    const link = await page.evaluate(() => navigator.clipboard.readText());
    if (check(link.startsWith(base) && link.includes('#s='), `${label}: Copy link puts a link to this site on the clipboard (${link.length} characters)`)) {
      const other = await ctx.newPage();
      const otherErrors = [];
      other.on('pageerror', (e) => otherErrors.push(e.message));
      await other.goto(link, { waitUntil: 'load' });
      await other.waitForFunction(() => window.afterglow && (window.afterglow.ready || window.afterglow.error), null, { timeout: 30000 });
      const got = await S(other);
      check(got.title === now.title && got.tracks === now.tracks && got.sections === now.sections && got.songTicks === now.songTicks, `${label}: the link opens the same song in a new page ("${got.title}", ${got.tracks} tracks, ${got.sections} sections)`);
      check(otherErrors.length === 0, `${label}: the linked page raises no error`);
      await other.close();
    }

    // WAV: the whole song, read back.
    const wavStarted = Date.now();
    const [wavDownload] = await Promise.all([page.waitForEvent('download', { timeout: 300000 }), dialog.getByRole('button', { name: /download wav/i }).click()]);
    const wav = readWav(await readFile(await wavDownload.path()));
    if (check(wav !== null, `${label}: Download WAV saves a WAV file (${wavDownload.suggestedFilename()}, ${((Date.now() - wavStarted) / 1000).toFixed(1)} s to make)`)) {
      check(wav.format === 1 && wav.channels === 2 && wav.rate === 48000 && wav.bits === 16, `${label}: it is 16-bit stereo at 48 kHz (${wav.bits}-bit, ${wav.channels} channels, ${wav.rate} Hz)`);
      check(Math.abs(wav.seconds - (songSeconds + 4)) < 0.1, `${label}: it lasts the song plus a 4 s tail (${wav.seconds.toFixed(2)} s for a ${songSeconds.toFixed(2)} s song)`);
      check(wav.rms > 0.005 && wav.peak <= 1, `${label}: it is not silent and does not clip (rms ${wav.rms.toFixed(3)}, peak ${wav.peak.toFixed(3)})`);
    }

    // Video: record a few seconds, stop and save, read the container's first bytes.
    const [videoDownload] = await Promise.all([
      page.waitForEvent('download', { timeout: 120000 }),
      (async () => {
        await dialog.getByRole('button', { name: /record video/i }).click();
        await sleep(page, 3500);
        await dialog.getByRole('button', { name: /stop and save/i }).click();
      })(),
    ]);
    const video = await readFile(await videoDownload.path());
    const webm = video.readUInt32BE(0) === 0x1a45dfa3;
    const mp4 = video.toString('latin1', 4, 8) === 'ftyp';
    check((webm || mp4) && video.length > 30000, `${label}: Record video saves a ${webm ? 'WebM' : mp4 ? 'MP4' : 'file of unknown kind'} (${videoDownload.suggestedFilename()}, ${(video.length / 1024).toFixed(0)} kB)`);
    await sleep(page, 1500);
    check(!(await S(page)).playing, `${label}: the song is stopped after the recording`);

    // Song file.
    const [fileDownload] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), dialog.getByRole('button', { name: /save song file/i }).click()]);
    let file = null;
    try { file = JSON.parse(await readFile(await fileDownload.path(), 'utf8')); } catch { /* reported below */ }
    check(file !== null && file.format === 'afterglow-song', `${label}: Save song file saves an Afterglow song file (${fileDownload.suggestedFilename()})`);
  }
  await page.keyboard.press('Escape');
  await sleep(page, 300);
  check((await dialog.count()) === 0, `${label}: Escape closes the dialog`);

  // The song survives a reload, and sound waits for the gesture again.
  const title = (await S(page)).title;
  await sleep(page, 800);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.afterglow && (window.afterglow.ready || window.afterglow.error), null, { timeout: 30000 });
  const back = await S(page);
  check(back.title === title && back.audio !== 'running', `${label}: a reload keeps the song ("${back.title}") and waits for the start button`);

  check(errors.length === 0, `${label}: no page error (${errors.length})`);
  for (const e of errors.slice(0, 6)) note(e.slice(0, 220));
  await ctx.close();
}

const gpu = await chromium.launch({ headless: true, args: [...GPU, ...SOUND] });
const renderer = await (async () => {
  const p = await gpu.newPage();
  const r = await p.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); const e = gl && gl.getExtension('WEBGL_debug_renderer_info'); return gl ? String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'no WebGL2'; });
  await p.close();
  return r;
})();
note(`renderer: ${renderer}`);
await visitor(gpu, 'desktop', { viewport: { width: 1440, height: 900 } }, false);
await visitor(gpu, 'phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, true);
await gpu.close();

// A device without a usable GPU: the studio must still boot, play and make sound.
console.log('-- software renderer');
const soft = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...SOUND] });
{
  const { ctx, page, errors } = await open(soft, { viewport: { width: 1280, height: 800 } });
  check((await start(page)) === 'running', 'software renderer: the studio starts');
  await page.evaluate(() => { const { app } = window.afterglow; const d = app.content.demos(); if (d.length) app.open(d[0].song); });
  await page.getByRole('button', { name: /^play$/i }).first().click();
  await sleep(page, 3000);
  const s = await S(page);
  const level = await page.evaluate(() => window.afterglow.host.vizFrame().level);
  check(s.playing && s.position.songTick > 20 && level > 0.02, `software renderer: it plays and is heard (tick ${s.position.songTick.toFixed(0)}, level ${level.toFixed(3)})`);
  check(errors.length === 0, `software renderer: no page error (${errors.length})`);
  for (const e of errors.slice(0, 4)) note(e.slice(0, 220));
  await ctx.close();
}
await soft.close();
await close();

console.log(failed ? 'smoke: FAIL' : 'smoke: PASS');
process.exit(failed ? 1 : 0);
