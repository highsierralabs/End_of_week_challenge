// PURPOSE: Tests for the incident log's tool (tools/incident.mjs) and its session hook
//          (.claude/skills/end-of-week-challenge/hooks/incident-hook.mjs). The hook's cases are the
//          traces the Ergosphere run really left (INC-20261205-001: a scratchpad note, a message
//          from another session, a promise for the closeout) and harmless look-alikes.
// USAGE:   node tools/incident.test.mjs
// OUTPUT:  one PASS or FAIL line per case and "ALL PASS" or "SOME FAILED"; exit 0 or 1. It works
//          on copies in a temporary folder and never touches docs/changes/INCIDENTS.md.
// VERSION HISTORY:
//   1.0  2026-12-06  Initial release.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.join(import.meta.dirname, '..');
const HOOK_REL = path.join('.claude', 'skills', 'end-of-week-challenge', 'hooks', 'incident-hook.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eowc-incident-test-'));
const repo = path.join(tmp, 'repo');
const TOOL = path.join(repo, 'tools', 'incident.mjs');
const HOOK = path.join(repo, HOOK_REL);
const LOG = path.join(repo, 'docs', 'changes', 'INCIDENTS.md');
for (const d of [path.dirname(TOOL), path.dirname(HOOK), path.dirname(LOG)]) fs.mkdirSync(d, { recursive: true });
fs.copyFileSync(path.join(root, 'tools', 'incident.mjs'), TOOL);
fs.copyFileSync(path.join(root, HOOK_REL), HOOK);
// The real log's head and table header, without its rows.
const empty = fs.readFileSync(path.join(root, 'docs', 'changes', 'INCIDENTS.md'), 'utf8').split(/\r?\n/).filter((l) => !l.startsWith('| INC-')).join('\n');
const resetLog = () => fs.writeFileSync(LOG, empty);
resetLog();

let all = true;
function report(name, ok, shown) {
  all &&= ok;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `\n     ${String(shown).slice(0, 300).replace(/\n/g, ' ')}`}`);
}
const matches = (expect, out) => (expect instanceof RegExp ? expect.test(out) : expect(out));

// --- the tool --------------------------------------------------------------------------------------
function tool(name, args, expect, status = 0) {
  const r = spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8' });
  const out = `${r.stdout}${r.stderr}`.trim();
  report(`tool: ${name}`, r.status === status && matches(expect, out), `[exit ${r.status}] ${out}`);
}
tool('an empty log passes the check', ['--check'], /^incidents: PASS$/);
tool('add gives the first id of its day', ['add', '--build', 'ergosphere', '--at', '2026-12-05T00:08:00Z', 'Hook misfired | a second orchestrator started'], /^INC-20261205-001$/);
tool('add numbers the next one of that day', ['add', '--at', '2026-12-05T03:00:00Z', 'A stray test process ran for ten hours'], /^INC-20261205-002$/);
tool('an open incident fails the check and is named', ['--check'], /INC-20261205-001 is open \(ergosphere\): Hook misfired \/ a second.*incidents: FAIL$/s, 1);
tool('report closes one', ['report', 'INC-20261205-001', 'Ergosphere README, Build cost notes'], /^INC-20261205-001 reported$/);
tool('fix keeps what the report said', ['fix', 'INC-20261205-001', 'EOWC-CHG-20261206-299'], /^INC-20261205-001 fixed$/);
tool('dismiss closes the other', ['dismiss', 'INC-20261205-002', 'no cost to the build'], /^INC-20261205-002 dismissed$/);
tool('the check passes again', ['--check'], /^incidents: PASS$/);
tool('list shows both with their notes', ['list'], /INC-20261205-001\s+fixed .*\[Ergosphere README, Build cost notes; fixed: EOWC-CHG-20261206-299\]\nINC-20261205-002\s+dismissed/s);
tool('list --open is empty', ['list', '--open'], /^no open incidents$/);
tool('text that is not ASCII is refused', ['add', 'caf\u00e9 fire'], /non-ASCII/, 2);
tool('an unknown id is refused', ['report', 'INC-20990101-001', 'x'], /no incident/, 2);
tool('add without text is refused', ['add'], /usage/, 2);
fs.appendFileSync(LOG, '\n| INC-20261206-001 | 2026-12-06 01:00 | - | Hand-written row | done | x |\n');
tool('a row with an unknown status fails the check', ['--check'], /line \d+ status "done" is not one of.*incidents: FAIL$/s, 1);
resetLog();

// --- the hook --------------------------------------------------------------------------------------
const SILENT = (out) => out === '(nothing to say)' || out === '';
let n = 0;
const session = () => `test-${process.pid}-${++n}`;
function hook(name, input, expect, { live = false } = {}) {
  const r = spawnSync(process.execPath, [HOOK, ...(live ? [] : ['--dry-run'])], { input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8' });
  const out = (r.stdout || '').trim();
  report(`hook: ${name}`, r.status === 0 && matches(expect, out), `[exit ${r.status}] ${out}`);
}
const base = () => ({ session_id: session(), cwd: tmp });
const post = (tool_name, tool_input) => ({ ...base(), hook_event_name: 'PostToolUse', tool_name, tool_input });
const NOTES = 'D:/AppData/Local/Temp/claude/abc/def/scratchpad/orchestrator-notes.md';

hook('the Ergosphere note, a CLOSEOUT line appended to a scratchpad file',
  post('Bash', { command: `tail -5 notes.md; printf '%s\\n' '- CLOSEOUT: Fable fallback hook misfired at 00:03Z on subagent Fable-limit errors; forked headless Opus session briefly launched T26-31 then stopped them, wrote nothing; it ended. Report this.' >> "${NOTES}"` }),
  /"hookEventName":"PostToolUse".*temporary folder/);
hook('an ordinary scratchpad note says nothing',
  post('Bash', { command: `printf '%s\\n' '- Opus: T31 aa53, T29 a197. Ports to 5299. Remaining: T23.' >> "${NOTES}"` }), SILENT);
hook('reading a scratchpad note is not writing one',
  post('Bash', { command: `grep -n CLOSEOUT "${NOTES}" 2>/dev/null` }), SILENT);
hook('PowerShell Add-Content to the temp folder',
  post('PowerShell', { command: `Add-Content -Path "$env:TEMP\\notes.md" -Value 'remember to tell the operator the hook misfired'` }), /temporary folder/);
hook('the Write tool, a note in the scratchpad',
  post('Write', { file_path: NOTES, content: 'T12 done.\nFor the closeout: a stray vitest process ran for ten hours.\n' }), /temporary folder/);
hook('the same words in a tracked plan are fine',
  post('Write', { file_path: 'C:/work/repo/Build/plans/BACKLOG.md', content: 'For the closeout: a stray vitest process ran for ten hours.' }), SILENT);
hook('source code about incident light in the scratchpad is fine',
  post('Edit', { file_path: NOTES.replace('orchestrator-notes.md', 'probe.mjs'), new_string: 'const incident = ray.direction; // incident light' }), SILENT);
hook('a note that already calls the incident tool is fine',
  post('Bash', { command: `node tools/incident.mjs add --build x "hook misfired" && echo 'CLOSEOUT: see INC' >> "${NOTES}"` }), SILENT);

const prompt = (text) => ({ ...base(), hook_event_name: 'UserPromptSubmit', prompt: text });
hook('the fork\'s message to the Ergosphere orchestrator',
  prompt('From the "EOWC Opus fallback" session, a headless Opus fork of your Ergosphere run. This is for your information only. What happened: at 00:03Z the Fable StopFailure hook forked your session on Opus, believing Fable had stopped the main session. It had not. Treat this as a hook misfire worth naming in the closeout: a subagent\'s Fable limit error carries the parent session\'s id.'),
  /"hookEventName":"UserPromptSubmit".*misfire/);
hook('a subagent report about optics says nothing', prompt('T04 done. The disk shader now handles light incident on the photon ring; check:task PASS, 41 tests.'), SILENT);
hook('an operator prompt about the build says nothing', prompt('Continue. Make the tour a bit shorter.'), SILENT);
hook('a QA report naming a leftover process', prompt('QA pass 3: 12 findings below. Also, I found a stray process: vitest has been running since 18:00 and holds two cores.'), /stray process/);

const transcript = path.join(tmp, 'transcript.jsonl');
const setTurnStart = (ms) => fs.writeFileSync(transcript, [
  JSON.stringify({ type: 'user', timestamp: new Date(ms - 60000).toISOString(), message: { role: 'user', content: 'earlier' } }),
  JSON.stringify({ type: 'user', timestamp: new Date(ms).toISOString(), message: { role: 'user', content: 'Another Claude session sent a message' } }),
  JSON.stringify({ type: 'user', timestamp: new Date(ms + 500).toISOString(), message: { role: 'user', content: [{ type: 'tool_result', content: 'ok' }] } }),
].join('\n') + '\n');
const MISFIRE = "A note on a misfire. When the Fable subagents hit their limit, your Fable-fallback hook took it as the main session stopping and forked a headless Opus copy of this session. That copy noticed I was still orchestrating, stopped its builders within a few minutes, wrote nothing, and ended. I'll include this in the closeout.\n\nI've also started the guided tour (T29), the missions (T30) and phone/touch controls (T31) on Opus.";
const stop = (msg, extra = {}) => ({ ...base(), hook_event_name: 'Stop', transcript_path: transcript, stop_hook_active: false, last_assistant_message: msg, ...extra });
const logTime = fs.statSync(LOG).mtimeMs;
setTurnStart(logTime + 2000); // the turn began after the log was last written
hook('the Ergosphere reply holds the stop and quotes the promise', stop(MISFIRE), /"decision":"block".*I'll include this in the closeout/);
hook('the same reply while a stop hook already holds it', stop(MISFIRE, { stop_hook_active: true }), SILENT);
hook('an ordinary progress reply',
  stop("The editor fix is committed as `EOWC-FIX-20261204-161`. New bodies no longer reuse the ID of a star that's being torn apart."), SILENT);
hook('a reply about later build work is not a report', stop('The wave panel is in. I will add the sound unit after the tour lands.'), SILENT);
hook('a promise worded another way', stop('One agent left a vitest process running for hours. I will mention it in the final report.'), /"decision":"block"/);
setTurnStart(logTime - 5000); // the log was written during this turn
hook('the Ergosphere reply after the incident was recorded in the same turn', stop(MISFIRE), SILENT);
setTurnStart(logTime + 2000);
const twice = stop(MISFIRE);
hook('for real: the first time holds the stop', twice, /"decision":"block"/, { live: true });
hook('for real: the same sentence again is let go', twice, SILENT, { live: true });

// A compaction: the first look takes its bearings, the mark brings the reminder back once.
spawnSync(process.execPath, [TOOL, 'add', '--build', 'ergosphere', 'Fallback hook misfired on a subagent limit error'], { encoding: 'utf8' });
const quiet = { ...post('Bash', { command: 'npm run check' }), transcript_path: transcript };
hook('compaction: the first look says nothing', quiet, SILENT, { live: true });
fs.appendFileSync(transcript, JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'working' }] } }) + '\n');
hook('compaction: more transcript without a mark says nothing', quiet, SILENT, { live: true });
fs.appendFileSync(transcript, JSON.stringify({ type: 'system', subtype: 'compact_boundary' }) + '\n' + JSON.stringify({ type: 'user', isCompactSummary: true }) + '\n');
hook('compaction: the mark brings back the rule and the open incident', quiet,
  /"hookEventName":"PostToolUse".*just compacted.*Open now.*INC-\d{8}-001 \(ergosphere\) Fallback hook misfired/s, { live: true });
hook('compaction: only once', quiet, SILENT, { live: true });

hook('an event it does not handle', { ...base(), hook_event_name: 'Notification' }, SILENT);
hook('input that is not JSON', 'garbage', SILENT);

// Clean up: the copies, and what the hook remembered about these test sessions.
fs.rmSync(tmp, { recursive: true, force: true });
const memory = path.join(os.tmpdir(), 'eowc-incident-hook');
try { for (const f of fs.readdirSync(memory)) if (f.startsWith(`test-${process.pid}-`)) fs.rmSync(path.join(memory, f), { force: true }); } catch { /* none kept */ }
console.log(all ? 'ALL PASS' : 'SOME FAILED');
process.exit(all ? 0 : 1);
