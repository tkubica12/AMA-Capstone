from copy import deepcopy

import pytest
from conftest import actor, drive

from carbon_harbor.domain import PILOT_RULES, DomainError, digest
from carbon_harbor.fixtures import fixture
from carbon_harbor.insights import build_insights
from carbon_harbor.service import Service
from carbon_harbor.store import Store


def rejected(code, function, *args):
    with pytest.raises(DomainError) as error:
        function(*args)
    assert error.value.code == code


def test_retained_provenance_and_outer_manager_owns_routing(harness):
    state = harness.ingest(actual=True)
    assert state["calculation"]["exposureEUR"] == "245736.00"
    assert digest(harness.documents.read(state["document"])) == state["document"]["digest"]
    assert all(field["anchor"] for field in state["evidence"]["fields"] if field["value"] is not None)
    executions = harness.store.list("importer-a", "execution/")
    assert sorted(item["kind"] for item in executions) == [
        "calculation_case",
        "calculation_case",
        "document_case",
    ]
    assert all(item["status"] == "Completed" for item in executions)


def test_customs_exception_and_duplicate_line(harness):
    harness.ingest(fixture(2))
    rejected("NOT_READY", harness.service.prepare, "importer-a", actor())
    item = fixture(1)
    item["shipment"]["customs"]["lineId"] = fixture(2)["shipment"]["customs"]["lineId"]
    rejected("DUPLICATE_CUSTOMS", harness.service.register, "importer-a", item["shipment"], actor())


def test_source_revision_immediately_invalidates_signoff(harness):
    artifact = harness.approved()
    state = harness.store.read("importer-a", "shipment/SHP-026")
    harness.service.attach("importer-a", "SHP-026", state["document"], actor(), state["revision"])
    rejected("NOT_READY", harness.service.file, "importer-a", actor("declarant"), artifact["digest"], 3)
    harness.drain()
    rejected("STALE_APPROVAL", harness.service.file, "importer-a", actor("declarant"), artifact["digest"], 3)
    assert (
        sum(
            event["type"] == "SourceRetained"
            for event in harness.store.history("importer-a", "shipment/SHP-026")
        )
        == 2
    )


def test_rule_change_recalculates_and_invalidates(harness):
    artifact = harness.approved()
    rules = deepcopy(PILOT_RULES)
    rules["id"], rules["defaultFactors"]["EG/2523100090"] = "synthetic-2026.2", "1.00"
    harness.service.install_rules("importer-a", rules, actor())
    rejected("NOT_READY", harness.service.prepare, "importer-a", actor())
    harness.drain()
    rejected("STALE_APPROVAL", harness.service.file, "importer-a", actor("declarant"), artifact["digest"], 3)
    assert harness.store.read("importer-a", "shipment/SHP-026")["calculation"]["ruleset"] == rules["id"]


def test_repreparing_identical_filed_artifact_preserves_terminal_receipt_and_single_effect(harness):
    artifact = harness.approved()
    harness.service.file("importer-a", actor("declarant"), artifact["digest"], 3)
    harness.drain()
    filed = harness.store.read("importer-a", "declaration/2026")
    assert filed["status"] == "FiledSimulated"
    rejected("ALREADY_FILED", harness.service.prepare, "importer-a", actor())
    assert harness.store.read("importer-a", "declaration/2026") == filed
    assert len(harness.store.effects("importer-a")) == 1 and harness.store.pending() == []
    state = harness.store.read("importer-a", "shipment/SHP-026")
    harness.service.attach("importer-a", "SHP-026", state["document"], actor(), state["revision"])
    harness.drain()
    replacement = harness.service.prepare("importer-a", actor())
    assert replacement["digest"] != artifact["digest"]
    assert harness.store.read("importer-a", "declaration/2026")["status"] == "Draft"


@pytest.mark.parametrize("effective", ["2026-07-01", "2027-01-01", "not-a-date"])
def test_unsupported_effective_dates_are_not_silently_applied(harness, effective):
    rules = deepcopy(PILOT_RULES)
    rules.update(id="new-synthetic-version", effectiveFrom=effective)
    rejected("RULES_EFFECTIVE_DATE", harness.service.install_rules, "importer-a", rules, actor())
    assert harness.store.read("importer-a", "rules") is None


def test_bad_product_schema_is_rejected_before_recording(harness):
    rules = deepcopy(PILOT_RULES)
    rules["products"]["2523100090"].pop("directBenchmark")
    rejected("RULES_CONTRACT", harness.service.install_rules, "importer-a", rules, actor())


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"kind": "unknown"},
        {"kind": "filing"},
        {"kind": "filing", "digest": "not-a-digest"},
        {"kind": "durable-result", "instanceId": "x", "resultHash": "a" * 64},
    ],
)
def test_poison_business_messages_fail_with_explicit_domain_errors(harness, body):
    rejected(
        "BUS_SCHEMA", harness.service.process, {"id": "poison-test", "scope": "importer-a", "body": body}
    )


def test_dead_outbox_redrive_is_scoped_audited_and_keeps_original_work(harness):
    harness.ingest()
    from carbon_harbor.fixtures import render_document

    row = fixture()
    source = harness.documents.retain(
        "importer-a", "SHP-026", "new.pdf", render_document(row["shipment"], row["facts"])
    )
    state = harness.store.read("importer-a", "shipment/SHP-026")
    harness.service.attach("importer-a", "SHP-026", source, actor(), state["revision"])
    delivery = harness.store.pending()[0]
    for _ in range(5):
        harness.store.failed(delivery["id"], DomainError("TEST_DELIVERY", "Injected transport outage"))
    assert harness.store.pending() == []
    rejected(
        "NOT_FOUND",
        harness.service.redrive,
        "importer-b",
        {"id": delivery["id"], "reason": "Transport repaired"},
        actor(scope="importer-b"),
    )
    result = harness.service.redrive(
        "importer-a", {"id": delivery["id"], "reason": "Transport repaired"}, actor()
    )
    assert result["redriven"] == delivery["id"] and harness.store.pending()[0]["body"] == delivery["body"]
    audit = harness.store.history("importer-a", "delivery/" + digest(delivery["id"]))
    assert audit[0]["type"] == "OutboxRedriven" and audit[0]["data"]["priorAttempts"] == 5
    harness.drain()
    assert harness.store.read("importer-a", "shipment/SHP-026")["status"] == "Ready"


@pytest.mark.parametrize("second_mass,exempt", ((None, True), ("0.000001", False)))
def test_importer_year_fifty_tonne_threshold(harness, second_mass, exempt):
    first = fixture()
    first["shipment"]["mass"] = first["shipment"]["customs"]["mass"] = "50"
    harness.ingest(first)
    if second_mass:
        second = fixture(1)
        second["shipment"]["mass"] = second["shipment"]["customs"]["mass"] = second_mass
        harness.ingest(second)
    artifact = harness.service.prepare("importer-a", actor())
    assert artifact["exempt"] is exempt
    assert (artifact["certificateQuantity"] == "0.000000") is exempt
    assert len(artifact["lines"]) == (2 if second_mass else 1)


def test_two_countries_aggregate_but_importers_do_not(harness):
    harness.ingest()
    harness.ingest(fixture(1))
    assert harness.service.prepare("importer-a", actor())["totalMassTonnes"] == "25600.000000"
    harness.ingest(fixture(1, "importer-b"))
    assert (
        harness.service.prepare("importer-b", actor(scope="importer-b"))["totalMassTonnes"] == "7600.000000"
    )
    rejected("FORBIDDEN", harness.service.snapshot, "importer-a", actor(scope="importer-b"))


def test_separate_exact_artifact_approval_authorities(harness):
    harness.ingest()
    artifact = harness.service.prepare("importer-a", actor())
    rejected("FORBIDDEN", harness.service.approval, "importer-a", "finance", actor(), artifact["digest"], 1)
    rejected(
        "FINANCE_REQUIRED",
        harness.service.approval,
        "importer-a",
        "declarant",
        actor("declarant"),
        artifact["digest"],
        1,
    )
    harness.service.approval("importer-a", "finance", actor("finance"), artifact["digest"], 1)
    rejected(
        "SIGNOFF_REQUIRED", harness.service.file, "importer-a", actor("declarant"), artifact["digest"], 2
    )
    assert harness.store.effects("importer-a") == []
    harness.service.prepare("importer-a", actor())
    rejected(
        "STALE_REVISION",
        harness.service.approval,
        "importer-a",
        "finance",
        actor("finance"),
        artifact["digest"],
        1,
    )


def test_timeout_before_effect_retries_same_key(harness):
    artifact = harness.approved()
    harness.service.arm_fault("importer-a", actor(), "before-effect")
    revision = harness.store.read("importer-a", "declaration/2026")["revision"]
    harness.service.file("importer-a", actor("declarant"), artifact["digest"], revision)
    message = harness.store.pending()[0]
    rejected("MOCK_TIMEOUT_BEFORE_EFFECT", harness.service.process, message)
    assert harness.store.effects("importer-a") == []
    Service(harness.store).process(message)
    Service(harness.store).process(message)
    assert len(harness.store.effects("importer-a")) == 1


def test_timeout_after_effect_unknown_then_one_receipt(harness):
    artifact = harness.approved()
    harness.service.arm_fault("importer-a", actor(), "after-effect")
    revision = harness.store.read("importer-a", "declaration/2026")["revision"]
    harness.service.file("importer-a", actor("declarant"), artifact["digest"], revision)
    first = harness.store.pending()[0]
    harness.service.process(first)
    harness.store.published(first["id"])
    assert harness.store.read("importer-a", "declaration/2026")["status"] == "OutcomeUnknown"
    rejected("DISPATCH_LOCK", harness.service.prepare, "importer-a", actor())
    harness.drain()
    assert harness.store.read("importer-a", "declaration/2026")["status"] == "FiledSimulated"
    assert len(harness.store.effects("importer-a")) == 1


def test_outbox_survives_close_reopen_and_rebuild_has_no_external_calls(harness):
    item = fixture()
    harness.service.register("importer-a", item["shipment"], actor())
    from carbon_harbor.fixtures import render_document

    document = harness.documents.retain(
        "importer-a", "SHP-026", "retained.pdf", render_document(item["shipment"], item["facts"])
    )
    harness.service.attach("importer-a", "SHP-026", document, actor(), 1)
    restarted = Store(harness.store.file)
    harness.store, harness.service.store, harness.activities.store = restarted, restarted, restarted
    harness.drain()
    before = digest(restarted.list("importer-a", ""))
    assert restarted.rebuild("importer-a")["externalCalls"] == 0
    assert digest(restarted.list("importer-a", "")) == before


def test_older_execution_cannot_regress_new_source(harness):
    item = fixture()
    harness.service.register("importer-a", item["shipment"], actor())
    from carbon_harbor.fixtures import render_document

    document = harness.documents.retain(
        "importer-a", "SHP-026", "retained.pdf", render_document(item["shipment"], item["facts"])
    )
    harness.service.attach("importer-a", "SHP-026", document, actor(), 1)
    old = harness.store.pending()[0]["body"]["work"]
    harness.service.attach("importer-a", "SHP-026", document, actor(), 2)
    from carbon_harbor.workflows import document_case

    result, _ = drive(document_case, old, harness.activities)
    assert result["status"] == "Superseded"
    harness.drain()
    assert harness.store.read("importer-a", "shipment/SHP-026")["inputRevision"] == 3
    assert harness.store.read("importer-a", "shipment/SHP-026")["status"] == "Ready"


def test_unknown_cost_is_null_and_negative_delta_is_not_savings(harness):
    state = harness.ingest()
    insights = harness.service.snapshot("importer-a", actor())["insights"]
    assert insights["ledger"]["completeTotalEUR"] is None
    assert "SHP-026.otherEUR" in insights["missingFacts"]
    state["comparison"] = {"default": {"exposureEUR": "10.00"}, "actual": {"exposureEUR": "20.00"}}
    changes = build_insights([state], PILOT_RULES)["changes"]
    assert changes[0]["conditionalDeltaEUR"] == "-10.00"
    assert changes[0]["guaranteedSavings"] is False


def test_historical_cutoff_and_event_gap(harness):
    with harness.store.transaction("importer-a") as transaction:
        transaction.append("rules", "RulesInstalled", PILOT_RULES, known_at="2026-04-01T00:00:00.000Z")
        transaction.append(
            "shipment/SHP-026",
            "ShipmentRegistered",
            fixture()["shipment"],
            known_at="2026-04-02T00:00:00.000Z",
        )
        transaction.append(
            "rules", "RulesInstalled", {**PILOT_RULES, "id": "later"}, known_at="2026-04-04T00:00:00.000Z"
        )
    snapshot = harness.service.snapshot("importer-a", actor(), "2026-04-03T14:00:00+02:00")
    assert snapshot["snapshotCutoff"] == "2026-04-03T12:00:00.000Z"
    assert snapshot["ruleset"] == PILOT_RULES["id"]
    with harness.store.connection() as connection:
        connection.query(
            "INSERT INTO events(id,scope,stream,seq,kind,body,known_at) "
            "SELECT 'synthetic-gap',scope,stream,seq+2,kind,body,known_at FROM events "
            "WHERE scope=? AND stream=? AND seq=2",
            ("importer-a", "rules"),
        )
    rejected("EVENT_GAP", harness.store.rebuild, "importer-a")
