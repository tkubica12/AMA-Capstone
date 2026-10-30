import importlib.util
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location("refresh", Path(__file__).with_name("refresh.py"))
refresh = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(refresh)


class UsageTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.db = refresh.cache_db(self.root / "cache.sqlite", self.root, self.root / "home")
        self.events = self.root / "events.jsonl"

    def tearDown(self):
        self.db.close()
        self.temporary.cleanup()

    def append(self, kind, data, eid, timestamp="2026-10-12T12:00:00Z", partial=False, agent=None):
        with self.events.open("ab") as stream:
            stream.write(json.dumps({
                "type": kind, "id": eid, "timestamp": timestamp, "data": data,
                **({"agentId": agent} if agent is not None else {}),
            }).encode() + (b"" if partial else b"\n"))

    def usage(self, eid="u1", amount=100, **extra):
        return {
            "model": "model-a", "inputTokens": 1000, "outputTokens": 100,
            "cacheReadTokens": 800, "cacheWriteTokens": 100, "reasoningTokens": 50,
            "duration": 2000, "copilotUsage": {"totalNanoAiu": amount},
            "accounting": {"usageId": eid}, **extra,
        }

    def sessions(self):
        return {"s": {"id": "s", "created": "2026-10-01", "app_nano": 500, "merge_nano": 10}}

    def ingest(self, sid="s"):
        return refresh.ingest_events(self.db, sid, self.events)

    def test_append_refresh_and_partial_line(self):
        self.append("session.usage_record", {"usage": self.usage()}, "1")
        self.append("user.message", {"content": "MUST NOT BE CACHED"}, "private")
        self.assertEqual(self.ingest()["events"], 1)
        original = refresh.aggregate(self.db, self.sessions())
        self.assertEqual(self.ingest()["bytes"], 0)
        self.assertEqual(refresh.aggregate(self.db, self.sessions()), original)
        refresh.ingest_events(self.db, "s", self.events, full=True)
        self.assertEqual(refresh.aggregate(self.db, self.sessions()), original)
        self.append("session.usage_record", {"usage": self.usage("u2")}, "2", partial=True)
        self.assertEqual(self.ingest()["events"], 0)
        with self.events.open("ab") as stream:
            stream.write(b"\n")
        self.assertEqual(self.ingest()["events"], 1)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM events").fetchone()[0], 2)
        self.assertNotIn("MUST NOT BE CACHED", str(self.db.execute("SELECT data FROM events").fetchall()))

    def test_rewrite_truncate_and_missing_source(self):
        self.append("session.usage_record", {"usage": self.usage()}, "1")
        self.ingest()
        self.events.write_bytes(b"")
        self.append("session.usage_record", {"usage": self.usage("u2", 900)}, "2")
        self.ingest()
        requests = refresh.reconcile_requests(self.db, self.sessions())
        self.assertEqual([r["nano"] for r in requests["s"]], [900])
        self.events.unlink()
        self.assertTrue(self.ingest()["missing"])
        self.assertEqual(len(refresh.reconcile_requests(self.db, self.sessions())["s"]), 1)

    def test_ledger_db_overlap_multiset_and_model_changes(self):
        for i in range(2):
            self.append("session.usage_record", {"usage": self.usage(f"u{i}")}, str(i))
        self.append("session.usage_record", {"usage": self.usage("b", model="model-b")}, "b")
        self.ingest()
        base = refresh.sanitize({"type": "session.usage_record", "id": "1", "data": {"usage": self.usage()}})
        base["timestamp"] = "2026-10-19T13:00:00Z"  # Database import may be delayed.
        for i in range(3):
            self.db.execute("INSERT INTO requests VALUES (?,?,?)", ("s", i, json.dumps(base)))
        result = refresh.aggregate(self.db, self.sessions())
        self.assertEqual(result["requests"], 4)  # Two ledger + one unmatched DB + model-b.
        self.assertEqual(result["total_nano"], 510)  # App + merge; not 510 + details.
        self.assertEqual(result["unallocated_nano"], 110)
        self.assertEqual(result["models"]["model-a"]["nano"], 300)
        self.assertEqual(result["models"]["model-b"]["nano"], 100)
        self.assertEqual(result["weeks"]["2026-10-12"]["nano"], 300)
        self.assertEqual(result["weeks"]["2026-10-19"]["nano"], 100)

    def test_usage_id_dedup_and_owner_for_copied_history(self):
        self.append("session.usage_record", {"usage": self.usage(
            accounting={"usageId": "same-request", "sourceSessionId": "original"})}, "1")
        self.ingest("s")
        self.ingest("original")
        sessions = {**self.sessions(), "original": {"id": "original", "created": "2026-09-01"}}
        requests = refresh.reconcile_requests(self.db, sessions)
        self.assertEqual(len(requests["s"]), 0)
        self.assertEqual(len(requests["original"]), 1)

    def test_no_billing_is_unknown_not_free_or_multiplier(self):
        usage = self.usage()
        usage.pop("copilotUsage")
        usage["cost"] = 999
        self.append("session.usage_record", {"usage": usage}, "1")
        self.ingest()
        result = refresh.aggregate(self.db, {"s": {"id": "s", "created": "2026-10-01"}})
        self.assertIsNone(result["sessions"][0]["nano"])
        self.assertEqual(result["unknown_billing_requests"], 1)
        self.assertEqual(result["total_nano"], 0)

    def test_usage_billing_can_complete_later_without_double_counting(self):
        pending = self.usage(amount=None)
        self.append("session.usage_record", {"usage": pending}, "first")
        self.ingest()
        self.append("session.usage_record", {"usage": self.usage(amount=300)}, "completion",
                    "2026-10-13T12:00:00Z")
        self.ingest()
        requests = refresh.reconcile_requests(self.db, self.sessions())["s"]
        self.assertEqual(len(requests), 1)
        self.assertEqual(requests[0]["nano"], 300)
        self.assertEqual(requests[0]["timestamp"], "2026-10-12T12:00:00Z")

    def test_pending_database_row_matches_billed_ledger_and_reverse(self):
        self.append("session.usage_record", {"usage": self.usage(amount=300)}, "1")
        self.ingest()
        data = refresh.sanitize({"type": "session.usage_record", "id": "1",
                                 "data": {"usage": self.usage(amount=None)}})
        data["timestamp"] = "2026-10-13T12:00:00Z"
        self.db.execute("INSERT INTO requests VALUES ('s',1,?)", (json.dumps(data),))
        requests = refresh.reconcile_requests(self.db, self.sessions())["s"]
        self.assertEqual([(r["nano"], r["timestamp"]) for r in requests],
                         [(300, "2026-10-12T12:00:00Z")])
        self.db.execute("DELETE FROM events")
        self.events.write_bytes(b"")
        self.append("session.usage_record", {"usage": self.usage(amount=None)}, "1")
        self.ingest()
        data["nano"] = 400
        self.db.execute("UPDATE requests SET data=?", (json.dumps(data),))
        requests = refresh.reconcile_requests(self.db, self.sessions())["s"]
        self.assertEqual([(r["nano"], r["timestamp"]) for r in requests],
                         [(400, "2026-10-12T12:00:00Z")])

    def test_intervals_overlap_checkpoint_and_open_turn(self):
        self.append("assistant.turn_start", {"turnId": "t"}, "start", "2026-10-12T12:00:00Z")
        self.append("session.usage_checkpoint", {"totalNanoAiu": 600}, "cp", "2026-10-12T12:00:05Z")
        self.append("assistant.turn_end", {"turnId": "t"}, "end", "2026-10-12T12:00:10Z")
        self.ingest()
        # A fork replays the same event identities; must not double-count work.
        self.ingest("fork")
        self.events.write_bytes(b"")
        self.append("assistant.turn_start", {"turnId": "other"}, "o-start", "2026-10-12T12:00:05Z")
        self.append("assistant.turn_end", {"turnId": "other"}, "o-end", "2026-10-12T12:00:15Z")
        self.append("assistant.turn_start", {"turnId": "open"}, "open", "2026-10-12T12:00:20Z")
        self.ingest("other")
        sessions = {**self.sessions(), "fork": {"created": "2026-10-13"},
                    "other": {"created": "2026-10-01"}}
        result = refresh.aggregate(self.db, sessions)
        self.assertEqual(result["summed_turn_seconds"], 20)
        self.assertEqual(result["busy_seconds"], 15)
        self.assertEqual(result["open_turns"], 1)
        # A copied checkpoint is not a second bill.
        self.assertEqual(result["total_nano"], 600)

    def test_partial_week_fill_and_utc_boundary(self):
        self.assertEqual(refresh.week("2026-10-19T00:30:00+02:00"), "2026-10-12")
        self.assertEqual(refresh.complete_weeks({"2026-10-05": {}, "2026-10-19": {}}),
                         ["2026-10-05", "2026-10-12", "2026-10-19"])

    def test_anchor_changes_force_rebuild(self):
        self.append("session.usage_record", {"usage": self.usage()}, "1")
        self.ingest()
        self.events.write_bytes(self.events.read_bytes().replace(b"model-a", b"model-b"))
        self.ingest()
        self.assertEqual(refresh.reconcile_requests(self.db, self.sessions())["s"][0]["model"], "model-b")

    def test_invalid_json_and_negative_metrics_fail_explicitly(self):
        self.events.write_bytes(b'{"type":"session.usage_record",BROKEN}\n')
        with self.assertRaises(json.JSONDecodeError):
            self.ingest()
        self.events.write_bytes(b"")
        self.append("session.usage_record", {"usage": self.usage(amount=-1)}, "bad")
        self.ingest()
        with self.assertRaises(ValueError):
            refresh.aggregate(self.db, self.sessions())

    def test_concise_english_report_escapes_content_and_omits_internal_sections(self):
        report = {
            "usage": refresh.aggregate(self.db, self.sessions()),
            "source": {"missing_files": 0, "bytes_read": 0, "events_read": 0, "new_commits": 0},
            "commits": [], "code": {"lines": 0, "files": 0, "extensions": {}},
            "head": "abc", "generated_at": "2026-10-30", "repository": "<script>alert(1)</script>",
            "warnings": ["<img src=x>"],
        }
        report["usage"]["sessions"][0]["name"] = "<script>BAD</script>"
        document = refresh.render(report)
        self.assertNotIn("<script>", document)
        self.assertIn("&lt;script&gt;alert(1)&lt;/script&gt;", document)
        self.assertNotIn("BAD", document)
        self.assertNotIn("fetch(", document)
        self.assertEqual(document.count("<h1>"), 1)
        self.assertEqual(document.count('class="card"'), 4)
        for removed in ("card-time", "card-sessions", "card-method", "takeaway", "disclaimer",
                        "data.db", "cache.sqlite", "Source warning", "Čas", "Pokrytí"):
            self.assertNotIn(removed, document)
        for label in ("Session runtime", "Agent runtime", "Weekly AI credits consumption",
                      "Model usage", "Weekly tokens by model", "Commits &amp; source lines"):
            self.assertIn(label, document)

    def test_parent_hour_plus_three_half_hour_subagents_is_150_minutes(self):
        self.append("assistant.turn_start", {"turnId": "parent"}, "p1", "2026-10-12T12:00:00Z")
        for index in range(3):
            agent = f"agent-{index}"
            self.append("subagent.started", {"toolCallId": agent, "executionMode": "background"},
                        f"s-{index}", "2026-10-12T12:05:00Z", agent=agent)
            self.append("assistant.turn_start", {"turnId": agent}, f"t-{index}",
                        "2026-10-12T12:05:00Z", agent=agent)
            self.append("assistant.turn_end", {"turnId": agent}, f"e-{index}",
                        "2026-10-12T12:35:00Z", agent=agent)
            self.append("subagent.completed", {"toolCallId": agent, "durationMs": 1_800_000},
                        f"c-{index}", "2026-10-12T12:35:00Z", agent=agent)
        self.append("assistant.turn_end", {"turnId": "parent"}, "p2", "2026-10-12T13:00:00Z")
        self.ingest()
        self.ingest("fork")
        sessions = {**self.sessions(), "fork": {"created": "2026-10-13"}}
        result = refresh.aggregate(self.db, sessions)
        self.assertEqual(result["summed_turn_seconds"], 3600)
        self.assertEqual(result["subagents"]["runtime_seconds"], 5400)
        self.assertEqual(result["subagents"]["background_count"], 3)
        self.assertEqual(result["subagents"]["count"], 3)
        self.assertEqual(result["agent_runtime_seconds"], 9000)

    def test_subagent_failed_reported_duration_and_open_run(self):
        self.append("subagent.failed", {"toolCallId": "failed", "durationMs": 4000}, "f", agent="failed")
        self.append("subagent.started", {"toolCallId": "open", "executionMode": "sync"}, "s", agent="open")
        self.ingest()
        metrics = refresh.subagent_metrics(self.db)
        self.assertEqual(metrics["runtime_seconds"], 4)
        self.assertEqual(metrics["missing_duration"], 1)
        self.assertEqual(metrics["sync_count"], 1)

    def test_subagent_timestamp_fallback_and_cumulative_update(self):
        self.append("subagent.started", {"toolCallId": "a"}, "s", "2026-10-12T12:00:00Z", agent="a")
        self.append("subagent.completed", {"toolCallId": "a"}, "e", "2026-10-12T12:01:00Z", agent="a")
        self.ingest()
        self.assertEqual(refresh.subagent_metrics(self.db)["runtime_seconds"], 60)
        self.append("subagent.completed", {"toolCallId": "a", "durationMs": 90_000},
                    "update", "2026-10-12T12:02:00Z", agent="a")
        self.ingest()
        self.assertEqual(refresh.subagent_metrics(self.db)["runtime_seconds"], 90)
        self.assertEqual(refresh.subagent_metrics(self.db)["count"], 1)

    def test_parser_upgrade_backfills_agent_scope_without_new_output_directory(self):
        self.append("assistant.turn_start", {"turnId": "t"}, "a", agent="child")
        self.ingest()
        cursor = json.loads(self.db.execute("SELECT data FROM cursors WHERE sid='s'").fetchone()[0])
        cursor.pop("parser_version")
        self.db.execute("UPDATE cursors SET data=?", (json.dumps(cursor),))
        self.db.execute("UPDATE events SET data='{\"turn\":\"t\"}'")
        self.assertGreater(self.ingest()["bytes"], 0)
        data = json.loads(self.db.execute("SELECT data FROM events").fetchone()[0])
        self.assertEqual(data["agent"], "child")
        self.assertEqual(self.ingest()["bytes"], 0)

    def test_model_lines_share_scale_and_have_distinct_colors_and_legends(self):
        chart = refresh.chart(["2026-10-05", "2026-10-12"],
                              {"a": [0, 100], "b": [0, 50]}, "Weekly tokens", line=True)
        self.assertEqual(chart.count("<polyline"), 2)
        self.assertIn("var(--series-0)", chart)
        self.assertIn("var(--series-1)", chart)
        self.assertIn("25.00", chart)
        self.assertIn("120.00", chart)
        self.assertIn("chart-legend", chart)
        with self.assertRaises(ValueError):
            refresh.chart(["2026-10-05"], {"a": [0, 100]}, "Mismatch", line=True)
        uneven = refresh.chart(["2026-10-05", "2026-10-12", "2026-10-19"],
                                {"a": [10, 20, 30], "b": [0, 10, 20]},
                                "Three weeks, two models", line=True)
        positions = [float(x) for x in re.findall(r'cx="([\d.]+)"', uneven)]
        self.assertEqual(len(positions), 6)
        self.assertLess(max(positions), 960)

    def test_chart_interaction_metadata_escapes_names_and_keeps_full_token_values(self):
        chart = refresh.chart(["2026-10-05"], {'<model "a">': [1.234567]},
                              "Weekly tokens", line=True, unit="tokens", value_scale=1e6)
        self.assertIn('data-name="&lt;model &quot;a&quot;&gt;"', chart)
        self.assertIn('data-label="2026-10-05"', chart)
        self.assertIn('data-value="1234567.0"', chart)
        self.assertIn('data-unit="tokens"', chart)
        self.assertIn('disabled aria-pressed="false"', chart)
        self.assertIn("<title>", chart)
        bars = refresh.chart(["2026-10-05"], [12], "Weekly commits", unit="commits")
        self.assertIn('class="bar chart-point"', bars)
        self.assertIn('data-value="12"', bars)

    def test_git_immutable_cache_and_head_not_dirty_worktree(self):
        repo = self.root / "repo"
        repo.mkdir()
        def git(*args):
            return subprocess.check_output(["git", "-C", str(repo), *args], text=True)
        git("init", "--quiet")
        (repo / "a.py").write_text("one\n", encoding="utf-8")
        git("add", "a.py")
        git("-c", "user.name=Test", "-c", "user.email=test@example.invalid",
            "commit", "--quiet", "-m", "one")
        commits, new = refresh.commit_metrics(self.db, repo)
        self.assertEqual((len(commits), new, commits[0]["added"]), (1, 1, 1))
        (repo / "a.py").write_text("one\ntwo\n", encoding="utf-8")
        self.assertEqual(refresh.line_metrics(repo)["lines"], 1)
        self.assertEqual(refresh.commit_metrics(self.db, repo)[1], 0)

    def test_source_scope_excludes_prototypes_evidence_and_vendored_assets(self):
        self.assertTrue(refresh.is_source("apps/carbon-harbor/src/app.mjs"))
        self.assertTrue(refresh.is_source("tools/copilot-usage/refresh.py"))
        self.assertTrue(refresh.is_source("tests/test_a.py"))
        for path in (".design-workbench/recovery/app.mjs", "artifacts/app.mjs",
                     "inputs/example.py", "tools/copilot-usage/assets/article.js",
                     "dist/app.js", "apps/test/bundle.min.js", "docs/page.standalone.html",
                     "README.md", "package-lock.json"):
            self.assertFalse(refresh.is_source(path), path)

    def test_discovery_updates_old_app_sessions_and_retains_deletions(self):
        home = self.root / "home"
        home.mkdir()
        app = sqlite3.connect(home / "data.db")
        app.executescript("""
            CREATE TABLE projects (id,main_repo_path,github_owner,github_repo);
            CREATE TABLE workspaces (session_id,project_id,name,source_path);
            CREATE TABLE sessions (
                id,title,created_at,updated_at,total_nano_aiu,total_agent_merge_nano_aiu,
                execution_location,archived_at);
            INSERT INTO projects VALUES ('p','elsewhere','owner','repo');
            INSERT INTO workspaces VALUES ('s','p','A session',NULL);
            INSERT INTO sessions VALUES ('s','Title','2026-01-01','2026-10-01',100,0,'local','2026-10-02');
        """)
        app.commit()
        first = refresh.discover(self.db, home, self.root, "owner/repo", [])
        self.assertTrue(first["s"]["archived"])
        app.execute("UPDATE sessions SET total_nano_aiu=300")
        app.commit()
        second = refresh.discover(self.db, home, self.root, "owner/repo", [])
        self.assertEqual(second["s"]["app_nano"], 300)
        app.execute("DELETE FROM sessions")
        app.commit()
        app.close()
        retained = refresh.discover(self.db, home, self.root, "owner/repo", [])
        self.assertEqual(retained["s"]["app_nano"], 300)
        self.assertFalse(retained["s"]["app_present"])


if __name__ == "__main__":
    unittest.main()
