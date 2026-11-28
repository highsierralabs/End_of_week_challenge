// Procedural textures, drawn on canvases at start-up: wood grain for the loom, floorboards,
// a plaster wall. No image files are shipped.

import * as THREE from 'three';

/** A small deterministic generator, so the loom looks the same on every visit. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function noise1(r: () => number, n: number): Float32Array {
  // Smooth 1D value noise, n samples, periodic.
  const k = 6;
  const pts = Array.from({ length: k }, () => r());
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / n) * k;
    const a = Math.floor(x), f = x - a;
    const u = f * f * (3 - 2 * f);
    out[i] = pts[a % k]! * (1 - u) + pts[(a + 1) % k]! * u;
  }
  return out;
}

export interface WoodTone { light: string; dark: string; seed: number; rings?: number; figure?: number }

/** Long-grain wood: stripes along the texture's v axis with wavy rings and pores. */
export function woodTexture(t: WoodTone, w = 256, h = 1024): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  const r = rng(t.seed);
  const L = new THREE.Color(t.light), D = new THREE.Color(t.dark);
  const wave = noise1(r, h), wave2 = noise1(r, h);
  const rings = t.rings ?? 9;
  const pores = new Float32Array(w * 4);
  for (let i = 0; i < pores.length; i++) pores[i] = r();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const warp = (wave[y]! - 0.5) * 0.035 + (wave2[(y * 3) % h]! - 0.5) * 0.012;
      const ring = 0.5 + 0.5 * Math.sin((u + warp) * Math.PI * 2 * rings + Math.sin(u * 9 + y * 0.002) * 0.25);
      const late = Math.pow(ring, 5) * 0.8;
      const pore = pores[(x * 4 + (y >> 6)) % pores.length]! > 0.985 ? 0.35 : 0;
      const fig = (t.figure ?? 0) * (0.5 + 0.5 * Math.sin(y * 0.09 + u * 6));
      const m = Math.min(1, late * 0.75 + pore + fig * 0.15 + (r() - 0.5) * 0.05);
      const i = (y * w + x) * 4;
      img.data[i] = Math.round((L.r * (1 - m) + D.r * m) * 255);
      img.data[i + 1] = Math.round((L.g * (1 - m) + D.g * m) * 255);
      img.data[i + 2] = Math.round((L.b * (1 - m) + D.b * m) * 255);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Floorboards: planks of slightly different tone with dark joints. */
export function floorTexture(seed = 7): THREE.CanvasTexture {
  const w = 1024, h = 1024, planks = 8;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  const r = rng(seed);
  const pw = w / planks;
  for (let p = 0; p < planks; p++) {
    const tone = woodTexture({ light: '#a77b52', dark: '#6b4a30', seed: seed * 31 + p, rings: 5 + Math.floor(r() * 5) }, 64, 512);
    const img = tone.image as HTMLCanvasElement;
    const off = r() * h;
    g.save();
    g.beginPath(); g.rect(p * pw, 0, pw, h); g.clip();
    g.drawImage(img, p * pw, -off, pw, 1024);
    g.drawImage(img, p * pw, 1024 - off, pw, 1024);
    g.fillStyle = `rgba(${r() < 0.5 ? '255,235,210' : '40,25,15'},${0.04 + r() * 0.06})`;
    g.fillRect(p * pw, 0, pw, h);
    g.restore();
    g.fillStyle = 'rgba(30,18,10,0.55)';
    g.fillRect(p * pw, 0, 2, h);
    const joint = r() * h;
    g.fillRect(p * pw, joint, pw, 2);
    tone.dispose();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Limewashed plaster. */
export function plasterTexture(seed = 3): THREE.CanvasTexture {
  const n = 512;
  const c = document.createElement('canvas');
  c.width = n; c.height = n;
  const g = c.getContext('2d')!;
  const r = rng(seed);
  g.fillStyle = '#e9e1d2';
  g.fillRect(0, 0, n, n);
  for (let i = 0; i < 1800; i++) {
    const x = r() * n, y = r() * n, s = 4 + r() * 40;
    g.fillStyle = `rgba(${r() < 0.5 ? '255,250,240' : '150,135,115'},${0.015 + r() * 0.03})`;
    g.beginPath(); g.ellipse(x, y, s, s * (0.5 + r()), r() * 3, 0, Math.PI * 2); g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
