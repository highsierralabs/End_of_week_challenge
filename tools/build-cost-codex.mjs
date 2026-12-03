// PURPOSE: Sum what a Codex session spent on a build, for the Codex skill's build cost: tokens per
//          agent and per model, and the account's weekly meter, from Codex's own session records
//          (the rollout files under $CODEX_HOME/sessions, by default ~/.codex/sessions). The agents
//          are the main session and every thread that shares its session id: subagents and the
//          approval reviewer. Each API response is counted once, by its response id. Only counts and
//          timestamps are read; no session text is printed.
// USAGE:   node tools/build-cost-codex.mjs <main rollout .jsonl> [--until <ISO time>] [--sessions <dir>]
//          node tools/build-cost-codex.mjs --find [<text>] [--until <ISO time>] [--sessions <dir>]
//            --find     use the most recently written main-session rollout that contains <text>
//                       (default "end-of-week-challenge"); it prints which file and when that session
//                       started, so the caller can check it is its own
//            --until    leave out anything later (conversation after the section was written)
//            --sessions where the rollout files are (default $CODEX_HOME/sessions or ~/.codex/sessions)
// OUTPUT:  a Markdown table per agent and model, totals per model, the main session's span and the
//          weekly meter at the first and last reading. Exit 1 when the records hold no token usage:
//          the rollout format is Codex's own and undocumented, so a change in it fails loudly.
//          No dollar cost: Codex does not meter one. The meter is recorded in whole percent.
// VERSION HISTORY:
//   1.0  2026-12-03  Initial release. Read from rollouts written by Codex Desktop 0.171.0-alpha.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
const until = option('--until');
const sessionsDir = option('--sessions') ?? join(process.env.CODEX_HOME ?? join(homedir(), '.codex'), 'sessions');
const findAt = args.indexOf('--find');
const find = findAt >= 0 ? (args.splice(findAt, 1), args[0] && !args[0].endsWith('.jsonl') ? args.shift() : 'end-of-week-challenge') : null;
const usage = 'usage: node tools/build-cost-codex.mjs <rollout.jsonl> | --find [<text>]  [--until <ISO time>] [--sessions <dir>]';

const fail = (msg) => { console.error(msg); process.exit(1); };
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const events = (p) => readFileSync(p, 'utf8').split('\n').filter(Boolean)
  .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const metaOf = (p) => { try { return JSON.parse(readFileSync(p, 'utf8').split('\n', 1)[0]).payload ?? {}; } catch { return {}; } };

if (!existsSync(sessionsDir)) fail(`no Codex sessions folder at ${sessionsDir}\n${usage}`);
const rollouts = walk(sessionsDir).filter((f) => /rollout-.*\.jsonl$/.test(f));

let mainPath = args[0];
if (find) {
  const mains = rollouts.filter((f) => { const m = metaOf(f); return !m.parent_thread_id && m.thread_source !== 'guardian_review'; })
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  mainPath = mains.find((f) => readFileSync(f, 'utf8').includes(find));
  if (!mainPath) fail(`no main-session rollout in ${sessionsDir} contains "${find}"`);
  console.log(`found ${mainPath}\nthat session started ${metaOf(mainPath).timestamp}\n`);
}
if (!mainPath) fail(usage);

const session = metaOf(mainPath).session_id ?? metaOf(mainPath).id;
if (!session) fail(`${mainPath} has no session_meta line`);
const threads = rollouts.filter((f) => metaOf(f).session_id === session);

function scan(path) {
  const ev = events(path).filter((e) => !until || !e.timestamp || e.timestamp <= until);
  const meta = ev.find((e) => e.type === 'session_meta')?.payload ?? {};
  const modelOfTurn = new Map();
  const efforts = new Set();
  for (const e of ev) {
    if (e.type !== 'turn_context') continue;
    modelOfTurn.set(e.payload.turn_id, e.payload.model);
    if (e.payload.effort) efforts.add(e.payload.effort);
  }
  // One record per API response; key on its response id so a repeated record is counted once.
  const responses = new Map();
  for (const e of ev) {
    if (e.type !== 'token_usage_record' || !e.payload?.usage) continue;
    const p = e.payload;
    const model = modelOfTurn.get(p.turn_id) ?? [...modelOfTurn.values()].at(-1) ?? '?';
    responses.set(p.response_id ?? `${p.turn_id}#${e.ordinal}`, { model, u: p.usage, t: e.timestamp });
  }
  const byModel = new Map();
  let first = null;
  let last = null;
  for (const { model, u, t } of responses.values()) {
    const g = byModel.get(model) ?? { responses: 0, input: 0, cached: 0, output: 0, reasoning: 0 };
    g.responses++;
    g.input += u.input_tokens ?? 0;
    g.cached += u.cached_input_tokens ?? 0;
    g.output += u.output_tokens ?? 0;
    g.reasoning += u.reasoning_output_tokens ?? 0;
    byModel.set(model, g);
    if (!first || t < first) first = t;
    if (!last || t > last) last = t;
  }
  const meters = ev.filter((e) => e.type === 'event_msg' && e.payload?.type === 'token_count' && e.payload.rate_limits)
    .flatMap((e) => ['primary', 'secondary'].map((k) => e.payload.rate_limits[k]).filter(Boolean)
      .map((w) => ({ t: e.timestamp, plan: e.payload.rate_limits.plan_type, ...w })));
  const sub = meta.source?.subagent;
  const name = meta.thread_source === 'guardian_review' ? 'Approval reviewer'
    : meta.parent_thread_id ? `Subagent ${String(sub && typeof sub === 'object' ? Object.values(sub).find((v) => typeof v === 'string') ?? '' : '').trim() || String(meta.id).slice(-8)}`
      : 'Main session';
  return { name, isMain: !meta.parent_thread_id && meta.thread_source !== 'guardian_review', start: ev[0]?.timestamp, byModel, first, last, efforts, meters };
}

const scanned = threads.map(scan).sort((a, b) => (b.isMain - a.isMain) || String(a.first).localeCompare(String(b.first)));
const main = scanned.find((t) => t.isMain);
if (!main || !main.byModel.size) fail(`no token_usage_record entries in ${mainPath}${until ? ` up to ${until}` : ''}: has the rollout format changed?`);

const n = (v) => v.toLocaleString('en-US');
const span = (a, b) => (a && b ? `${Math.round((new Date(b) - new Date(a)) / 60000)} min` : '');
const totals = new Map();
console.log('| Agent | Model | Effort | API responses | Input, uncached | Input, cached | Output (of it reasoning) | First to last response |');
console.log('|---|---|---|---:|---:|---:|---:|---:|');
for (const t of scanned) {
  for (const [model, g] of t.byModel) {
    console.log(`| ${t.name} | \`${model}\` | ${[...t.efforts].join(', ')} | ${n(g.responses)} | ${n(g.input - g.cached)} | ${n(g.cached)} | ${n(g.output)} (${n(g.reasoning)}) | ${span(t.first, t.last)} |`);
    const s = totals.get(model) ?? { responses: 0, input: 0, cached: 0, output: 0, reasoning: 0 };
    for (const k of Object.keys(s)) s[k] += g[k];
    totals.set(model, s);
  }
}
for (const [model, g] of totals) {
  console.log(`| **All agents** | \`${model}\` | | ${n(g.responses)} | ${n(g.input - g.cached)} | ${n(g.cached)} | ${n(g.output)} (${n(g.reasoning)}) | |`);
}
const end = until ?? main.last;
console.log(`\nmain session: started ${main.start}, counted to ${end} (${span(main.start, end)}); ${scanned.length} thread(s) share its session id`);
const windows = [...new Set(scanned.flatMap((t) => t.meters.map((m) => m.window_minutes)))];
if (!windows.length) console.log('meter: no rate-limit readings in these records');
for (const w of windows) {
  const ms = scanned.flatMap((t) => t.meters).filter((m) => m.window_minutes === w).sort((a, b) => a.t.localeCompare(b.t));
  const a = ms[0];
  const b = ms.at(-1);
  const label = w === 10080 ? 'weekly' : `${w}-minute`;
  console.log(`meter, ${label} window, plan ${a.plan ?? '?'}: ${a.used_percent}% at ${a.t}, ${b.used_percent}% at ${b.t}; resets ${b.resets_at ? new Date(b.resets_at * 1000).toISOString() : '?'} (whole percent only)`);
}
