from __future__ import annotations

import logging
import re
from uuid import UUID

from .domain import require
from .store import Store

LOG = logging.getLogger("carbon_harbor.bootstrap")
READ_WRITE = "SELECT,INSERT,UPDATE"
GRANTS = {
    "api": {
        "control": READ_WRITE,
        "streams": READ_WRITE + ",DELETE",
        "events": "SELECT,INSERT",
        "outbox": READ_WRITE,
        "inbox": "SELECT",
        "effects": "SELECT",
        "operations": READ_WRITE,
        "counters": "SELECT",
    },
    "business": {
        "control": READ_WRITE,
        "streams": READ_WRITE,
        "events": "SELECT,INSERT",
        "outbox": "SELECT,INSERT",
        "inbox": "SELECT,INSERT",
        "effects": "SELECT,INSERT",
        "operations": "SELECT",
        "counters": "SELECT",
    },
    "execution": {
        "control": READ_WRITE,
        "streams": "SELECT",
        "outbox": "SELECT,INSERT",
        "operations": READ_WRITE,
        "counters": READ_WRITE,
    },
    "audit": {"events": "SELECT"},
}


def bootstrap(store: Store, principals: list[dict]) -> None:
    require(
        store.sql and isinstance(principals, list) and len(principals) == len(GRANTS),
        "DB_PRINCIPALS",
        "Bootstrap expects the explicit Terraform-bound runtime and audit identities.",
    )
    require(
        {item.get("role") for item in principals} == set(GRANTS),
        "DB_PRINCIPALS",
        "API, business, execution and audit identities must be explicit.",
    )
    require(
        len({item.get("id") for item in principals}) == len(GRANTS)
        and len({item.get("name") for item in principals}) == len(GRANTS),
        "DB_PRINCIPALS",
        "Runtime and audit identities must be distinct.",
    )
    store.initialize()
    with store.connection() as connection:
        for principal in principals:
            name, identifier, role = principal["name"], principal["id"], principal["role"]
            require(
                isinstance(name, str)
                and re.fullmatch(r"[a-z0-9-]{1,120}", name)
                and isinstance(identifier, str)
                and re.fullmatch(r"[a-fA-F0-9-]{36}", identifier),
                "DB_PRINCIPAL",
                "Invalid Terraform-bound SQL principal.",
            )
            client_id = UUID(identifier)
            existing = connection.query(
                "SELECT CONVERT(VARCHAR(36),CAST(sid AS UNIQUEIDENTIFIER)) AS identity_id "
                "FROM sys.database_principals WHERE name=?",
                (name,),
            )
            require(
                not existing or existing[0]["identity_id"].lower() == str(client_id),
                "DB_PRINCIPAL_CONFLICT",
                "Refuse to replace an identity not owned by this deployment.",
            )
            if not existing:
                connection.query(f"CREATE USER [{name}] WITH SID=0x{client_id.bytes_le.hex()}, TYPE=E")
            for table, permissions in GRANTS[role].items():
                connection.query(f"GRANT {permissions} ON OBJECT::dbo.{table} TO [{name}]")
            if role == "audit":
                connection.query(f"GRANT VIEW LEDGER CONTENT TO [{name}]")
            LOG.info("principal_ready name=%s role=%s", name, role)
        connection.raw.commit()
    LOG.info("schema_ready principals=%s", len(principals))
