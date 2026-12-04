"""Demo support: fresh data epochs, rehearsal faults and prepared results after a failed or timed-out step.

A prepared result is the known-good outcome of a prepared demo step, recorded through the same domain path
(events, process manager, deterministic calculator) and visibly marked ``source: prepared-demo-result`` with the
observed failure or timeout. It is offered only after the live step failed or exceeded its timeout, only for the
prepared demo fixtures, and every value comes from deterministic code: the retained original parsed without AI
and checked against the fixture ground truth, the deterministic calculator, the mock registry's idempotent
receipt, or the radar's deterministic evaluator. Nothing is invented or typed by hand.
"""

from __future__ import annotations

import logging
import re
from datetime import UTC, datetime

from .auth import Actor, authorize, authorize_any
from .documents import Documents, local_fields, pdf_lines, validate_extraction, workbook_lines
from .domain import DomainError, calculation_result, digest, now, require
from .fixtures import fixture
from .growth import conclude, current_dependencies, evaluate_match, expected_class, fact_request
from .process import ProcessManager
from .service import expected_revision
from .store import Store, Transaction

LOG = logging.getLogger("carbon_harbor.demo")
SOURCE = "prepared-demo-result"
LABEL = "Complete with prepared result"
WAIT_SECONDS = {"extraction": 60, "calculation": 30, "filing": 30, "scan": 150}
FIXTURE_IDS = ("SHP-026", "SHP-031", "SHP-034", "SHP-040", "SHP-041", "SHP-042")
EXTRACTOR = "Prepared result: deterministic parser, checked against fixture ground truth"


def instant(value) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else None


def ground_truth(item: dict) -> dict | None:
    """The fixture this import was registered from, or None for anything that is not a prepared demo import."""
    shipment = item.get("shipment") or {}
    if shipment.get("id") not in FIXTURE_IDS or shipment.get("importer") not in ("importer-a", "importer-b"):
        return None
    truth = fixture(FIXTURE_IDS.index(shipment["id"]), shipment["importer"])
    return truth if digest(truth["shipment"]) == item.get("registrationHash") else None


def expected_values(truth: dict) -> dict:
    shipment, facts = truth["shipment"], truth["facts"]
    precursor = facts["precursors"][0] if facts["precursors"] else {}
    return {
        "shipmentId": shipment["id"],
        "installation": facts["installation"],
        "cn": facts["cn"],
        "period": facts["period"],
        "mass": shipment["mass"],
        "massUnit": shipment["massUnit"],
        "origin": shipment["origin"],
        "direct": facts["direct"],
        "indirect": facts["indirect"],
        "functionalUnit": facts["functionalUnit"],
        "precursorRatio": precursor.get("ratio"),
        "precursorDirect": precursor.get("direct"),
        "precursorIndirect": precursor.get("indirect"),
        "precursorBenchmark": precursor.get("benchmark"),
        "precursorCn": precursor.get("cn"),
    }


def waited(since: datetime | None, at: datetime, stage: str) -> dict | None:
    if since is None:
        return None
    seconds = (at - since).total_seconds()
    if seconds < WAIT_SECONDS[stage]:
        return None
    return {"reason": "timeout", "waitedSeconds": int(seconds), "limitSeconds": WAIT_SECONDS[stage]}


def failure(value: dict) -> dict:
    return {"reason": "error", "code": value.get("code"), "message": value.get("message")}


def filing_offer(declaration: dict | None, at: datetime) -> dict | None:
    if not declaration or declaration.get("status") not in ("Dispatching", "OutcomeUnknown"):
        return None
    reason = waited(instant((declaration.get("dispatch") or {}).get("at")), at, "filing")
    return {"stage": "filing", **reason, "label": LABEL} if reason else None


def scan_offer(run: dict, dependencies: str | None, at: datetime) -> dict | None:
    if run.get("preparedResult") or run.get("dependencies") != dependencies:
        return None
    status = run.get("status")
    if status in ("Failed", "Capped", "OutcomeUnknown"):
        return {"stage": "scan", **failure(run), "label": LABEL}
    if status in ("Queued", "Investigating"):
        reason = waited(instant(run.get("startedAt")), at, "scan")
        return {"stage": "scan", **reason, "label": LABEL} if reason else None
    return None


def prepared_pitch(result: dict) -> str:
    threshold = f" within the {result['threshold']} tCO2e/t limit" if result["threshold"] else ""
    return (
        f"Prepared demo result from the deterministic evaluator: {result['evidenceStatus'].lower()} intensity "
        f"{result['intensity']} tCO2e/t{threshold}, margin {result['marginPercent']}% against "
        f"{result['benchmark']['marginPercent']}% for the same supply on default values."
    )[:400]


def prepared_scan(context: dict, scope: str, reason: str) -> dict:
    """Evaluate every same-product pair and classify each signal with the documented rule; no model output."""
    signals, options = context["signals"], context["supply"]
    run = {
        "signalsListed": True,
        "supplyListed": True,
        "readSignals": [signal["id"] for signal in signals],
        "evaluations": [],
        "factRequests": [],
    }
    shortlist, declined, needs = [], [], []
    for signal in signals:
        evaluated = {}
        for option in options:
            if option["product"] == signal["product"]:
                result = evaluate_match(signal, option, context["policy"], context["rules"], scope)
                run["evaluations"].append(result)
                evaluated[option["id"]] = result
        _, (kind, value) = expected_class(signal, options, evaluated)
        if kind == "shortlist":
            shortlist.append(
                {"signalId": signal["id"], "supplyId": value, "pitch": prepared_pitch(evaluated[value])}
            )
        elif kind == "needsFacts":
            needs.append({"signalId": signal["id"], "fields": value})
            run["factRequests"].extend(fact_request(signal, field) for field in value)
        else:
            reasons = [text for key in sorted(evaluated) for text in evaluated[key]["reasons"]]
            declined.append(
                {
                    "signalId": signal["id"],
                    "reason": (reasons[0] if reasons else "No supply option offers this product.")[:300],
                }
            )
    summary = (
        f"Prepared demo result after the AI scan {reason}: the deterministic evaluator checked all "
        f"{len(run['evaluations'])} same-product signal and supply pairs and classified every signal with the "
        f"documented rule ({len(shortlist)} shortlisted, {len(declined)} declined, {len(needs)} need facts). "
        "No model output was used."
    )
    conclude(
        context, run, {"shortlist": shortlist, "declined": declined, "needsFacts": needs, "summary": summary}
    )
    return run


class Demo:
    def __init__(self, store: Store, documents: Documents, mode: str = "local"):
        self.store, self.documents, self.mode, self.manager = store, documents, mode, ProcessManager()
        self.outcomes: dict[tuple[str, str], dict | None] = {}

    # Fresh start -----------------------------------------------------------------------------------------
    def status(self, importer: str, actor: Actor) -> dict:
        authorize_any(actor, importer, ("operator", "compliance_reader", "growth_reader"))
        info = self.store.epoch(importer)
        return {
            **info,
            "faults": self.store.demo_faults(info["partition"]),
            "timeoutSeconds": WAIT_SECONDS,
            "fallbackLabel": LABEL,
        }

    def reset(self, importer: str, actor: Actor, expected: int) -> dict:
        authorize(actor, importer)
        started = self.store.reset(importer, expected, actor.id)
        LOG.info("demo_epoch_started importer=%s epoch=%s", importer, started["epoch"])
        return {**started, "empty": True}

    # Offers (only after a failure or timeout) ------------------------------------------------------------
    def extraction_outcome(self, item: dict) -> dict | None:
        """Known-good outcome of the retained prepared file: deterministic parse checked against ground truth."""
        document, truth = item.get("document"), ground_truth(item)
        if not document or not truth:
            return None
        key = (document["digest"], item["registrationHash"])
        if key in self.outcomes:
            return self.outcomes[key]
        outcome = None
        try:
            data = self.documents.read(document)
            lines = workbook_lines(data) if document["type"] == "xlsx" else pdf_lines(data)["lines"]
            fields, expected = local_fields(lines), expected_values(truth)
            if all(field["value"] is None or field["value"] == expected[field["name"]] for field in fields):
                opened = {"lines": lines, "documentPages": None}
                try:
                    evidence = validate_extraction(
                        document, item["shipment"], opened, fields, mode=self.mode, model=None
                    )
                    if evidence["facts"] == truth["facts"]:
                        outcome = {"kind": "evidence", "evidence": evidence}
                except DomainError as error:
                    outcome = {"kind": "rejected", "code": error.code, "message": str(error)}
        except DomainError:
            outcome = None
        if len(self.outcomes) >= 64:
            self.outcomes.clear()
        self.outcomes[key] = outcome
        return outcome

    def shipment_offer(self, item: dict, executions: list[dict], at: datetime) -> dict | None:
        if not ground_truth(item):
            return None
        status, exception = item.get("status"), item.get("exception") or {}
        stage, reason = None, None
        if status == "EvidenceQueued" and item.get("document"):
            stage = "extraction"
        elif status == "CalculationQueued" and item.get("evidence"):
            stage = "calculation"
        elif status == "NeedsReview" and exception and exception.get("source") != SOURCE:
            if item.get("document") and not item.get("evidence"):
                stage, reason = "extraction", failure(exception)
            elif item.get("evidence") and not item.get("calculation"):
                stage, reason = "calculation", failure(exception)
        if stage is None:
            return None
        if reason is None:
            kind = "document_case" if stage == "extraction" else "calculation_case"
            requested = [
                instant(execution.get("requestedAt"))
                for execution in executions
                if execution.get("kind") == kind
                and (execution.get("input") or {}).get("shipment", {}).get("id") == item["shipment"]["id"]
                and execution["input"].get("inputRevision") == item.get("inputRevision")
            ]
            reason = waited(max((value for value in requested if value), default=None), at, stage)
            if reason is None:
                return None
        if stage == "extraction":
            outcome = self.extraction_outcome(item)
            if outcome is None:
                return None
            if (
                reason["reason"] == "error"
                and outcome["kind"] == "rejected"
                and (reason["code"], reason["message"]) == (outcome["code"], outcome["message"])
            ):
                return None
        return {"stage": stage, **reason, "label": LABEL}

    def annotate_portfolio(self, partition: str, snapshot: dict) -> dict:
        at = datetime.now(UTC)
        attention = [
            item
            for item in snapshot["shipments"]
            if item.get("status") in ("EvidenceQueued", "CalculationQueued", "NeedsReview")
        ]
        pending = any(item.get("status") in ("EvidenceQueued", "CalculationQueued") for item in attention)
        executions = self.store.list(partition, "execution/") if pending else []
        for item in attention:
            try:
                offer = self.shipment_offer(item, executions, at)
            except Exception:
                LOG.exception("demo_fallback_offer_failed shipment=%s", item.get("shipment", {}).get("id"))
                offer = None
            if offer:
                item["demoFallback"] = offer
        offer = filing_offer(snapshot.get("declaration"), at)
        if offer:
            snapshot["declaration"]["demoFallback"] = offer
        return snapshot

    def annotate_growth(self, snapshot: dict) -> dict:
        at = datetime.now(UTC)
        for run in snapshot["runs"]:
            offer = scan_offer({**run, "status": run.get("recordedStatus")}, snapshot["dependencies"], at)
            if offer:
                run["demoFallback"] = offer
        snapshot["observedAt"] = now()
        return snapshot

    # Completion through the same domain path --------------------------------------------------------------
    def marker(self, offer: dict, actor: Actor, basis: str) -> dict:
        details = {
            key: offer[key] for key in ("code", "message", "waitedSeconds", "limitSeconds") if key in offer
        }
        return {
            "source": SOURCE,
            "stage": offer["stage"],
            "reason": offer["reason"],
            **details,
            "basis": basis,
            "actor": actor.id,
            "at": now(),
        }

    def cancel_executions(self, transaction: Transaction, actor: Actor, matches) -> list[str]:
        cancelled = []
        for execution in transaction.list("execution/"):
            if execution.get("status") == "Requested" and matches(execution):
                transaction.append(
                    f"execution/{execution['instanceId']}",
                    "ExecutionCancelled",
                    {
                        "status": "Cancelled",
                        "actor": actor.id,
                        "reason": "Superseded by a prepared demo result after a failure or timeout.",
                        "runtimeTermination": "Requested; a late result is recorded as ignored.",
                    },
                )
                transaction.enqueue(
                    "durable",
                    {"action": "terminate", "instanceId": execution["instanceId"]},
                    f"cancel-{execution['instanceId']}",
                )
                cancelled.append(execution["instanceId"])
        return cancelled

    def complete_shipment(self, partition: str, identifier: str, actor: Actor, expected: int) -> dict:
        authorize(actor, partition)
        expected_revision(expected)
        stream = f"shipment/{identifier}"
        item = self.store.read(partition, stream)
        require(item, "NOT_FOUND", "Shipment not found.", 404)
        offer = self.shipment_offer(item, self.store.list(partition, "execution/"), datetime.now(UTC))
        if offer is None:
            if (
                (item.get("evidence") or {}).get("preparedResult")
                or (item.get("exception") or {}).get("source") == SOURCE
                or (item.get("calculation") or {}).get("preparedResult")
            ):
                return {"duplicate": True, "id": identifier}
            raise DomainError(
                "FALLBACK_NOT_OFFERED",
                "A prepared result is offered only after this step failed or exceeded its timeout.",
                409,
            )
        outcome = self.extraction_outcome(item) if offer["stage"] == "extraction" else None
        with self.store.transaction(partition) as transaction:
            current = transaction.get(stream)
            require(
                current["revision"] == expected == item["revision"],
                "STALE_REVISION",
                "The import changed a moment ago. Reload before completing it.",
                409,
            )
            self.cancel_executions(
                transaction,
                actor,
                lambda execution: (
                    execution["kind"] in ("document_case", "calculation_case")
                    and (execution.get("input") or {}).get("shipment", {}).get("id") == identifier
                ),
            )
            if offer["stage"] == "extraction" and outcome["kind"] == "evidence":
                mark = self.marker(offer, actor, EXTRACTOR)
                evidence = {**outcome["evidence"], "extractor": EXTRACTOR, "preparedResult": mark}
                self.manager.record(transaction, stream, "EvidenceExtracted", evidence, expected)
            elif offer["stage"] == "extraction":
                mark = self.marker(offer, actor, EXTRACTOR + "; the prepared file omits this value")
                self.manager.record(
                    transaction,
                    stream,
                    "EvidenceRejected",
                    {
                        "code": outcome["code"],
                        "message": outcome["message"],
                        "sourceHash": current["document"]["digest"],
                        "next": "Inspect the recorded failure and original. A new revision is required for "
                        "unknown paid outcomes.",
                        "source": SOURCE,
                        "preparedResult": mark,
                    },
                    expected,
                )
            else:
                mark = self.marker(
                    offer, actor, "Deterministic calculator run inline on the recorded evidence"
                )
                result = calculation_result(
                    current["shipment"], current["evidence"], transaction.get("rules")["rules"]
                )
                result["calculation"] = {**result["calculation"], "preparedResult": mark}
                self.manager.record(transaction, stream, "CalculationCompleted", result, expected)
        return {"completed": True, "id": identifier, "stage": offer["stage"], "source": SOURCE}

    def complete_filing(self, partition: str, actor: Actor, artifact_digest: str, expected: int) -> dict:
        authorize(actor, partition, "declarant")
        expected_revision(expected)
        declaration = self.store.read(partition, "declaration/2026")
        require(declaration, "NOT_FOUND", "Prepare a draft first.", 404)
        if (
            declaration.get("status") == "FiledSimulated"
            and (declaration.get("receipt") or {}).get("digest") == artifact_digest
        ):
            return {"duplicate": True, "receipt": declaration["receipt"]}
        offer = filing_offer(declaration, datetime.now(UTC))
        require(
            offer,
            "FALLBACK_NOT_OFFERED",
            "A prepared result is offered only after the filing receipt exceeded its timeout.",
            409,
        )
        require(
            isinstance(artifact_digest, str) and declaration["artifact"]["digest"] == artifact_digest,
            "ARTIFACT_REVISION",
            "Complete the exact dispatched draft.",
            409,
        )
        require(
            declaration["revision"] == expected,
            "STALE_REVISION",
            "The declaration changed a moment ago. Reload before completing it.",
            409,
        )
        receipt = self.store.effect(partition, f"{partition}-{artifact_digest}", artifact_digest)
        mark = self.marker(offer, actor, "Mock registry receipt read inline by the same idempotency key")

        def complete(transaction: Transaction) -> dict:
            state = transaction.get("declaration/2026")
            if state.get("status") == "FiledSimulated":
                return {"duplicate": True, "receipt": state["receipt"]}
            require(
                state["revision"] == expected,
                "STALE_REVISION",
                "The declaration changed a moment ago. Reload before completing it.",
                409,
            )
            if state.get("fault"):
                transaction.append("declaration/2026", "FaultConsumed", {"fault": state["fault"]})
            transaction.append("declaration/2026", "FilingAcknowledged", {**receipt, "completion": mark})
            return {"completed": True, "receipt": receipt, "source": SOURCE}

        return self.store.write(partition, complete)

    def complete_scan(self, partition: str, run_id: str, actor: Actor, expected: int) -> dict:
        authorize(actor, partition, "commercial")
        expected_revision(expected)
        require(
            isinstance(run_id, str) and re.fullmatch(r"[a-f0-9]{32}", run_id),
            "NOT_FOUND",
            "Radar scan not found.",
            404,
        )
        stream = f"growth/run/{run_id}"
        with self.store.transaction(partition) as transaction:
            run = transaction.get(stream)
            require(run["revision"], "NOT_FOUND", "Radar scan not found.", 404)
            offer = scan_offer(run, current_dependencies(transaction), datetime.now(UTC))
            if offer is None:
                if run.get("preparedResult") and run.get("status") == "Concluded":
                    return {"duplicate": True, "id": run_id}
                raise DomainError(
                    "FALLBACK_NOT_OFFERED",
                    "A prepared result is offered only after the scan failed or exceeded its timeout.",
                    409,
                )
            require(
                run["revision"] == expected,
                "STALE_REVISION",
                "The scan changed a moment ago. Reload before completing it.",
                409,
            )
            execution = next(
                (
                    value
                    for value in transaction.list("execution/")
                    if value["kind"] == "growth_scan" and value["input"].get("runId") == run_id
                ),
                None,
            )
            require(execution, "EXECUTION_SCOPE", "No business request owns this scan.", 409)
            reason = "timed out" if offer["reason"] == "timeout" else "failed"
            prepared = prepared_scan(execution["input"]["context"], partition, reason)
            self.cancel_executions(
                transaction,
                actor,
                lambda value: value["kind"] == "growth_scan" and value["input"].get("runId") == run_id,
            )
            mark = self.marker(
                offer,
                actor,
                "Deterministic evaluator over every same-product pair; documented classification",
            )
            transaction.append(
                stream,
                "GrowthConcluded",
                {
                    "status": "Concluded",
                    "artifact": prepared["artifact"],
                    "factRequests": prepared["factRequests"],
                    "code": None,
                    "message": f"Completed with the prepared demo result after the AI scan {reason}.",
                    "preparedResult": mark,
                },
                expected,
            )
        return {"completed": True, "id": run_id, "stage": "scan", "source": SOURCE}
