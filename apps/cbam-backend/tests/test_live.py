"""Opt-in real HTTP journeys. Local uses the real scheduler; Azure also proves SQL/Blob/Bus/OCR."""

import base64
import os
import time
from copy import deepcopy
from uuid import uuid4

import httpx
import pytest
from azure.identity import AzureCliCredential

from carbon_harbor.fixtures import fixture, generate, render_document, spreadsheet

pytestmark = pytest.mark.skipif(not os.getenv("CBAM_TEST_URL"), reason="Explicit live test URL is required.")


@pytest.fixture(scope="module")
def live():
    with httpx.Client(base_url=os.environ["CBAM_TEST_URL"], timeout=90, follow_redirects=False) as client:
        response = client.get("/readyz")
        assert response.status_code == 200, response.text
        config = client.get("/api/config").json()
        credential = AzureCliCredential()
        tokens = {}
        scope = os.getenv("CBAM_TEST_IMPORTER", "importer-a")
        for role in ("operator", "finance", "declarant"):
            if config["mode"] == "local":
                session = client.post("/api/local-session", json={"role": role, "importer": scope})
                assert session.status_code == 200, session.text
                tokens[role] = session.json()["token"]
            else:
                tokens[role] = credential.get_token(f"api://{config['clientId']}/.default").token

        def call(path, value=None, *, role="operator", expected=200):
            headers = {"Authorization": "Bearer " + tokens[role]}
            scoped_path = (
                path if "importer=" in path else path + ("&" if "?" in path else "?") + f"importer={scope}"
            )
            result = (
                client.get("/api/" + scoped_path, headers=headers)
                if value is None
                else client.post("/api/" + scoped_path, json=value, headers=headers)
            )
            assert result.status_code == expected, f"{path}: {result.status_code}: {result.text[:2500]}"
            return result.json()

        yield client, call, config
        credential.close()


def until(read, predicate, *, timeout=180):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        value = read()
        if predicate(value):
            return value
        time.sleep(1)
    pytest.fail(f"Live state did not converge in {timeout}s. Last read-back: {str(value)[:4000]}")


def upload(call, identifier, name, data, revision, action="document"):
    return call(
        f"shipments/{identifier}/{action}",
        {
            "name": name,
            "base64": base64.b64encode(data).decode(),
            "revision": revision,
        },
        expected=202,
    )


def shipment(call, identifier):
    return next(item for item in call("portfolio")["shipments"] if item["shipment"]["id"] == identifier)


def test_live_compliance_intake_denial_repair_exact_approvals_and_replay(live):
    client, call, config = live
    assert client.get("/api/portfolio").status_code == 401
    call("portfolio?importer=importer-b", expected=403)
    for index in range(6):
        row = fixture(index)
        result = call("shipments", row["shipment"], expected=201)
        if not result.get("duplicate"):
            identifier = row["shipment"]["id"]
            upload(
                call,
                identifier,
                f"{identifier}-customs.xlsx",
                spreadsheet(list(row["shipment"]["customs"].items()), "Customs"),
                1,
                "customs-document",
            )
            upload(
                call,
                identifier,
                f"{identifier}.pdf",
                render_document(row["shipment"], row["facts"], variant="missing" if index == 2 else "clean"),
                2,
            )
    snapshot = until(
        lambda: call("portfolio"),
        lambda value: (
            len(value["shipments"]) >= 6
            and all(item["status"] in ("Ready", "NeedsReview") for item in value["shipments"])
        ),
    )
    assert (
        next(item for item in snapshot["shipments"] if item["shipment"]["id"] == "SHP-034")["status"]
        == "NeedsReview"
    )
    row = fixture(2)
    state = shipment(call, "SHP-034")
    customs = deepcopy(state["shipment"]["customs"])
    customs.update(
        mass=row["shipment"]["mass"],
        revision=customs["revision"] + 1,
        sourceKind="Explicit live-test synthetic correction",
    )
    call("shipments/SHP-034/customs", {"customs": customs, "revision": state["revision"]}, expected=202)
    state = shipment(call, "SHP-034")
    upload(
        call,
        "SHP-034",
        "SHP-034-clean.xlsx",
        render_document(row["shipment"], row["facts"], "xlsx", template=1),
        state["revision"],
    )
    until(lambda: shipment(call, "SHP-034"), lambda value: value["status"] == "Ready")
    for index in range(6):
        row = fixture(index)
        state = shipment(call, row["shipment"]["id"])
        assert state["evidence"]["facts"] == row["facts"]
        if config["mode"] == "azure":
            assert "Foundry" in state["evidence"]["extractor"]
            assert state["evidence"]["modelIdentity"] and state["evidence"]["requestId"]
        if not state["evidence"].get("verification"):
            call(
                f"shipments/{row['shipment']['id']}/verification",
                {"revision": state["revision"]},
                expected=202,
            )
    until(
        lambda: call("portfolio"), lambda value: all(item["status"] == "Ready" for item in value["shipments"])
    )
    state = shipment(call, "SHP-026")
    assert state["calculation"]["exposureEUR"] == "245736.00"
    artifact = call("declaration/prepare", {})
    declaration = call("portfolio")["declaration"]
    if config["mode"] == "local":
        call(
            "declaration/finance",
            {"digest": artifact["digest"], "revision": declaration["revision"]},
            expected=403,
        )
    call(
        "declaration/approve",
        {"digest": artifact["digest"], "revision": declaration["revision"]},
        role="declarant",
        expected=422,
    )
    call(
        "declaration/finance",
        {"digest": artifact["digest"], "revision": declaration["revision"]},
        role="finance",
    )
    declaration = call("portfolio")["declaration"]
    call(
        "declaration/approve",
        {"digest": artifact["digest"], "revision": declaration["revision"]},
        role="declarant",
    )
    call("pilot/fault", {"fault": "after-effect"})
    declaration = call("portfolio")["declaration"]
    call(
        "declaration/file",
        {"digest": artifact["digest"], "revision": declaration["revision"]},
        role="declarant",
        expected=202,
    )
    filed = until(lambda: call("portfolio"), lambda value: value["declaration"]["status"] == "FiledSimulated")
    assert filed["declaration"]["receipt"]["digest"] == artifact["digest"]
    before = call("operations")
    assert call("pilot/rebuild", {})["externalCalls"] == 0
    after = call("operations")
    assert after["paidOperations"] == before["paidOperations"]
    assert call("portfolio")["declaration"]["receipt"] == filed["declaration"]["receipt"]
    assert len(call("evidence-pack")["events"]["shipment/SHP-026"]) >= 6


def test_live_already_filed_identity_preserves_receipt_and_paid_ledger(live):
    _, call, _ = live
    before = call("portfolio")["declaration"]
    assert before and before["status"] == "FiledSimulated", "Run only against an explicitly filed proof."
    operations = call("operations")
    rejection = call("declaration/prepare", {}, expected=409)
    assert rejection["code"] == "ALREADY_FILED"
    assert call("portfolio")["declaration"] == before
    assert call("pilot/rebuild", {})["externalCalls"] == 0
    assert call("portfolio")["declaration"] == before
    after = call("operations")
    assert after["paidOperations"] == operations["paidOperations"]
    assert after["effects"] == operations["effects"] == 1


@pytest.mark.parametrize(
    "name,outcome,selected",
    [
        ("feasible-order", "Recommended", "EG-A"),
        ("competing-feasible-offers", "Recommended", "MA-B"),
        ("missing-critical-freight", "NeedsFacts", None),
        ("capacity-deadline-conflict", "NoGo", None),
        ("all-offers-infeasible", "NoGo", None),
        ("changed-offer", "Recommended", "MA-B"),
        ("hostile-document", "Recommended", "EG-A"),
        ("exhausted-budget", "Capped", None),
        ("cancelled-run", "Cancelled", None),
    ],
)
def test_live_real_commercial_agent_cases(live, name, outcome, selected):
    _, call, _ = live
    call("commercial/seed", {"caseName": name})
    catalog = call("commercial")["catalog"]
    before = call("operations")["paidOperations"]
    admitted = call(
        "commercial/start",
        {
            "key": str(uuid4()),
            "catalogRevision": catalog["revision"],
            "turnLimit": 0 if name == "exhausted-budget" else 8,
        },
        expected=202,
    )
    if name == "cancelled-run":
        call(f"commercial/runs/{admitted['id']}/cancel", {})
    run = until(
        lambda: next(row for row in call("commercial")["runs"] if row["id"] == admitted["id"]),
        lambda value: value["status"] not in ("Queued", "Investigating"),
        timeout=240,
    )
    assert run["status"] == outcome, run
    if outcome == "Capped":
        assert call("operations")["paidOperations"] == before and run["turns"] == 0
    elif outcome == "Cancelled":
        assert (
            next(
                row for row in call("operations")["execution"] if row["instanceId"] == admitted["instanceId"]
            )["status"]
            == "Cancelled"
        )
    else:
        assert run["artifact"]["selectedOfferId"] == selected
        assert run["trace"] and all(turn["model"] and turn["requestId"] for turn in run["trace"])
        assert run["turns"] <= 8 and run["toolCalls"] <= 24
        if name == "feasible-order":
            alternative = run["artifact"]["alternatives"][0]
            assert (
                alternative["landedCostEUR"],
                alternative["marginEUR"],
                alternative["requiredFundingEUR"],
            ) == ("1015585.00", "284415.00", "755585.00")
            call(f"commercial/runs/{run['id']}/review", {"digest": run["artifact"]["digest"]})
            call(
                f"commercial/runs/{run['id']}/approve", {"digest": run["artifact"]["digest"]}, role="finance"
            )
        if name == "missing-critical-freight":
            assert (
                run["artifact"]["factRequests"]
                and run["artifact"]["alternatives"][0]["landedCostEUR"] is None
            )


def test_live_frozen_holdout_has_no_accepted_critical_errors(live, tmp_path):
    _, call, config = live
    manifest = generate(tmp_path)
    for row in manifest["holdout"]:
        scoped_shipment = deepcopy(row["shipment"])
        scoped_shipment["importer"] = os.getenv("CBAM_TEST_IMPORTER", "importer-a")
        scoped_shipment["eori"] = (
            "PTDEMO000001" if scoped_shipment["importer"] == "importer-a" else "PTDEMO000002"
        )
        scoped_shipment["customs"].update(importer=scoped_shipment["importer"], eori=scoped_shipment["eori"])
        result = call("shipments", scoped_shipment, expected=201)
        if not result.get("duplicate"):
            upload(call, row["shipment"]["id"], row["name"], (tmp_path / row["name"]).read_bytes(), 1)
    identifiers = {row["shipment"]["id"] for row in manifest["holdout"]}
    result = until(
        lambda: call("portfolio"),
        lambda value: all(
            row["status"] in ("Ready", "NeedsReview")
            for row in value["shipments"]
            if row["shipment"]["id"] in identifiers
        ),
    )
    states = {row["shipment"]["id"]: row for row in result["shipments"]}
    accepted, bad_detected = 0, 0
    for row in manifest["holdout"]:
        state = states[row["shipment"]["id"]]
        if state["status"] == "Ready":
            assert row["expected"] == "ACCEPT" and state["evidence"]["facts"] == row["facts"], state
            assert all(field["anchor"] for field in state["evidence"]["fields"] if field["value"] is not None)
            accepted += 1
        if row["expected"] == "REVIEW":
            assert state["status"] == "NeedsReview", state
            bad_detected += 1
    assert accepted >= 6 and bad_detected == 4
    print(
        {
            "proof": "real-azure" if config["mode"] == "azure" else "real-scheduler-local-parser",
            "cleanAccepted": accepted,
            "cleanTotal": 8,
            "badDetected": bad_detected,
            "badTotal": 4,
            "acceptedCriticalErrors": 0,
        }
    )
