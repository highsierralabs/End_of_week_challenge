// The control panel. The markup is in index.html; this wires it. Native labelled inputs, so it works by
// keyboard. Under 640 px wide the panel is closed behind one button (see style.css).

export type RuleKey = 'separation' | 'alignment' | 'cohesion' | 'fearRadius';

export interface HudHandlers {
  onRule(key: RuleKey, value: number): void;
  onBirds(count: number): void;
  onPause(paused: boolean): void;
  onReset(): void;
  /** Any use of the panel. */
  onActivity(): void;
}

export interface HudInitial {
  separation: number;
  alignment: number;
  cohesion: number;
  fearRadius: number;
  birds: number;
  paused: boolean;
}

export interface Hud {
  /** Show the bird count in use (the quality step may lower it). */
  setBirds(count: number): void;
  setPaused(paused: boolean): void;
  /** Fade the one-line hint out. */
  dismissHint(): void;
}

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
}

export function createHud(initial: HudInitial, handlers: HudHandlers): Hud {
  const root = byId<HTMLElement>('hud');
  const toggle = byId<HTMLButtonElement>('hud-toggle');
  const hint = byId<HTMLElement>('hint');
  const pause = byId<HTMLButtonElement>('pause');
  const reset = byId<HTMLButtonElement>('reset');
  const birds = byId<HTMLInputElement>('birds');
  const birdsValue = byId<HTMLOutputElement>('birds-value');

  const rules: { id: string; key: RuleKey; format: (v: number) => string }[] = [
    { id: 'separation', key: 'separation', format: (v) => v.toFixed(2) },
    { id: 'alignment', key: 'alignment', format: (v) => v.toFixed(2) },
    { id: 'cohesion', key: 'cohesion', format: (v) => v.toFixed(2) },
    { id: 'fear', key: 'fearRadius', format: (v) => `${v.toFixed(0)} m` },
  ];
  for (const rule of rules) {
    const input = byId<HTMLInputElement>(rule.id);
    const output = byId<HTMLOutputElement>(`${rule.id}-value`);
    input.value = String(initial[rule.key]);
    output.textContent = rule.format(initial[rule.key]);
    input.addEventListener('input', () => {
      const value = Number(input.value);
      output.textContent = rule.format(value);
      handlers.onRule(rule.key, value);
      handlers.onActivity();
    });
  }

  birds.addEventListener('input', () => {
    const count = Number(birds.value);
    birdsValue.textContent = String(count);
    handlers.onBirds(count);
    handlers.onActivity();
  });

  let paused = initial.paused;
  const showPaused = (): void => {
    pause.textContent = paused ? 'Play' : 'Pause';
    pause.setAttribute('aria-pressed', String(paused));
  };
  pause.addEventListener('click', () => {
    paused = !paused;
    showPaused();
    handlers.onPause(paused);
    handlers.onActivity();
  });
  reset.addEventListener('click', () => {
    handlers.onReset();
    handlers.onActivity();
  });
  toggle.addEventListener('click', () => {
    const open = root.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Close' : 'Controls';
  });

  let hintGone = false;
  const hud: Hud = {
    setBirds(count) {
      birds.value = String(count);
      birdsValue.textContent = String(count);
    },
    setPaused(next) {
      paused = next;
      showPaused();
    },
    dismissHint() {
      if (hintGone) return;
      hintGone = true;
      window.setTimeout(() => hint.classList.add('gone'), 1800);
    },
  };
  hud.setBirds(initial.birds);
  showPaused();
  return hud;
}
