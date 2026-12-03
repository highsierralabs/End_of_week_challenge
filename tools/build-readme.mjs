// PURPOSE: Write the generated parts of the root README from challenges.json: the links line at
//          the top, the featured clip and the gallery of the newest builds. Live links point at the Pages site of the
//          repository this runs in, so a fork's README points at the fork.
// USAGE:   node tools/build-readme.mjs [--check]
//            --check   write nothing; fail if README.md differs from what would be written
// OUTPUT:  README.md, rewritten between its "<!-- BEGIN name -->" and "<!-- END name -->" lines
//          (blocks "links", "featured" and "builds"); everything outside them is left as it is.
//          One ASCII line, "readme: PASS" or "readme: FAIL ..."; exit 0 / 1.
// VERSION HISTORY:
//   1.0  2026-11-28  Initial release.
//   1.1  2026-11-28  The links line at the top is generated too ("links" block), so its first link
//                    goes to the fork's own index page.
//   1.2  2026-12-03  The featured clip and each gallery cell say which model made the build
//                    (manifest "madeBy"). The links line links both copies of the skill, Claude
//                    Code's and Codex's.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadManifest, madeByLabel, numbered } from './build-site.mjs';

const root = join(import.meta.dirname, '..');
const GALLERY = 4; // the newest builds shown; the index page lists all of them
const COLUMNS = 2;
const NOTE = '<!-- Generated from challenges.json by tools/build-readme.mjs. Edit the manifest, not this block. -->';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// https://github.com/<owner>/<name> is served at https://<owner>.github.io/<name>/.
function siteUrl(site, repo) {
  if (site) return site.replace(/\/*$/, '/');
  const m = repo.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)$/);
  if (!m) throw new Error(`cannot tell the Pages address of ${repo}: set "site" in challenges.json`);
  return `https://${m[1].toLowerCase()}.github.io/${m[2]}/`;
}

const SKILLS = [
  ['Claude Code', '.claude/skills/end-of-week-challenge/SKILL.md'],
  ['Codex', '.agents/skills/end-of-week-challenge/SKILL.md'],
];

function linksBlock(site) {
  const skills = SKILLS.map(([agent, path]) => `[${agent}](${path})`).join(' · ');
  return `${NOTE}
**[See the builds](${site}) · [Run your own](#run-your-own) · Read the skill: ${skills}**`;
}

function featuredBlock(c, site) {
  const picture = c && (c.clip ?? c.image);
  if (!picture) return NOTE;
  const live = `${site}${c.slug}/`;
  return `${NOTE}
<p align="center">
<a href="${live}"><img src="${encodeURI(picture)}" alt="${esc(c.clip ? c.clipAlt ?? c.imageAlt : c.imageAlt)}"></a>
<br>
<b>${esc(c.title)}.</b> ${esc(c.caption ?? c.tagline)}
<br>
<sub>Made by ${esc(madeByLabel(c))}</sub>
</p>`;
}

function cell({ c, n }, site) {
  const live = `${site}${c.slug}/`;
  const picture = c.image ? `<a href="${live}"><img src="${encodeURI(c.image)}" alt="${esc(c.imageAlt)}"></a>\n<br>\n` : '';
  return `<td width="${Math.floor(100 / COLUMNS)}%" valign="top">
${picture}<b>${n}. ${esc(c.title)}</b>
<br>
${esc(c.caption ?? c.tagline)}
<br>
<sub>Made by ${esc(madeByLabel(c))}</sub>
<br>
<a href="${live}"><b>Try it</b></a> &middot; <a href="${encodeURI(c.dir)}/README.md">Behind the build</a>
</td>`;
}

function buildsBlock(list, site) {
  if (!list.length) return `${NOTE}\n\nNo builds yet. The first run of the skill adds one here.`;
  const shown = list.slice(0, GALLERY);
  const rows = [];
  for (let i = 0; i < shown.length; i += COLUMNS) {
    const cells = shown.slice(i, i + COLUMNS).map((x) => cell(x, site));
    while (cells.length < COLUMNS) cells.push('<td></td>');
    rows.push(`<tr>\n${cells.join('\n')}\n</tr>`);
  }
  const more = list.length > shown.length ? `The ${shown.length} newest of ${list.length} builds are shown. ` : '';
  return `${NOTE}
<table>
${rows.join('\n')}
</table>

${more}**[Browse the full series](${site})**`;
}

function fill(text, name, body) {
  const re = new RegExp(`(<!-- BEGIN ${name} -->\\n)[\\s\\S]*?(<!-- END ${name} -->)`);
  if (!re.test(text)) throw new Error(`README.md has no "${name}" block (<!-- BEGIN ${name} --> ... <!-- END ${name} -->)`);
  return text.replace(re, (_, begin, end) => `${begin}${body}\n${end}`);
}

function main() {
  const check = process.argv.includes('--check');
  const file = join(root, 'README.md');
  try {
    const { repo, site: manifestSite, featured, challenges } = loadManifest({ allowEmpty: true });
    const site = siteUrl(manifestSite, repo);
    const newestFirst = numbered(challenges).reverse();
    const lead = featured ? newestFirst.find((x) => x.c.slug === featured) : newestFirst[0];
    const current = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    let next = fill(current, 'links', linksBlock(site));
    next = fill(next, 'featured', featuredBlock(lead?.c, site));
    next = fill(next, 'builds', buildsBlock(newestFirst, site));
    if (check && next !== current) {
      console.log('readme: FAIL (README.md does not match challenges.json: run "node tools/build-readme.mjs" and commit it)');
      process.exit(1);
    }
    if (!check && next !== current) writeFileSync(file, next);
    console.log(`readme: PASS (${Math.min(challenges.length, GALLERY)} of ${challenges.length} build(s), links to ${site})`);
  } catch (e) {
    console.log(`readme: FAIL\n${e.message}`);
    process.exit(1);
  }
}

main();
