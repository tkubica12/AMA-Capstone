"""Read local Copilot telemetry, incrementally cache metrics, render offline HTML.

Only Python's standard library and Node.js (html-docs bundler) are required.
Source databases are opened read-only; prompts, responses and tool arguments
are neither cached nor exported.
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from contextlib import closing, contextmanager
from datetime import datetime, timedelta, timezone
import hashlib
import html
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys

HERE = Path(__file__).resolve().parent
VERSION = 1
PARSER_VERSION = 2
NANO = 1_000_000_000
FIELDS = ("input", "output", "cache_read", "cache_write", "reasoning", "duration_ms", "nano")
EVENT_TYPES = {
    "session.usage_record", "session.usage_checkpoint", "session.shutdown",
    "assistant.turn_start", "assistant.turn_end", "session.start", "session.resume",
    "subagent.started", "subagent.completed", "subagent.failed",
}
TYPE_PATTERN = re.compile(rb'^\s*\{\s*"type"\s*:\s*"([^"]+)"')
CODE_EXTENSIONS = {".py", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".css",
                   ".html", ".bicep", ".tf", ".sql", ".ps1", ".sh"}
CODE_SCOPE = "first-party-v1"


def is_source(path):
    parts = path.replace("\\", "/").split("/")
    if parts[0] in {".design-workbench", "artifacts", "inputs"}:
        return False
    if any(part in {"node_modules", ".venv", "assets", "vendor", "dist", "build"} for part in parts):
        return False
    return (Path(path).suffix.lower() in CODE_EXTENSIONS and
            not path.endswith((".min.js", ".min.css", ".standalone.html")))


def git(root, *args, binary=False):
    return subprocess.check_output(
        ["git", "-C", str(root), "--no-pager", *args],
        text=not binary, encoding=None if binary else "utf-8",
    )


def read_db(path):
    connection = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=30)
    connection.row_factory = sqlite3.Row
    return connection


@contextmanager
def writer_lock(output):
    # OS advisory locks are released after a crash, unlike lock-file existence.
    with (output / "refresh.lock").open("a+b") as lock:
        lock.seek(0, 2)
        if lock.tell() == 0:
            lock.write(b"\0")
            lock.flush()
        lock.seek(0)
        if os.name == "nt":
            import msvcrt
            try:
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            except OSError as error:
                raise RuntimeError("Another refresh owns this output directory.") from error
        else:
            import fcntl
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError as error:
                raise RuntimeError("Another refresh owns this output directory.") from error
        try:
            yield
        finally:
            lock.seek(0)
            if os.name == "nt":
                msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(lock, fcntl.LOCK_UN)


def cache_db(path, root, home):
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    db.executescript("""
        CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, data TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS events (
            sid TEXT NOT NULL, eid TEXT NOT NULL, type TEXT NOT NULL,
            timestamp TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (sid, eid));
        CREATE TABLE IF NOT EXISTS cursors (sid TEXT PRIMARY KEY, data TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS requests (
            sid TEXT NOT NULL, rid INTEGER NOT NULL, data TEXT NOT NULL,
            PRIMARY KEY (sid, rid));
        CREATE TABLE IF NOT EXISTS commits (sha TEXT PRIMARY KEY, data TEXT NOT NULL);
    """)
    identity = json.dumps([VERSION, str(root.resolve()), str(home.resolve())])
    previous = db.execute("SELECT value FROM meta WHERE key='identity'").fetchone()
    if previous and previous[0] != identity:
        db.close()
        raise RuntimeError("Cache version/repository/Copilot home differs. Use a new --output directory.")
    db.execute("INSERT OR REPLACE INTO meta VALUES ('identity',?)", (identity,))
    db.commit()
    return db


def normalized_path(value):
    return str(value or "").replace("\\", "/").rstrip("/").casefold()


def in_root(path, root):
    path, root = normalized_path(path), normalized_path(root)
    return path == root or path.startswith(root + "/")


def repository_name(root):
    remote = git(root, "remote", "get-url", "origin").strip()
    match = re.search(r"(?::|/)([^/:]+/[^/]+?)(?:\.git)?$", remote)
    if not match:
        raise RuntimeError("Cannot determine owner/repository from origin.")
    return match[1]


def discover(db, home, root, repo, warnings):
    sessions = {r["id"]: json.loads(r["data"]) for r in db.execute("SELECT * FROM sessions")}
    current_app = set()
    app_path = home / "data.db"
    if app_path.exists():
        with closing(read_db(app_path)) as app:
            rows = app.execute("""
                SELECT s.*, p.main_repo_path, p.github_owner, p.github_repo,
                       w.name AS workspace_name, w.source_path
                FROM sessions s JOIN workspaces w ON w.session_id=s.id
                JOIN projects p ON p.id=w.project_id
            """)
            for record in rows:
                row = dict(record)
                name = f"{row['github_owner']}/{row['github_repo']}"
                if name.casefold() != repo.casefold() and not in_root(row["main_repo_path"], root):
                    continue
                sid = row["id"]
                current_app.add(sid)
                sessions[sid] = {
                    **sessions.get(sid, {}), "id": sid, "app": True,
                    "name": row["workspace_name"] or row["title"] or sid[:8],
                    "created": row["created_at"], "updated": row["updated_at"],
                    "app_nano": row["total_nano_aiu"],
                    "merge_nano": row["total_agent_merge_nano_aiu"],
                    "location": row["execution_location"] or "unknown",
                    "archived": bool(row["archived_at"]),
                }
    else:
        warnings.append("App data.db is unavailable; app totals cannot be verified.")
    store_path = home / "session-store.db"
    selected = set()
    if store_path.exists():
        with closing(read_db(store_path)) as store:
            for record in store.execute("SELECT id,cwd,repository,created_at,updated_at FROM sessions"):
                row = dict(record)
                if (row["repository"] or "").casefold() != repo.casefold() and not in_root(row["cwd"], root):
                    continue
                sid = row["id"]
                selected.add(sid)
                sessions[sid] = {
                    "id": sid, "name": sid[:8], "created": row["created_at"],
                    "updated": row["updated_at"], **sessions.get(sid, {}),
                    "history": True,
                }
            # Re-read these small numeric rows, including updates to old requests.
            # Absence/deletion at the source does not erase retained local evidence.
            for sid in selected | current_app:
                for row in store.execute("""
                    SELECT id,model,input_tokens,output_tokens,cache_read_tokens,
                           cache_write_tokens,reasoning_tokens,duration_ms,
                           total_nano_aiu,created_at
                    FROM assistant_usage_events WHERE session_id=? ORDER BY id
                """, (sid,)):
                    request = {
                        "model": row["model"], "input": row["input_tokens"],
                        "output": row["output_tokens"], "cache_read": row["cache_read_tokens"],
                        "cache_write": row["cache_write_tokens"], "reasoning": row["reasoning_tokens"],
                        "duration_ms": row["duration_ms"], "nano": row["total_nano_aiu"],
                        "timestamp": row["created_at"],
                    }
                    db.execute("INSERT OR REPLACE INTO requests VALUES (?,?,?)",
                               (sid, row["id"], json.dumps(request)))
    else:
        warnings.append("Historical session-store.db is unavailable.")
    for sid, session in sessions.items():
        session["app_present"] = sid in current_app
        db.execute("INSERT OR REPLACE INTO sessions VALUES (?,?)", (sid, json.dumps(session)))
    db.commit()
    return sessions


def sanitize(event):
    kind, data = event["type"], event.get("data") or {}
    if kind.startswith("subagent."):
        return {
            "agent": event.get("agentId"), "call": data["toolCallId"],
            "duration_ms": data.get("durationMs"), "mode": data.get("executionMode"),
        }
    if kind == "session.usage_record":
        usage = data["usage"]
        billing = usage.get("copilotUsage") or {}
        identity = (usage.get("accounting") or {}).get("usageId") or usage.get("apiCallId")
        # Never retain opaque API identifiers or full token detail payloads.
        return {
            "model": usage.get("model", "unknown"),
            **{name: usage.get(key) for name, key in (
                ("input", "inputTokens"), ("output", "outputTokens"),
                ("cache_read", "cacheReadTokens"), ("cache_write", "cacheWriteTokens"),
                ("reasoning", "reasoningTokens"), ("duration_ms", "duration"))},
            "nano": billing.get("totalNanoAiu"),
            "key": hashlib.sha256(identity.encode()).hexdigest() if identity else event["id"],
            "owner": (usage.get("accounting") or {}).get("sourceSessionId"),
        }
    if kind in {"session.usage_checkpoint", "session.shutdown"}:
        snapshot = data.get("accountingSnapshot") or data
        return {"nano": snapshot.get("totalNanoAiu"), "api_ms": snapshot.get("totalApiDurationMs")}
    if kind in {"session.start", "session.resume"}:
        return {}
    return {"turn": data.get("turnId"), "agent": event.get("agentId")}


def file_anchor(stream, offset):
    stream.seek(0)
    first = stream.read(min(offset, 4096))
    stream.seek(max(0, offset - 4096))
    return hashlib.sha256(first + stream.read(min(offset, 4096))).hexdigest()


def ingest_events(db, sid, path, full=False):
    if not path.exists():
        return {"missing": True, "bytes": 0, "events": 0}
    row = db.execute("SELECT data FROM cursors WHERE sid=?", (sid,)).fetchone()
    cursor = json.loads(row[0]) if row else {}
    before = path.stat()
    offset = cursor.get("offset", 0)
    with path.open("rb") as stream:
        reset = (full or (cursor and cursor.get("parser_version") != PARSER_VERSION) or
                 before.st_size < offset or
                 (cursor and file_anchor(stream, offset) != cursor["anchor"]) or
                 (before.st_size == offset and before.st_mtime_ns != cursor.get("mtime")))
        if reset:
            db.execute("DELETE FROM events WHERE sid=?", (sid,))
            offset = 0
        stream.seek(offset)
        count = 0
        # Stop at the initial snapshot boundary, leaving incomplete JSONL lines
        # untouched for the next refresh rather than dropping in-flight writes.
        while stream.tell() < before.st_size:
            start = stream.tell()
            line = stream.readline()
            if not line.endswith(b"\n") or stream.tell() > before.st_size:
                stream.seek(start)
                break
            match = TYPE_PATTERN.match(line)
            if match:
                kind = match[1].decode("ascii")
                if kind not in EVENT_TYPES:
                    continue
                event = json.loads(line)
            else:
                event = json.loads(line)
                if event["type"] not in EVENT_TYPES:
                    continue
            db.execute("INSERT OR REPLACE INTO events VALUES (?,?,?,?,?)", (
                sid, event["id"], event["type"], event["timestamp"], json.dumps(sanitize(event))))
            count += 1
        end = stream.tell()
        anchor = file_anchor(stream, end)
    db.execute("INSERT OR REPLACE INTO cursors VALUES (?,?)", (
        sid, json.dumps({"offset": end, "anchor": anchor, "mtime": before.st_mtime_ns,
                         "parser_version": PARSER_VERSION})))
    return {"missing": False, "bytes": end - offset, "events": count}


def instant(value):
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed


def week(value):
    day = instant(value).astimezone(timezone.utc).date()
    return (day - timedelta(days=day.weekday())).isoformat()


def signature(request):
    return (request["model"], *(request.get(field) for field in FIELDS))


def reconcile_requests(db, sessions):
    """Prefer ledger timestamps; consume matching historical rows as a multiset."""
    events = defaultdict(list)
    latest = {}
    for row in db.execute(
        "SELECT * FROM events WHERE type='session.usage_record' ORDER BY timestamp,sid,eid"
    ):
        data = json.loads(row["data"])
        previous = latest.get(data["key"])
        # A pending usage can acquire billing later. Keep the latest metrics
        # under its stable identity but preserve the original request time.
        latest[data["key"]] = (
            row["sid"], {**data, "timestamp": previous[1]["timestamp"] if previous else row["timestamp"]})
    for fallback_sid, data in latest.values():
        owner = data.get("owner")
        sid = owner if owner in sessions else fallback_sid
        events[sid].append(data)
    result = {}
    for sid in sessions:
        matched = Counter(signature(r) for r in events[sid])
        requests = list(events[sid])
        unmatched = []
        for row in db.execute("SELECT data FROM requests WHERE sid=? ORDER BY rid", (sid,)):
            data = json.loads(row[0])
            key = signature(data)
            if matched[key]:
                matched[key] -= 1
            else:
                unmatched.append(data)
        for data in unmatched:
            key = signature(data)
            pending_match = next((candidate for candidate, count in matched.items()
                                  if count and candidate[:-1] == key[:-1] and
                                  (candidate[-1] is None or key[-1] is None)), None)
            if pending_match is None:
                requests.append(data)
            else:
                matched[pending_match] -= 1
                if key[-1] is not None:
                    index = next(i for i, request in enumerate(requests)
                                 if signature(request) == pending_match)
                    requests[index] = {**requests[index], **data,
                                       "timestamp": requests[index]["timestamp"]}
        result[sid] = requests
    return result


def interval_seconds(intervals):
    merged = []
    for start, end in sorted(intervals):
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(end, merged[-1][1]))
        else:
            merged.append((start, end))
    return sum((end - start).total_seconds() for start, end in merged)


def subagent_metrics(db):
    runs = {}
    for event in db.execute("SELECT * FROM events WHERE type LIKE 'subagent.%' ORDER BY timestamp,eid"):
        data = json.loads(event["data"])
        key = (data.get("agent"), data["call"])
        run = runs.setdefault(key, {
            "session_id": event["sid"], "agent_id": data.get("agent"),
            "tool_call_id": data["call"], "mode": None, "duration_ms": None,
            "started_at": None, "completed_at": None, "status": "running",
        })
        if event["type"] == "subagent.started":
            run["started_at"] = run["started_at"] or event["timestamp"]
            run["mode"] = data.get("mode") or run["mode"]
        else:
            run["completed_at"] = event["timestamp"]
            run["status"] = "failed" if event["type"] == "subagent.failed" else "completed"
            duration = data.get("duration_ms")
            if duration is not None:
                if duration < 0:
                    raise ValueError(f"Negative subagent duration: {data['call']}")
                # Replayed history and cumulative updates are not new executions.
                run["duration_ms"] = max(run["duration_ms"] or 0, duration)
    for run in runs.values():
        if run["duration_ms"] is None and run["started_at"] and run["completed_at"]:
            duration = (instant(run["completed_at"]) - instant(run["started_at"])).total_seconds() * 1000
            if duration < 0:
                raise ValueError(f"Subagent completion precedes start: {run['tool_call_id']}")
            run["duration_ms"] = duration
    return {
        "runtime_seconds": sum(run["duration_ms"] or 0 for run in runs.values()) / 1000,
        "count": len(runs),
        "background_count": sum(run["mode"] == "background" for run in runs.values()),
        "sync_count": sum(run["mode"] == "sync" for run in runs.values()),
        "missing_duration": sum(run["duration_ms"] is None for run in runs.values()),
        "runs": list(runs.values()),
    }


def aggregate(db, sessions):
    requests = reconcile_requests(db, sessions)
    models, weeks = defaultdict(Counter), defaultdict(Counter)
    rows, all_intervals = [], []
    total, unallocated, unknown_billing, open_turns, summed_turns = 0, 0, 0, 0, 0
    errors = 0
    seen_turn_events = set()
    seen_accounting_events = set()
    for sid, session in sorted(sessions.items(), key=lambda item: item[1]["created"]):
        items = requests[sid]
        detail_nano = sum(r["nano"] or 0 for r in items)
        candidates = [detail_nano] if any(r["nano"] is not None for r in items) else []
        if session.get("app_nano") is not None:
            candidates.append(session["app_nano"] + (session.get("merge_nano") or 0))
        turns, intervals = {}, []
        for event in db.execute("SELECT * FROM events WHERE sid=? ORDER BY timestamp,eid", (sid,)):
            data = json.loads(event["data"])
            kind = event["type"]
            if kind in {"session.usage_checkpoint", "session.shutdown"}:
                if data["nano"] is not None and event["eid"] not in seen_accounting_events:
                    candidates.append(data["nano"])
                seen_accounting_events.add(event["eid"])
                if kind == "session.shutdown":
                    turns.clear()
            elif kind in {"session.start", "session.resume"}:
                turns.clear()
            elif kind in {"assistant.turn_start", "assistant.turn_end"}:
                if data.get("agent") is not None:
                    continue
                if event["eid"] in seen_turn_events:
                    continue
                seen_turn_events.add(event["eid"])
                if kind == "assistant.turn_start":
                    turns[data["turn"]] = instant(event["timestamp"])
                    continue
                start = turns.pop(data["turn"], None)
                end = instant(event["timestamp"])
                if start is not None and end >= start:
                    intervals.append((start, end))
                elif start is not None:
                    errors += 1
        open_turns += len(turns)
        busy = interval_seconds(intervals)
        summed_turns += busy
        all_intervals.extend(intervals)
        known = max(candidates) if candidates else None
        residual = (known or 0) - detail_nano
        total += known or 0
        unallocated += residual
        for request in items:
            model = models[request["model"]]
            bucket = weeks[week(request["timestamp"])]
            model["requests"] += 1
            bucket["requests"] += 1
            for field in FIELDS:
                value = request.get(field)
                if value is not None:
                    if value < 0:
                        raise ValueError(f"Negative telemetry metric {sid}/{field}")
                    model[field] += value
                    model[f"{field}_reported"] += 1
                    bucket[field] += value
                    bucket[f"{request['model']}:{field}"] += value
            if request.get("nano") is None:
                unknown_billing += 1
        rows.append({
            **session, "nano": known, "detail_nano": detail_nano, "unallocated": residual,
            "requests": len(items), "busy_seconds": busy,
            "first_request": min((r["timestamp"] for r in items), default=None),
            "last_request": max((r["timestamp"] for r in items), default=None),
        })
    subagents = subagent_metrics(db)
    return {
        "total_nano": total, "unallocated_nano": unallocated,
        "unknown_billing_requests": unknown_billing, "open_turns": open_turns,
        "summed_turn_seconds": summed_turns, "busy_seconds": interval_seconds(all_intervals),
        "subagents": subagents,
        "agent_runtime_seconds": summed_turns + subagents["runtime_seconds"],
        "invalid_intervals": errors,
        "models": dict(models), "weeks": dict(sorted(weeks.items())),
        "sessions": sorted(rows, key=lambda s: s["created"]), "requests": sum(len(r) for r in requests.values()),
    }


def commit_metrics(db, root):
    # Full reachable SHA inventory is cheap; immutable per-commit diffs are cached.
    reachable = git(root, "rev-list", "HEAD").splitlines()
    existing = {r["sha"]: json.loads(r["data"]) for r in db.execute("SELECT * FROM commits")}
    new = 0
    for sha in reachable:
        if existing.get(sha, {}).get("source_scope") == CODE_SCOPE:
            continue
        timestamp = git(root, "show", "-s", "--format=%cI", sha).strip()
        diff = git(root, "diff-tree", "--root", "--no-commit-id", "--numstat", "-z",
                   "-r", "--no-renames", sha)
        added = deleted = files = binaries = 0
        source_added = source_deleted = source_files = 0
        for line in diff.split("\0"):
            parts = line.split("\t", 2)
            if len(parts) != 3:
                continue
            add, remove, path = parts
            files += 1
            if add == "-":
                binaries += 1
            else:
                added += int(add)
                deleted += int(remove)
                if is_source(path):
                    source_added += int(add)
                    source_deleted += int(remove)
                    source_files += 1
        data = {"sha": sha, "timestamp": timestamp, "added": added, "deleted": deleted,
                "files": files, "binaries": binaries, "source_added": source_added,
                "source_deleted": source_deleted, "source_files": source_files,
                "source_scope": CODE_SCOPE}
        db.execute("INSERT OR REPLACE INTO commits VALUES (?,?)", (sha, json.dumps(data)))
        new += int(sha not in existing)
    keep = set(reachable)
    commits = [json.loads(r["data"]) for r in db.execute("SELECT * FROM commits") if r["sha"] in keep]
    return commits, new


def line_metrics(root):
    # HEAD, not working files: avoid generated/untracked data and concurrent edits.
    tree = git(root, "ls-tree", "-r", "-z", "HEAD", binary=True)
    blobs = []
    for entry in tree.split(b"\0"):
        if not entry:
            continue
        metadata, raw_path = entry.split(b"\t", 1)
        mode, kind, sha = metadata.split()
        path = raw_path.decode("utf-8", errors="replace")
        if mode not in {b"100644", b"100755"} or kind != b"blob":
            continue
        if not is_source(path):
            continue
        blobs.append((sha, path))
    # One cat-file process; filenames never become shell syntax.
    payload = b"".join(sha + b"\n" for sha, _ in blobs)
    result = subprocess.run(["git", "-C", str(root), "cat-file", "--batch"],
                            input=payload, stdout=subprocess.PIPE, check=True).stdout
    index = total = files = 0
    by_extension = Counter()
    for _, path in blobs:
        end = result.index(b"\n", index)
        size = int(result[index:end].split()[-1])
        data = result[end + 1:end + 1 + size]
        index = end + size + 2
        if b"\0" in data:
            continue
        lines = data.count(b"\n") + int(bool(data) and not data.endswith(b"\n"))
        total += lines
        files += 1
        by_extension[Path(path).suffix.lower()] += lines
    return {"lines": total, "files": files, "extensions": dict(by_extension), "scope": CODE_SCOPE}


def number(value, decimals=0):
    return f"{value:,.{decimals}f}"


def escape(value):
    return html.escape(str(value), quote=True)


def table(headers, rows):
    return '<div class="table-wrap"><table><thead><tr>' + "".join(
        f'<th scope="col">{escape(h)}</th>' for h in headers
    ) + "</tr></thead><tbody>" + "".join(
        "<tr>" + "".join(f"<td>{escape(v)}</td>" for v in row) + "</tr>" for row in rows
    ) + "</tbody></table></div>"


def chart(labels, values, caption, *, line=False, unit="", value_scale=1):
    if not labels:
        return f'<figure class="chart"><figcaption>{escape(caption)}</figcaption><p>No data</p></figure>'
    plots = list(values.items()) if isinstance(values, dict) else [(None, values)]
    if any(len(points) != len(labels) for _, points in plots):
        raise ValueError("Chart series length differs from its labels.")
    width, height, left, bottom, top = 960, 260, 76, 215, 25
    maximum = max((value for _, points in plots for value in points), default=0) or 1
    step = (width - left - 12) / len(labels)
    content = []
    for fraction in (0, .5, 1):
        y = bottom - (bottom - top) * fraction
        content.append(f'<path class="grid" d="M{left},{y}H{width}"/>'
                       f'<text x="{left-10}" y="{y+4}" text-anchor="end">{number(maximum*fraction, 1)}</text>')
    every = max(1, (len(labels) + 9) // 10)
    for i, label in enumerate(labels):
        x = left + step * (i + .5)
        if i % every == 0:
            content.append(f'<text x="{x}" y="{bottom+24}" text-anchor="middle">{escape(label[5:])}</text>')
    legend = []
    for series_index, (name, values) in enumerate(plots):
        content.append(f'<g class="chart-series" data-series="{series_index}" '
                       f'data-name="{escape(name if name is not None else caption)}">')
        color = f"var(--series-{series_index % 4})" if name is not None else "var(--accent)"
        dash = ' stroke-dasharray="7 4"' if series_index >= 4 else ""
        points = []
        for i, (label, value) in enumerate(zip(labels, values)):
            x, y = left + step * (i + .5), bottom - (bottom - top) * value / maximum
            title = escape(f"{name + ' · ' if name else ''}{label}: {number(value, 2)}")
            metadata = f'data-label="{escape(label)}" data-value="{value * value_scale}"'
            if line:
                points.append(f"{x:.2f},{y:.2f}")
                content.append(f'<circle class="chart-point" {metadata} cx="{x}" cy="{y}" r="3" '
                               f'fill="{color}"><title>{title}</title></circle>')
            else:
                content.append(f'<rect class="bar chart-point" {metadata} x="{x-step*.32:.2f}" y="{y:.2f}" '
                               f'width="{step*.64:.2f}" height="{bottom-y:.2f}"><title>{title}</title></rect>')
        if line:
            content.append(f'<polyline class="line" style="stroke:{color}"{dash} points="{" ".join(points)}"/>')
        if name is not None:
            legend.append(f'<button type="button" data-series="{series_index}" disabled aria-pressed="false">'
                          f'<i aria-hidden="true" style="border-color:{color};'
                          f'border-top-style:{"dashed" if dash else "solid"}"></i>{escape(name)}</button>')
        content.append("</g>")
    legend_markup = '<div class="chart-legend">' + "".join(legend) + "</div>" if legend else ""
    return (f'<figure class="chart" data-unit="{escape(unit or caption)}"><svg viewBox="0 0 {width} {height}" role="img" '
            f'aria-label="{escape(caption)}">{"".join(content)}</svg>'
            f'<figcaption>{escape(caption)}</figcaption>'
            f'{legend_markup}</figure>')


def card(key, title, body):
    return f"""<article class="card" id="card-{key}" data-open>
      <h3 class="card-head"><button type="button" class="card-toggle" aria-expanded="true">
      <span class="card-num" aria-hidden="true"></span><span class="card-titles">
      <span class="card-title">{escape(title)}</span></span><span class="card-mark" aria-hidden="true"></span>
      </button></h3><div class="card-body">{body}</div></article>"""


def chapter(key, label, content):
    return f'<section class="chapter" id="ch-{key}"><h2 class="chapter-label">{escape(label)}</h2>{content}</section>'


def complete_weeks(weeks):
    if not weeks:
        return []
    start, end = instant(min(weeks)), instant(max(weeks))
    return [(start + timedelta(weeks=i)).date().isoformat()
            for i in range((end - start).days // 7 + 1)]


def metric_grid(metrics, extra_class=""):
    return f'<div class="metrics {extra_class}">' + "".join(
        f'<div class="metric"><span>{escape(label)}</span><strong>{escape(value)}</strong>'
        f'<small>{escape(note)}</small></div>' for label, value, note in metrics
    ) + "</div>"


def render(report):
    totals = report["usage"]
    models = sorted(totals["models"].items(), key=lambda item: -item[1]["nano"])
    tokens = sum(m["input"] + m["output"] for _, m in models)
    tokens_reported = any(m["input_reported"] or m["output_reported"] for _, m in models)
    sessions = totals["sessions"]
    subagents = totals["subagents"]
    metrics = [
        ("AI credits", number(totals["total_nano"] / NANO, 1), "Total consumption"),
        ("Tokens", number(tokens / 1e9, 2) + "B" if tokens_reported else "Unknown", "Input + output"),
        ("Session runtime", number(totals["summed_turn_seconds"] / 3600, 1) + " h", "Sum across sessions"),
        ("Agent runtime", number(totals["agent_runtime_seconds"] / 3600, 1) + " h",
         f'+{number(subagents["runtime_seconds"]/3600, 1)} h subagents'),
        ("Sessions", number(len(sessions)), f'{number(subagents["count"])} subagent runs'),
        ("Model calls", number(totals["requests"]), f'{len(models)} models'),
    ]
    hero = metric_grid(metrics)
    labels = complete_weeks(totals["weeks"])
    weekly = [totals["weeks"].get(label, Counter()) for label in labels]
    cumulative, running = [], 0
    for item in weekly:
        running += item["nano"] / NANO
        cumulative.append(running)
    trends = card("weekly", "Weekly AI credits consumption",
                  chart(labels, [w["nano"]/NANO for w in weekly], "AI credits / week", unit="AI credits") +
                  chart(labels, cumulative, "Cumulative AI credits", line=True, unit="AI credits"))
    model_rows = [
        (name, number(m["nano"]/NANO, 1) if m["nano_reported"] else "Unknown",
         number(m["requests"]), *(
             number(m[f]) if m[f"{f}_reported"] else "Unknown"
             for f in ("input", "output", "cache_read", "cache_write", "reasoning")),
         number(m["duration_ms"]/3600000, 2) if m["duration_ms_reported"] else "Unknown")
        for name, m in models
    ]
    if totals["unallocated_nano"]:
        model_rows.append(("Unallocated", number(totals["unallocated_nano"]/NANO, 1),
                           "-", "-", "-", "-", "-", "-", "-"))
    model_body = table(
        ["Model", "AI credits", "Calls", "Input", "Output", "Cache read", "Cache write", "Reasoning", "API h"],
        model_rows)
    names = sorted(totals["models"])
    model_charts = (
        chart(labels, {name: [w[f"{name}:nano"]/NANO for w in weekly] for name in names},
              "Weekly AI credits by model", line=True, unit="AI credits") +
        chart(labels, {name: [(w[f"{name}:input"]+w[f"{name}:output"])/1e6 for w in weekly]
                       for name in names}, "Weekly tokens by model · millions", line=True,
              unit="tokens", value_scale=1e6))
    commits = report["commits"]
    git_weeks = defaultdict(Counter)
    for commit in commits:
        bucket = git_weeks[week(commit["timestamp"])]
        bucket["commits"] += 1
        for field in ("added", "deleted", "files", "binaries", "source_added", "source_deleted", "source_files"):
            bucket[field] += commit[field]
    git_labels = complete_weeks(git_weeks)
    code = report["code"]
    git_body = metric_grid([
        ("Commits", number(len(commits)), "Git HEAD"),
        ("Source lines", number(code["lines"]), f'{number(code["files"])} source files'),
    ], "metrics--git") + chart(
        git_labels, [git_weeks[w]["commits"] for w in git_labels], "Weekly commits", unit="commits")
    period = (sessions[0]["created"][:10] + " – " + report["generated_at"][:10]) if sessions else "No sessions"
    updated = instant(report["generated_at"]).strftime("%Y-%m-%d %H:%M UTC")
    return f"""<div class="doc">
    <header class="doc-header" id="opening"><p class="eyebrow">REPOSITORY ANALYTICS</p>
    <h1>Copilot usage</h1><p class="subtitle">{escape(report["repository"])} · {escape(period)}</p>
    <p class="source-note">Updated {escape(updated)}</p>{hero}</header><main>
    {chapter("time", "Consumption", trends)}
    {chapter("models", "Models", card("models", "Model usage", model_body) + card("mix", "Model trends", model_charts))}
    {chapter("work", "Code", card("git", "Commits & source lines", git_body))}
    </main></div>"""


def atomic_text(path, text):
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(text, encoding="utf-8")
    temporary.replace(path)


def refresh(args):
    root = Path(git(args.repo, "rev-parse", "--show-toplevel").strip())
    repo = repository_name(root)
    output = args.output or root / "artifacts" / "copilot-usage"
    output.mkdir(parents=True, exist_ok=True)
    home = args.copilot_home
    warnings = []
    with writer_lock(output), closing(cache_db(output / "cache.sqlite", root, home)) as db:
        sessions = discover(db, home, root, repo, warnings)
        for warning in warnings:
            print(f"Source warning: {warning}", file=sys.stderr)
        if not sessions:
            raise RuntimeError("No matching local sessions found; refusing to publish an empty success report.")
        source = Counter()
        for sid in sessions:
            path = home / "session-state" / sid / "events.jsonl"
            print(f"Reading {sid[:8]} ({path.stat().st_size/1e6:.1f} MB)" if path.exists()
                  else f"Retaining cached metrics for {sid[:8]} (no event file)", flush=True)
            with db:
                info = ingest_events(db, sid, path, args.full)
            source["bytes_read"] += info["bytes"]
            source["events_read"] += info["events"]
            source["missing_files"] += int(info["missing"])
        usage = aggregate(db, sessions)
        commits, source["new_commits"] = commit_metrics(db, root)
        head = git(root, "rev-parse", "HEAD").strip()
        cached_code = db.execute("SELECT value FROM meta WHERE key=?", ("code:" + head,)).fetchone()
        code = json.loads(cached_code[0]) if cached_code else {}
        if code.get("scope") != CODE_SCOPE:
            code = line_metrics(root)
        db.execute("INSERT OR REPLACE INTO meta VALUES (?,?)", ("code:" + head, json.dumps(code)))
        db.commit()
        report = {
            "schema": VERSION, "repository": repo, "head": head,
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "source": dict(source), "warnings": warnings, "usage": usage,
            "commits": commits, "code": code,
        }
        source_path = output / "report.html"
        # Relative asset links work from any --output directory.
        template = (HERE / "report.template.html").read_text(encoding="utf-8")
        document = re.sub(r"<!-- REPORT START -->.*?<!-- REPORT END -->",
                          lambda _: render(report), template, flags=re.S)
        document = document.replace('href="assets/', f'href="{escape(os.path.relpath(HERE / "assets", output).replace(os.sep, "/"))}/')
        document = document.replace('src="assets/', f'src="{escape(os.path.relpath(HERE / "assets", output).replace(os.sep, "/"))}/')
        document = document.replace('href="report.css"', f'href="{escape(os.path.relpath(HERE / "report.css", output).replace(os.sep, "/"))}"')
        document = document.replace('src="report.js"', f'src="{escape(os.path.relpath(HERE / "report.js", output).replace(os.sep, "/"))}"')
        license_text = (HERE / "assets" / "LICENSE").read_text(encoding="utf-8")
        document = document.replace("</body>", f"<!--\n{license_text}\n-->\n</body>")
        atomic_text(source_path, document)
        temporary_export = output / "report.standalone.tmp.html"
        subprocess.run(["node", str(HERE / "assets" / "bundle.js"),
                        str(source_path), str(temporary_export)], check=True)
        temporary_export.replace(output / "report.standalone.html")
        atomic_text(output / "metrics.json", json.dumps(report, ensure_ascii=False, indent=2))
        print(f"Report: {output / 'report.standalone.html'}")
        print(f"AI credits: {usage['total_nano']/NANO:.3f}; "
              f"unallocated: {usage['unallocated_nano']/NANO:.3f}; "
              f"read: {source['bytes_read']/1e6:.2f} MB")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=HERE.parent.parent)
    parser.add_argument("--copilot-home", type=Path, default=Path(
        os.environ.get("COPILOT_HOME", Path.home() / ".copilot")))
    parser.add_argument("--output", type=Path)
    parser.add_argument("--full", action="store_true", help="Re-read complete existing JSONL ledgers.")
    args = parser.parse_args()
    try:
        refresh(args)
    except (OSError, sqlite3.Error, ValueError, KeyError, RuntimeError, subprocess.SubprocessError) as error:
        print(f"Refresh failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
