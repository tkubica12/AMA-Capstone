import base64
from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from carbon_harbor.api import create_app
from carbon_harbor.fixtures import fixture, render_document


@pytest.fixture
def client(harness):
    return TestClient(
        create_app(harness.config, harness.store, harness.documents), raise_server_exceptions=False
    )


def headers(client, role="operator", importer="importer-a"):
    response = client.post("/api/local-session", json={"role": role, "importer": importer})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['token']}"}


def test_api_auth_scope_and_local_personas(client):
    assert client.get("/api/portfolio").status_code == 401
    token = headers(client)
    assert client.get("/api/portfolio", headers=token).status_code == 200
    assert client.get("/api/portfolio?importer=importer-b", headers=token).status_code == 403
    assert client.get("/api/portfolio?importer=bad", headers=token).status_code == 404
    assert (
        client.post("/api/local-session", json={"role": "owner", "importer": "importer-a"}).status_code == 422
    )
    assert (
        client.post(
            "/api/declaration/finance", json={"digest": "x", "revision": 1}, headers=token
        ).status_code
        == 403
    )


@pytest.mark.parametrize("body", ["[]", "null", "{", '{"mass":NaN}', '{"mass":Infinity}'])
def test_invalid_request_shapes_have_explicit_errors(client, body):
    response = client.post("/api/shipments", content=body, headers=headers(client))
    assert response.status_code == 400 and response.json()["code"] == "INVALID_JSON"


def test_upload_bound_revision_and_exact_persisted_readback(client, harness):
    auth = headers(client)
    row = fixture()
    assert client.post("/api/shipments", json=row["shipment"], headers=auth).status_code == 201
    data = render_document(row["shipment"], row["facts"])
    payload = {"name": "evidence.pdf", "base64": base64.b64encode(data).decode(), "revision": 1}
    assert client.post("/api/shipments/SHP-026/document", json=payload, headers=auth).status_code == 202
    assert client.post("/api/shipments/SHP-026/document", json=payload, headers=auth).status_code == 409
    harness.drain()
    snapshot = client.get("/api/portfolio", headers=auth).json()
    assert snapshot["shipments"][0]["status"] == "Ready"
    assert client.get("/api/shipments/SHP-026/source", headers=auth).content == data
    lines = client.get("/api/shipments/SHP-026/source-lines", headers=auth).json()
    assert lines["digest"] == snapshot["shipments"][0]["document"]["digest"]
    assert any(
        line["text"].startswith("Indirect") and line["anchor"].startswith("p1:") for line in lines["lines"]
    )
    assert (
        client.get("/api/shipments/SHP-026/trace", headers=auth).json()[-1]["type"] == "CalculationCompleted"
    )
    assert client.post("/api/pilot/rebuild", json={}, headers=auth).json()["externalCalls"] == 0
    assert (
        client.post("/api/shipments/SHP-026/document", content=b" " * 3_000_001, headers=auth).status_code
        == 413
    )


@pytest.mark.parametrize("costs", [None, [], {"goodsEUR": -1}, {"otherEUR": "NaN"}, {"madeUpCost": "1"}])
def test_malformed_optional_costs_cannot_poison_snapshots(client, costs):
    row = fixture()["shipment"]
    row["costs"] = costs
    response = client.post("/api/shipments", json=row, headers=headers(client))
    assert response.status_code == 422


def test_azure_cannot_create_synthetic_identity(harness):
    config = replace(harness.config, mode="azure", tenant_id="tenant", client_id="client")
    client = TestClient(create_app(config, harness.store, harness.documents))
    response = client.post("/api/local-session", json={"role": "finance", "importer": "importer-a"})
    assert response.status_code == 403 and response.json()["code"] == "LOCAL_ONLY"


def test_static_paths_and_security_headers(client, harness):
    harness.config.public.mkdir(exist_ok=True)
    (harness.config.public / "index.html").write_text(
        "<!doctype html><html><head><title>Pilot</title></head><body>UI</body></html>", encoding="utf-8"
    )
    (harness.config.public / "app.mjs").write_text("export const ready = true;", encoding="utf-8")
    for path in ("/", "/index.html"):
        page = client.get(path)
        assert page.status_code == 200 and page.text.count('name="cbam-api"') == 1
        assert "<title>Pilot</title>" in page.text and page.headers["Content-Type"].startswith("text/html")
        assert page.headers["Cache-Control"] == "no-store"
    static_js = client.get("/app.mjs")
    assert static_js.headers["Content-Type"].startswith("text/javascript")
    assert static_js.headers["Cache-Control"] == "public, max-age=300, must-revalidate"
    response = client.get("/healthz")
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Permissions-Policy"] == "camera=(), microphone=(), geolocation=()"
    assert response.headers["Cache-Control"] == "no-store"
    assert "frame-ancestors 'none'" in response.headers["Content-Security-Policy"]
    assert client.get("/%2e%2e/pyproject.toml").status_code == 404
