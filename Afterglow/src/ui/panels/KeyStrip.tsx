// KeyStrip: an on-screen keyboard to hear the selected synth. Without key lock it is a piano of
// one and a half octaves (one octave and a top note on a phone); with key lock it is a run of
// the key's notes only, so every key sounds right. Pointer down plays, pointer up releases; the
// keys are one tab stop (arrows move, Space or Enter plays), and the panel's computer keys are
// handled by the panel, which calls `press` and `release` through the same store calls.
//
// Before changing it: notes go out through store.audition / store.release (the host's live
// notes), never through the song. Every pointer that presses a key must release that key, even
// when it leaves the strip or is cancelled, or the note hangs: hence pointer capture per key.

import { type TargetedKeyboardEvent, type TargetedPointerEvent } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { type SongKey, pitchName } from '../../contracts';
import { IconButton } from '../kit';
import { type StripKey, stripKeys } from './helpers';

export interface KeyStripProps {
  base: number;
  keyLock: boolean;
  songKey: SongKey;
  narrow: boolean;
  /** Pitches sounding now (from the pointer, the keys or the computer keyboard). */
  held: ReadonlySet<number>;
  onPress: (pitch: number, velocity: number) => void;
  onRelease: (pitch: number) => void;
  onOctave: (delta: number) => void;
}

export function KeyStrip({ base, keyLock, songKey, narrow, held, onPress, onRelease, onOctave }: KeyStripProps) {
  const keys: StripKey[] = keyLock ? stripKeys(base, true, songKey, 0, narrow ? 8 : 11) : stripKeys(base, false, songKey, narrow ? 12 : 17, 0);
  const whites = keys.filter((k) => !k.black);
  const [focusIndex, setFocusIndex] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const byPointer = useRef(new Map<number, number>());
  const keyDown = useRef<number | null>(null);

  const down = (k: StripKey) => (e: TargetedPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || byPointer.current.has(e.pointerId)) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    // Lower on the key is louder, as on a real one.
    const velocity = 0.55 + 0.45 * Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
    byPointer.current.set(e.pointerId, k.pitch);
    onPress(k.pitch, velocity);
  };
  const up = (e: TargetedPointerEvent<HTMLButtonElement>) => {
    const p = byPointer.current.get(e.pointerId);
    if (p === undefined) return;
    byPointer.current.delete(e.pointerId);
    onRelease(p);
  };

  const buttons = () => Array.from(list.current?.querySelectorAll<HTMLButtonElement>('.agp-key') ?? []);
  const onKeyDown = (e: TargetedKeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const index = buttons().indexOf(target as HTMLButtonElement);
    if (index < 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = Math.max(0, Math.min(keys.length - 1, index + (e.key === 'ArrowRight' ? 1 : -1)));
      setFocusIndex(next);
      buttons()[next]?.focus();
      return;
    }
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      const k = keys[index];
      if (k && keyDown.current === null) {
        keyDown.current = k.pitch;
        onPress(k.pitch, 0.8);
      }
    }
  };
  const onKeyUp = (e: TargetedKeyboardEvent<HTMLDivElement>) => {
    if ((e.key === ' ' || e.key === 'Enter') && keyDown.current !== null) {
      e.preventDefault();
      onRelease(keyDown.current);
      keyDown.current = null;
    }
  };
  const onBlur = () => {
    if (keyDown.current !== null) {
      onRelease(keyDown.current);
      keyDown.current = null;
    }
  };

  const whiteIndex = new Map<number, number>();
  whites.forEach((k, i) => whiteIndex.set(k.pitch, i));
  const lowest = keys[0]?.pitch ?? base;
  const highest = keys[keys.length - 1]?.pitch ?? base;
  const fi = Math.min(focusIndex, keys.length - 1);

  return (
    <div class="agp-keys">
      <div class="agp-keys__bar">
        <span class="agp-keys__title">{keyLock ? 'Notes of the key' : 'Keyboard'}</span>
        <span class="agp-keys__hint">{keyLock ? 'Keys A to K play the key' : 'Keys A W S E D F T G Y H U J K'}</span>
        <span class="agp-keys__range ag-num">{pitchName(lowest)} to {pitchName(highest)}</span>
        <IconButton icon="chevronLeft" size="sm" variant="ghost" label="Octave down" disabled={lowest < 12} onClick={() => onOctave(-1)} />
        <IconButton icon="chevronRight" size="sm" variant="ghost" label="Octave up" disabled={highest > 115} onClick={() => onOctave(1)} />
      </div>
      <div
        ref={list}
        class={`agp-keys__bed ${keyLock ? 'agp-keys__bed--scale' : ''}`}
        role="group"
        aria-label={keyLock ? 'Notes of the key' : 'Keyboard'}
        style={{ '--whites': whites.length }}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onFocusOut={onBlur}
      >
        {keys.map((k, i) => {
          const wi = k.black ? (whiteIndex.get(k.pitch - 1) ?? 0) + 1 : (whiteIndex.get(k.pitch) ?? 0);
          return (
            <button
              type="button"
              key={k.pitch}
              class={`agp-key ${k.black ? 'agp-key--black' : 'agp-key--white'} ag-drag`}
              style={{ '--i': wi }}
              data-root={k.root || undefined}
              data-held={held.has(k.pitch) || undefined}
              aria-label={pitchName(k.pitch)}
              tabIndex={i === fi ? 0 : -1}
              onFocus={() => setFocusIndex(i)}
              onPointerDown={down(k)}
              onPointerUp={up}
              onPointerCancel={up}
              onLostPointerCapture={up}
            >
              {(!k.black && (k.root || keyLock)) && <span class="agp-key__name">{pitchName(k.pitch)}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
