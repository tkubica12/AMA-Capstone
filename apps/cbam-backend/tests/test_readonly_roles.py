"""Strict server-side read-only isolation for Barnacle (compliance_reader) and Albatross (growth_reader)."""

from __future__ import annotations

from conftest import Harness
from fastapi.testclient import TestClient

from carbon_harbor.api import create_app
from carbon_harbor.fixtures import fixture


def _token(client: TestClient, role: str, importer: str = "importer-a") -> dict[str, str]:
    resp = client.post("/api/local-session", json={"role": role, "importer": importer})
    assert resp.status_code == 200
    return {"Authorization": f"Bearer {resp.json()['token']}"}


def test_compliance_reader_allows_only_compliance_reads_and_forbids_all_mutations_and_growth(tmp_path):
    harness = Harness(tmp_path)
    harness.ingest(fixture(0))
    client = TestClient(create_app(harness.config, harness.store, harness.documents))
    headers = _token(client, "compliance_reader")

    assert client.get("/api/me", headers=headers).status_code == 200
    assert client.get("/api/demo?importer=importer-a", headers=headers).status_code == 200
    assert client.get("/api/portfolio?importer=importer-a", headers=headers).status_code == 200
    assert client.get("/api/operations?importer=importer-a", headers=headers).status_code == 200
    assert client.get("/api/shipments/SHP-026/trace?importer=importer-a", headers=headers).status_code == 200
    assert (
        client.get("/api/shipments/SHP-026/source-lines?importer=importer-a", headers=headers).status_code
        == 200
    )

    # Profile isolation: cannot read growth, commercial, raw source binary or evidence pack export.
    assert client.get("/api/growth?importer=importer-a", headers=headers).status_code == 403
    assert client.get("/api/commercial?importer=importer-a", headers=headers).status_code == 403
    assert client.get("/api/shipments/SHP-026/source?importer=importer-a", headers=headers).status_code == 403
    assert client.get("/api/evidence-pack?importer=importer-a", headers=headers).status_code == 403

    # Importer boundary: cannot read importer-b.
    assert client.get("/api/portfolio?importer=importer-b", headers=headers).status_code == 403

    # Hard write boundary: every POST mutation returns 403 FORBIDDEN.
    for path, body in (
        ("/api/shipments?importer=importer-a", fixture(1)["shipment"]),
        ("/api/shipments/SHP-026/verification?importer=importer-a", {"revision": 1}),
        ("/api/shipments/SHP-026/clarification?importer=importer-a", {"revision": 1}),
        ("/api/declaration/prepare?importer=importer-a", {}),
        ("/api/declaration/finance?importer=importer-a", {"digest": "x", "revision": 1}),
        ("/api/declaration/file?importer=importer-a", {"digest": "x", "revision": 1}),
        ("/api/demo/reset?importer=importer-a", {"epoch": 0}),
        ("/api/growth/seed?importer=importer-a", {}),
    ):
        resp = client.post(path, json=body, headers=headers)
        assert resp.status_code == 403, f"Expected 403 on POST {path}, got {resp.status_code}"
        assert resp.json()["code"] == "FORBIDDEN"


def test_growth_reader_allows_only_growth_reads_and_forbids_mutations_and_compliance_traces(tmp_path):
    harness = Harness(tmp_path)
    harness.ingest(fixture(0))
    client = TestClient(create_app(harness.config, harness.store, harness.documents))
    headers = _token(client, "growth_reader")

    assert client.get("/api/me", headers=headers).status_code == 200
    assert client.get("/api/demo?importer=importer-a", headers=headers).status_code == 200
    assert client.get("/api/portfolio?importer=importer-a", headers=headers).status_code == 200
    assert client.get("/api/growth?importer=importer-a", headers=headers).status_code == 200
    assert client.get("/api/commercial?importer=importer-a", headers=headers).status_code == 200

    # Profile isolation: cannot read compliance audit traces, operations, source lines or raw files.
    assert client.get("/api/operations?importer=importer-a", headers=headers).status_code == 403
    assert client.get("/api/shipments/SHP-026/trace?importer=importer-a", headers=headers).status_code == 403
    assert (
        client.get("/api/shipments/SHP-026/source-lines?importer=importer-a", headers=headers).status_code
        == 403
    )
    assert client.get("/api/evidence-pack?importer=importer-a", headers=headers).status_code == 403

    # Hard write boundary: every POST mutation returns 403 FORBIDDEN.
    for path, body in (
        ("/api/growth/seed?importer=importer-a", {}),
        ("/api/growth/scan?importer=importer-a", {"key": "k", "catalogRevision": 1}),
        ("/api/growth/offers?importer=importer-a", {"runId": "r", "opportunityId": "o", "digest": "d"}),
        ("/api/commercial/seed?importer=importer-a", {"caseName": "feasible-order"}),
        ("/api/demo/reset?importer=importer-a", {"epoch": 0}),
    ):
        resp = client.post(path, json=body, headers=headers)
        assert resp.status_code == 403, f"Expected 403 on POST {path}, got {resp.status_code}"
        assert resp.json()["code"] == "FORBIDDEN"
