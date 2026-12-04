"""The sole owner of business routing. Activities never choose the next business stage."""

from __future__ import annotations

from .domain import digest, now, require
from .store import Transaction
from .telemetry import get_instruments


class ProcessManager:
    def record(
        self, transaction: Transaction, stream: str, kind: str, data: dict, expected: int | None = None
    ) -> dict:
        event = transaction.append(stream, kind, data, expected)
        get_instruments().business_events.add(1, {"kind": kind})
        if kind == "RulesInstalled":
            for item in transaction.list("shipment/"):
                if item.get("evidence"):
                    self.record(
                        transaction,
                        f"shipment/{item['shipment']['id']}",
                        "RecalculationRequested",
                        {"ruleset": data["id"]},
                    )
        if kind in (
            "SourceRetained",
            "EvidenceExtracted",
            "VerificationAttached",
            "CustomsCorrected",
            "RecalculationRequested",
        ):
            item = transaction.get(stream)
            extract = bool(item.get("document") and not item.get("evidence"))
            if extract or item.get("evidence"):
                kind = "document_case" if extract else "calculation_case"
                inputs = {
                    "shipment": item["shipment"],
                    "document": item.get("document"),
                    "evidence": item.get("evidence"),
                    "inputRevision": item["inputRevision"],
                }
                if not extract:
                    rules = transaction.get("rules")
                    inputs.update(rules=rules["rules"], rulesRevision=rules["revision"])
                self.request(transaction, kind, inputs, event["id"])
        if kind == "DispatchClaimed":
            transaction.enqueue(
                "business",
                {"kind": "filing", "digest": data["digest"]},
                f"filing-{transaction.scope}-{data['digest']}",
            )
        return event

    def request(self, transaction: Transaction, kind: str, inputs: dict, causation: str) -> str:
        identifier = "ch-" + digest({"scope": transaction.scope, "kind": kind, "causation": causation})[:48]
        work = {"instanceId": identifier, "scope": transaction.scope, "kind": kind, "input": inputs}
        transaction.append(
            f"execution/{identifier}",
            "ExecutionRequested",
            {
                **work,
                "payloadHash": digest(work),
                "status": "Requested",
                "requestedAt": now(),
            },
        )
        transaction.enqueue("durable", {"action": "start", "work": work}, identifier)
        return identifier

    def accept(self, transaction: Transaction, identifier: str, result: dict, result_hash: str) -> dict:
        execution = transaction.get(f"execution/{identifier}")
        require(
            execution["revision"] and execution.get("instanceId") == identifier,
            "EXECUTION_SCOPE",
            "No business request owns this execution result.",
            409,
        )
        if execution["status"] == "Cancelled":
            if not execution.get("resultHash"):
                transaction.append(
                    f"execution/{identifier}", "ExecutionResultIgnored", {"resultHash": result_hash}
                )
            require(
                not execution.get("resultHash") or execution["resultHash"] == result_hash,
                "IDEMPOTENCY_CONFLICT",
                "A late execution result changed.",
                409,
            )
            return {"cancelled": True}
        if execution["status"] != "Requested":
            require(
                execution.get("resultHash") == result_hash,
                "IDEMPOTENCY_CONFLICT",
                "Execution result changed.",
                409,
            )
            return {"duplicate": True}
        inputs, kind = execution["input"], execution["kind"]
        if kind == "commercial_case":
            return self.accept_commercial(transaction, execution, result, result_hash)
        if kind == "growth_scan":
            return self.accept_growth(transaction, execution, result, result_hash)
        stream = f"shipment/{inputs['shipment']['id']}"
        item = transaction.get(stream)
        superseded = item.get("inputRevision") != inputs["inputRevision"]
        if kind == "calculation_case":
            superseded = superseded or transaction.get("rules")["revision"] != inputs["rulesRevision"]
        status = "Superseded" if superseded or result.get("status") == "Superseded" else result["status"]
        transaction.append(
            f"execution/{identifier}", "ExecutionFinished", {"status": status, "resultHash": result_hash}
        )
        if status == "Superseded":
            return {"superseded": True}
        if status != "Completed":
            self.record(
                transaction,
                stream,
                "EvidenceRejected",
                {
                    "code": result.get("code", "EXECUTION_FAILED"),
                    "message": result.get("message", "Durable execution failed."),
                    "sourceHash": (inputs.get("document") or {}).get("digest"),
                    "next": "Inspect the recorded failure and original. A new revision is required for unknown paid outcomes.",
                },
            )
            return {"status": "NeedsReview"}
        if kind == "document_case":
            self.record(transaction, stream, "EvidenceExtracted", result["evidence"])
        else:
            self.record(transaction, stream, "CalculationCompleted", result["calculation"])
        return {"accepted": True}

    def accept_commercial(
        self, transaction: Transaction, execution: dict, result: dict, result_hash: str
    ) -> dict:
        from .commercial import commercial_dependencies

        run_id = execution["input"]["runId"]
        run, catalog = transaction.get(f"commercial/run/{run_id}"), transaction.get("commercial/catalog")
        current = commercial_dependencies(catalog, transaction.get("rules"))
        status = (
            "Cancelled"
            if run.get("status") == "Cancelled"
            else "Stale"
            if run.get("dependencies") != current
            else result["status"]
        )
        transaction.append(
            f"execution/{execution['instanceId']}",
            "ExecutionFinished",
            {"status": status, "resultHash": result_hash},
        )
        if status not in ("Cancelled", "Stale"):
            transaction.append(f"commercial/run/{run_id}", "CommercialConcluded", result)
        elif run.get("status") != "Cancelled":
            transaction.append(
                f"commercial/run/{run_id}",
                "CommercialStopped",
                {
                    "status": "Stale",
                    "code": "STALE_COMMERCIAL",
                    "message": "Inputs changed; the old investigation cannot be accepted.",
                },
            )
        return {"accepted": status not in ("Cancelled", "Stale"), "status": status}

    def accept_growth(
        self, transaction: Transaction, execution: dict, result: dict, result_hash: str
    ) -> dict:
        from .growth import current_dependencies

        run_id = execution["input"]["runId"]
        run = transaction.get(f"growth/run/{run_id}")
        status = (
            "Cancelled"
            if run.get("status") == "Cancelled"
            else "Stale"
            if run.get("dependencies") != current_dependencies(transaction)
            else result["status"]
        )
        transaction.append(
            f"execution/{execution['instanceId']}",
            "ExecutionFinished",
            {"status": status, "resultHash": result_hash},
        )
        if status not in ("Cancelled", "Stale"):
            transaction.append(f"growth/run/{run_id}", "GrowthConcluded", result)
        elif run.get("status") != "Cancelled":
            transaction.append(
                f"growth/run/{run_id}",
                "GrowthStopped",
                {
                    "status": "Stale",
                    "code": "STALE_GROWTH",
                    "message": "Catalog, supplier evidence or rules changed; the old scan cannot be accepted.",
                },
            )
        return {"accepted": status not in ("Cancelled", "Stale"), "status": status}
