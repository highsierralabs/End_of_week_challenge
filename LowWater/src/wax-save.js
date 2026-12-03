import { STOPS } from './contracts.js';

// A 96-column normalized pigment field uses four bits per cell. The separate
// relief bitset preserves exact coverage across a device rotation or reload.
export const MASK_COLUMNS = 96;
export const MASK_ROWS = 65;
const PIGMENT_COUNT = MASK_COLUMNS * MASK_ROWS;
const RELIEF_COUNT = 64 * 44;
const KEY = 'low-water.wax.v1';

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes));
}
function decode(value, length) {
  if (typeof value !== 'string' || value.length !== Math.ceil(length / 3) * 4) return null;
  try {
    const bytes = Uint8Array.from(atob(value), char => char.charCodeAt(0));
    return bytes.length === length ? bytes : null;
  } catch { return null; }
}

export function snapshotWax(pigment, seen) {
  if (pigment.length !== PIGMENT_COUNT || seen.length !== RELIEF_COUNT) throw new RangeError('Invalid wax grid');
  const packed = new Uint8Array(PIGMENT_COUNT / 2);
  for (let i = 0; i < pigment.length; i++) {
    packed[i >> 1] |= Math.round(pigment[i] / 17) << ((i & 1) * 4);
  }
  const bits = new Uint8Array(Math.ceil(RELIEF_COUNT / 8));
  for (let i = 0; i < seen.length; i++) if (seen[i]) bits[i >> 3] |= 1 << (i & 7);
  return { pigment: encode(packed), cells: encode(bits) };
}

export function openWax(data) {
  if (data?.complete === true) return { complete: true };
  const packed = decode(data?.pigment, PIGMENT_COUNT / 2);
  const bits = decode(data?.cells, Math.ceil(RELIEF_COUNT / 8));
  if (!packed || !bits) return null;
  const pigment = new Uint8Array(PIGMENT_COUNT);
  const seen = new Uint8Array(RELIEF_COUNT);
  for (let i = 0; i < pigment.length; i++) pigment[i] = ((packed[i >> 1] >> ((i & 1) * 4)) & 15) * 17;
  for (let i = 0; i < seen.length; i++) seen[i] = (bits[i >> 3] >> (i & 7)) & 1;
  return { pigment, seen };
}

export function createWaxSave(storage) {
  let memory = null;
  if (storage === undefined) {
    try { storage = window.localStorage; } catch { storage = null; }
  }
  return {
    load(stop) {
      if (!STOPS.includes(stop)) return null;
      let value = memory;
      if (!value) {
        try {
          const raw = storage?.getItem(KEY);
          if (raw && raw.length < 5000) value = JSON.parse(raw);
        } catch { return null; }
      }
      if (value?.version !== 1 || value.stop !== stop) return null;
      return openWax(value.data);
    },
    save(stop, data) {
      if (!STOPS.includes(stop)) return;
      memory = { version: 1, stop, data };
      try { storage?.setItem(KEY, JSON.stringify(memory)); } catch { /* Keep the in-memory copy. */ }
    },
    clear() {
      memory = null;
      try { storage?.removeItem(KEY); } catch { /* Storage may be disabled. */ }
    },
  };
}
