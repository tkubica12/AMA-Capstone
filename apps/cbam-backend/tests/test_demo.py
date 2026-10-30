"""Fresh demo epochs, rehearsal faults and prepared results that appear only after a failure or timeout."""

import base64
from types import SimpleNamespace

import pytest
from conftest import Harness, actor, drive
from fastapi.testclient import TestClient

from carbon_harbor import demo as demo_module
from carbon_harbor import workflows
from carbon_harbor.api import create_app
from carbon_harbor.demo import SOURCE, Demo
from carbon_harbor.domain import DomainError
from carbon_harbor.fixtures import fixture, oracle, render_document
from carbon_harbor.growth import Growth
from carbon_harbor.runtime import Runtime

SCOPE = "importer-a"


def rejected(code, function, *args):
    with pytest.raises(DomainError) as error:
        function(*args)
    assert error.value.code == code
    return error.value


def admit(harness, index=0, variant="clean", scope=SCOPE):
    """Register a prepared demo import and retain its prepared supplier file without running extraction."""
    item = fixture(index)
    shipment, identifier = item["shipment"], item["shipment"]["id"]
    harness.service.register(scope, shipment, actor())
    data = render_document(shipment, item["facts"], variant=variant)
    document = harness.documents.retain(scope, identifier, f"{identifier}.pdf", data)
    harness.service.attach(scope, identifier, document, actor(), 1)
    return identifier


def offers(harness, scope=SCOPE):
    service = Demo(harness.store, harness.documents)
    snapshot = harness.service.snapshot(scope, actor())
    return {
        item["shipment"]["id"]: item.get("demoFallback")
        for item in service.annotate_portfolio(scope, snapshot)["shipments"]
    }


@pytest.fixture
def demo(harness):
    return Demo(harness.store, harness.documents)


@pytest.fixture
def immediate(monkeypatch):
    def set_waits(**values):
        for key, value in values.items():
            monkeypatch.setitem(demo_module.WAIT_SECONDS, key, value)

    return set_waits


def test_reset_starts_an_empty_epoch_without_deleting_history(harness, demo):
    harness.ingest()
    Growth(harness.store).seed(SCOPE, actor("commercial"))
    with harness.store.connection() as connection:
        before = connection.query("SELECT COUNT(*) AS n FROM events")[0]["n"]
    assert demo.status(SCOPE, actor())["epoch"] == 0
    rejected("FORBIDDEN", demo.reset, SCOPE, actor(scope="importer-b"), 0)
    rejected("EPOCH_REQUIRED", demo.reset, SCOPE, actor(), None)
    started = demo.reset(SCOPE, actor("finance"), 0)
    assert started["epoch"] == 1 and started["partition"] == "importer-a-e1"
    assert started["previousPartition"] == SCOPE
    rejected("STALE_EPOCH", demo.reset, SCOPE, actor(), 0)
    partition = harness.store.partition(SCOPE)
    assert harness.service.snapshot(partition, actor())["shipments"] == []
    assert harness.service.snapshot(partition, actor())["importer"] == SCOPE
    assert Growth(harness.store).snapshot(partition, actor())["catalog"] is None
    assert harness.store.partition("importer-b") == "importer-b"
    with harness.store.connection() as connection:
        assert connection.query("SELECT COUNT(*) AS n FROM events")[0]["n"] == before + 1
        with pytest.raises(Exception, match="APPEND_ONLY_EVENTS"):
            connection.query("DELETE FROM events WHERE scope=?", (SCOPE,))
    assert harness.store.read(SCOPE, "shipment/SHP-026")["status"] == "Ready"
    assert harness.store.history(SCOPE, "shipment/SHP-026")[-1]["type"] == "CalculationCompleted"
    assert harness.store.history("system", "epoch/importer-a")[0]["data"]["actor"] == "test-finance"


def test_new_epoch_reuses_identifiers_with_partitioned_documents_and_authority(harness, demo):
    harness.ingest()
    demo.reset(SCOPE, actor(), 0)
    partition = harness.store.partition(SCOPE)
    rejected("FORBIDDEN", harness.service.snapshot, partition, actor(scope="importer-b"))
    admit(harness, scope=partition)
    harness.drain()
    state = harness.store.read(partition, "shipment/SHP-026")
    assert state["status"] == "Ready"
    assert state["document"]["key"].startswith("importer-a-e1/SHP-026/")
    assert harness.documents.path(state["document"]["key"]).is_file()
    artifact = harness.service.prepare(partition, actor())
    assert artifact["importer"] == SCOPE
    harness.service.approval(partition, "finance", actor("finance"), artifact["digest"], 1)
    harness.service.approval(partition, "declarant", actor("declarant"), artifact["digest"], 2)
    harness.service.file(partition, actor("declarant"), artifact["digest"], 3)
    harness.drain()
    assert harness.store.read(partition, "declaration/2026")["status"] == "FiledSimulated"
    assert harness.store.read(SCOPE, "declaration/2026") is None
    assert [receipt["digest"] for receipt in harness.store.effects(partition)] == [artifact["digest"]]
    assert harness.store.effects(SCOPE) == []


def test_in_flight_work_of_a_closed_epoch_never_leaks_or_starts_paid_work(harness, demo):
    identifier = admit(harness)
    demo.reset(SCOPE, actor(), 0)
    partition = harness.store.partition(SCOPE)
    harness.activities.document_model = lambda *args: pytest.fail("A closed epoch started AI extraction.")
    harness.drain()
    old = harness.store.read(SCOPE, f"shipment/{identifier}")
    assert old["status"] == "EvidenceQueued" and old["evidence"] is None
    finished = [item for item in harness.store.list(SCOPE, "execution/") if item["kind"] == "document_case"]
    assert finished[0]["status"] == "Superseded"
    assert harness.store.list(partition, "") == []
    held = Runtime.held(SimpleNamespace(store=harness.store), held_start(harness, SCOPE), {})
    assert held == "closed"


def held_start(harness, scope):
    with harness.store.transaction(scope) as transaction:
        transaction.enqueue("durable", {"action": "start", "work": {"scope": scope}}, f"probe-{scope}")
    message = next(row for row in harness.store.pending(200) if row["id"] == f"probe-{scope}")
    harness.store.published(message["id"])
    return message


def test_rehearsal_faults_hold_work_and_inject_one_shot_failures(harness):
    rejected("INVALID_FAULT", harness.service.arm_fault, SCOPE, actor(), "invented")
    harness.service.arm_fault(SCOPE, actor(), "stall-processing")
    runtime = SimpleNamespace(store=harness.store)
    assert Runtime.held(runtime, held_start(harness, SCOPE), {}) == "stalled"
    filing = {"scope": SCOPE, "target": "business", "body": {"kind": "filing", "digest": "a" * 64}}
    assert Runtime.held(runtime, filing, {}) is None
    harness.service.arm_fault(SCOPE, actor(), "stall-filing")
    assert Runtime.held(runtime, filing, {}) == "stalled"
    assert harness.service.arm_fault(SCOPE, actor(), "clear")["faults"] == []
    assert Runtime.held(runtime, filing, {}) is None
    harness.service.arm_fault(SCOPE, actor(), "extraction-error")
    identifier = admit(harness)
    harness.drain()
    state = harness.store.read(SCOPE, f"shipment/{identifier}")
    assert state["status"] == "NeedsReview" and state["exception"]["code"] == "DEMO_FAULT_INJECTED"
    assert harness.store.demo_faults(SCOPE) == []
    harness.service.arm_fault(SCOPE, actor(), "scan-error")
    work = {"scope": SCOPE, "instanceId": "ch-" + "0" * 48, "input": {"runId": "0" * 32}}
    harness.activities.guard = lambda *args: None
    rejected("DEMO_FAULT_INJECTED", harness.activities.growth_model, None, {"work": work, "turn": 1})


def test_faults_of_a_closed_epoch_never_hold_its_messages(harness, demo):
    harness.service.arm_fault(SCOPE, actor(), "stall-filing")
    harness.service.arm_fault(SCOPE, actor(), "stall-processing")
    runtime = SimpleNamespace(store=harness.store)
    filing = {"scope": SCOPE, "target": "business", "body": {"kind": "filing", "digest": "a" * 64}}
    reconcile = {"scope": SCOPE, "target": "business", "body": {"kind": "filing-reconcile"}}
    assert Runtime.held(runtime, filing, {}) == "stalled"
    demo.reset(SCOPE, actor(), 0)
    assert harness.store.demo_faults(SCOPE) == ["stall-filing", "stall-processing"]
    assert Runtime.held(runtime, filing, {}) is None
    assert Runtime.held(runtime, reconcile, {}) is None
    assert Runtime.held(runtime, held_start(harness, SCOPE), {}) == "closed"


def test_prepared_extraction_is_never_offered_before_a_timeout(harness, demo, immediate):
    identifier = admit(harness)
    assert offers(harness)[identifier] is None
    rejected("FALLBACK_NOT_OFFERED", demo.complete_shipment, SCOPE, identifier, actor(), 2)
    immediate(extraction=0)
    offer = offers(harness)[identifier]
    assert offer["stage"] == "extraction" and offer["reason"] == "timeout"
    rejected("STALE_REVISION", demo.complete_shipment, SCOPE, identifier, actor(), 1)
    rejected("FORBIDDEN", demo.complete_shipment, SCOPE, identifier, actor(scope="importer-b"), 2)
    harness.activities.document_model = lambda *args: pytest.fail("A cancelled extraction called the model.")
    assert demo.complete_shipment(SCOPE, identifier, actor(), 2)["source"] == SOURCE
    assert demo.complete_shipment(SCOPE, identifier, actor(), 2) == {"duplicate": True, "id": identifier}
    harness.drain()
    state = harness.store.read(SCOPE, f"shipment/{identifier}")
    assert state["status"] == "Ready" and state["evidence"]["facts"] == fixture()["facts"]
    assert state["evidence"]["preparedResult"]["source"] == SOURCE
    assert state["evidence"]["preparedResult"]["reason"] == "timeout"
    assert all(field["anchor"] for field in state["evidence"]["fields"] if field["value"] is not None)
    expected = oracle(fixture()["shipment"], fixture()["facts"])
    assert state["calculation"]["exposureEUR"] == expected["exposureEUR"]
    kinds = {item["kind"]: item["status"] for item in harness.store.list(SCOPE, "execution/")}
    assert kinds == {"document_case": "Cancelled", "calculation_case": "Completed"}
    history = [event["type"] for event in harness.store.history(SCOPE, f"shipment/{identifier}")]
    assert history[-2:] == ["EvidenceExtracted", "CalculationCompleted"]


def test_prepared_extraction_after_an_error_equals_the_normal_ai_free_path(harness, demo, tmp_path):
    reference = Harness(tmp_path / "reference").ingest()
    harness.service.arm_fault(SCOPE, actor(), "extraction-error")
    identifier = admit(harness)
    harness.drain()
    offer = offers(harness)[identifier]
    assert offer["reason"] == "error" and offer["code"] == "DEMO_FAULT_INJECTED"
    state = harness.store.read(SCOPE, f"shipment/{identifier}")
    demo.complete_shipment(SCOPE, identifier, actor(), state["revision"])
    harness.drain()
    state = harness.store.read(SCOPE, f"shipment/{identifier}")
    assert state["evidence"]["facts"] == reference["evidence"]["facts"]
    assert state["calculation"]["inputHash"] == reference["calculation"]["inputHash"]
    assert state["calculation"]["exposureEUR"] == reference["calculation"]["exposureEUR"]


def test_expected_gap_is_not_a_failure_and_its_prepared_result_is_the_same_gap(harness, demo):
    identifier = admit(harness, 2, "missing")
    harness.drain()
    state = harness.store.read(SCOPE, f"shipment/{identifier}")
    assert state["exception"]["code"] == "MISSING_FIELD"
    assert offers(harness)[identifier] is None, "The expected evidence gap must not offer a fallback."
    gap = state["exception"]
    with harness.store.transaction(SCOPE) as transaction:
        transaction.append(
            f"shipment/{identifier}",
            "EvidenceRejected",
            {**gap, "code": "MODEL_RESPONSE", "message": "Foundry request failed (500)."},
        )
    offer = offers(harness)[identifier]
    assert offer["code"] == "MODEL_RESPONSE"
    state = harness.store.read(SCOPE, f"shipment/{identifier}")
    demo.complete_shipment(SCOPE, identifier, actor(), state["revision"])
    state = harness.store.read(SCOPE, f"shipment/{identifier}")
    assert (state["exception"]["code"], state["exception"]["message"]) == (gap["code"], gap["message"])
    assert state["exception"]["source"] == SOURCE and state["status"] == "NeedsReview"
    assert offers(harness)[identifier] is None


def test_only_prepared_demo_files_have_a_prepared_result(harness, demo, immediate):
    item = fixture()
    item["facts"]["direct"] = "0.70"
    shipment, identifier = item["shipment"], item["shipment"]["id"]
    harness.service.register(SCOPE, shipment, actor())
    document = harness.documents.retain(
        SCOPE, identifier, "changed.pdf", render_document(shipment, item["facts"], template=3)
    )
    harness.service.attach(SCOPE, identifier, document, actor(), 1)
    immediate(extraction=0)
    assert offers(harness)[identifier] is None
    rejected("FALLBACK_NOT_OFFERED", demo.complete_shipment, SCOPE, identifier, actor(), 2)
    other = fixture(1)
    other["shipment"]["supplier"] = "Not a prepared demo supplier"
    harness.service.register(SCOPE, other["shipment"], actor())
    data = render_document(other["shipment"], other["facts"])
    document = harness.documents.retain(SCOPE, "SHP-031", "other.pdf", data)
    harness.service.attach(SCOPE, "SHP-031", document, actor(), 1)
    assert offers(harness)["SHP-031"] is None


def test_prepared_calculation_after_a_calculation_timeout(harness, demo, immediate):
    identifier = admit(harness)
    start = next(row for row in harness.store.pending() if row["target"] == "durable")
    drive(workflows.document_case, start["body"]["work"], harness.activities)
    harness.store.published(start["id"])
    result = next(row for row in harness.store.pending() if row["target"] == "business")
    harness.service.process(result)
    harness.store.published(result["id"])
    state = harness.store.read(SCOPE, f"shipment/{identifier}")
    assert state["status"] == "CalculationQueued"
    assert offers(harness)[identifier] is None
    immediate(calculation=0)
    assert offers(harness)[identifier]["stage"] == "calculation"
    demo.complete_shipment(SCOPE, identifier, actor(), state["revision"])
    state = harness.store.read(SCOPE, f"shipment/{identifier}")
    assert state["status"] == "Ready" and state["calculation"]["preparedResult"]["stage"] == "calculation"
    expected = oracle(fixture()["shipment"], fixture()["facts"])
    assert state["calculation"]["exposureEUR"] == expected["exposureEUR"]
    harness.drain()
    assert harness.store.read(SCOPE, f"shipment/{identifier}")["revision"] == state["revision"]


def test_filing_receipt_fallback_uses_the_same_idempotent_registry_effect(harness, demo, immediate):
    artifact = harness.approved()
    harness.service.file(SCOPE, actor("declarant"), artifact["digest"], 3)
    declaration = harness.store.read(SCOPE, "declaration/2026")
    assert declaration["status"] == "Dispatching" and declaration["dispatch"]["at"]
    rejected("FALLBACK_NOT_OFFERED", demo.complete_filing, SCOPE, actor("declarant"), artifact["digest"], 4)
    immediate(filing=0)
    snapshot = demo.annotate_portfolio(SCOPE, harness.service.snapshot(SCOPE, actor()))
    assert snapshot["declaration"]["demoFallback"]["stage"] == "filing"
    rejected("FORBIDDEN", demo.complete_filing, SCOPE, actor("finance"), artifact["digest"], 4)
    rejected("STALE_REVISION", demo.complete_filing, SCOPE, actor("declarant"), artifact["digest"], 3)
    result = demo.complete_filing(SCOPE, actor("declarant"), artifact["digest"], 4)
    assert result["source"] == SOURCE
    filed = harness.store.read(SCOPE, "declaration/2026")
    assert filed["status"] == "FiledSimulated" and filed["receipt"]["completion"]["source"] == SOURCE
    assert demo.complete_filing(SCOPE, actor("declarant"), artifact["digest"], 4)["duplicate"] is True
    harness.drain()
    assert harness.store.read(SCOPE, "declaration/2026")["revision"] == filed["revision"]
    assert len(harness.store.effects(SCOPE)) == 1


def headers(client, role="operator"):
    response = client.post("/api/local-session", json={"role": role, "importer": SCOPE})
    return {"Authorization": f"Bearer {response.json()['token']}"}


def test_demo_routes_reset_partition_and_offer_prepared_results(harness, immediate):
    client = TestClient(create_app(harness.config, harness.store, harness.documents))
    auth = headers(client)
    row = fixture()
    assert client.post("/api/shipments", json=row["shipment"], headers=auth).status_code == 201
    data = render_document(row["shipment"], row["facts"])
    body = {"name": "SHP-026.pdf", "base64": base64.b64encode(data).decode(), "revision": 1}
    assert client.post("/api/shipments/SHP-026/document", json=body, headers=auth).status_code == 202
    snapshot = client.get("/api/portfolio", headers=auth).json()
    assert snapshot["demo"]["epoch"] == 0 and "demoFallback" not in snapshot["shipments"][0]
    response = client.post("/api/shipments/SHP-026/prepared-result", json={"revision": 2}, headers=auth)
    assert response.status_code == 409 and response.json()["code"] == "FALLBACK_NOT_OFFERED"
    immediate(extraction=0)
    fallback = client.get("/api/portfolio", headers=auth).json()["shipments"][0]["demoFallback"]
    assert fallback["label"] == "Complete with prepared result"
    response = client.post("/api/shipments/SHP-026/prepared-result", json={"revision": 2}, headers=auth)
    assert response.status_code == 200 and response.json()["source"] == SOURCE
    harness.drain()
    trace = client.get("/api/shipments/SHP-026/trace", headers=auth).json()
    assert any(event["data"].get("preparedResult", {}).get("source") == SOURCE for event in trace)
    status = client.get("/api/demo", headers=auth).json()
    assert status["epoch"] == 0 and status["timeoutSeconds"]["scan"] == 150
    assert client.post("/api/demo/reset", json={"epoch": 0}, headers=auth).json()["epoch"] == 1
    assert client.post("/api/demo/reset", json={"epoch": 0}, headers=auth).status_code == 409
    fresh = client.get("/api/portfolio", headers=auth).json()
    assert fresh["shipments"] == [] and fresh["demo"]["epoch"] == 1 and fresh["importer"] == SCOPE
    assert client.get("/api/growth", headers=auth).json()["catalog"] is None
    assert client.get("/api/commercial", headers=auth).status_code == 200
    assert client.get("/api/shipments/SHP-026/trace", headers=auth).status_code == 404
    assert client.post("/api/shipments", json=row["shipment"], headers=auth).status_code == 201
    pack = client.get("/api/evidence-pack", headers=auth).json()
    assert set(pack["events"]) == {"rules", "shipment/SHP-026"} and pack["effects"] == []
