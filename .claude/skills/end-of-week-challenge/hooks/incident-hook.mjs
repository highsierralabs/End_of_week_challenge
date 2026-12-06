// PURPOSE: Claude Code session hook for the incident log (docs/changes/INCIDENTS.md). An agent that
//          notices something wrong with the run tends to leave itself a note in a temporary folder,
//          or to say "I will include this in the closeout", and hours later the closeout is written
//          without it (Ergosphere, INC-20261205-001). This hook catches those traces while the thing
//          is still fresh and points at the log; tools/gate.mjs is what makes the log binding.
//          One script, three events:
//            PostToolUse       a note about something to report later was written to a temporary
//                              folder: say that it will not last, and how to record it.
//            UserPromptSubmit  a message (from the operator, a subagent or another session) reports
//                              something wrong with the run: say how to record it.
//            Stop              the turn's last message promises to report something later and the
//                              log was not touched in the turn: hold the stop once and ask for it.
//          After a compaction the first of the first two events also puts the rule and the open
//          incidents back in view.
// USAGE:   wired by the end-of-week-challenge skill's frontmatter, so it runs only in a session
//          that ran the skill; the hook JSON arrives on stdin.
//          node incident-hook.mjs --dry-run < hook.json    prints "(nothing to say)" when silent,
//                                                          and keeps no memory of what it asked
//          Tested by tools/incident.test.mjs.
// OUTPUT:  hook JSON on stdout when it has something to say, nothing otherwise. Always exits 0: a
//          failure here must never stop a run. The patterns are a net, not a proof: they miss some
//          wordings and now and then catch a harmless one, which costs the agent a line of context
//          or one short turn.
// VERSION HISTORY:
//   1.0  2026-12-06  Initial release. Tried in Claude Code 2.1.337 on Windows: a skill's PostToolUse,
//                    UserPromptSubmit and Stop hooks ran, and went on running after a compaction;
//                    its PreCompact and SessionStart hooks did not run, so a compaction is noticed
//                    afterwards, from the transcript.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const dryRun = process.argv.includes('--dry-run');
const REL_LOG = path.join('docs', 'changes', 'INCIDENTS.md');
const HOW = 'node tools/incident.mjs add --build <slug> "<what happened, when, what it cost>"';
const STATE = path.join(os.tmpdir(), 'eowc-incident-hook');

// A place that will not be there at the closeout.
const TEMP_RE = /scratchpad|[\\/]te?mp[\\/]|AppData[\\/]Local[\\/]Temp|\$TMP\b|\$TEMP\b|\$env:TE?MP\b|mktemp/i;
// A shell command that writes a file.
const WRITES_RE = />>?\s*["'$~\w\\/.:-]|\bOut-File\b|\bAdd-Content\b|\bSet-Content\b|\btee\b|writeFileSync|appendFileSync/;
// A note to oneself about something to bring up later. ("Incident" alone is not here: in these
// builds it is usually light falling on something.)
const NOTE_RE = /\bCLOSEOUT\b|\breport this\b|\b(?:for|in) the close-?out\b|\bremember to (?:report|mention|tell|flag)\b|\btell the operator\b|\bmisfir(?:e|ed|es|ing)\b/i;
// A message that reports something wrong with the run itself.
const INBOUND_RE = /\bmisfir(?:e|ed|es|ing)\b|\bworth (?:naming|mentioning|reporting)\b[^.\n]{0,60}\bclose-?out\b|\b(?:for|in) the close-?out\b|\bsecond orchestrator\b|\b(?:stray|orphaned|leftover) process(?:es)?\b|\bshould not have (?:started|fired|run)\b/i;
// A promise, in the turn's last message, to report something later: the plainest wording first.
const PROMISE_RES = [
  /\bI(?:'ll| will| shall)\s+(?:also\s+)?(?:include|report|mention|note|flag|raise|cover|call out|name|record|add)\b[^.\n]{0,140}\b(?:close-?out|final report|at the end|later|afterwards|when (?:I|we) (?:finish|wrap up|release))\b/i,
  /\b(?:for|in) the close-?out\b/i,
  /\bworth (?:naming|a mention|mentioning|reporting)\b/i,
  /\bmisfir(?:e|ed|es|ing)\b/i,
];

function readInput() {
  try { return JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { return {}; }
}

// The repository this skill serves: the one this file sits in (through a junction too), or else one
// at, above or just below where the session is working.
function findRoot(input) {
  const has = (d) => fs.existsSync(path.join(d, REL_LOG)) && fs.existsSync(path.join(d, 'tools', 'incident.mjs'));
  const up = (d) => { const out = []; for (let p = d; p && !out.includes(p); p = path.dirname(p)) out.push(p); return out; };
  const candidates = [];
  try { candidates.push(path.join(fs.realpathSync(import.meta.dirname), '..', '..', '..', '..')); } catch { /* no real path */ }
  for (const start of [input.cwd, process.env.CLAUDE_PROJECT_DIR, process.cwd()].filter(Boolean)) {
    candidates.push(...up(path.resolve(start)));
    try {
      for (const e of fs.readdirSync(start, { withFileTypes: true })) if (e.isDirectory()) candidates.push(path.join(start, e.name));
    } catch { /* unreadable */ }
  }
  return candidates.find(has) ?? null;
}

function openRows(log) {
  let text = '';
  try { text = fs.readFileSync(log, 'utf8'); } catch { return []; }
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('| INC-')) continue;
    const c = line.split('|').slice(1, -1).map((x) => x.trim());
    if (c[4] === 'open') rows.push({ id: c[0], build: c[2], what: c[3] });
  }
  return rows;
}

function reminder(log) {
  const open = openRows(log);
  const list = open.length
    ? `Open now (each to be reported or dismissed before the release; the gate fails while one is open):\n${open.map((r) => `- ${r.id} (${r.build}) ${r.what}`).join('\n')}`
    : 'None is open now.';
  return `Incident log (docs/changes/INCIDENTS.md), repeated because the conversation was just compacted: when something goes wrong with the run itself, record it when it happens with ${HOW}, `
    + `not in a scratchpad note and not as a promise for the closeout. ${list}`;
}

const stateFile = (sessionId, kind) => path.join(STATE, `${String(sessionId ?? 'none').replace(/[^\w-]/g, '')}.${kind}.json`);
function loadState(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function saveState(file, value) {
  if (dryRun) return;
  try { fs.mkdirSync(STATE, { recursive: true }); fs.writeFileSync(file, JSON.stringify(value)); } catch { /* not worth failing for */ }
}

// True once for each compaction: the transcript has a compaction mark this hook has not read yet.
// It reads only what was added since its last look. Its first look in a session only takes its
// bearings: the skill was read a moment ago, and nothing needs repeating.
function compactedSince(input) {
  const tp = input.transcript_path;
  if (!tp) return false;
  let size = 0;
  try { size = fs.statSync(tp).size; } catch { return false; }
  const file = stateFile(input.session_id, 'compact');
  const st = loadState(file, null);
  if (!st || size < st.offset) { saveState(file, { offset: size }); return false; }
  if (size === st.offset) return false;
  const KEEP = 64; // the mark may straddle two looks
  const from = Math.max(0, st.offset - KEEP);
  let found = false;
  if (size - from <= 64 * 1024 * 1024) {
    try {
      const fd = fs.openSync(tp, 'r');
      const buf = Buffer.alloc(size - from);
      fs.readSync(fd, buf, 0, buf.length, from);
      fs.closeSync(fd);
      const MARK = '"subtype":"compact_boundary"';
      for (let at = buf.indexOf(MARK); at >= 0 && !found; at = buf.indexOf(MARK, at + 1)) {
        found = from + at + MARK.length > st.offset; // not one already read in the overlap
      }
    } catch { return false; }
  }
  saveState(file, { offset: size });
  return found;
}

const context = (event, text) => ({ hookSpecificOutput: { hookEventName: event, additionalContext: text } });

// The text the tool wrote, and where, for the tools that write.
function written(input) {
  const ti = input.tool_input ?? {};
  const name = String(input.tool_name ?? '');
  if (name === 'Write' || name === 'Edit' || name === 'MultiEdit' || name === 'NotebookEdit') {
    const text = [ti.content, ti.new_string, ...(Array.isArray(ti.edits) ? ti.edits.map((e) => e?.new_string) : [])].filter(Boolean).join('\n');
    return { where: String(ti.file_path ?? ''), text, writes: true };
  }
  const cmd = String(ti.command ?? '');
  // Sending output to nowhere, or one stream into another, writes no file.
  const bare = cmd.replace(/\d?>>?\s*(?:\/dev\/null|\$null|NUL\b)|\d?>&\d/g, ' ');
  return { where: cmd, text: cmd, writes: WRITES_RE.test(bare) };
}

function postToolUse(input) {
  const w = written(input);
  if (!w.writes || !TEMP_RE.test(w.where) || !NOTE_RE.test(w.text)) return '';
  if (/incident\.mjs/.test(w.text)) return '';
  return 'Incident log: that note went to a temporary folder, which is not read again at the closeout and may be gone by then. '
    + 'If it is about something that went wrong with the run itself (a hook, a second session, a tool, a process, work that was stopped or redone), '
    + `record it now, from the repository root: ${HOW}. It goes in docs/changes/INCIDENTS.md, and the gate fails while it is open. `
    + 'If the note is only a reminder about the build, carry on.';
}

function userPromptSubmit(input) {
  const m = INBOUND_RE.exec(String(input.prompt ?? ''));
  if (!m) return '';
  return `Incident log: this message mentions "${m[0]}". If it reports something that went wrong with the run itself, `
    + `record it now, before you act on the rest, from the repository root: ${HOW} (docs/changes/INCIDENTS.md; the gate fails while it is open). `
    + 'A note in a scratchpad or a promise for the closeout does not count. If it is about the build, or already in the log, carry on.';
}

// When the turn began: the last entry a person or another session sent, not a tool result.
function turnStart(transcriptPath) {
  try {
    const lines = fs.readFileSync(transcriptPath, 'utf8').trimEnd().split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes('"type":"user"')) continue;
      let o;
      try { o = JSON.parse(lines[i]); } catch { continue; }
      if (o.type !== 'user' || o.isSidechain) continue;
      const c = o.message?.content;
      if (Array.isArray(c) && c.every((x) => x?.type === 'tool_result')) continue;
      const t = Date.parse(o.timestamp);
      if (!Number.isNaN(t)) return t;
    }
  } catch { /* unreadable */ }
  return Date.now() - 10 * 60 * 1000;
}

function stop(input, log) {
  if (input.stop_hook_active) return null; // already held once in this stop: never loop
  // The docs give the final text here, and say the transcript may not have it yet.
  const text = typeof input.last_assistant_message === 'string' ? input.last_assistant_message : '';
  const sentences = text.split(/(?<=[.!?])\s+|\n+/);
  let sentence = '';
  for (const re of PROMISE_RES) {
    sentence = (sentences.find((s) => re.test(s)) ?? '').trim();
    if (sentence) break;
  }
  if (!sentence) return null;
  // Recorded in this turn already: nothing to ask.
  let logTime = 0;
  try { logTime = fs.statSync(log).mtimeMs; } catch { /* no log */ }
  if (logTime >= turnStart(input.transcript_path)) return null;
  // A sentence already asked about in this session does not hold a stop twice.
  const file = stateFile(input.session_id, 'asked');
  const seen = loadState(file, []);
  const hash = crypto.createHash('sha1').update(sentence.toLowerCase().replace(/\W+/g, ' ')).digest('hex').slice(0, 16);
  if (seen.includes(hash)) return null;
  saveState(file, [...seen, hash].slice(-200));
  return {
    decision: 'block',
    reason:
      `Incident log: your last message says "${sentence.slice(0, 240)}". A promise to report something later is easily lost by the closeout. `
      + `If something went wrong with the run itself, record it now, from the repository root: ${HOW} `
      + '(docs/changes/INCIDENTS.md; the gate fails while it is open, so it cannot be left out of the release). '
      + 'If it is already in the log, or it is not about the run itself, say so in one line and carry on; you will not be asked about this sentence again.',
  };
}

function main() {
  const input = readInput();
  const event = input.hook_event_name;
  if (event !== 'PostToolUse' && event !== 'UserPromptSubmit' && event !== 'Stop') return null;
  const root = findRoot(input);
  if (!root) return null; // not in reach of the repository: stay out of the way
  const log = path.join(root, REL_LOG);
  if (event === 'Stop') return stop(input, log);
  const said = [event === 'PostToolUse' ? postToolUse(input) : userPromptSubmit(input), compactedSince(input) ? reminder(log) : ''].filter(Boolean);
  return said.length ? context(event, said.join('\n\n')) : null;
}

let out = null;
try { out = main(); } catch (e) { if (dryRun) process.stdout.write(`error: ${String(e?.stack ?? e)}\n`); }
if (out) process.stdout.write(JSON.stringify(out) + '\n');
else if (dryRun) process.stdout.write('(nothing to say)\n');
process.exit(0);
