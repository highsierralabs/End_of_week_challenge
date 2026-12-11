import './offline.css';

interface Answer {
  state: string;
  bytes?: number;
  version?: string;
  count?: number;
  done?: number;
  total?: number;
  files?: number;
  message?: string;
  unchanged?: boolean;
}
function size(bytes: number) {
  return (bytes / 1048576).toLocaleString('en-GB', { maximumFractionDigits: 2 }) + ' MiB';
}
function rpc(
  worker: ServiceWorker,
  action: string,
  progress?: (data: Answer) => void,
  version?: string,
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const ch = new MessageChannel();
    let timer: ReturnType<typeof setTimeout> | undefined;
    function arm() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        ch.port1.close();
        reject(
          Error('The local store stopped responding. Reopen the sheet to check the saved copy.'),
        );
      }, 60000);
    }
    ch.port1.onmessage = (e) => {
      const data = e.data as Answer;
      if (data.state === 'progress') {
        arm();
        progress?.(data);
        return;
      }
      clearTimeout(timer);
      ch.port1.close();
      resolve(data);
    };
    arm();
    try {
      worker.postMessage({ protocol: 1, action, version }, [ch.port2]);
    } catch (e) {
      clearTimeout(timer);
      ch.port1.close();
      reject(e);
    }
  });
}
async function active(reg: ServiceWorkerRegistration) {
  if (reg.active?.state === 'activated') return reg.active;
  const incoming = reg.installing ?? reg.waiting ?? reg.active;
  if (!incoming) throw Error('The offline worker could not start.');
  const candidate: ServiceWorker = incoming;
  return new Promise<ServiceWorker>((resolve, reject) => {
    const timer = setTimeout(
      () => finish(Error('The worker did not become ready. Reload the atlas and try again.')),
      20000,
    );
    function finish(error?: Error) {
      clearTimeout(timer);
      candidate.removeEventListener('statechange', handle);
      if (error) reject(error);
      else resolve(candidate);
    }
    function handle() {
      if (candidate.state === 'activated') finish();
      else if (candidate.state === 'redundant')
        finish(Error('The offline worker could not be installed.'));
    }
    candidate.addEventListener('statechange', handle);
    handle();
  });
}
export function bindOffline() {
  const room = document.querySelector<HTMLDialogElement>('#printing-room');
  if (!room || room.querySelector('.off-edition')) return;
  const base = new URL('./', document.baseURI),
    workerURL = new URL('offline-worker.js', base).href;
  const metadata = document
    .querySelector<HTMLMetaElement>('meta[name="atlas-offline"]')
    ?.content.split(';');
  const packaged = metadata?.[0] === '1' && /^[a-f0-9]{64}$/.test(metadata[1] ?? '');
  const expected = Number(metadata?.[2] ?? 0),
    fileCount = Number(metadata?.[3] ?? 0);
  const panel = document.createElement('details');
  panel.className = 'off-edition';
  panel.innerHTML =
    '<summary><span>Take the atlas offline</span><small>The travelling edition</small></summary><div class="off-body"><div><h3>Keep a field copy</h3><p class="off-intro"></p><p class="off-status" role="status"></p><div class="off-progress" hidden><progress value="0" max="1" aria-label="Atlas download progress"></progress><span></span></div><div class="off-actions"><button class="off-save" type="button">Save complete atlas</button><button class="off-cancel" type="button" hidden>Cancel download</button><button class="off-remove" type="button" hidden>Remove saved copy</button></div></div><aside><h4>Carry it on another computer</h4><a class="off-zip" download="observer-atlas.zip" href="./offline-edition.zip">Download ZIP edition ↓</a><p>Download while connected. Extract the folder and run its Python 3 launcher to open the atlas on your own computer.</p><a class="off-help" href="./offline-help.html" target="_blank" rel="noopener">Local opening instructions ↗</a></aside></div>';
  room.insertBefore(panel, room.querySelector('#press'));
  const find = <T extends HTMLElement>(s: string) => panel.querySelector<T>('.off-' + s)!;
  const save = find<HTMLButtonElement>('save'),
    cancel = find<HTMLButtonElement>('cancel'),
    remove = find<HTMLButtonElement>('remove'),
    status = find('status'),
    meter = find('progress'),
    bar = meter.querySelector('progress')!,
    amount = meter.querySelector('span')!;
  let seq = 0,
    working = false,
    cancelled = false,
    worker: ServiceWorker | null = null,
    saved = false;
  find('intro').textContent = packaged
    ? fileCount.toLocaleString('en-GB') +
      ' files · ' +
      size(expected) +
      ' unpacked. The copy includes the instruments, star charts, fonts and plates. Reopen this address in the same browser.'
    : 'Offline saving is available in the published production edition.';
  function say(s: string) {
    status.textContent = s;
  }
  function supported() {
    try {
      return (
        packaged &&
        isSecureContext &&
        'serviceWorker' in navigator &&
        Boolean(navigator.serviceWorker)
      );
    } catch {
      return false;
    }
  }
  function buttons() {
    const ok = supported();
    save.hidden = !ok;
    save.disabled = working;
    save.textContent = saved ? 'Refresh saved edition' : 'Save complete atlas';
    remove.hidden = !saved;
    remove.disabled = working;
    cancel.hidden = !working || !worker;
  }
  function describe(data: Answer) {
    if (data.state === 'saved') {
      saved = true;
      say(
        (data.unchanged ? 'This is the current edition. ' : '') +
          'Saved ' +
          size(data.bytes ?? 0) +
          ' · edition ' +
          data.version?.slice(0, 8) +
          '. Reopen this address offline.',
      );
    } else if (data.state === 'missing') {
      saved = true;
      say('The browser cleared part of this copy. Reconnect and refresh the saved edition.');
    } else if (data.state === 'empty') {
      saved = false;
      say('Ready to save in this browser. Local copies can be cleared with site data.');
    } else if (data.state === 'error')
      say('Local storage is unavailable. You can download the ZIP edition.');
    buttons();
  }
  async function registration() {
    const reg = await navigator.serviceWorker.getRegistration(base.href);
    if (!reg || reg.scope !== base.href) return null;
    const source = reg.active ?? reg.waiting ?? reg.installing;
    if (source && source.scriptURL !== workerURL)
      throw Error('This address already uses a different service worker. Use the ZIP edition.');
    return reg;
  }
  async function inspect() {
    if (working) return;
    const id = ++seq;
    if (!supported()) {
      say(
        packaged
          ? 'Browser saving requires service-worker support and a secure address. The ZIP edition works with a local Python 3 server.'
          : 'Open the published atlas to save a field copy.',
      );
      buttons();
      return;
    }
    try {
      const reg = await registration();
      const result = reg?.active ? await rpc(await active(reg), 'STATUS') : { state: 'empty' };
      if (id === seq) describe(result);
    } catch {
      if (id === seq) {
        say(
          'This browser could not read local storage. The ZIP edition is available while connected.',
        );
        buttons();
      }
    }
  }
  function progress(data: Answer) {
    meter.hidden = false;
    bar.max = data.total || 1;
    bar.value = data.done ?? 0;
    amount.textContent =
      (data.done ?? 0).toLocaleString('en-GB') +
      ' of ' +
      (data.total ?? 0).toLocaleString('en-GB') +
      ' bytes · ' +
      data.count +
      ' / ' +
      data.files +
      ' files';
    bar.setAttribute('aria-valuetext', amount.textContent);
  }
  save.onclick = async () => {
    if (working || !supported()) return;
    ++seq;
    working = true;
    cancelled = false;
    worker = null;
    meter.hidden = true;
    buttons();
    say('Opening the local store…');
    try {
      const reg =
        (await registration()) ??
        (await navigator.serviceWorker.register(workerURL, {
          scope: base.href,
          updateViaCache: 'none',
        }));
      worker = await active(reg);
      buttons();
      say('Checking and saving the complete edition…');
      const result = await rpc(worker, 'SAVE', progress);
      if (result.state === 'saved') describe(result);
      else if (result.state === 'cancelled')
        say('Download cancelled. A previously saved edition stays available.');
      else if (result.state === 'busy')
        say('Another atlas window is saving or removing an edition. Check again when it finishes.');
      else throw Error(result.message ?? 'The download could not finish.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Storage or network access failed.';
      say('The edition could not be saved. ' + message + ' Reconnect or use the ZIP edition.');
    } finally {
      working = false;
      worker = null;
      cancelled = false;
      meter.hidden = true;
      buttons();
    }
  };
  cancel.onclick = async () => {
    if (!worker || cancelled) return;
    cancelled = true;
    say('Cancelling the download…');
    try {
      await rpc(worker, 'CANCEL');
    } catch {
      say('The worker stopped responding. Reopen this sheet to check the local copy.');
    }
  };
  remove.onclick = async () => {
    if (working) return;
    ++seq;
    working = true;
    buttons();
    try {
      const reg = await registration();
      if (reg) {
        const r = await rpc(await active(reg), 'REMOVE');
        if (r.state !== 'removed') throw Error();
      }
      saved = false;
      say('The local atlas copy was removed from this browser.');
    } catch {
      say('Removal could not finish. Reopen this sheet to check local storage.');
    } finally {
      working = false;
      buttons();
    }
  };
  panel.addEventListener('toggle', () => {
    if (panel.open) void inspect();
  });
  if (!packaged) {
    find<HTMLAnchorElement>('zip').removeAttribute('href');
    find<HTMLAnchorElement>('help').removeAttribute('href');
  }
  buttons();
  if (supported()) {
    try {
      const controlled = navigator.serviceWorker.controller;
      if (controlled?.scriptURL === workerURL)
        void rpc(controlled, 'PIN', undefined, metadata![1]).catch(() => {});
    } catch {
      /* A restricted profile can still use the printed material or archive. */
    }
  }
}
