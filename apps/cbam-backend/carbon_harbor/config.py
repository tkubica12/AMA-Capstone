from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path

from .domain import require
from .models import DEFAULT_FAMILY, FAMILIES, supported


@dataclass(frozen=True)
class Config:
    mode: str = "local"
    role: str = "api"
    directory: Path = Path("var")
    sql_server: str = ""
    sql_database: str = "carbonharbor"
    identity_client_id: str = ""
    blob_url: str = ""
    bus_namespace: str = ""
    scheduler_endpoint: str = ""
    taskhub: str = "carbonharbor-integration"
    foundry_endpoint: str = ""
    document_endpoint: str = ""
    model_deployment: str = "evidence"
    model_family: str = DEFAULT_FAMILY
    tenant_id: str = ""
    client_id: str = ""
    permissions: dict[str, list[str]] = field(default_factory=dict)
    expires_at: str = ""
    max_paid_calls: int = 500
    appinsights_connection_string: str = ""
    otlp_endpoint: str = ""
    reviewer_passcode: str = ""
    public: Path = Path("public")
    port: int = 8080

    @classmethod
    def load(cls) -> Config:
        config = cls(
            mode=os.getenv("CBAM_MODE", "local"),
            role=os.getenv("CBAM_ROLE", "api"),
            directory=Path(os.getenv("CBAM_DATA", "var")),
            sql_server=os.getenv("SQL_SERVER", ""),
            sql_database=os.getenv("SQL_DATABASE", "carbonharbor"),
            identity_client_id=os.getenv("AZURE_CLIENT_ID", ""),
            blob_url=os.getenv("BLOB_URL", ""),
            bus_namespace=os.getenv("SERVICEBUS_NAMESPACE", ""),
            scheduler_endpoint=os.getenv("DURABLE_TASK_ENDPOINT", ""),
            taskhub=os.getenv("DURABLE_TASK_HUB", "carbonharbor-integration"),
            foundry_endpoint=os.getenv("FOUNDRY_ENDPOINT", ""),
            document_endpoint=os.getenv("DOCUMENT_ENDPOINT", ""),
            model_deployment=os.getenv("MODEL_DEPLOYMENT", "evidence"),
            model_family=os.getenv("MODEL_FAMILY", DEFAULT_FAMILY),
            tenant_id=os.getenv("ENTRA_TENANT_ID", ""),
            client_id=os.getenv("ENTRA_CLIENT_ID", ""),
            permissions=json.loads(os.getenv("ENTRA_PERMISSIONS", "{}")),
            expires_at=os.getenv("CBAM_EXPIRES_AT", ""),
            max_paid_calls=int(os.getenv("CBAM_MAX_PAID_CALLS", "500")),
            appinsights_connection_string=os.getenv("APPLICATIONINSIGHTS_CONNECTION_STRING", ""),
            otlp_endpoint=os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT", ""),
            reviewer_passcode=os.getenv("REVIEWER_PASSCODE", "").strip(),
            public=Path(os.getenv("CBAM_PUBLIC", "public")),
            port=int(os.getenv("PORT", "8080")),
        )
        require(
            config.mode in ("local", "azure")
            and config.role in ("api", "business", "execution", "bootstrap", "audit"),
            "CONFIGURATION",
            "Unknown deployment mode or role.",
        )
        require(0 < config.max_paid_calls <= 2500, "CONFIGURATION", "Paid-operation cap must be 1-2500.")
        require(
            supported(config.model_family),
            "CONFIGURATION",
            f"MODEL_FAMILY must be one of {', '.join(FAMILIES)}; unknown request semantics fail closed.",
        )
        if config.mode == "azure":
            for key in (
                "sql_server",
                "blob_url",
                "bus_namespace",
                "scheduler_endpoint",
                "tenant_id",
                "client_id",
                "expires_at",
                "foundry_endpoint",
                "document_endpoint",
            ):
                require(bool(getattr(config, key)), "CONFIGURATION", f"Azure configuration is missing {key}.")
        return config
