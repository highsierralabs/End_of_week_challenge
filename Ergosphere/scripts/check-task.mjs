// PURPOSE: Run the build's gates for one plan's owned paths only, so agents working in parallel
//          in the same tree can each tell whether their own part is clean while the others are
//          mid-edit. Also checks the plan files themselves and prints the order they can run in.
//          The approach follows the checker of an earlier build in this repository (Afterglow).
// USAGE:   node scripts/check-task.mjs T03          typecheck + lint + GLSL rules + tests, reported for T03's paths
//          node scripts/check-task.mjs T03 --slow   the same, plus T03's *.slow.test.ts files
//          node scripts/check-task.mjs --plans      every plan parses; no path is owned by two plans; no dependency cycle
//          node scripts/check-task.mjs --order      the plans in waves: each wave needs only the waves before it
// OUTPUT:  ASCII lines and "check:task <id>: PASS" or "FAIL"; exit 0 / 1.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkGlsl } from './check-glsl.mjs';

const root = join(import.meta.dirname, '..');
const plansDir = join(root, 'plans');
const STATUSES = ['planned', 'in-progress', 'done', 'dropped'];
const MILESTONES = ['first-version', 'build-out'];

function readPlans() {
  const plans = [];
  for (const file of readdirSync(plansDir).filter((f) => /^T\d+.*\.md$/.test(f)).sort()) {
    const text = readFileSync(join(plansDir, file), 'utf8').replace(/\r\n/g, '\n');
    const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
    if (!m) { plans.push({ file, error: 'no frontmatter', owns: [], depends: [] }); continue; }
    const plan = { file, owns: [], depends: [] };
    let list = null;
    for (const line of m[1].split('\n')) {
      const item = /^\s+-\s+(.*)$/.exec(line);
      if (item && list) { plan[list].push(item[1].trim()); continue; }
      const kv = /^([a-z]+):\s*(.*)$/.exec(line);
      if (!kv) continue;
      const [, key, value] = kv;
      if (key === 'owns' || key === 'depends') {
        list = key;
        const inline = /^\[(.*)\]$/.exec(value);
        if (inline) { plan[key] = inline[1].split(',').map((s) => s.trim()).filter(Boolean); list = null; }
      } else { plan[key] = value.trim(); list = null; }
    }
    plans.push(plan);
  }
  return plans;
}

/** Plans grouped so that each group depends only on earlier groups. Null when there is a cycle. */
function waves(plans) {
  const left = new Map(plans.filter((p) => !p.error).map((p) => [p.id, p]));
  const done = new Set();
  const out = [];
  while (left.size) {
    const wave = [...left.values()].filter((p) => p.depends.every((d) => done.has(d) || !left.has(d)));
    if (!wave.length) return null;
    for (const p of wave) left.delete(p.id);
    for (const p of wave) done.add(p.id);
    out.push(wave);
  }
  return out;
}

function checkPlans(plans) {
  let ok = true;
  const say = (msg) => { console.log(`FAIL ${msg}`); ok = false; };
  const seen = new Map();
  const ids = new Set();
  for (const p of plans) {
    if (p.error) { say(`${p.file}: ${p.error}`); continue; }
    for (const key of ['id', 'title', 'status', 'milestone', 'owner', 'updated']) if (!p[key]) say(`${p.file}: missing ${key}`);
    if (p.id && !p.file.startsWith(`${p.id}-`)) say(`${p.file}: id ${p.id} does not match the file name`);
    if (ids.has(p.id)) say(`${p.file}: id ${p.id} is used twice`);
    ids.add(p.id);
    if (!STATUSES.includes(p.status)) say(`${p.file}: status "${p.status}" is not one of ${STATUSES.join(', ')}`);
    if (!MILESTONES.includes(p.milestone)) say(`${p.file}: milestone "${p.milestone}" is not one of ${MILESTONES.join(', ')}`);
    if (!p.owns.length) say(`${p.file}: owns nothing`);
    for (const path of p.owns) {
      if (/\\|^\/|^[A-Za-z]:|\.\./.test(path)) say(`${p.file}: "${path}" must be a relative path with forward slashes`);
      for (const [other, owner] of seen) {
        if (path.startsWith(other) || other.startsWith(path)) say(`${path} (${p.id}) overlaps ${other} (${owner})`);
      }
      seen.set(path, p.id);
    }
    for (const d of p.depends) if (!plans.some((q) => q.id === d)) say(`${p.file}: depends on unknown ${d}`);
  }
  // A first-version plan may not wait for a build-out plan: the first version must stand alone.
  for (const p of plans) {
    if (p.milestone !== 'first-version') continue;
    for (const d of p.depends) {
      const q = plans.find((x) => x.id === d);
      if (q && q.milestone === 'build-out') say(`${p.file}: a first-version plan depends on build-out plan ${d}`);
    }
  }
  if (ok && !waves(plans)) say('the plans depend on each other in a circle');
  return ok;
}

// Child output goes to a file, not a pipe: a sandboxed agent's shell may refuse pipes (spawn EPERM).
let runs = 0;
function run(cmd, args) {
  mkdirSync(join(root, 'shots'), { recursive: true });
  const file = join(root, 'shots', `.check-${process.pid}-${runs++}.txt`);
  const fd = openSync(file, 'w');
  const r = spawnSync(cmd, args, { cwd: root, shell: true, stdio: ['ignore', fd, fd] });
  closeSync(fd);
  return { status: r.status, out: readFileSync(file, 'utf8') };
}
const norm = (s) => s.replace(/\\/g, '/');

const arg = process.argv[2];
const slow = process.argv.includes('--slow');
const plans = readPlans();
if (!arg) { console.log('usage: node scripts/check-task.mjs <plan id> [--slow] | --plans | --order'); process.exit(1); }
if (arg === '--plans') {
  const ok = checkPlans(plans);
  const first = plans.filter((p) => p.milestone === 'first-version').length;
  console.log(`plans: ${plans.length} files (${first} in the first version), ${ok ? 'PASS' : 'FAIL'}`);
  process.exit(ok ? 0 : 1);
}
if (arg === '--order') {
  const w = waves(plans);
  if (!w) { console.log('FAIL the plans depend on each other in a circle'); process.exit(1); }
  w.forEach((wave, i) => {
    console.log(`wave ${i + 1}:`);
    for (const p of wave) console.log(`  ${p.id} ${p.title} [${p.milestone}, ${p.status}]${p.depends.length ? ` after ${p.depends.join(', ')}` : ''}`);
  });
  process.exit(0);
}

const plan = plans.find((p) => p.id === arg);
if (!plan) { console.log(`no plan with id ${arg}`); process.exit(1); }
const owned = plan.owns.map(norm);
const mine = (path) => owned.some((o) => norm(path).startsWith(o));
let failed = false;

// 1. Typecheck the whole project, report only diagnostics in owned paths.
//
// The compiler stops after the syntax pass when any file has a syntax error: it then reports no
// type errors at all, for any file. A syntax error in another plan's half-written file would
// therefore make this plan look clean without its types having been checked. So when that
// happens the plan's own files are checked again by themselves, and if even that cannot be done
// the result is INCOMPLETE and the check fails: it never prints a clean typecheck it did not do.
const DIAG = /^([^\s(]+)\(\d+,\d+\): error TS(\d+)/;
function typecheck(project) {
  const r = run('npx', ['tsc', '--noEmit', '-p', project, '--pretty', 'false']);
  const all = [];
  for (const line of r.out.split('\n')) {
    const m = DIAG.exec(line);
    if (m) all.push({ line: line.trim(), file: norm(m[1]), syntax: Number(m[2]) >= 1000 && Number(m[2]) < 2000 });
  }
  return all;
}
let diags = typecheck('tsconfig.json');
let blockers = diags.filter((d) => d.syntax && !mine(d.file));
let scope = 'whole project';
if (blockers.length) {
  const checkable = owned.filter((o) => existsSync(join(root, o)) && (o.endsWith('/') ? /^(src|tests|dev)\//.test(o) : /\.tsx?$/.test(o)));
  if (checkable.length) {
    mkdirSync(join(root, 'shots'), { recursive: true });
    const config = `shots/.tsconfig-${arg}.json`;
    const include = checkable.map((o) => (o.endsWith('/') ? `../${o}**/*` : `../${o}`));
    writeFileSync(join(root, config), JSON.stringify({ extends: '../tsconfig.json', include }, null, 2));
    diags = typecheck(config);
    blockers = diags.filter((d) => d.syntax && !mine(d.file));
    scope = `${arg}'s files and what they import`;
  }
}
const own = diags.filter((d) => mine(d.file));
if (blockers.length) {
  console.log(`typecheck: INCOMPLETE. A syntax error outside ${arg}'s paths stopped the compiler before it checked types:`);
  for (const d of blockers.slice(0, 5)) console.log(`  ${d.line}`);
  console.log(`  ${arg}'s types were NOT checked. This is not ${arg}'s defect; run the check again when that file is whole.`);
  failed = true;
} else {
  console.log(`typecheck: ${own.length} error(s) in ${arg}'s paths (${diags.length - own.length} elsewhere, not yours) [${scope}]`);
}
for (const d of own) console.log(`  ${d.line}`);
if (own.length) failed = true;

// 2. Lint the owned paths that exist.
const present = owned.filter((o) => existsSync(join(root, o)));
const lintable = present.filter((o) => !/\.(md|html|css|json|svg|bin)$/.test(o) && !/^(docs|plans|public|data-src)\//.test(o));
if (lintable.length) {
  const lint = run('npx', ['eslint', '--max-warnings', '0', '--no-warn-ignored', ...lintable]);
  console.log(`lint: ${lint.status === 0 ? 'clean' : 'FAILED'}`);
  if (lint.status !== 0) { console.log(lint.out.replace(/[^\x20-\x7e\n]/g, '?')); failed = true; }
} else console.log('lint: nothing to lint yet');

// 3. The GLSL rules (AGENTS.md), for the owned shader files.
const glsl = checkGlsl(root, present.filter((o) => /^(src|dev)\//.test(o)));
console.log(`glsl: ${glsl.files} shader file(s), ${glsl.findings.length} finding(s)`);
for (const f of glsl.findings) console.log(`  ${f}`);
if (glsl.findings.length) failed = true;

// 4. Run the owned tests: the ordinary suite always, and with --slow the plan's *.slow.test.ts
//    files too (long integrations, speed; see vitest.slow.config.ts).
const tests = present.filter((o) => o.startsWith('tests/'));
function runTests(label, config) {
  const vt = run('npx', ['vitest', 'run', '--config', config, '--configLoader', 'native', '--no-color', '--passWithNoTests', ...tests]);
  if (/No test files found/.test(vt.out)) { console.log(`${label}: none found`); return; }
  const tail = vt.out.split('\n').filter((l) => /Test Files|Tests|FAIL|Error/.test(l)).slice(0, 40);
  console.log(`${label}: ${vt.status === 0 ? 'passed' : 'FAILED'}`);
  for (const l of tail) console.log(`  ${l.replace(/[^\x20-\x7e]/g, '?')}`);
  if (vt.status !== 0) failed = true;
}
if (tests.length) {
  runTests('tests', 'vitest.config.ts');
  if (slow) runTests('slow tests', 'vitest.slow.config.ts');
} else console.log('tests: none owned yet');

console.log(`check:task ${arg}: ${failed ? 'FAIL' : 'PASS'}`);
process.exit(failed ? 1 : 0);
