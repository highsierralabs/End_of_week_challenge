// One production-page lifetime, with no navigation, artificial clock or application-state injection.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { withPlate, ready } from './browser.mjs';

const output = new URL('../.cache/endurance/', import.meta.url);
const pictures = process.argv.includes('--pictures');
const warmups = 2,
  measurements = Number(process.argv.find((arg) => arg.startsWith('--cycles='))?.slice(9) ?? 5),
  anchor = '2022-12-08';
assert.ok(
  Number.isInteger(measurements) && measurements >= 1 && measurements <= 30,
  '--cycles must be an integer from 1 through 30',
);
const toDays = (iso) => Date.parse(iso) / 86_400_000;
const rounded = (x) => Math.round(x * 100) / 100;
const quantile = (a, q) =>
  a.length ? [...a].sort((x, y) => x - y)[Math.ceil(q * a.length) - 1] : null;
await mkdir(output, { recursive: true });

function instrumentPage() {
  const counts = { raf: 0, timers: 0, glCreated: 0, glLost: 0, glDraw: 0, globePaint: 0, dom: 0 };
  const contexts = new WeakSet(),
    links = [];
  const nativeContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
    const gl = nativeContext.call(this, kind, ...args);
    if (gl && ['webgl', 'webgl2', 'experimental-webgl'].includes(kind) && !contexts.has(gl)) {
      contexts.add(gl);
      links.push(new WeakRef(gl));
      counts.glCreated++;
      this.addEventListener(
        'webglcontextlost',
        () => {
          counts.glLost++;
        },
        { once: true },
      );
    }
    return gl;
  };
  for (const proto of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
    for (const name of [
      'drawArrays',
      'drawElements',
      'drawArraysInstanced',
      'drawElementsInstanced',
    ]) {
      const draw = proto[name];
      if (!draw) continue;
      proto[name] = function (...args) {
        counts.glDraw++;
        return draw.apply(this, args);
      };
    }
  }
  const clear = CanvasRenderingContext2D.prototype.clearRect;
  CanvasRenderingContext2D.prototype.clearRect = function (...args) {
    if (this.canvas.classList.contains('cg-canvas')) counts.globePaint++;
    return clear.apply(this, args);
  };
  const frame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) =>
    frame((t) => {
      counts.raf++;
      cb(t);
    });
  for (const key of ['setTimeout', 'setInterval']) {
    const native = window[key].bind(window);
    window[key] = (fn, delay, ...args) =>
      typeof fn === 'function'
        ? native(
            (...a) => {
              counts.timers++;
              return fn.apply(window, a);
            },
            delay,
            ...args,
          )
        : native(fn, delay, ...args);
  }
  const snapshot = () => ({
    ...counts,
    glLive: links.reduce((n, ref) => {
      const gl = ref.deref();
      return n + (gl && !gl.isContextLost() ? 1 : 0);
    }, 0),
  });
  let active = false,
    probeId = 0,
    frames = [],
    inputTimes = [],
    longTasks = [],
    previous = null;
  if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
    new PerformanceObserver((list) => {
      if (active) for (const e of list.getEntries()) longTasks.push(e.duration);
    }).observe({ type: 'longtask' });
  }
  const onFrame = (t) => {
    if (!active) return;
    if (previous !== null) frames.push(t - previous);
    previous = t;
    probeId = frame(onFrame);
  };
  document.addEventListener(
    'change',
    (e) => {
      if (active && e.target.id === 'planet') {
        const start = performance.now();
        frame(() => inputTimes.push(performance.now() - start));
      }
    },
    true,
  );
  window.sessionMeter = {
    watch() {
      const observer = new MutationObserver((records) => {
        counts.dom += records.length;
      });
      for (const id of ['chart', 'wheel'])
        observer.observe(document.getElementById(id), {
          attributes: true,
          characterData: true,
          childList: true,
          subtree: true,
        });
    },
    snapshot,
    start() {
      active = true;
      frames = [];
      inputTimes = [];
      longTasks = [];
      previous = null;
      probeId = frame(onFrame);
    },
    end() {
      active = false;
      cancelAnimationFrame(probeId);
      return { frames, inputTimes, longTasks };
    },
  };
}

await withPlate(async (browser, url) => {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage(),
    cdp = await context.newCDPSession(page);
  const origin = new URL(url).origin,
    foreign = new Set(),
    workers = [],
    errors = [],
    requests = { total: 0, failed: 0 };
  context.on('request', (req) => {
    const u = new URL(req.url());
    if (['http:', 'https:', 'ws:', 'wss:'].includes(u.protocol)) {
      requests.total++;
      if (u.origin !== origin) foreign.add(u.origin);
    }
  });
  context.on('requestfailed', (req) => {
    requests.failed++;
    if (req.failure()?.errorText !== 'net::ERR_ABORTED')
      errors.push(req.failure()?.errorText + ' ' + new URL(req.url()).pathname);
  });
  context.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname);
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('websocket', (socket) => {
    const u = new URL(socket.url());
    if (u.host !== new URL(url).host) foreign.add(u.host);
  });
  page.on('worker', (worker) => {
    const record = { module: new URL(worker.url()).pathname.split('/').pop(), closed: false };
    workers.push(record);
    worker.on('close', () => {
      record.closed = true;
    });
  });
  const start = performance.now(),
    q = (s) => page.locator(s),
    click = (s) => q(s).click();
  const snapshot = () => page.evaluate(() => window.sessionMeter.snapshot());
  const clock = q('#date'),
    world = q('#planet');
  const record = {
    browser: browser.version(),
    warmups,
    measurements,
    checkpoints: [],
    cycles: [],
    travel: [],
  };
  async function checkpoint(label) {
    // Give native close events, cached image decoding, delayed announcements and finite pose transitions time to finish.
    await page.waitForTimeout(650);
    const before = await snapshot();
    await page.waitForTimeout(800);
    const after = await snapshot();
    for (const key of ['raf', 'timers', 'glDraw', 'globePaint', 'dom'])
      assert.equal(after[key], before[key], label + ' paused ' + key);
    assert.equal(after.glLive, 0, label + ' live GL contexts');
    assert.equal(after.glLost, after.glCreated, label + ' explicit context losses');
    const targets = (await cdp.send('Target.getTargets')).targetInfos.filter(
      (t) => t.type === 'worker' && t.url.startsWith(origin),
    );
    assert.equal(targets.length, 0, label + ' CDP worker targets');
    assert.equal(page.workers().length, 0, label + ' Playwright workers');
    assert.ok(
      workers.every((w) => w.closed),
      label + ' worker close events',
    );
    assert.equal(await q('dialog[open],#oa-rule,.relief-canvas,.cg-canvas').count(), 0);
    await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize } = await cdp.send('Runtime.getHeapUsage');
    const { nodes, documents, jsEventListeners } = await cdp.send('Memory.getDOMCounters');
    const connected = await page.evaluate(() => document.querySelectorAll('*').length);
    const point = {
      label,
      jsMiB: rounded(usedSize / 1048576),
      nodes,
      documents,
      jsEventListeners,
      connected,
      contexts: after.glCreated,
      lost: after.glLost,
      live: after.glLive,
      workers: workers.length,
      glDraw: after.glDraw,
      globePaint: after.globePaint,
    };
    record.checkpoints.push(point);
    console.log(
      'settled',
      label,
      point.jsMiB + ' MiB',
      point.contexts + ' retired GL',
      point.workers + ' closed workers',
    );
  }
  async function normalise() {
    if ((await world.inputValue()) !== 'Mars') await world.selectOption('Mars');
    await clock.fill(anchor);
    await q('#chart time[datetime^="2022-12-08"]').waitFor();
  }
  async function runCycle(number) {
    const t = performance.now(),
      base = await snapshot(),
      w = workers.length;
    await click('#openRelief');
    await q('.relief[data-renderer="ready"]').waitFor({ timeout: 45000 });
    if (number === 1)
      record.graphics = await q('.relief-canvas').evaluate((canvas) => {
        const gl = canvas.getContext('webgl2'),
          info = gl.getExtension('WEBGL_debug_renderer_info');
        if (!info) return 'WebGL 2, backend undisclosed';
        return /swiftshader|llvmpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
          ? 'WebGL 2, software renderer reported'
          : 'WebGL 2, graphics driver reported';
      });
    await q('.relief-planet').selectOption('Jupiter');
    await click('.relief [data-pose="edge"]');
    await q('.relief').getByRole('button', { name: 'Lift discs' }).click();
    await click('.relief [data-step="1"]');
    const newDate = await q('.relief-date').inputValue();
    assert.equal(newDate, '2022-12-09');
    await page.waitForFunction((n) => window.sessionMeter.snapshot().glDraw > n, base.glDraw);
    assert.equal((await snapshot()).glLive, 1);
    await click('#closeRelief');
    await q('.relief').waitFor({ state: 'detached' });
    assert.equal(await clock.inputValue(), newDate);

    await click('#openRegister');
    await q('[data-rg="later"]').click();
    await page.waitForFunction(
      () => /crosses/.test(document.querySelector('.rg-message')?.textContent ?? ''),
      undefined,
      { timeout: 30000 },
    );
    await click('#openGlobe');
    await q('.cg[data-symbol]').waitFor();
    await click('.cg [data-side="inside"]');
    await q('.cg-planet').selectOption('Saturn');
    await click('.cg [data-step="7"]');
    await q('.cg-canvas').focus();
    await q('.cg-canvas').press('ArrowRight');
    assert.match(await q('.cg-explain').innerText(), /east runs left/);
    assert.equal(await q('.cg-calendar').inputValue(), '2022-12-16');
    assert.ok((await snapshot()).globePaint > base.globePaint);
    await click('#closeGlobe');
    await q('.cg').waitFor({ state: 'detached' });
    await click('#closeRegister');
    assert.equal(await world.inputValue(), 'Saturn');
    assert.equal(await clock.inputValue(), '2022-12-16');

    await click('#openRule');
    await q('#oa-rule [data-rule-world="Saturn"]').waitFor();
    await click('.sr-pin');
    await click('#nextDay');
    await q('#sr-slide').focus();
    await q('#sr-slide').press('End');
    assert.equal(await q('#sr-slide').inputValue(), '100');
    assert.match(await q('.sr-pin-note').innerText(), /°/);
    await click('#openRule');
    await q('#oa-rule').waitFor({ state: 'detached' });
    await click('#expandChart');
    await click('#openReturns');
    await page.waitForFunction(
      () => document.querySelectorAll('#returns .rc-leaf[aria-busy=false]').length === 2,
    );
    const returnsWorker = page.workers().filter((w) => !w.url().includes('crossing'));
    assert.equal(returnsWorker.length, 1);
    await q('#returns [data-side="1"] select').selectOption('Mercury');
    await page.waitForFunction(() =>
      document
        .querySelector('#returns [data-side="1"][aria-busy=false] h3')
        ?.textContent.includes('Mercury'),
    );
    await q('#returns').getByRole('button', { name: 'Lay tracings together' }).click();
    assert.equal(await q('#returns .rc-overlay [data-path]').count(), 2);
    await q('#rc-progress').focus();
    await q('#rc-progress').press('End');
    assert.equal(await q('#returns .rc-percent').innerText(), '100%');
    await click('#closeReturns');
    await q('#returns .rc-leaf').first().waitFor({ state: 'detached' });
    await click('#closeWide');
    await normalise();
    assert.equal(
      workers.length - w,
      2,
      'expected one crossing and one comparison worker per cycle',
    );
    const elapsed = rounded((performance.now() - t) / 1000);
    record.cycles.push({ number, elapsed });
    await checkpoint('cycle ' + number);
  }

  async function travel(direction, rate, worlds) {
    await q('#rate').selectOption(String(rate));
    await page.evaluate(() => window.sessionMeter.start());
    const from = await clock.inputValue(),
      t = performance.now();
    await click('#play');
    const samples = [];
    let previous = from;
    for (const subject of worlds) {
      await world.selectOption(subject);
      assert.equal(await q('#bodyName').innerText(), subject);
      const marker = q('#wheel .world[data-planet="' + subject + '"]'),
        old = await marker.getAttribute('transform');
      await page.waitForTimeout(2400);
      const current = await clock.inputValue(),
        drawing = await marker.getAttribute('transform');
      assert.ok(
        (toDays(current) - toDays(previous)) * Math.sign(rate) > 0,
        direction + ' stalled or reversed',
      );
      assert.notEqual(drawing, old, subject + ' wheel');
      const description = await q('#chart .sky-plate').getAttribute('aria-label');
      if (subject === 'Earth') assert.match(description, /observing place/);
      else {
        assert.ok(description.includes(subject + ' from Earth'));
        const sky = await q('#chart time').getAttribute('datetime');
        // Both readings can advance between two asynchronous Playwright requests at 120 days per second.
        assert.ok(
          Math.abs(toDays(sky) - toDays(current)) < 12,
          subject + ' sky date follows the clock',
        );
      }
      samples.push({ subject, date: current });
      previous = current;
    }
    await click('#play');
    assert.equal(await q('#play').getAttribute('aria-pressed'), 'false');
    const to = await clock.inputValue(),
      seconds = (performance.now() - t) / 1000;
    assert.equal(
      (await q('#chart time').getAttribute('datetime')).slice(0, 10),
      to,
      'paused chart matches the clock',
    );
    const { frames, inputTimes, longTasks } = await page.evaluate(() => window.sessionMeter.end());
    assert.equal(inputTimes.length, worlds.length);
    assert.ok(frames.length > 10 && frames.every((t) => t > 0));
    const duration = toDays(to) - toDays(from),
      leg = {
        direction,
        from,
        to,
        seconds: rounded(seconds),
        days: duration,
        effectiveDaysPerSecond: rounded(duration / seconds),
        samples,
        frames: frames.length,
        frameMedianMs: rounded(quantile(frames, 0.5)),
        frame95Ms: rounded(quantile(frames, 0.95)),
        frameWorstMs: rounded(Math.max(...frames)),
        longTasks: longTasks.length,
        worstTaskMs: longTasks.length ? Math.max(...longTasks) : 0,
        inputNextFrameMs: inputTimes.map(rounded),
      };
    record.travel.push(leg);
    console.log(
      'clock',
      direction,
      duration + ' simulated days',
      leg.seconds + ' s',
      leg.frame95Ms + ' ms p95',
    );
  }
  try {
    await page.addInitScript(instrumentPage);
    await ready(page, url);
    await page.evaluate(() => window.sessionMeter.watch());
    await checkpoint('cold');
    for (let n = 1; n <= warmups + measurements; n++) await runCycle(n);
    const closed = await snapshot(),
      closedWorkers = workers.length;
    await clock.fill('1998-12-31');
    await travel('forward', 120, [
      'Mercury',
      'Venus',
      'Earth',
      'Mars',
      'Jupiter',
      'Saturn',
      'Uranus',
      'Neptune',
    ]);
    await travel('reverse', -30, ['Mars', 'Venus', 'Saturn']);
    await normalise();
    const returned = await snapshot();
    for (const key of ['glCreated', 'glDraw', 'globePaint'])
      assert.equal(returned[key], closed[key], key + ' while the ordinary clock plays');
    assert.equal(workers.length, closedWorkers);
    if (pictures) {
      await q('#instrument').scrollIntoViewIfNeeded();
      await page.screenshot({ path: fileURLToPath(new URL('returned-spread.png', output)) });
    }
    await checkpoint('after travel');
    assert.deepEqual(errors, []);
    assert.deepEqual([...foreign], []);
    assert.equal(context.serviceWorkers().length, 0);
    Object.assign(record, {
      requests,
      foreignOrigins: [...foreign],
      runtimeErrors: errors,
      workerOpens: workers.length,
      workerCloses: workers.filter((w) => w.closed).length,
      elapsedSeconds: rounded((performance.now() - start) / 1000),
    });
    await writeFile(new URL('measurement.json', output), JSON.stringify(record, null, 2) + '\n');
    console.log('PASS', JSON.stringify(record));
  } finally {
    await cdp.detach();
    await context.close();
  }
});
