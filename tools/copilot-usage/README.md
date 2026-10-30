# Local Copilot usage report

From the repository root, with Python 3.11+ and Node.js installed:

```powershell
python tools\copilot-usage\refresh.py
Start-Process artifacts\copilot-usage\report.standalone.html
```

The same refresh command works for sessions open for several days. No skill,
login, network request, package installation, background server or task scheduler
is needed. Opening/reloading the HTML does **not** collect new data; run the
command first. The report is Read-only in the html-docs sense (not a slide deck),
with light/dark, four accent choices, collapsible sections, and PDF printing.
PDF defaults to light independently of the screen theme.

The visible report is deliberately concise and English: overview metrics, weekly
consumption, model totals, two multi-series model line charts, and commit/source
line visuals. Model colors are shared between the two line charts; chart-only
multi-color encoding is intentional. Session lists, diagnostics, methodology,
coverage warnings and the closing statement are not rendered. Their underlying
records remain in `metrics.json`, the cache and this documentation.

Hover or tap a chart for weekly values and a crosshair. Model legends highlight
their series on hover/focus; click to pin, click again or press Escape to clear.
Focus a chart and use Left/Right or Home/End to inspect weeks with the keyboard.
Token tooltips show full token counts even when the axis uses millions.
Interactions run locally without dependencies; no-JavaScript and printed charts
remain static, with every series visible.

## Files and privacy

Implementation, template, styles, tests and the unchanged MIT html-docs runtime
are versioned here. All collected/generated data live in the gitignored
`artifacts\copilot-usage\`:

| File | Purpose |
|---|---|
| `report.standalone.html` | Portable, offline, single-file report; open this |
| `report.html` | Generated linked-assets source; regenerate, do not edit |
| `metrics.json` | Structured snapshot with source coverage and session totals |
| `cache.sqlite` | Numeric request/event ledger, cursors and immutable git metrics |
| `refresh.lock` | OS-managed single-writer lock; not a running service |

The collector reads `%COPILOT_HOME%` or `%USERPROFILE%\.copilot`:
`data.db`, `session-store.db`, and matching `session-state\<id>\events.jsonl`.
Both source databases are opened in SQLite read-only mode; the app can stay open.
Internal local schemas are not a supported public API: incompatible schema
changes fail explicitly rather than publishing a misleading zero report.

No prompts, responses, tool arguments, credentials or opaque API IDs are retained.
Only selected usage/turn metadata are read into the cache. Raw JSONL files may be
large: the first refresh scans them, but ignores irrelevant event bodies. Report
HTML and cache still contain private usage data, repository/session names and
timestamps. Keep them local unless intentionally sharing. The HTML has no
analytics, remote fonts, CDNs, network assets or runtime fetches.

## Incremental behavior

- Discover **all** matching app/catalog and historical sessions on every refresh,
  including archived sessions. Match exact `owner/repo` or the repository path
  and descendants; do not match arbitrary path substrings.
- Always re-read the app's small cumulative counters and historical numeric
  request rows, including updates to old rows. Do not use session creation time
  or a single maximum session ID as a high-water mark.
- For each JSONL file, resume at the last complete newline. An incomplete
  in-flight event is retried next time. Persist offsets only in the same SQLite
  transaction as the corresponding events.
- Detect truncation, changed first/last 4 KB at the saved boundary and same-size
  rewrites. Rebuild that file's derived events on detection. Arbitrary in-place
  changes in the middle of a growing file are not guaranteed detectable; use
  `--full` after unusual manual log edits/repairs.
- A parser-version upgrade automatically replays existing logs once to backfill
  newly collected fields/events; it preserves cached historical request rows,
  session totals and immutable git data. Normal incremental operation resumes
  afterward, with the same output directory.
- Retain already captured session totals and request metrics when the original
  session disappears. This is not a backup of whole conversations. A full rebuild
  of an existing rewritten ledger replaces its derived event rows.
- Cache immutable diffs by git SHA and source-line counts by HEAD. Only commits
  reachable from the current HEAD contribute, so switching branches does not
  double-count cached history. No git state is changed.
- Serialize refresh writers with an OS lock. Publish the standalone report by
  atomic replacement only after bundling succeeds.

```powershell
# Re-scan existing event files; keep cached immutable git history.
python tools\copilot-usage\refresh.py --full

# Explicit local store/output, useful for a restored backup.
python tools\copilot-usage\refresh.py --copilot-home D:\copilot-backup --output D:\private-report
```

Cache identity binds the schema version, repository root and Copilot home.
Use a different output directory for another source/root. Do not delete the
existing cache casually: it may be the only retained metrics of deleted sessions.
There is no automatic cloud fetch, source purge or scheduled refresh.

## What the numbers mean

**Credits.** `totalNanoAiu / 1e9`, not `cost`/request multiplier, not a price
estimated from today's model rates. Per session, take the maximum observed
cumulative app/checkpoint total and itemized request sum, not their sum. The app
agent-merge counter augments only its own cumulative counter. Any difference
without itemized evidence goes into **unallocated**, not the selected session
model or session creation week. This is local evidence, **not an invoice** or a
guarantee that all historical work has survived.

**Detail deduplication.** Ledger `usageId` is hashed and deduplicated globally.
Accounting `sourceSessionId` owns the usage when available, including copied
histories. A later billing update to the same usage identity replaces its metrics,
not its original request timestamp. Historical DB rows are reconciled as a multiset against ledger rows
by model + all five token counters + duration + nano-AIU. Distinct identical
requests retain their multiplicity. A matching pending/billed pair with one
missing credit amount uses the known amount rather than counting a second call.
This avoids overlap on versions represented
in the current sources, but cannot prove identity if upstream counters change
semantics; coverage/reconciliation gaps remain in the JSON snapshot. Legacy DB timestamps can
be ingestion/import times. Model selection on a session is never used to assign
all its spend.

**Tokens.** Input + output are the main volume metric. Cache-read/write and
reasoning are reported separately and must not be added again: they can already
be included in input/output. Missing counters are not evidence of zero use.

**Session runtime.** Sum completed root `assistant.turn_start/end` intervals across
sessions, including app child sessions already in the catalog. Agent-scoped turns
(`agentId`) are excluded here. Replayed turn IDs are deduplicated. Within a session,
overlapping root intervals are merged; across sessions they add, even in parallel.
A checkpoint does not end a turn; restart or shutdown does. Open turns do not grow
with wall clock. These intervals include tools and waiting inside turns, not the
idle lifetime between session creation and its last edit. The union across sessions
remains an internal diagnostic only.

**Agent runtime.** Session runtime **plus** the sum of subagent lifecycle durations.
Collect `subagent.started/completed/failed`, scoped by `agentId` and `toolCallId`.
Prefer reported `durationMs`; use paired lifecycle timestamps if duration is absent.
Deduplicate copied history and use the maximum for cumulative updates to the same
execution identity. Both sync/background workers and nested worker lifecycles
contribute separately; do not merge parallel workers with the parent or each other.
One parent hour plus three 30-minute workers is 150 agent-minutes. Failed runs with
reported durations contribute; still-open runs without a duration remain unknown.
Mode counts, per-run evidence and missing-duration counts remain in the JSON.
Historical work without lifecycle evidence cannot be reconstructed from API
duration alone. API duration stays a separate internal/model-table statistic.

**Scope.** The app catalog and historical local store are a union, not the same
population. Older sessions no longer present in the app can lack proof of App
versus CLI origin; the JSON retains those provenance flags. Remote/cloud usage
may lack local itemized records. Missing sessions/credits are reported as
unknown, not free.

**Git.** Current HEAD history, committer timestamps, UTC Monday weeks. Root commits
are included; merge commits count as commits with no direct diff. Renames are
delete+add. Path touches are not unique files; binary changes lack line counts.
Physical source lines are counted in selected code extensions in committed HEAD,
including comments/blanks, tests and tooling. The same source filter applies to
source diffs: exclude root `.design-workbench`, `artifacts`, `inputs`, directories
assets/vendor/build/dist/node_modules/.venv, minified/standalone outputs, lockfiles
and prose. Raw whole-tree churn is retained only in JSON because retained design
experiments and evidence otherwise swamp the code changes. This is a transparent size indicator,
not authoritative SLOC, quality, ROI, or attribution of git changes to Copilot.
Uncommitted work, other branches and inaccessible/deleted history are excluded.

## Verification

```powershell
python -m unittest discover -s tools\copilot-usage -p "test_*.py" -v
node tools\copilot-usage\assets\sync-head.js --check tools\copilot-usage\report.template.html

# Existing repository browser dependencies; no additional install needed.
$env:PLAYWRIGHT_MODULE = (Resolve-Path tools\ui-framework-tools\node_modules\playwright).Path
node tools\copilot-usage\assets\validate.js artifacts\copilot-usage\report.standalone.html
node --test tools\copilot-usage\test_charts.mjs
```

Edit `report.template.html`, `report.css`, `report.js` and Python rendering logic, not the
generated output or shared runtime. Regenerate the standalone after edits.
