// PURPOSE: Enforce the GLSL rules of AGENTS.md that a text search can check. Shader source lives
//          only in files named *.glsl.ts (template strings), so this reads those and nothing else.
//          Rules: no mediump or lowp anywhere (relativistic ray marching and the particle passes
//          need highp, and a phone's mediump is 16 bits); no GLSL ES 1.00 idioms (gl_FragColor,
//          texture2D, textureCube, varying, attribute), which do not compile under "#version 300 es";
//          a file that declares a version declares "300 es"; no tab characters.
// USAGE:   node scripts/check-glsl.mjs               every *.glsl.ts under src/ and dev/
//          import { checkGlsl } from './check-glsl.mjs'    (check-task.mjs does, for one plan's paths)
// OUTPUT:  one ASCII line per finding and "glsl: PASS" or "glsl: FAIL"; exit 0 / 1.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const RULES = [
  [/\b(mediump|lowp)\b/, 'mediump/lowp: use highp'],
  [/\bgl_FragColor\b/, 'gl_FragColor: declare an out variable'],
  [/\btexture(2D|Cube)\s*\(/, 'texture2D/textureCube: use texture()'],
  [/^\s*(varying|attribute)\s/, 'varying/attribute: use in/out'],
  [/#version\s+(?!300 es)/, '#version must be "300 es"'],
  [/\t/, 'tab character'],
];

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (name.endsWith('.glsl.ts')) out.push(path);
  }
}

/** Check the *.glsl.ts files under the given paths (relative to root). */
export function checkGlsl(root, paths) {
  const files = [];
  for (const p of paths) {
    const full = join(root, p);
    if (!existsSync(full)) continue;
    if (statSync(full).isDirectory()) walk(full, files);
    else if (full.endsWith('.glsl.ts')) files.push(full);
  }
  const findings = [];
  for (const file of files) {
    const rel = file.slice(root.length + 1).replace(/\\/g, '/');
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      // A line comment may name a forbidden word to explain the rule; code may not use it.
      const code = line.replace(/\/\/.*$/, '');
      for (const [re, what] of RULES) if (re.test(code)) findings.push(`${rel}:${i + 1} ${what}`);
    });
  }
  return { files: files.length, findings };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = join(import.meta.dirname, '..');
  const r = checkGlsl(root, ['src', 'dev']);
  for (const f of r.findings) console.log(f);
  console.log(`glsl: ${r.files} shader file(s), ${r.findings.length ? 'FAIL' : 'PASS'}`);
  process.exit(r.findings.length ? 1 : 0);
}
