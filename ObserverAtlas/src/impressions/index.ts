import { PLANETS, type AtlasState, type Astronomy, type Leaf } from '../contracts.ts';
import { observationHash } from './record.ts';
import { makePrint, WIDTH, HEIGHT, type PrintFiles, type Inks } from './folio.ts';
import './studio.css';
import fell from '@fontsource/im-fell-english/files/im-fell-english-latin-400-normal.woff2?url';
import roman from '@fontsource/eb-garamond/files/eb-garamond-latin-400-normal.woff2?url';
import italic from '@fontsource/eb-garamond/files/eb-garamond-latin-400-italic.woff2?url';
import caps from '@fontsource/cinzel/files/cinzel-latin-500-normal.woff2?url';
const blobURL = (blob: Blob) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => no(Error('Could not read embedded art'));
    r.readAsDataURL(blob);
  });
import { typeLicences } from '../press-credits/index.ts';
let assets: Promise<PrintFiles> | null = null;
function collect() {
  if (!assets) {
    const pairs: Record<string, string> = {
      'font-display': fell,
      'font-serif': roman,
      'font-italic': italic,
      'font-caps': caps,
    };
    for (const p of [...PLANETS, 'Sun', 'zephyr', 'pegasus', 'telescope', 'armillary'])
      pairs[p.toLowerCase()] = './art/' + p.toLowerCase() + '.webp';
    const art = Promise.all(
      Object.entries(pairs).map(async ([key, path]) => {
        const res = await fetch(path);
        if (!res.ok) throw Error('An illustration could not be embedded.');
        return [key, await blobURL(await res.blob())];
      }),
    ).then(Object.fromEntries);
    assets = Promise.all([art, typeLicences(['cinzel', 'eb-garamond', 'im-fell-english'])])
      .then(([a, c]) => ({ ...a, ...c }))
      .catch((e) => {
        assets = null;
        throw e;
      });
  }
  return assets;
}
function take(blob: Blob, name: string) {
  const a = document.createElement('a'),
    url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
export function mountImpressions(host: HTMLElement, a: Astronomy): Leaf {
  host.innerHTML = `<div class="print-intro"><p>Pull a dated impression of both leaves. Your note, the artwork and the type travel with the print.</p></div><div class="print-grid"><figure><img class="print-preview" alt="Preview of your dated planetary atlas plate"><figcaption>Fig. 1 &nbsp;·&nbsp; A proof of the finished impression</figcaption></figure><form class="print-form"><label>Printer’s ink<select name="ink"><option value="colour">Hand-coloured</option><option value="umber">Sepia proof</option></select></label><label>Observer’s name <small>(optional)</small><input name="observer" maxlength="40" autocomplete="off" placeholder="Initials or name"></label><label>Marginal note <small>(optional)</small><textarea name="note" rows="3" maxlength="170" placeholder="What did you see?"></textarea></label><div class="press-actions"><button type="button" data-act="svg">Save engraved SVG</button><button type="button" data-act="png">Save large PNG</button><button type="button" data-act="print">Print on paper</button><button type="button" data-act="link">Copy observation link</button></div><small class="press-fine">The link restores the instrument date and planet. Your name and note stay in the print.</small><input class="press-link" hidden readonly aria-label="Observation link to copy"><output class="press-status" role="status"></output></form></div><p class="press-fine">To make the opening observation on paper, download the four-sheet <em>Westward Passage of Mars</em> for <a href="./field/mars-a4.pdf" download>A4</a> or <a href="./field/mars-letter.pdf" download>US Letter</a>. Print at actual size.</p>`;
  const form = host.querySelector('form')!,
    preview = host.querySelector('img')!,
    input = host.querySelector<HTMLInputElement>('[name=observer]')!,
    note = host.querySelector('textarea')!,
    ink = host.querySelector('select')!,
    status = host.querySelector('output')!,
    link = host.querySelector<HTMLInputElement>('.press-link')!;
  let state: Readonly<AtlasState> | undefined,
    rev = 0,
    url = '',
    xml = '',
    timer = 0,
    dead = false;
  const buttons = Array.from(host.querySelectorAll<HTMLButtonElement>('[data-act]'));
  function setBusy(b: boolean) {
    for (const button of buttons) button.disabled = b;
  }
  async function proof() {
    if (!state || dead) return;
    const version = ++rev;
    setBusy(true);
    try {
      const s = { ...state },
        f = await collect();
      if (version !== rev || dead) return;
      const data = makePrint(s, a, f, {
          inks: ink.value as Inks,
          note: note.value,
          name: input.value,
        }),
        n = URL.createObjectURL(new Blob([data], { type: 'image/svg+xml' }));
      const probe = new Image();
      probe.src = n;
      try {
        await probe.decode();
      } catch (e) {
        URL.revokeObjectURL(n);
        throw e;
      }
      if (version !== rev || dead) {
        URL.revokeObjectURL(n);
        return;
      }
      const old = url;
      xml = data;
      url = n;
      preview.src = n;
      if (old) URL.revokeObjectURL(old);
      setBusy(false);
      status.textContent = 'Ready to print.';
    } catch {
      if (version === rev && !dead) {
        status.textContent =
          'The press could not prepare the plate. Open the press again to retry.';
        setBusy(true);
      }
    }
  }
  function queue() {
    clearTimeout(timer);
    rev++;
    setBusy(true);
    status.textContent = 'Setting the plate…';
    timer = window.setTimeout(() => void proof(), 110);
  }
  form.addEventListener('input', queue);
  form.addEventListener('submit', (e) => e.preventDefault());
  const toPNG = async () => {
    const bitmap = new Image();
    bitmap.src = url;
    await bitmap.decode();
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH * 3;
    canvas.height = HEIGHT * 3;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error();
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((ok, no) =>
      canvas.toBlob((b) => (b ? ok(b) : no(Error())), 'image/png'),
    );
  };
  host.addEventListener('click', async (ev) => {
    const cmd = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-act]')?.dataset.act;
    if (!cmd || !state || !xml || dead) return;
    const name =
      'observer-atlas-' +
      state.planet.toLowerCase() +
      '-' +
      new Date(state.time).toISOString().slice(0, 10);
    try {
      if (cmd === 'svg') {
        take(new Blob([xml], { type: 'image/svg+xml' }), name + '.svg');
        status.textContent = 'The self-contained SVG is ready.';
      } else if (cmd === 'png') {
        setBusy(true);
        status.textContent = 'Pulling a large impression…';
        take(await toPNG(), name + '.png');
        status.textContent = 'PNG ready · ' + WIDTH * 3 + ' × ' + HEIGHT * 3 + ' pixels.';
        setBusy(false);
      } else if (cmd === 'link') {
        const address = new URL(location.href);
        address.search = '';
        address.hash = observationHash(state);
        try {
          await navigator.clipboard.writeText(address.href);
          status.textContent = 'Observation link copied.';
        } catch {
          link.hidden = false;
          link.value = address.href;
          link.focus();
          link.select();
          status.textContent = 'Copy the selected observation link.';
        }
      } else if (cmd === 'print') {
        let frame = host.querySelector<HTMLIFrameElement>('.press-paper');
        frame?.remove();
        frame = document.createElement('iframe');
        frame.className = 'press-paper';
        frame.title = 'Printable atlas sheet';
        frame.srcdoc =
          '<!doctype html><html><head><title>' +
          name +
          '</title><style>@page{size:A4 landscape;margin:0}html,body{margin:0}body{min-height:100vh;display:grid;place-items:center;background:white}svg{display:block;width:100%;height:auto;max-height:99vh}@media print{html,body{width:297mm;height:210mm;min-height:0}svg{width:292mm;max-height:205mm}}</style></head><body>' +
          xml +
          '</body></html>';
        frame.addEventListener(
          'load',
          async () => {
            await frame?.contentDocument?.fonts.ready;
            frame?.contentWindow?.focus();
            frame?.contentWindow?.print();
          },
          { once: true },
        );
        host.append(frame);
        status.textContent = 'Prepared one landscape sheet.';
      }
    } catch {
      setBusy(false);
      status.textContent =
        'The press could not finish that action. The SVG preserves the same plate.';
    }
  });
  return {
    update(s) {
      const changed =
        !state || s.planet !== state.planet || s.time !== state.time || s.view !== state.view;
      state = { ...s };
      if (changed || !xml) queue();
    },
    destroy() {
      dead = true;
      clearTimeout(timer);
      rev++;
      if (url) URL.revokeObjectURL(url);
      host.replaceChildren();
    },
  };
}
