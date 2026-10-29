"""Expiry-gated deletion of this deployment only, including its owned Entra objects."""

from __future__ import annotations

import logging
import os
import re
from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

import httpx
from azure.identity import ManagedIdentityCredential

from .domain import require

LOG = logging.getLogger("carbon_harbor.cleanup")
ARM = "https://management.azure.com"
GRAPH = "https://graph.microsoft.com/v1.0"


@dataclass(frozen=True)
class Cleanup:
    resource_group_id: str
    application_id: str
    client_id: str
    service_principal_id: str
    identity_object_id: str
    run_id: str
    expires_at: str

    def validate(self) -> datetime:
        require(
            re.fullmatch(
                r"/subscriptions/[a-f0-9-]{36}/resourceGroups/ch-[a-z0-9-]{3,80}", self.resource_group_id
            ),
            "CLEANUP_TARGET",
            "Only an explicit Carbon Harbor resource-group ID is allowed.",
        )
        UUID(self.resource_group_id.split("/")[2])
        for value in (
            self.application_id,
            self.client_id,
            self.service_principal_id,
            self.identity_object_id,
        ):
            require(str(UUID(value)) == value, "CLEANUP_TARGET", "Exact lowercase object UUIDs are required.")
        expiry = datetime.fromisoformat(self.expires_at.replace("Z", "+00:00"))
        require(
            expiry.tzinfo is not None and re.fullmatch(r"[a-z][a-z0-9-]{2,25}", self.run_id),
            "CLEANUP_TARGET",
            "An explicit UTC expiry and deployment run ID are required.",
        )
        return expiry

    @classmethod
    def load(cls):
        return cls(**{key: os.environ[f"CLEANUP_{key.upper()}"] for key in cls.__dataclass_fields__})


def delete_expired(config: Cleanup, credential, http: httpx.Client, *, clock: datetime | None = None) -> dict:
    expiry = config.validate()
    if (clock or datetime.now(UTC)) < expiry:
        LOG.info("cleanup_not_due expires_at=%s", config.expires_at)
        return {"status": "NotDue", "expiresAt": config.expires_at}

    arm_headers = {
        "Authorization": "Bearer " + credential.get_token("https://management.azure.com/.default").token
    }
    graph_headers = {
        "Authorization": "Bearer " + credential.get_token("https://graph.microsoft.com/.default").token
    }
    group_url = f"{ARM}{config.resource_group_id}?api-version=2021-04-01"
    group = http.get(group_url, headers=arm_headers)
    require(
        group.status_code in (200, 404),
        "CLEANUP_LOOKUP",
        f"Resource-group lookup failed ({group.status_code}); nothing was deleted.",
        502,
    )
    name = config.resource_group_id.rsplit("/", 1)[1]
    if group.status_code == 200:
        tags = group.json().get("tags", {})
        require(
            group.json().get("id", "").lower() == config.resource_group_id.lower()
            and tags.get("application") == "Carbon Harbor"
            and tags.get("managed_by") == "Terraform"
            and tags.get("run_id") == config.run_id
            and tags.get("expires_at") == config.expires_at,
            "CLEANUP_OWNERSHIP",
            "Deployment tags or expiry changed. Refuse deletion.",
            403,
        )

    targets = (("applications", config.application_id), ("servicePrincipals", config.service_principal_id))
    owned = []
    for collection, identifier in targets:
        url = f"{GRAPH}/{collection}/{identifier}"
        response = http.get(url + "?$select=id,appId,displayName", headers=graph_headers)
        require(
            response.status_code in (200, 404),
            "CLEANUP_LOOKUP",
            f"Owned Entra object lookup failed ({response.status_code}); retry the scheduled job.",
            502,
        )
        if response.status_code == 404:
            continue
        value = response.json()
        require(
            value.get("id") == identifier
            and value.get("appId") == config.client_id
            and value.get("displayName") == name,
            "CLEANUP_OWNERSHIP",
            "Entra object identity changed.",
            403,
        )
        owners = http.get(url + "/owners?$select=id", headers=graph_headers)
        require(
            owners.status_code == 200
            and config.identity_object_id in {owner.get("id") for owner in owners.json().get("value", [])},
            "CLEANUP_OWNERSHIP",
            "The cleanup identity does not own this exact Entra object.",
            403,
        )
        owned.append(url)
    # Verify every ownership boundary before deleting the first object.
    for url in owned:
        response = http.delete(url, headers=graph_headers)
        require(
            response.status_code in (204, 404),
            "CLEANUP_ENTRA",
            f"Entra deletion failed ({response.status_code}); resource-group deletion was not started.",
            502,
        )
        LOG.info(
            "owned_entra_deletion_accepted object=%s status=%s", url.rsplit("/", 1)[1], response.status_code
        )
    # Application deletion cascades to its home SP; a 204 alone is not absence evidence.
    for collection, identifier in targets:
        response = http.get(
            f"{GRAPH}/{collection}/{identifier}?$select=id",
            headers={**graph_headers, "Cache-Control": "no-cache"},
        )
        require(
            response.status_code in (200, 404),
            "CLEANUP_LOOKUP",
            f"Entra deletion verification failed ({response.status_code}); resource-group deletion was not started.",
            502,
        )
        require(
            response.status_code == 404,
            "CLEANUP_ENTRA_PENDING",
            "An Entra object remains active after deletion; keep the cleanup identity and retry the scheduled job.",
            502,
        )
        LOG.info("owned_entra_object_absent object=%s", identifier)
    if group.status_code == 404:
        return {"status": "AlreadyDeleted", "resourceGroup": config.resource_group_id}
    response = http.delete(group_url, headers=arm_headers)
    require(
        response.status_code in (200, 202, 204, 404),
        "CLEANUP_RESOURCE_GROUP",
        f"Resource-group deletion failed ({response.status_code}); the schedule will retry.",
        502,
    )
    result = {
        "status": "DeletionAccepted" if response.status_code == 202 else "Deleted",
        "resourceGroup": config.resource_group_id,
        "entraObjectsDeleted": len(owned),
    }
    LOG.warning("demo_deletion_accepted target=%s status=%s", config.resource_group_id, response.status_code)
    return result


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    logging.getLogger("azure").setLevel(logging.WARNING)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    with (
        ManagedIdentityCredential(client_id=os.environ["AZURE_CLIENT_ID"]) as identity,
        httpx.Client(timeout=60, follow_redirects=False) as client,
    ):
        delete_expired(Cleanup.load(), identity, client)
