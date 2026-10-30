import json
import sqlite3
from contextlib import contextmanager
from copy import deepcopy
from types import SimpleNamespace

import pytest
from azure.core.exceptions import ResourceExistsError

from carbon_harbor import ledger
from carbon_harbor.bootstrap import GRANTS, bootstrap
from carbon_harbor.domain import DomainError, canonical
from carbon_harbor.store import DEFINITIONS, Connection, Store

EPOCH = "11111111-1111-1111-1111-111111111111"
DIGEST = {
    "database_name": "carbonharbor-ledger-v1",
    "block_id": 2,
    "hash": "0x" + "22" * 32,
    "last_transaction_commit_time": "2026-10-21T04:00:00.0000000",
    "digest_time": "2026-10-21T04:00:01.0000000",
}


class SQL:
    sql = True
    server = "test.database.windows.net"
    database = DIGEST["database_name"]

    def __init__(self):
        self.calls = []
        self.return_code = 0
        self.verified_block = 2
        self.epoch = EPOCH

    @contextmanager
    def connection(self, *, autocommit=False):
        self.autocommit = autocommit
        yield self

    def query(self, sql, params=()):
        self.calls.append((sql, params))
        if sql.startswith("SELECT body"):
            return [{"body": canonical({"epoch": self.epoch})}]
        pytest.fail("Unexpected SQL query")

    def result_sets(self, sql, params=()):
        assert self.autocommit is True
        assert "INSERT INTO" not in sql
        self.calls.append((sql, params))
        if "sp_generate_database_ledger_digest" in sql:
            return [[{"latest_digest": canonical(DIGEST)}], [{"return_code": 0}]]
        assert "sp_verify_database_ledger" in sql
        if len(params[0]) > 2000 and "CAST(? AS NVARCHAR(MAX))" not in sql:
            # pyodbc binds long strings as ntext; SQL Server rejects ntext for this procedure parameter.
            raise RuntimeError("Implicit conversion from data type ntext to nvarchar is not allowed.")
        digests = json.loads(params[0])
        invalid = any(value["hash"] != DIGEST["hash"] for value in digests)
        return [
            [{"last_verified_block_id": self.verified_block}],
            [{"return_code": 1 if invalid else self.return_code}],
        ]


class Container:
    def __init__(self):
        self.data = {}
        self.created = {}
        self.corrupt_export = False

    def get_blob_client(self, name):
        container = self

        class Blob:
            def upload_blob(self, data, *, overwrite, content_settings):
                assert overwrite is False
                assert content_settings.content_type == "application/json"
                if name in container.data:
                    raise ResourceExistsError("Already retained")
                container.data[name] = b"{}" if container.corrupt_export and "/digests/" in name else data
                container.created[name] = len(container.created)

            def download_blob(self):
                return SimpleNamespace(readall=lambda: container.data[name])

        return Blob()

    def list_blobs(self, *, name_starts_with):
        return (
            SimpleNamespace(name=name, creation_time=self.created.get(name, -1))
            for name in sorted(self.data)
            if name.startswith(name_starts_with)
        )


@pytest.mark.parametrize(
    "operation",
    [
        "UPDATE events SET body='{}'",
        "DELETE FROM events",
        "INSERT OR REPLACE INTO events SELECT id,scope,stream,seq,kind,'{}',known_at FROM events",
        "INSERT OR REPLACE INTO events SELECT 'replacement',scope,stream,seq,kind,'{}',known_at FROM events",
    ],
)
def test_local_database_rejects_event_rewrites_but_allows_projection_rebuild(harness, operation):
    harness.ingest()
    before = harness.store.history("importer-a", "shipment/SHP-026")
    with harness.store.connection() as connection:
        with pytest.raises(sqlite3.IntegrityError, match="APPEND_ONLY_EVENTS"):
            connection.query(operation)
    assert harness.store.history("importer-a", "shipment/SHP-026") == before
    assert harness.store.rebuild("importer-a")["externalCalls"] == 0


def test_sqlite_cannot_be_misrepresented_as_a_cryptographic_ledger(tmp_path):
    store = Store(tmp_path / "local.sqlite")
    for operation in (
        ledger.generate,
        lambda store: ledger.verify(store, [DIGEST]),
        lambda store: ledger.checkpoint(store, "", None),
    ):
        with pytest.raises(DomainError) as error:
            operation(store)
        assert error.value.code == "LEDGER_SQL_REQUIRED"


def test_checkpoint_exports_reads_back_and_verifies_the_original_external_anchor():
    store, container = SQL(), Container()
    first = ledger.checkpoint(store, "", None, client=container)
    assert first["status"] == "Verified"
    assert first["digest"] == DIGEST
    assert json.loads(container.data[first["blob"]]) == DIGEST
    assert first["priorCheckpointsVerified"] == 0
    store.calls.clear()
    second = ledger.checkpoint(store, "", None, client=container)
    assert second["priorCheckpointsVerified"] == 1
    assert "sp_verify_database_ledger" in store.calls[1][0]
    assert "sp_generate_database_ledger_digest" in store.calls[2][0]
    assert first["blob"] != second["blob"]


def test_checkpoints_keep_verifying_once_the_anchor_set_is_long():
    store, container = SQL(), Container()
    for _ in range(12):
        result = ledger.checkpoint(store, "", None, client=container)
    assert result["priorCheckpointsVerified"] == 11
    assert len(canonical([DIGEST] * 11)) > 2000


def test_a_tampered_prior_anchor_fails_before_generating_a_replacement():
    store, container = SQL(), Container()
    first = ledger.checkpoint(store, "", None, client=container)
    altered = {**DIGEST, "hash": "0x" + "00" * 32}
    container.data[first["blob"]] = canonical(altered).encode()
    count = len(container.data)
    store.calls.clear()
    with pytest.raises(DomainError) as error:
        ledger.checkpoint(store, "", None, client=container)
    assert error.value.code == "LEDGER_VERIFICATION"
    assert not any("sp_generate_database_ledger_digest" in sql for sql, _ in store.calls)
    assert len(container.data) == count


def test_a_reset_under_the_same_database_name_cannot_silently_discard_external_history():
    store, container = SQL(), Container()
    ledger.checkpoint(store, "", None, client=container)
    store.epoch = "22222222-2222-2222-2222-222222222222"
    store.calls.clear()
    with pytest.raises(DomainError) as error:
        ledger.checkpoint(store, "", None, client=container)
    assert error.value.code == "LEDGER_INCARNATION"
    assert len(store.calls) == 1


def test_export_round_trip_and_sql_return_codes_are_not_success_shaped():
    store, container = SQL(), Container()
    container.corrupt_export = True
    with pytest.raises(DomainError) as error:
        ledger.checkpoint(store, "", None, client=container)
    assert error.value.code == "LEDGER_EXPORT"
    store.return_code = 1
    with pytest.raises(DomainError) as error:
        ledger.verify(store, [DIGEST])
    assert error.value.code == "LEDGER_VERIFICATION"
    store.return_code, store.verified_block = 0, 1
    with pytest.raises(DomainError) as error:
        ledger.verify(store, [DIGEST])
    assert error.value.code == "LEDGER_VERIFICATION"


@pytest.mark.parametrize(
    "change",
    [
        {"database_name": "another-database"},
        {"block_id": True},
        {"block_id": -1},
        {"hash": "not-a-native-root"},
        {"digest_time": None},
    ],
)
def test_digest_validation_rejects_wrong_identity_or_incomplete_evidence(change):
    with pytest.raises(DomainError) as error:
        ledger.validate_digest({**DIGEST, **change}, SQL.database)
    assert error.value.code == "LEDGER_DIGEST"


def test_checkpoints_never_stop_and_verify_the_most_recent_window(monkeypatch):
    store, container = SQL(), Container()
    monkeypatch.setattr(ledger, "VERIFY_WINDOW", 2)
    blobs = [ledger.checkpoint(store, "", None, client=container)["blob"] for _ in range(4)]
    result = ledger.checkpoint(store, "", None, client=container)
    assert result["retainedCheckpoints"] == 5
    assert result["priorCheckpointsVerified"] == 2
    altered = canonical({**DIGEST, "hash": "0x" + "00" * 32}).encode()
    container.data[blobs[0]] = altered
    assert ledger.checkpoint(store, "", None, client=container)["status"] == "Verified"
    container.data[result["blob"]] = altered
    with pytest.raises(DomainError) as error:
        ledger.checkpoint(store, "", None, client=container)
    assert error.value.code == "LEDGER_VERIFICATION"


@pytest.mark.parametrize("ledger_type", [0, 2, 3])
def test_sql_schema_requires_native_append_only_and_does_not_ledger_mutable_state(ledger_type):
    statements = []

    class Database(Store):
        @contextmanager
        def connection(self):
            def query(sql, params=()):
                statements.append(sql)
                return [{"ledger_type": ledger_type}] if sql.startswith("SELECT ledger_type") else []

            yield SimpleNamespace(query=query, raw=SimpleNamespace(commit=lambda: None))

    store = Database(server="sql", database=SQL.database)
    if ledger_type != 3:
        with pytest.raises(DomainError) as error:
            store.initialize()
        assert error.value.code == "EVENT_LEDGER_REQUIRED"
    else:
        store.initialize()
    creates = [sql for sql in statements if "CREATE TABLE" in sql]
    assert len(creates) == len(DEFINITIONS)
    assert sum("LEDGER = ON (APPEND_ONLY = ON)" in sql for sql in creates) == 1
    assert "CREATE TABLE dbo.events" in next(sql for sql in creates if "LEDGER = ON" in sql)


def test_audit_sql_identity_is_separate_read_only_and_cannot_write_business_data():
    statements = []

    class Database:
        sql = True

        def initialize(self):
            pass

        @contextmanager
        def connection(self):
            def query(sql, params=()):
                statements.append(sql)
                return []

            yield SimpleNamespace(query=query, raw=SimpleNamespace(commit=lambda: None))

    principals = [
        {"name": "test-" + role, "role": role, "id": f"00000000-0000-0000-0000-{index:012d}"}
        for index, role in enumerate(GRANTS, 1)
    ]
    bootstrap(Database(), principals)
    audit = [sql for sql in statements if "TO [test-audit]" in sql]
    assert audit == [
        "GRANT SELECT ON OBJECT::dbo.events TO [test-audit]",
        "GRANT VIEW LEDGER CONTENT TO [test-audit]",
    ]
    invalid = deepcopy(principals)
    invalid[-1]["id"] = invalid[0]["id"]
    with pytest.raises(DomainError) as error:
        bootstrap(Database(), invalid)
    assert error.value.code == "DB_PRINCIPALS"


def test_connection_consumes_native_procedure_result_and_return_code():
    class Cursor:
        index = 0
        closed = False
        description = [("last_verified_block_id",)]

        def execute(self, sql, params):
            pass

        def fetchall(self):
            return [(2,)] if self.index == 0 else [(0,)]

        def nextset(self):
            self.index += 1
            self.description = [("return_code",)]
            return self.index == 1

        def close(self):
            self.closed = True

    cursor = Cursor()
    connection = Connection(SimpleNamespace(cursor=lambda: cursor))
    assert connection.result_sets("native verification") == [
        [{"last_verified_block_id": 2}],
        [{"return_code": 0}],
    ]
    assert cursor.closed
