// PURPOSE: Assemble the GitHub Pages site for End_of_week_challenge: one folder per challenge
//          listed in challenges.json, plus the index page generated from the same manifest.
// USAGE:   node tools/build-site.mjs [--install] [--check] [--skip-build]
//            --install     run "npm ci" in each npm challenge first (CI)
//            --check       run "npm run check" in each npm challenge before building
//            --skip-build  assemble from the outputs already on disk (the gate builds them itself)
// OUTPUT:  _site/ (gitignored): index.html, assets/, <slug>/ per challenge, licence files.
//          One ASCII line per step and "site: PASS" or "site: FAIL"; exit 0 / 1.
// VERSION HISTORY:
//   1.0  2026-11-27  Initial release.
//   1.1  2026-11-27  Optional animated clip per entry (manifest "clip"); the still image stays as the
//                    picture for visitors who ask for reduced motion.
//   1.2  2026-11-27  Repository URL from the manifest, else the CI repository or the origin remote, so a
//                    fork builds links to itself; owner name for the index header; placeholders filled
//                    wherever they occur.
//   1.3  2026-11-28  For tools/build-readme.mjs: the manifest's optional "caption" per entry and
//                    "featured" and "site" at the top are validated and returned; the numbering is
//                    exported; an empty manifest can be loaded on request.
//   1.4  2026-12-03  Every entry names the model that made it (manifest "madeBy": agent, model, id),
//                    shown in its entry's meta line.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = join(import.meta.dirname, '..');
const RESERVED = new Set(['assets', 'index.html', 'license', 'third-party-notices.md']);
const FALLBACK_REPO = 'https://github.com/highsierralabs/End_of_week_challenge';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December'];

// Read and validate challenges.json. Returns { repo, owner, site, featured, challenges } or throws
// with every finding. The site cannot be built from an empty manifest; the README can.
export function loadManifest({ allowEmpty = false } = {}) {
  const manifest = JSON.parse(readFileSync(join(root, 'challenges.json'), 'utf8'));
  const findings = [];
  const seen = new Set();
  const list = Array.isArray(manifest.challenges) ? manifest.challenges : [];
  if (!list.length && !allowEmpty) findings.push('challenges.json lists no challenges');
  for (const c of list) {
    const id = c.slug ?? c.dir ?? '(unnamed)';
    if (!/^[a-z0-9][a-z0-9-]*$/.test(c.slug ?? '')) findings.push(`${id}: slug must be lowercase letters, digits and hyphens`);
    if (RESERVED.has(c.slug) || existsSync(join(root, 'site', c.slug ?? ''))) findings.push(`${id}: slug collides with a root page`);
    if (seen.has(c.slug)) findings.push(`${id}: duplicate slug`);
    seen.add(c.slug);
    if (!c.dir || !existsSync(join(root, c.dir))) findings.push(`${id}: dir "${c.dir}" does not exist`);
    for (const k of ['title', 'tagline', 'summary']) if (!c[k]) findings.push(`${id}: missing ${k}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c.date ?? '')) findings.push(`${id}: date must be YYYY-MM-DD`);
    if (c.image && !existsSync(join(root, c.image))) findings.push(`${id}: image "${c.image}" does not exist`);
    if (c.image && !c.imageAlt) findings.push(`${id}: image needs imageAlt`);
    if (c.clip && !existsSync(join(root, c.clip))) findings.push(`${id}: clip "${c.clip}" does not exist`);
    if (c.clip && extname(c.clip).toLowerCase() !== '.gif') findings.push(`${id}: clip must be a .gif`);
    if (c.clip && !c.image) findings.push(`${id}: clip needs a still image for reduced motion`);
    if (c.caption !== undefined && (typeof c.caption !== 'string' || !c.caption.trim())) findings.push(`${id}: caption must be a sentence`);
    const by = c.madeBy;
    if (!by || typeof by !== 'object') findings.push(`${id}: missing madeBy (the agent and model that made it)`);
    else {
      for (const k of ['agent', 'model', 'id']) {
        if (typeof by[k] !== 'string' || !by[k].trim()) findings.push(`${id}: madeBy.${k} must be a non-empty string`);
      }
      if (typeof by.id === 'string' && !/^[a-z0-9][a-z0-9.-]*$/.test(by.id)) findings.push(`${id}: madeBy.id must be a model id such as claude-opus-5-5`);
    }
  }
  if (manifest.featured !== undefined && !seen.has(manifest.featured)) findings.push(`featured "${manifest.featured}" is not a listed slug`);
  if (manifest.site !== undefined && !/^https:\/\/\S+$/.test(manifest.site)) findings.push('site must be an https address');
  if (findings.length) throw new Error(findings.join('\n'));
  const repo = manifest.repo ?? repoFromEnvironment() ?? FALLBACK_REPO;
  return {
    repo,
    owner: manifest.owner ?? repo.split('/').at(-2),
    site: manifest.site,
    featured: manifest.featured,
    challenges: list.map((c) => ({ ...c, npm: existsSync(join(root, c.dir, 'package.json')), out: c.out ?? 'dist' })),
  };
}

// A fork links to itself: the repository GitHub Actions is building, else the origin remote.
function repoFromEnvironment() {
  if (process.env.GITHUB_REPOSITORY) return `${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${process.env.GITHUB_REPOSITORY}`;
  try {
    const url = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const m = url.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/);
    return m ? `https://github.com/${m[1]}` : undefined;
  } catch {
    return undefined;
  }
}

// Entries are numbered in date order; entries that share a date keep their manifest order.
export function numbered(challenges) {
  return [...challenges].sort((a, b) => a.date.localeCompare(b.date)).map((c, i) => ({ c, n: i + 1 }));
}

// The label shown with an entry, e.g. "Claude Opus 5.5 in Claude Code".
export function madeByLabel(c) {
  return `${c.madeBy.model} in ${c.madeBy.agent}`;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function longDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

function entryHtml(c, number, repo) {
  const href = `${c.slug}/`;
  const still = c.image && `assets/${c.slug}${extname(c.image)}`;
  // With a clip, the GIF plays and the still is what reduced-motion visitors get instead.
  const picture = c.clip
    ? `<picture><source media="(prefers-reduced-motion: reduce)" srcset="${still}" /><img src="assets/${c.slug}-clip.gif" alt="${esc(c.clipAlt ?? c.imageAlt)}" loading="lazy" /></picture>`
    : `<img src="${still}" alt="${esc(c.imageAlt)}" loading="lazy" />`;
  const shot = c.image
    ? `          <a class="shot" href="${href}" tabindex="-1" aria-hidden="true">${picture}</a>\n`
    : '';
  const tech = (c.tech ?? []).map((t) => `<li>${esc(t)}</li>`).join('');
  return `        <article class="entry">
${shot}          <div>
            <p class="meta"><span class="no">No. ${String(number).padStart(2, '0')}</span><time datetime="${c.date}">${longDate(c.date)}</time><span class="by" title="${esc(c.madeBy.id)}">${esc(madeByLabel(c))}</span></p>
            <h2><a href="${href}">${esc(c.title)}</a></h2>
            <p class="tagline">${esc(c.tagline)}</p>
            <p class="summary">${esc(c.summary)}</p>
${tech ? `            <ul class="tech">${tech}</ul>\n` : ''}            <p class="links"><a class="open" href="${href}">Open ${esc(c.title)}</a><a href="${repo}/tree/main/${encodeURI(c.dir)}">Source and notes</a></p>
          </div>
        </article>`;
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
}

function main() {
  const args = process.argv.slice(2);
  const site = join(root, '_site');
  let failed = false;
  const fail = (msg) => { console.log(`FAIL ${msg}`); failed = true; };
  const step = (cwd, script) => {
    const r = spawnSync('npm', script, { cwd, encoding: 'utf8', shell: process.platform === 'win32' });
    if (r.status !== 0) console.log((r.stdout + r.stderr).split('\n').slice(-25).join('\n'));
    return r.status === 0;
  };

  let manifest;
  try { manifest = loadManifest(); } catch (e) { console.log(e.message); console.log('site: FAIL'); process.exit(1); }
  const { repo, owner, challenges } = manifest;

  rmSync(site, { recursive: true, force: true });
  mkdirSync(join(site, 'assets'), { recursive: true });

  for (const c of challenges) {
    const dir = join(root, c.dir);
    if (c.npm && !args.includes('--skip-build')) {
      if (args.includes('--install') && !step(dir, ['ci'])) { fail(`${c.slug}: npm ci`); continue; }
      if (args.includes('--check') && !step(dir, ['run', 'check'])) { fail(`${c.slug}: npm run check`); continue; }
      if (!step(dir, ['run', 'build'])) { fail(`${c.slug}: npm run build`); continue; }
    }
    const out = join(dir, c.out);
    if (!existsSync(join(out, 'index.html'))) { fail(`${c.slug}: ${c.dir}/${c.out}/index.html is missing`); continue; }
    cpSync(out, join(site, c.slug), { recursive: true });
    if (c.image) cpSync(join(root, c.image), join(site, 'assets', `${c.slug}${extname(c.image)}`));
    if (c.clip) cpSync(join(root, c.clip), join(site, 'assets', `${c.slug}-clip.gif`));

    // A challenge is served from /<repo>/<slug>/, so a root-absolute URL in its pages would miss.
    const pages = walk(join(site, c.slug)).filter((f) => f.endsWith('.html'));
    for (const page of pages) {
      const abs = readFileSync(page, 'utf8').match(/\b(?:src|href)="\/(?!\/)[^"]*"/g);
      if (abs) fail(`${c.slug}: root-absolute URL ${abs[0]} in ${page.slice(site.length + 1).replace(/\\/g, '/')}`);
    }
    const bytes = walk(join(site, c.slug)).reduce((n, f) => n + statSync(f).size, 0);
    console.log(`ok   ${c.slug}: ${pages.length} page(s), ${(bytes / 1048576).toFixed(1)} MB from ${c.dir}/${c.out}`);
  }

  // Root pages: everything in site/ verbatim, index.html filled in from the manifest (newest first).
  cpSync(join(root, 'site'), site, { recursive: true });
  for (const f of ['LICENSE', 'THIRD-PARTY-NOTICES.md']) cpSync(join(root, f), join(site, f));
  const entries = numbered(challenges).reverse().map(({ c, n }) => entryHtml(c, n, repo)).join('\n');
  const index = readFileSync(join(root, 'site', 'index.html'), 'utf8')
    .replaceAll('<!-- CHALLENGES -->', entries)
    .replaceAll('<!-- COUNT -->', `${challenges.length} so far`)
    .replaceAll('<!-- REPO -->', repo)
    .replaceAll('<!-- OWNER -->', esc(owner));
  if (/<!-- [A-Z]+ -->/.test(index)) fail('index.html still has an unfilled placeholder');
  writeFileSync(join(site, 'index.html'), index);

  // Every relative link on the root pages must land on a file in _site.
  for (const name of readdirSync(site).filter((f) => f.endsWith('.html'))) {
    const html = readFileSync(join(site, name), 'utf8');
    for (const m of html.matchAll(/\b(?:src|srcset|href|url)=["']?([^"'\s>]+)/g)) {
      const url = m[1];
      if (/^(?:[a-z]+:|#)/i.test(url)) continue;
      const target = join(site, decodeURI(url.split(/[?#]/)[0]));
      const hit = existsSync(target) && (statSync(target).isFile() || existsSync(join(target, 'index.html')));
      if (!hit) fail(`${name}: link "${url}" does not resolve`);
    }
  }
  if (!failed) console.log(`ok   index: ${challenges.length} challenge(s)`);

  console.log(`site: ${failed ? 'FAIL' : 'PASS'}`);
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
