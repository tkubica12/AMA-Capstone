"""One transaction for domain events, projections, inbox and business work intents."""

from __future__ import annotations

import json
import sqlite3
import struct
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, TypeVar
from uuid import uuid4

from .domain import (
    IMPORTERS,
    SYSTEM_SCOPE,
    DomainError,
    canonical,
    digest,
    fold,
    importer_of,
    now,
    partition_name,
    require,
    valid_partition,
)
from .telemetry import remember_delivery_trace

T = TypeVar("T")
SCOPES = IMPORTERS
DEFINITIONS = {
    "control": "scope VARCHAR(80) NOT NULL PRIMARY KEY, revision INT NOT NULL",
    "streams": "scope VARCHAR(80) NOT NULL,id VARCHAR(160) NOT NULL,revision INT NOT NULL,"
    "body NVARCHAR(MAX) NOT NULL,PRIMARY KEY(scope,id)",
    "events": "id VARCHAR(36) NOT NULL PRIMARY KEY,scope VARCHAR(80) NOT NULL,stream VARCHAR(160) NOT NULL,"
    "seq INT NOT NULL,kind VARCHAR(60) NOT NULL,body NVARCHAR(MAX) NOT NULL,"
    "known_at VARCHAR(32) NOT NULL,UNIQUE(scope,stream,seq)",
    "outbox": "id VARCHAR(160) NOT NULL PRIMARY KEY,scope VARCHAR(80) NOT NULL,target VARCHAR(40) NOT NULL,"
    "body NVARCHAR(MAX) NOT NULL,published INT NOT NULL,attempts INT NOT NULL,"
    "error NVARCHAR(MAX),dead INT NOT NULL,created_at VARCHAR(32) NOT NULL",
    "inbox": "scope VARCHAR(80) NOT NULL,consumer VARCHAR(40) NOT NULL,id VARCHAR(160) NOT NULL,"
    "PRIMARY KEY(scope,consumer,id)",
    "effects": "id VARCHAR(160) NOT NULL PRIMARY KEY,scope VARCHAR(80) NOT NULL,digest VARCHAR(64) NOT NULL,"
    "body NVARCHAR(MAX) NOT NULL",
    "operations": "scope VARCHAR(80) NOT NULL,id VARCHAR(160) NOT NULL,input_hash VARCHAR(64) NOT NULL,"
    "input_body NVARCHAR(MAX) NOT NULL,"
    "status VARCHAR(24) NOT NULL,body NVARCHAR(MAX),claimed_at VARCHAR(32) NOT NULL,"
    "attempts INT NOT NULL,PRIMARY KEY(scope,id)",
    "counters": "id VARCHAR(80) NOT NULL PRIMARY KEY,used INT NOT NULL",
}


class Connection:
    def __init__(self, raw: Any):
        self.raw = raw

    def query(self, sql: str, params: tuple = ()) -> list[dict]:
        results = self.result_sets(sql, params)
        return results[0] if results else []

    def result_sets(self, sql: str, params: tuple = ()) -> list[list[dict]]:
        cursor = self.raw.cursor()
        try:
            cursor.execute(sql, params)
            results = []
            while True:
                if cursor.description is not None:
                    names = [column[0] for column in cursor.description]
                    results.append([dict(zip(names, row, strict=True)) for row in cursor.fetchall()])
                if not hasattr(cursor, "nextset") or not cursor.nextset():
                    return results
        finally:
            cursor.close()


class Store:
    def __init__(
        self, file: str | Path | None = None, *, server: str = "", database: str = "", credential=None
    ):
        self.sql, self.server, self.database, self.credential = bool(server), server, database, credential
        self.file = Path(file or "var/carbonharbor.sqlite")
        if not self.sql:
            self.file.parent.mkdir(parents=True, exist_ok=True)

    @contextmanager
    def connection(self, *, autocommit: bool = False) -> Iterator[Connection]:
        if self.sql:
            import pyodbc

            token = self.credential.get_token("https://database.windows.net/.default").token.encode(
                "utf-16-le"
            )
            raw = pyodbc.connect(
                f"Driver={{ODBC Driver 18 for SQL Server}};Server=tcp:{self.server},1433;"
                f"Database={self.database};Encrypt=yes;TrustServerCertificate=no;Connection Timeout=30;",
                attrs_before={1256: struct.pack(f"<I{len(token)}s", len(token), token)},
                autocommit=autocommit,
            )
        else:
            raw = sqlite3.connect(self.file, timeout=30, isolation_level=None)
            raw.execute("PRAGMA busy_timeout=30000")
        try:
            yield Connection(raw)
        finally:
            raw.close()

    def initialize(self) -> None:
        with self.connection() as connection:
            if not self.sql:
                connection.query("PRAGMA journal_mode=WAL")
            for table, definition in DEFINITIONS.items():
                ledger = " WITH (LEDGER = ON (APPEND_ONLY = ON))" if table == "events" else ""
                ddl = (
                    f"IF OBJECT_ID('{table}','U') IS NULL CREATE TABLE dbo.{table} ({definition}){ledger}"
                    if self.sql
                    else f"CREATE TABLE IF NOT EXISTS {table} ({definition.replace('NVARCHAR(MAX)', 'TEXT')})"
                )
                connection.query(ddl)
            if self.sql:
                ledger_type = connection.query(
                    "SELECT ledger_type FROM sys.tables WHERE object_id=OBJECT_ID(N'dbo.events')"
                )
                require(
                    ledger_type and ledger_type[0]["ledger_type"] == 3,
                    "EVENT_LEDGER_REQUIRED",
                    "Business events require an append-only SQL ledger. Recreate the disposable database; "
                    "an existing regular table cannot be converted.",
                )
                connection.query(
                    "IF NOT EXISTS(SELECT 1 FROM events WHERE scope='system' AND stream='ledger' AND seq=1) "
                    "INSERT INTO events(id,scope,stream,seq,kind,body,known_at) "
                    "VALUES(?,'system','ledger',1,'LedgerInitialized',?,?)",
                    (str(uuid4()), canonical({"epoch": str(uuid4())}), now()),
                )
            else:
                for operation in ("UPDATE", "DELETE"):
                    connection.query(
                        f"CREATE TRIGGER IF NOT EXISTS events_no_{operation.lower()} BEFORE {operation} "
                        "ON events BEGIN SELECT RAISE(ABORT,'APPEND_ONLY_EVENTS'); END"
                    )
                connection.query(
                    "CREATE TRIGGER IF NOT EXISTS events_no_replace BEFORE INSERT ON events "
                    "WHEN EXISTS(SELECT 1 FROM events WHERE id=NEW.id OR "
                    "(scope=NEW.scope AND stream=NEW.stream AND seq=NEW.seq)) "
                    "BEGIN SELECT RAISE(ABORT,'APPEND_ONLY_EVENTS'); END"
                )
            connection.raw.commit()

    @contextmanager
    def transaction(self, scope: str) -> Iterator[Transaction]:
        require(
            scope == SYSTEM_SCOPE or valid_partition(scope), "IMPORTER_SCOPE", "Unknown importer scope.", 403
        )
        with self.connection() as connection:
            if self.sql:
                connection.query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE")
                connection.query(
                    "IF NOT EXISTS(SELECT 1 FROM control WITH (UPDLOCK,HOLDLOCK) WHERE scope=?) "
                    "INSERT INTO control(scope,revision) VALUES(?,0)",
                    (scope, scope),
                )
                connection.query(
                    "SELECT revision FROM control WITH (UPDLOCK,HOLDLOCK) WHERE scope=?", (scope,)
                )
            else:
                connection.query("BEGIN IMMEDIATE")
                connection.query("INSERT OR IGNORE INTO control(scope,revision) VALUES(?,0)", (scope,))
            transaction = Transaction(self, connection, scope)
            try:
                yield transaction
                if transaction.changed:
                    connection.query("UPDATE control SET revision=revision+1 WHERE scope=?", (scope,))
                connection.raw.commit()
            except BaseException:
                connection.raw.rollback()
                raise

    def write(
        self, scope: str, callback: Callable[[Transaction], T], delivery: tuple[str, str] | None = None
    ) -> T | dict:
        with self.transaction(scope) as transaction:
            if delivery:
                consumer, identifier = delivery
                if transaction.query(
                    "SELECT id FROM inbox WHERE scope=? AND consumer=? AND id=?",
                    (scope, consumer, identifier),
                ):
                    return {"duplicate": True}
            result = callback(transaction)
            if delivery:
                transaction.query("INSERT INTO inbox(scope,consumer,id) VALUES(?,?,?)", (scope, *delivery))
            return result

    def read(self, scope: str, identifier: str) -> dict | None:
        with self.connection() as connection:
            rows = connection.query(
                "SELECT revision,body FROM streams WHERE scope=? AND id=?", (scope, identifier)
            )
        return {**json.loads(rows[0]["body"]), "revision": rows[0]["revision"]} if rows else None

    def list(self, scope: str, prefix: str = "shipment/") -> list[dict]:
        with self.transaction(scope) as transaction:
            return transaction.list(prefix)

    def epoch(self, importer: str) -> dict:
        """The importer's current data epoch. Every read and write of business data uses its partition."""
        require(importer in SCOPES, "IMPORTER_SCOPE", "Unknown importer scope.", 403)
        state = self.read(SYSTEM_SCOPE, f"epoch/{importer}")
        if not state:
            return {"importer": importer, "epoch": 0, "partition": importer, "startedAt": None}
        return {
            "importer": importer,
            "epoch": state["epoch"],
            "partition": state["partition"],
            "startedAt": state["at"],
        }

    def partition(self, importer: str) -> str:
        return self.epoch(importer)["partition"]

    def reset(self, importer: str, expected: int, actor: str) -> dict:
        """Start a new empty data epoch. Nothing is deleted; earlier epochs stay in the append-only history."""
        require(importer in SCOPES, "IMPORTER_SCOPE", "Unknown importer scope.", 403)
        require(
            type(expected) is int and expected >= 0,
            "EPOCH_REQUIRED",
            "Name the current demo epoch so a repeated click cannot reset twice.",
        )
        with self.transaction(SYSTEM_SCOPE) as transaction:
            current = transaction.get(f"epoch/{importer}")
            epoch = current.get("epoch", 0)
            require(
                epoch == expected,
                "STALE_EPOCH",
                "The demo was already started fresh. Reload to see the current empty state.",
                409,
            )
            data = {
                "importer": importer,
                "epoch": epoch + 1,
                "partition": partition_name(importer, epoch + 1),
                "previousPartition": current.get("partition", importer),
                "actor": actor,
                "at": now(),
                "retention": "Nothing was deleted. Earlier epochs stay in the append-only event history.",
            }
            transaction.append(f"epoch/{importer}", "DemoEpochStarted", data, current["revision"])
        return data

    def demo_faults(self, scope: str) -> list[str]:
        state = self.read(scope, "demo/faults") if valid_partition(scope) else None
        return list((state or {}).get("faults", []))

    def history(self, scope: str, stream: str) -> list[dict]:
        with self.connection() as connection:
            rows = connection.query(
                "SELECT id,seq,kind,body,known_at FROM events WHERE scope=? AND stream=? ORDER BY seq",
                (scope, stream),
            )
        return [
            {
                "id": row["id"],
                "seq": row["seq"],
                "type": row["kind"],
                "data": json.loads(row["body"]),
                "knownAt": row["known_at"],
            }
            for row in rows
        ]

    def pending(self, limit: int = 20) -> list[dict]:
        require(isinstance(limit, int) and 1 <= limit <= 200, "OUTBOX_CAP", "Invalid outbox read bound.")
        with self.connection() as connection:
            select = f"SELECT TOP ({limit})" if self.sql else "SELECT"
            suffix = "" if self.sql else f" LIMIT {limit}"
            rows = connection.query(
                f"{select} * FROM outbox WHERE published=0 AND dead=0 ORDER BY created_at,id{suffix}"
            )
        return [{**row, "body": json.loads(row["body"])} for row in rows]

    def published(self, identifier: str) -> None:
        with self.connection() as connection:
            connection.query("UPDATE outbox SET published=1,error=NULL WHERE id=?", (identifier,))
            connection.raw.commit()

    def failed(self, identifier: str, error: Exception) -> None:
        with self.connection() as connection:
            connection.query(
                "UPDATE outbox SET attempts=attempts+1,error=? WHERE id=?", (str(error)[:2000], identifier)
            )
            connection.query("UPDATE outbox SET dead=1 WHERE id=? AND attempts>=5", (identifier,))
            connection.raw.commit()

    def operation(self, scope: str, identifier: str) -> dict | None:
        with self.connection() as connection:
            rows = connection.query("SELECT * FROM operations WHERE scope=? AND id=?", (scope, identifier))
        return {**rows[0], "body": json.loads(rows[0]["body"]) if rows[0]["body"] else None} if rows else None

    def redrive(self, scope: str, identifier: str, actor: str, reason: str) -> dict:
        with self.transaction(scope) as transaction:
            rows = transaction.query(
                "SELECT dead,published,attempts,error FROM outbox WHERE scope=? AND id=?", (scope, identifier)
            )
            require(rows, "NOT_FOUND", "Delivery not found in this importer.", 404)
            prior = rows[0]
            require(
                prior["dead"] == 1 and prior["published"] == 0,
                "DELIVERY_NOT_DEAD",
                "Only a dead unpublished delivery can be explicitly redriven.",
                409,
            )
            transaction.append(
                "delivery/" + digest(identifier),
                "OutboxRedriven",
                {
                    "deliveryId": identifier,
                    "actor": actor,
                    "reason": reason,
                    "at": now(),
                    "priorAttempts": prior["attempts"],
                    "priorError": prior["error"],
                },
            )
            transaction.query(
                "UPDATE outbox SET dead=0,attempts=0,error=NULL WHERE scope=? AND id=?", (scope, identifier)
            )
        return {
            "redriven": identifier,
            "qualification": "Original payload and instance ID retained; not a new AI attempt.",
        }

    def claim(
        self,
        scope: str,
        identifier: str,
        inputs: Any,
        *,
        cap: int = 500,
        validate: Callable[[Transaction], None] | None = None,
    ) -> dict:
        with self.transaction(scope) as transaction:
            if validate is not None:
                validate(transaction)
            rows = transaction.query("SELECT * FROM operations WHERE scope=? AND id=?", (scope, identifier))
            input_hash = digest(inputs)
            if rows:
                prior = rows[0]
                require(
                    prior["input_hash"] == input_hash,
                    "IDEMPOTENCY_CONFLICT",
                    "The operation key belongs to different inputs.",
                    409,
                )
                if prior["status"] == "Completed":
                    return {"cached": json.loads(prior["body"])}
                require(
                    prior["status"] == "Retryable",
                    "OPERATION_OUTCOME_UNKNOWN",
                    "The earlier operation is unresolved or terminal. No blind paid retry is allowed.",
                    409,
                )
                require(
                    prior["attempts"] < 3, "OPERATION_RETRY_CAP", "Known-rejection retry cap reached.", 429
                )
                recorded = json.loads(prior["body"]) if prior["body"] else {}
                if recorded.get("retryNotBefore"):
                    remaining = (
                        datetime.fromisoformat(recorded["retryNotBefore"]) - datetime.now(UTC)
                    ).total_seconds()
                    if remaining > 0:
                        raise DomainError(
                            "RATE_LIMIT_WAIT",
                            "Provider Retry-After has not elapsed.",
                            429,
                            retry_after_seconds=remaining,
                        )
            transaction.reserve("paid-ai-and-document", cap)
            if rows:
                transaction.query(
                    "UPDATE operations SET status='Claimed',claimed_at=?,attempts=attempts+1 "
                    "WHERE scope=? AND id=?",
                    (now(), scope, identifier),
                )
            else:
                transaction.query(
                    "INSERT INTO operations(scope,id,input_hash,input_body,status,claimed_at,attempts) "
                    "VALUES(?,?,?,?,'Claimed',?,1)",
                    (scope, identifier, input_hash, canonical(inputs), now()),
                )
            return {"claimed": True}

    def publish_result(self, work: dict, result: dict) -> dict:
        scope, identifier, result_hash = work["scope"], f"result/{work['instanceId']}", digest(result)
        with self.transaction(scope) as transaction:
            rows = transaction.query(
                "SELECT input_hash FROM operations WHERE scope=? AND id=?", (scope, identifier)
            )
            if rows:
                require(
                    rows[0]["input_hash"] == result_hash,
                    "IDEMPOTENCY_CONFLICT",
                    "Completed result changed.",
                    409,
                )
            else:
                transaction.query(
                    "INSERT INTO operations(scope,id,input_hash,input_body,status,body,claimed_at,attempts) "
                    "VALUES(?,?,?,?,'Completed',?,?,1)",
                    (
                        scope,
                        identifier,
                        result_hash,
                        canonical({"workHash": digest(work)}),
                        canonical(result),
                        now(),
                    ),
                )
            transaction.enqueue(
                "business",
                {"kind": "durable-result", "instanceId": work["instanceId"], "resultHash": result_hash},
                identifier,
            )
        return {"retained": True, "resultHash": result_hash}

    def progress(self, scope: str, identifier: str, update: Callable[[dict | None], dict]) -> dict:
        """Upsert non-authoritative execution telemetry; never a business event or routing input."""
        with self.transaction(scope) as transaction:
            rows = transaction.query(
                "SELECT status,body FROM operations WHERE scope=? AND id=?", (scope, identifier)
            )
            require(
                not rows or rows[0]["status"] == "Progress",
                "OPERATION_STATUS",
                "Progress telemetry cannot overwrite an operation record.",
                409,
            )
            value = update(json.loads(rows[0]["body"]) if rows else None)
            if rows:
                transaction.query(
                    "UPDATE operations SET body=?,claimed_at=? WHERE scope=? AND id=?",
                    (canonical(value), now(), scope, identifier),
                )
            else:
                transaction.query(
                    "INSERT INTO operations(scope,id,input_hash,input_body,status,body,claimed_at,attempts) "
                    "VALUES(?,?,?,?,'Progress',?,?,1)",
                    (
                        scope,
                        identifier,
                        digest({"progress": identifier}),
                        canonical({"progress": identifier}),
                        canonical(value),
                        now(),
                    ),
                )
            return value

    def finish(self, scope: str, identifier: str, value: Any, status: str = "Completed") -> None:
        require(
            status in ("Completed", "Retryable", "OutcomeUnknown"),
            "OPERATION_STATUS",
            "Invalid operation status.",
        )
        with self.transaction(scope) as transaction:
            rows = transaction.query(
                "SELECT status FROM operations WHERE scope=? AND id=?", (scope, identifier)
            )
            require(
                rows and rows[0]["status"] == "Claimed",
                "OPERATION_CLAIM",
                "A claimed operation is required.",
                409,
            )
            transaction.query(
                "UPDATE operations SET status=?,body=? WHERE scope=? AND id=?",
                (status, canonical(value), scope, identifier),
            )

    def effect(self, scope: str, identifier: str, artifact_digest: str) -> dict:
        with self.transaction(scope) as transaction:
            rows = transaction.query("SELECT scope,digest,body FROM effects WHERE id=?", (identifier,))
            if rows:
                require(
                    rows[0]["scope"] == scope and rows[0]["digest"] == artifact_digest,
                    "IDEMPOTENCY_CONFLICT",
                    "The effect key belongs to another request.",
                    409,
                )
                return json.loads(rows[0]["body"])
            receipt = {
                "id": f"SIMULATED-{identifier}",
                "adapter": "MOCK_REGISTRY_NOT_REAL_FILING",
                "digest": artifact_digest,
                "acknowledgedAt": now(),
            }
            transaction.query(
                "INSERT INTO effects(id,scope,digest,body) VALUES(?,?,?,?)",
                (identifier, scope, artifact_digest, canonical(receipt)),
            )
            return receipt

    def effects(self, scope: str) -> list[dict]:
        with self.connection() as connection:
            return [
                json.loads(row["body"])
                for row in connection.query("SELECT body FROM effects WHERE scope=?", (scope,))
            ]

    def rebuild(self, scope: str) -> dict:
        with self.transaction(scope) as transaction:
            states, count = transaction.historical()
            transaction.query("DELETE FROM streams WHERE scope=?", (scope,))
            for identifier, state in states.items():
                body = {key: value for key, value in state.items() if key != "revision"}
                transaction.query(
                    "INSERT INTO streams(scope,id,revision,body) VALUES(?,?,?,?)",
                    (scope, identifier, state["revision"], canonical(body)),
                )
            return {"streams": len(states), "events": count, "externalCalls": 0}

    def operations(self, scope: str) -> dict:
        with self.connection() as connection:
            outbox = connection.query(
                "SELECT id,target,published,attempts,dead,error,created_at FROM outbox "
                "WHERE scope=? ORDER BY created_at,id",
                (scope,),
            )
            operations = connection.query(
                "SELECT id,status,claimed_at,attempts FROM operations WHERE scope=?", (scope,)
            )
            counters = connection.query("SELECT id,used FROM counters")
        return {"outbox": outbox, "operations": operations, "counters": counters}


class Transaction:
    def __init__(self, store: Store, connection: Connection, scope: str):
        self.store, self.connection, self.scope, self.changed = store, connection, scope, False
        self.query = connection.query

    def get(self, identifier: str) -> dict:
        rows = self.query(
            "SELECT revision,body FROM streams WHERE scope=? AND id=?", (self.scope, identifier)
        )
        return {**json.loads(rows[0]["body"]), "revision": rows[0]["revision"]} if rows else {"revision": 0}

    def partition_current(self) -> bool:
        """Whether this partition is still the importer's live epoch; closed epochs start no new work."""
        if self.scope == SYSTEM_SCOPE:
            return True
        importer = importer_of(self.scope)
        rows = self.query(
            "SELECT body FROM streams WHERE scope=? AND id=?", (SYSTEM_SCOPE, f"epoch/{importer}")
        )
        return (json.loads(rows[0]["body"])["partition"] if rows else importer) == self.scope

    def list(self, prefix: str) -> list[dict]:
        require(
            not any(character in prefix for character in ("%", "_", "[")),
            "STREAM_PREFIX",
            "Literal stream prefix required.",
        )
        rows = self.query(
            "SELECT id,revision,body FROM streams WHERE scope=? AND id LIKE ? ORDER BY id",
            (self.scope, f"{prefix}%"),
        )
        return [
            {"id": row["id"], **json.loads(row["body"]), "streamId": row["id"], "revision": row["revision"]}
            for row in rows
        ]

    def append(
        self, identifier: str, kind: str, data: dict, expected: int | None = None, known_at: str | None = None
    ) -> dict:
        prior = self.get(identifier)
        require(
            expected is None or prior["revision"] == expected,
            "STALE_REVISION",
            "The stream changed. Reload before making a decision.",
            409,
        )
        revision = prior.pop("revision") + 1
        event = {
            "id": str(uuid4()),
            "scope": self.scope,
            "stream": identifier,
            "seq": revision,
            "type": kind,
            "data": data,
            "knownAt": known_at or now(),
        }
        state = fold(prior, event)
        self.query(
            "INSERT INTO events(id,scope,stream,seq,kind,body,known_at) VALUES(?,?,?,?,?,?,?)",
            (event["id"], self.scope, identifier, revision, kind, canonical(data), event["knownAt"]),
        )
        if revision > 1:
            self.query(
                "UPDATE streams SET revision=?,body=? WHERE scope=? AND id=?",
                (revision, canonical(state), self.scope, identifier),
            )
        else:
            self.query(
                "INSERT INTO streams(scope,id,revision,body) VALUES(?,?,?,?)",
                (self.scope, identifier, revision, canonical(state)),
            )
        self.changed = True
        return event

    def enqueue(self, target: str, body: dict, identifier: str | None = None) -> str:
        require(target in ("durable", "business"), "WORK_TARGET", "Unknown work boundary.")
        identifier = identifier or str(uuid4())
        existing = self.query("SELECT scope,target,body FROM outbox WHERE id=?", (identifier,))
        if existing:
            require(
                existing[0]["scope"] == self.scope
                and existing[0]["target"] == target
                and existing[0]["body"] == canonical(body),
                "IDEMPOTENCY_CONFLICT",
                "Outbox key conflict.",
                409,
            )
            return identifier
        self.query(
            "INSERT INTO outbox(id,scope,target,body,published,attempts,dead,created_at) VALUES(?,?,?,?,0,0,0,?)",
            (identifier, self.scope, target, canonical(body), now()),
        )
        remember_delivery_trace(identifier)
        return identifier

    def reserve(self, identifier: str, cap: int) -> int:
        lock = "WITH (UPDLOCK,HOLDLOCK)" if self.store.sql else ""
        rows = self.query(f"SELECT used FROM counters {lock} WHERE id=?", (identifier,))
        used = rows[0]["used"] if rows else 0
        require(used < cap, "OPERATION_CAP", "The cumulative paid-operation cap is reached.", 429)
        if rows:
            self.query("UPDATE counters SET used=used+1 WHERE id=?", (identifier,))
        else:
            self.query("INSERT INTO counters(id,used) VALUES(?,1)", (identifier,))
        return used + 1

    def historical(self, cutoff: str | None = None) -> tuple[dict[str, dict], int]:
        where, params = (" AND known_at<=?", (self.scope, cutoff)) if cutoff else ("", (self.scope,))
        rows = self.query(
            f"SELECT stream,seq,kind,body FROM events WHERE scope=?{where} ORDER BY stream,seq", params
        )
        states: dict[str, dict] = {}
        for row in rows:
            prior = states.get(row["stream"], {"revision": 0})
            require(
                row["seq"] == prior["revision"] + 1,
                "EVENT_GAP",
                "Cannot replay a discontinuous event stream.",
            )
            states[row["stream"]] = {
                **fold(prior, {"type": row["kind"], "data": json.loads(row["body"])}),
                "revision": row["seq"],
            }
        return states, len(rows)
