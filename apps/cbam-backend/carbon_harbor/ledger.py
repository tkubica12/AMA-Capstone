"""SQL-native ledger verification against independently retained digest checkpoints."""

from __future__ import annotations

import json
import re
from uuid import UUID, uuid4

from azure.core.exceptions import ResourceExistsError
from azure.storage.blob import BlobServiceClient, ContentSettings

from .domain import canonical, require
from .store import Store

CONTAINER = "ledger-digests"
# Verifying one digest recomputes the whole block chain up to it; the recent window adds redundancy.
VERIFY_WINDOW = 48
QUALIFICATION = (
    "SQL-native ledger integrity against exported digests; disposable, versioned Blob storage, "
    "not locked WORM, a per-event digital signature, legal compliance or proof of factual truth."
)


def validate_digest(value: dict, database: str) -> dict:
    require(
        isinstance(value, dict)
        and value.get("database_name") == database
        and type(value.get("block_id")) is int
        and value["block_id"] >= 0
        and isinstance(value.get("hash"), str)
        and re.fullmatch(r"0x[0-9a-fA-F]{64}", value["hash"])
        and all(
            isinstance(value.get(key), str) and value[key]
            for key in ("last_transaction_commit_time", "digest_time")
        ),
        "LEDGER_DIGEST",
        "A complete SQL-native digest for this exact database is required.",
    )
    return value


def generate(store: Store) -> dict:
    require(store.sql, "LEDGER_SQL_REQUIRED", "SQLite is not a cryptographic SQL ledger.")
    with store.connection(autocommit=True) as connection:
        results = connection.result_sets(
            "SET NOCOUNT ON; DECLARE @rc INT; EXEC @rc=sys.sp_generate_database_ledger_digest; "
            "SELECT @rc AS return_code;"
        )
    require(
        len(results) == 2 and len(results[0]) == 1 and results[1] == [{"return_code": 0}],
        "LEDGER_GENERATION",
        "SQL did not successfully generate a database digest.",
        502,
    )
    return validate_digest(json.loads(results[0][0]["latest_digest"]), store.database)


def verify(store: Store, digests: list[dict]) -> int:
    require(store.sql, "LEDGER_SQL_REQUIRED", "SQLite is not a cryptographic SQL ledger.")
    require(
        isinstance(digests, list) and 0 < len(digests) <= VERIFY_WINDOW + 1,
        "LEDGER_ANCHOR_BOUND",
        "Verification needs a nonempty bounded set of independently retained digests.",
    )
    for value in digests:
        validate_digest(value, store.database)
    with store.connection(autocommit=True) as connection:
        # pyodbc binds a long JSON string as ntext, which the procedure parameter rejects implicitly.
        results = connection.result_sets(
            "SET NOCOUNT ON; DECLARE @digests NVARCHAR(MAX)=CAST(? AS NVARCHAR(MAX)); DECLARE @rc INT; "
            "EXEC @rc=sys.sp_verify_database_ledger @digests=@digests; SELECT @rc AS return_code;",
            (canonical(digests),),
        )
    require(
        len(results) == 2
        and len(results[0]) == 1
        and results[1] == [{"return_code": 0}]
        and isinstance(results[0][0]["last_verified_block_id"], int)
        and results[0][0]["last_verified_block_id"] >= max(value["block_id"] for value in digests),
        "LEDGER_VERIFICATION",
        "SQL ledger verification did not cover every supplied external checkpoint.",
        502,
    )
    return results[0][0]["last_verified_block_id"]


def checkpoint(store: Store, blob_url: str, credential, *, client=None) -> dict:
    require(store.sql, "LEDGER_SQL_REQUIRED", "SQLite is not a cryptographic SQL ledger.")
    with store.connection() as connection:
        rows = connection.query(
            "SELECT body FROM events WHERE scope='system' AND stream='ledger' AND seq=1 "
            "AND kind='LedgerInitialized'"
        )
    require(len(rows) == 1, "LEDGER_IDENTITY", "The immutable database-incarnation event is missing.")
    epoch = json.loads(rows[0]["body"]).get("epoch")
    require(isinstance(epoch, str) and str(UUID(epoch)) == epoch, "LEDGER_IDENTITY", "Invalid ledger epoch.")
    identity = {"server": store.server, "database": store.database, "epoch": epoch}
    prefix = f"{store.server}/{store.database}/"
    if client is None:
        with BlobServiceClient(blob_url, credential=credential) as service:
            return _checkpoint(store, service.get_container_client(CONTAINER), prefix, identity)
    return _checkpoint(store, client, prefix, identity)


def _checkpoint(store: Store, container, prefix: str, identity: dict) -> dict:
    content = ContentSettings(content_type="application/json")
    marker = container.get_blob_client(prefix + "incarnation.json")
    try:
        marker.upload_blob(canonical(identity).encode(), overwrite=False, content_settings=content)
    except ResourceExistsError:
        pass
    require(
        json.loads(marker.download_blob().readall()) == identity,
        "LEDGER_INCARNATION",
        "External checkpoint identity differs from this database. Do not silently re-anchor a reset or restore.",
        409,
    )
    checkpoints = sorted(
        container.list_blobs(name_starts_with=prefix + "digests/"),
        key=lambda item: (item.creation_time or item.last_modified, item.name),
    )
    prior = [
        validate_digest(
            json.loads(container.get_blob_client(item.name).download_blob().readall()), store.database
        )
        for item in checkpoints[-VERIFY_WINDOW:]
    ]
    if prior:
        verify(store, prior)
    latest = generate(store)
    name = f"{prefix}digests/{latest['block_id']:020d}-{uuid4().hex}.json"
    blob = container.get_blob_client(name)
    payload = canonical(latest).encode()
    blob.upload_blob(payload, overwrite=False, content_settings=content)
    retained = blob.download_blob().readall()
    require(
        retained == payload, "LEDGER_EXPORT", "Retained digest differs from the generated checkpoint.", 502
    )
    verified = verify(store, [*prior, json.loads(retained)])
    return {
        "status": "Verified",
        "identity": identity,
        "digest": latest,
        "blob": name,
        "retainedCheckpoints": len(checkpoints) + 1,
        "priorCheckpointsVerified": len(prior),
        "lastVerifiedBlock": verified,
        "qualification": QUALIFICATION,
    }
