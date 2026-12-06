// The lab: what is hidden, the weather, and the link that hands it to a friend.
import type { JSX } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { buildChallenge, MAX_CHALLENGE_BODIES, MAX_TITLE, previewChallenge } from '../challenge';
import type { Body, GameStore, SiteDef, Vec3 } from '../contracts';
import { denseMaterial, halfSizeRange, LAB_MAX_SECRETS } from '../game/lab';
import type { MuonStore } from '../game/store';
import { eastOf, height, meters, northOf, plural } from './format';
import { selectText } from './focus';
import { bodyName } from './names';
import { Icon, Segmented, Slider, Switch } from './widgets';

type ShapeKind = 'ellipsoid' | 'box';

const centreOf = (body: Body): Vec3 =>
  body.shape.kind === 'box' || body.shape.kind === 'ellipsoid' ? body.shape.center : [0, 0, 0];

function newBody(site: SiteDef, dense: boolean, index: number): Body {
  const { min, max } = site.analysis;
  const range = halfSizeRange(site);
  const r = Math.round(Math.min(range.max, Math.max(range.min, range.max / 2)) * 10) / 10;
  // step each new one aside so it does not hide inside the last
  const offset = ((index % 3) - 1) * 2 * r;
  const center: Vec3 = [(min[0] + max[0]) / 2 + offset, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  return {
    id: `secret-${index + 1}`,
    material: dense ? denseMaterial(site.id) : 'air',
    shape: { kind: 'ellipsoid', center, radii: [r, r, r] },
  };
}

function withShape(body: Body, kind: ShapeKind): Body {
  const s = body.shape;
  if (s.kind === 'ellipsoid' && kind === 'box') {
    return { ...body, shape: { kind: 'box', center: s.center, size: [s.radii[0] * 2, s.radii[1] * 2, s.radii[2] * 2] } };
  }
  if (s.kind === 'box' && kind === 'ellipsoid') {
    return { ...body, shape: { kind: 'ellipsoid', center: s.center, radii: [s.size[0] / 2, s.size[1] / 2, s.size[2] / 2] } };
  }
  return body;
}

function BodyEditor({ site, body, onChange }: { site: SiteDef; body: Body; onChange: (b: Body) => void }): JSX.Element | null {
  const s = body.shape;
  if (s.kind !== 'box' && s.kind !== 'ellipsoid') return null;
  const { min, max, voxelM } = site.analysis;
  const range = halfSizeRange(site);
  const step = Math.max(0.1, Math.round(voxelM * 2.5) / 10);
  const place = (axis: 0 | 1 | 2, value: number): void => {
    const center: Vec3 = [...s.center];
    center[axis] = value;
    onChange({ ...body, shape: { ...s, center } });
  };
  const grow = (axis: 0 | 1 | 2, value: number): void => {
    if (s.kind !== 'box') return;
    const size: Vec3 = [...s.size];
    size[axis] = value;
    onChange({ ...body, shape: { ...s, size } });
  };
  return (
    <div class="body-editor">
      <Segmented label="What it is" value={body.material === 'air' ? 'room' : 'dense'}
        options={[
          { value: 'room', label: <><i class="key key-void" aria-hidden="true" /> Room</> },
          { value: 'dense', label: <><i class="key key-dense" aria-hidden="true" /> Dense block</> },
        ]}
        onChange={(kind) => onChange({ ...body, material: kind === 'room' ? 'air' : denseMaterial(site.id) })} />
      <Segmented label="Shape" value={s.kind}
        options={[{ value: 'ellipsoid' as ShapeKind, label: 'Ball' }, { value: 'box' as ShapeKind, label: 'Box' }]}
        onChange={(kind) => onChange(withShape(body, kind))} />
      <Slider label="East" min={min[0]} max={max[0]} step={step} value={s.center[0]} format={eastOf}
        onValue={(v) => place(0, v)} />
      <Slider label="North" min={-max[2]} max={-min[2]} step={step} value={-s.center[2]} format={northOf}
        onValue={(v) => place(2, -v)} />
      <Slider label="Height" min={min[1]} max={max[1]} step={step} value={s.center[1]} format={height}
        onValue={(v) => place(1, v)} />
      {s.kind === 'ellipsoid' ? (
        <Slider label="Radius" min={range.min} max={range.max} step={0.1} value={s.radii[0]} format={meters}
          onValue={(r) => onChange({ ...body, shape: { ...s, radii: [r, r, r] } })} />
      ) : (
        <>
          <Slider label="Width (east-west)" min={range.min * 2} max={range.max * 2} step={0.1} value={s.size[0]}
            format={meters} onValue={(v) => grow(0, v)} />
          <Slider label="Height of the box" min={range.min * 2} max={range.max * 2} step={0.1} value={s.size[1]}
            format={meters} onValue={(v) => grow(1, v)} />
          <Slider label="Length (north-south)" min={range.min * 2} max={range.max * 2} step={0.1} value={s.size[2]}
            format={meters} onValue={(v) => grow(2, v)} />
        </>
      )}
    </div>
  );
}

/** A link in a box, selected and ready to copy, with a button that copies it. Where the browser will
 *  not let a page copy, the link stays selected and the visitor is told how to copy it themselves.
 *  Shown fresh (a new `key`) whenever the link changes. */
function LinkBox({ link, label, note }: { link: string; label: string; note: string }): JSX.Element {
  // 'copied': the clipboard took it. 'manual': there is no clipboard (or it said no): the link is
  // selected and the visitor is told to copy it themselves.
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle');
  const input = useRef<HTMLInputElement>(null);
  // the link appears selected, ready to copy
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    selectText(input.current);
  }, [link]);

  const copyLink = (): void => {
    selectText(input.current);
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
    if (!clipboard?.writeText) {
      setCopy('manual');
      return;
    }
    clipboard.writeText(link).then(() => setCopy('copied'), () => setCopy('manual'));
  };

  return (
    <>
      <div class="share-row">
        {/* read-only and selectable: no keyboard comes up on a phone, and iOS needs a range (selectText), not select() alone */}
        <input type="text" readOnly value={link} aria-label={label} ref={input} spellcheck={false} autoComplete="off"
          autoCapitalize="off" autocorrect="off" onFocus={(e) => selectText(e.currentTarget)} />
        <button type="button" class="btn small" onClick={copyLink}>
          {copy === 'copied' ? 'Copied' : 'Copy'}
        </button>
      </div>
      <p class="note" role="status">
        {copy === 'copied'
          ? 'Copied to the clipboard.'
          : copy === 'manual'
            ? 'Could not copy by itself. The link is selected: press Ctrl+C (Cmd+C on a Mac).'
            : note}
      </p>
    </>
  );
}

function Share({ store }: { store: GameStore }): JSX.Element {
  const [link, setLink] = useState('');
  const lab = store.lab.value;
  const placements = store.placements.value;
  // a link shown must match what is in the lab now
  useEffect(() => setLink(''), [lab.secrets, lab.weather, placements]);
  return (
    <div class="share">
      {link ? (
        <LinkBox key={link} link={link} label="Share link" note="It opens with your things hidden, so a friend can hunt them." />
      ) : (
        <button type="button" class="btn" onClick={() => setLink(store.actions.shareLink())}>
          <Icon name="link" size={16} /> Make a share link
        </button>
      )}
    </div>
  );
}

/** "Challenge a friend": the hidden things above, with a name, as a puzzle with one answer. The
 *  maker sees what the friend will see (the same level, built the same way) before making the link. */
function ChallengeMaker({ store, site }: { store: GameStore; site: SiteDef }): JSX.Element {
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const lab = store.lab.value;
  const headingId = useId();
  const hintId = useId();
  // a link shown must match what is in the lab now
  useEffect(() => setLink(''), [lab.secrets, title, site.id]);
  useEffect(() => setTitle(''), [site.id]);

  const built = buildChallenge(store.sites, { siteId: site.id, title, secrets: lab.secrets });
  // a challenge nobody could solve (buried, or no trace in the counts, or out of sight) is not offered
  const problem = built?.problem ?? null;
  const preview = built && !problem ? previewChallenge(built.challenge, site) : null;
  const make = (): void => setLink((store as Partial<MuonStore>).challengeLink?.(title) ?? '');

  return (
    <section class="challenge-maker" aria-labelledby={headingId}>
      <h2 id={headingId}>Challenge a friend</h2>
      <p class="note">
        Name the puzzle and send the link. Your friend plays it on this site with up to {MAX_CHALLENGE_BODIES + 1} telescopes, and
        finds the first thing you hid.
      </p>
      <label class="text-field">
        <span class="field-name">Name <small>(optional)</small></span>
        <input type="text" value={title} maxLength={MAX_TITLE} autoComplete="off" spellcheck={false}
          placeholder="For example: Where is the room?" aria-describedby={hintId}
          onInput={(e) => setTitle(e.currentTarget.value)} />
        <small id={hintId} class="counter">{[...title].length} / {MAX_TITLE}</small>
      </label>
      {preview ? (
        <div class="challenge-preview" role="group" aria-label="What your friend will see">
          <p class="eyebrow">What your friend sees</p>
          <p class="preview-title">{preview.level.title}</p>
          <p>{preview.level.goal}</p>
          <p class="note">
            They can put up to 4 telescopes anywhere, with no par and no stars, and have {preview.level.hints.length} hints. The first
            one: “{preview.level.hints[0]!.split('. ')[0]}.”
          </p>
        </div>
      ) : problem ? (
        <p class="note warn" role="status">{problem}</p>
      ) : null}
      {built && built.dropped > 0 ? (
        <p class="note warn">A challenge holds {MAX_CHALLENGE_BODIES} things. Only the first {MAX_CHALLENGE_BODIES} go in the link.</p>
      ) : null}
      {preview?.warnings.map((text) => <p key={text} class="note warn">{text}</p>)}
      {link ? (
        <LinkBox key={link} link={link} label="Challenge link"
          note="Your friend sees the puzzle, not where it is. The answer travels inside the link, so this is a game between friends." />
      ) : (
        <button type="button" class="btn primary" disabled={!built || problem !== null} onClick={make}>
          <Icon name="link" size={16} /> Make the challenge link
        </button>
      )}
    </section>
  );
}

export function LabEditor({ store }: { store: GameStore }): JSX.Element | null {
  const site = store.site.value;
  const lab = store.lab.value;
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => setOpen(null), [site?.id]);
  if (!site) return null;
  const { secrets, revealed, weather } = lab;
  const set = store.actions.labSet;
  const change = (index: number, body: Body): void => set({ secrets: secrets.map((b, i) => (i === index ? body : b)) });
  const add = (dense: boolean): void => {
    set({ secrets: [...secrets, newBody(site, dense, secrets.length)], revealed: true });
    setOpen(secrets.length);
  };
  const hidden = !revealed && secrets.length > 0;

  return (
    <div class="lab-editor">
      <div class="surprise">
        <button type="button" class="btn primary" onClick={() => store.actions.labSurprise()}>
          <Icon name="dice" size={18} /> Surprise me
        </button>
        <p class="note">Hides one room somewhere you cannot see. Then find it.</p>
      </div>
      {hidden ? (
        <div class="hidden-note">
          <p><b>{plural(secrets.length, 'hidden thing')}.</b> Hunt with your telescopes, mark it, and dig.</p>
          <div class="row">
            <button type="button" class="btn small" onClick={() => set({ revealed: true })}>
              <Icon name="eye" size={15} /> Give up and reveal
            </button>
            <button type="button" class="link" onClick={() => set({ secrets: [], revealed: true })}>Clear</button>
          </div>
        </div>
      ) : (
        <>
          {secrets.length ? (
            <ul class="body-list">
              {secrets.map((body, i) => (
                <li key={i} class={`scope-card${open === i ? ' is-selected' : ''}`}>
                  <div class="body-head">
                    <button type="button" class="scope-head" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                      <i class={`key ${body.material === 'air' ? 'key-void' : 'key-dense'}`} aria-hidden="true" />
                      <span class="scope-where">{bodyName(body)}</span>
                      <span class="scope-size">{height(centreOf(body)[1])}</span>
                    </button>
                    <button type="button" class="icon-btn" aria-label={`Remove ${bodyName(body)}`} title="Remove"
                      onClick={() => {
                        set({ secrets: secrets.filter((_, j) => j !== i) });
                        setOpen(null);
                      }}>
                      <Icon name="trash" size={16} />
                    </button>
                  </div>
                  {open === i ? <BodyEditor site={site} body={body} onChange={(b) => change(i, b)} /> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p class="note">Nothing hidden yet. Add something yourself:</p>
          )}
          {secrets.length < LAB_MAX_SECRETS ? (
            <div class="row">
              <button type="button" class="btn small" onClick={() => add(false)}><Icon name="plus" size={14} /> Room</button>
              <button type="button" class="btn small" onClick={() => add(true)}><Icon name="plus" size={14} /> Dense block</button>
            </div>
          ) : null}
        </>
      )}
      {secrets.length ? (
        <Switch label="Show hidden things in the 3D view" checked={revealed} onChange={(on) => set({ revealed: on })} />
      ) : null}
      <Switch label="Real weather" checked={weather} onChange={(on) => set({ weather: on })}
        hint="Replays a station's daily air pressure. Changing it clears the counts." />
      <Share store={store} />
      {!hidden && secrets.length > 0 ? <ChallengeMaker store={store} site={site} /> : null}
    </div>
  );
}
