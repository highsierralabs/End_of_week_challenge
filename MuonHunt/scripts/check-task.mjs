// PURPOSE: The checks of one plan, and the check of the plans themselves (plan T00).
// USAGE:   npm run check:task -- T03     typecheck (reported for T03's paths only), lint and tests
//                                        of the paths plans/T03-*.md owns
//          npm run plans:check           every plan parses; no path is owned by two plans
// OUTPUT:  ASCII lines; exit 0 on pass, 1 on fail.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const plansDir = join(root, 'plans');

export function readPlans() {
  const plans = [];
  const findings = [];
  for (const file of readdirSync(plansDir).filter((f) => /^T\d+.*\.md$/.test(f)).sort()) {
    const text = readFileSync(join(plansDir, file), 'utf8').replace(/\r/g, '');
    const front = /^---\n([\s\S]*?)\n---/.exec(text)?.[1];
    if (!front) { findings.push(`${file}: no front matter`); continue; }
    const plan = { file, id: '', title: '', status: '', owns: [], depends: [] };
    let list = null;
    for (const line of front.split('\n')) {
      const item = /^\s+-\s+(.+?)\s*$/.exec(line);
      if (item && list) { plan[list].push(item[1]); continue; }
      const kv = /^(\w+):\s*(.*)$/.exec(line);
      if (!kv) continue;
      const [, key, value] = kv;
      list = null;
      if (key === 'owns' || key === 'depends') {
        if (value.startsWith('[')) plan[key] = value.replace(/[[\]]/g, '').split(',').map((s) => s.trim()).filter(Boolean);
        else list = key;
      } else if (key in plan) plan[key] = value;
    }
    for (const k of ['id', 'title', 'status']) if (!plan[k]) findings.push(`${file}: missing ${k}`);
    if (!plan.owns.length) findings.push(`${file}: owns nothing`);
    plans.push(plan);
  }
  const owned = [];
  for (const p of plans) {
    for (const path of p.owns) {
      for (const o of owned) {
        const a = path.endsWith('/') ? path : `${path}/`;
        const b = o.path.endsWith('/') ? o.path : `${o.path}/`;
        if (a.startsWith(b) || b.startsWith(a)) findings.push(`${p.id} and ${o.id} both own ${path.length > o.path.length ? path : o.path}`);
      }
      owned.push({ path, id: p.id });
    }
  }
  const ids = new Set();
  for (const p of plans) {
    if (ids.has(p.id)) findings.push(`duplicate plan id ${p.id}`);
    ids.add(p.id);
  }
  return { plans, findings };
}

const argv = process.argv.slice(2);
if (argv.includes('--plans')) {
  const { plans, findings } = readPlans();
  for (const f of findings) console.log(`plans: ${f}`);
  console.log(`plans: ${findings.length ? 'FAIL' : 'PASS'} (${plans.length} plans)`);
  process.exit(findings.length ? 1 : 0);
}

const id = argv[0];
if (!id) { console.log('usage: npm run check:task -- T01'); process.exit(1); }
const plan = readPlans().plans.find((p) => p.id === id);
if (!plan) { console.log(`no plan ${id}`); process.exit(1); }
const mine = (path) => plan.owns.some((o) => path === o || path.startsWith(o.endsWith('/') ? o : `${o}/`));
const bin = (name) => join(root, 'node_modules', name);
const node = (script, args) => spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8' });
let failed = false;

const tsc = node(bin('typescript/bin/tsc'), ['--noEmit', '--pretty', 'false', '-p', 'tsconfig.json']);
const errors = `${tsc.stdout}${tsc.stderr}`.split('\n').filter((l) => /error TS\d+/.test(l));
const ownErrors = errors.filter((l) => mine(l.split('(')[0].replace(/\\/g, '/')));
for (const l of ownErrors.slice(0, 40)) console.log(l);
console.log(`typecheck: ${ownErrors.length ? 'FAIL' : 'PASS'} (${ownErrors.length} here, ${errors.length - ownErrors.length} elsewhere)`);
if (ownErrors.length) failed = true;

const lintable = plan.owns.filter((o) => existsSync(join(root, o)) && (statSync(join(root, o)).isDirectory() || /\.(ts|tsx|js|mjs)$/.test(o)));
if (lintable.length) {
  const lint = node(bin('eslint/bin/eslint.js'), ['--max-warnings', '0', '--no-error-on-unmatched-pattern', '--no-warn-ignored', ...lintable]);
  if (lint.status !== 0) { console.log(`${lint.stdout}${lint.stderr}`.split('\n').slice(0, 60).join('\n')); failed = true; }
  console.log(`lint: ${lint.status === 0 ? 'PASS' : 'FAIL'}`);
}

const testDirs = plan.owns.filter((o) => o.startsWith('tests/') && existsSync(join(root, o)));
if (testDirs.length) {
  const test = node(bin('vitest/vitest.mjs'), ['run', ...testDirs]);
  console.log(`${test.stdout}${test.stderr}`.split('\n').slice(-40).join('\n'));
  if (test.status !== 0) failed = true;
  console.log(`test: ${test.status === 0 ? 'PASS' : 'FAIL'}`);
} else console.log('test: none yet');

console.log(`${id}: ${failed ? 'FAIL' : 'PASS'}`);
process.exit(failed ? 1 : 0);
