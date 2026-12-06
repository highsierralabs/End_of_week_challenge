// PURPOSE: The incident log (docs/changes/INCIDENTS.md): things that went wrong with a run itself,
//          not with the build. A hook that misfired, a second session that started, work that had to
//          be stopped or redone, a tool that failed, a process left running. An incident is written
//          here when it happens, so that it does not depend on anyone remembering it at the closeout.
// USAGE:   node tools/incident.mjs add [--build <slug>] [--at <ISO time>] "<what happened>"
//          node tools/incident.mjs report <id> "<where the operator can read it>"
//          node tools/incident.mjs fix <id> "<the change id or what fixed it>"
//          node tools/incident.mjs dismiss <id> "<why it needs no report>"
//          node tools/incident.mjs list [--open]
//          node tools/incident.mjs --check        (the gate's member: fails while any incident is open)
// OUTPUT:  add prints the new id. --check prints one ASCII line per open or malformed row and
//          "incidents: PASS" or "incidents: FAIL"; exit 0 on PASS, 1 on FAIL. A usage error exits 2.
//          Text is stored as printable ASCII on one line; a "|" in it is written as "/".
// VERSION HISTORY:
//   1.0  2026-12-06  Initial release.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = join(import.meta.dirname, '..');
export const LOG = join(root, 'docs', 'changes', 'INCIDENTS.md');
export const STATUSES = ['open', 'reported', 'fixed', 'dismissed'];
const ID = /^INC-(\d{8})-(\d{3})$/;
const HEADER = '| Id | Noted (UTC) | Build | What happened | Status | Reported where, fixed by, or why dismissed |';

// Rows of the table, in file order. A row that does not parse is returned with `bad` set.
export function parse(text) {
  const rows = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.startsWith('| INC-')) return;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    const [id, noted, build, what, status, note = ''] = cells;
    const row = { id, noted, build, what, status, note, line: i + 1 };
    if (cells.length !== 6) row.bad = `${cells.length} cells, expected 6`;
    else if (!ID.test(id)) row.bad = 'bad id';
    else if (!STATUSES.includes(status)) row.bad = `status "${status}" is not one of ${STATUSES.join(', ')}`;
    else if (!what) row.bad = 'nothing in "What happened"';
    else if (status !== 'open' && !note) row.bad = `status ${status} needs the last column filled in`;
    rows.push(row);
  });
  const seen = new Set();
  for (const r of rows) { if (!r.bad && seen.has(r.id)) r.bad = 'duplicate id'; seen.add(r.id); }
  return rows;
}

export function openIncidents(text) {
  return parse(text).filter((r) => !r.bad && r.status === 'open');
}

function clean(s, what) {
  const t = String(s ?? '').replace(/\s+/g, ' ').replace(/\|/g, '/').trim();
  if (!t) fail(`${what} is empty`);
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    if (c < 0x20 || c > 0x7e) fail(`${what} has a non-ASCII character at offset ${i}: write it in plain ASCII`);
  }
  return t;
}

function fail(msg) {
  console.error(`incident: ${msg}`);
  process.exit(2);
}

const fmt = (r) => `| ${r.id} | ${r.noted} | ${r.build} | ${r.what} | ${r.status} | ${r.note} |`;

function read() {
  if (!existsSync(LOG)) fail(`${LOG} is missing`);
  return readFileSync(LOG, 'utf8');
}

// Rewrites one row, or appends one after the table's last line, keeping the file's line endings.
function write(text, row, isNew) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  if (isNew) {
    let at = -1;
    lines.forEach((l, i) => { if (l.startsWith('|')) at = i; });
    if (at < 0) fail('no table in the log: restore its header line\n' + HEADER);
    lines.splice(at + 1, 0, fmt(row));
  } else {
    lines[row.line - 1] = fmt(row);
  }
  writeFileSync(LOG, lines.join(eol));
}

function main(args) {
  const cmd = args[0];
  if (cmd === '--check') {
    const rows = existsSync(LOG) ? parse(readFileSync(LOG, 'utf8')) : null;
    if (!rows) { console.log('incidents: FAIL (docs/changes/INCIDENTS.md is missing)'); process.exit(1); }
    let bad = 0;
    for (const r of rows) {
      if (r.bad) { bad++; console.log(`incidents: line ${r.line} ${r.bad}`); }
      else if (r.status === 'open') { bad++; console.log(`incidents: ${r.id} is open (${r.build}): ${r.what.slice(0, 100)}`); }
    }
    if (bad) console.log('incidents: report each open one where the operator will read it (the README, the closeout), then\n'
      + '  node tools/incident.mjs report <id> "<where>"   or   dismiss <id> "<why>"');
    console.log(`incidents: ${bad ? 'FAIL' : 'PASS'}`);
    process.exit(bad ? 1 : 0);
  }
  if (cmd === 'list') {
    const rows = parse(read()).filter((r) => !args.includes('--open') || r.status === 'open');
    for (const r of rows) console.log(`${r.id}  ${r.status.padEnd(9)} ${r.build.padEnd(12)} ${r.what}${r.note ? `  [${r.note}]` : ''}`);
    if (!rows.length) console.log(args.includes('--open') ? 'no open incidents' : 'no incidents');
    return;
  }
  if (cmd === 'add') {
    const rest = args.slice(1);
    const take = (flag) => { const i = rest.indexOf(flag); return i < 0 ? null : rest.splice(i, 2)[1]; };
    const build = clean(take('--build') ?? '-', '--build');
    const atArg = take('--at');
    const at = atArg ? new Date(atArg) : new Date();
    if (Number.isNaN(at.getTime())) fail(`--at "${atArg}" is not a time`);
    if (rest.length !== 1) fail('usage: add [--build <slug>] [--at <ISO time>] "<what happened>" (one quoted text)');
    const what = clean(rest[0], 'the text');
    const iso = at.toISOString();
    const day = iso.slice(0, 10).replace(/-/g, '');
    const text = read();
    const seqs = parse(text).map((r) => ID.exec(r.id)).filter((m) => m && m[1] === day).map((m) => Number(m[2]));
    const id = `INC-${day}-${String(Math.max(0, ...seqs) + 1).padStart(3, '0')}`;
    write(text, { id, noted: `${iso.slice(0, 10)} ${iso.slice(11, 16)}`, build, what, status: 'open', note: '' }, true);
    console.log(id);
    return;
  }
  const to = { report: 'reported', fix: 'fixed', dismiss: 'dismissed' }[cmd];
  if (to) {
    if (args.length !== 3) fail(`usage: ${cmd} <id> "<text>"`);
    const text = read();
    const row = parse(text).find((r) => r.id === args[1]);
    if (!row) fail(`no incident ${args[1]}`);
    if (row.bad) fail(`line ${row.line} does not parse (${row.bad}): mend it by hand first`);
    // A later step adds to what an earlier one said, so that the report is not lost when a fix lands.
    const said = clean(args[2], 'the text');
    row.note = row.note && row.status !== to ? `${row.note}; ${to}: ${said}` : said;
    row.status = to;
    write(text, row, false);
    console.log(`${row.id} ${to}`);
    return;
  }
  fail('usage: add | report | fix | dismiss | list [--open] | --check (see the head of tools/incident.mjs)');
}

// CLI only when run directly (the session hook imports parse and openIncidents).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
