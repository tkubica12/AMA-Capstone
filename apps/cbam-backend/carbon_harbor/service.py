from __future__ import annotations

import re
from datetime import UTC, datetime

from .auth import Actor, authorize, authorize_any
from .domain import (
    PILOT_RULES,
    decimal,
    digest,
    importer_of,
    mass_tonnes,
    now,
    reconcile,
    require,
    text,
    valid_partition,
    validate_rules,
    validate_shipment,
)
from .insights import build_insights
from .process import ProcessManager
from .store import Store, Transaction

DEMO_FAULTS = ("stall-processing", "stall-filing", "extraction-error", "scan-error")


def dependencies(shipments: list[dict], rules: dict) -> str:
    return digest(
        {
            "rules": rules,
            "inputs": [
                {
                    "id": item["shipment"]["id"],
                    "inputRevision": item["inputRevision"],
                    "evidence": item.get("evidence"),
                    "document": (item.get("document") or {}).get("digest"),
                    "calculation": (item.get("calculation") or {}).get("inputHash"),
                    "customs": item["shipment"].get("customs"),
                }
                for item in shipments
            ],
        }
    )


def expected_revision(value: int) -> None:
    require(
        type(value) is int and value > 0,
        "REVISION_REQUIRED",
        "A positive expected stream revision is required.",
    )


class Service:
    def __init__(self, store: Store):
        self.store, self.manager = store, ProcessManager()

    @staticmethod
    def unlocked(transaction: Transaction) -> None:
        declaration = transaction.get("declaration/2026")
        require(
            declaration.get("status") not in ("Dispatching", "OutcomeUnknown"),
            "DISPATCH_LOCK",
            "Resolve the outstanding filing outcome before changing dependencies.",
            409,
        )

    def register(self, scope: str, shipment: dict, actor: Actor) -> dict:
        authorize(actor, scope)
        validate_shipment(shipment)
        require(
            importer_of(scope) == shipment["importer"],
            "IMPORTER_MISMATCH",
            "Shipment belongs to another importer.",
            403,
        )
        reconcile(shipment, shipment.get("customs"))
        with self.store.transaction(scope) as transaction:
            self.unlocked(transaction)
            if not transaction.get("rules")["revision"]:
                self.manager.record(transaction, "rules", "RulesInstalled", PILOT_RULES)
            prior = transaction.get(f"shipment/{shipment['id']}")
            if prior["revision"]:
                require(
                    prior["registrationHash"] == digest(shipment),
                    "SHIPMENT_CONFLICT",
                    "Shipment identifier has different facts.",
                    409,
                )
                return {"duplicate": True, "id": shipment["id"]}
            require(
                not any(
                    item["shipment"]["customs"]["lineId"] == shipment["customs"]["lineId"]
                    for item in transaction.list("shipment/")
                ),
                "DUPLICATE_CUSTOMS",
                "A customs line must not be registered twice.",
                409,
            )
            self.manager.record(transaction, f"shipment/{shipment['id']}", "ShipmentRegistered", shipment)
            return {"id": shipment["id"], "status": "AwaitingEvidence"}

    def attach(self, scope: str, identifier: str, document: dict, actor: Actor, expected: int) -> dict:
        authorize(actor, scope)
        expected_revision(expected)
        with self.store.transaction(scope) as transaction:
            self.unlocked(transaction)
            item = transaction.get(f"shipment/{identifier}")
            require(item.get("shipment"), "NOT_FOUND", "Shipment not found.", 404)
            require(
                document["key"].startswith(f"{scope}/{identifier}/"),
                "DOCUMENT_SCOPE",
                "Document belongs to another scope.",
                403,
            )
            self.manager.record(transaction, f"shipment/{identifier}", "SourceRetained", document, expected)
            return {"queued": True}

    def correct_customs(
        self, scope: str, identifier: str, customs: dict, actor: Actor, expected: int
    ) -> dict:
        authorize(actor, scope)
        expected_revision(expected)
        with self.store.transaction(scope) as transaction:
            self.unlocked(transaction)
            item = transaction.get(f"shipment/{identifier}")
            require(item.get("shipment"), "NOT_FOUND", "Shipment not found.", 404)
            reconcile(item["shipment"], customs)
            require(
                not any(
                    other["shipment"]["id"] != identifier
                    and other["shipment"]["customs"]["lineId"] == customs["lineId"]
                    for other in transaction.list("shipment/")
                ),
                "DUPLICATE_CUSTOMS",
                "Customs line belongs to another shipment.",
                409,
            )
            self.manager.record(transaction, f"shipment/{identifier}", "CustomsCorrected", customs, expected)
            return {"queued": True}

    def synthetic_verification(self, scope: str, identifier: str, actor: Actor, expected: int) -> dict:
        authorize(actor, scope)
        expected_revision(expected)
        with self.store.transaction(scope) as transaction:
            self.unlocked(transaction)
            item = transaction.get(f"shipment/{identifier}")
            require(
                (item.get("evidence") or {}).get("facts"),
                "EVIDENCE_MISSING",
                "Extract and validate evidence first.",
            )
            evidence = {
                **item["evidence"],
                "verification": {
                    "kind": "SYNTHETIC_VERIFIER_FIXTURE",
                    "installation": item["shipment"]["installation"],
                    "period": "2026",
                    "artifactHash": digest(item["evidence"]["facts"]),
                    "qualification": "Fake fixture, not real accredited verification.",
                },
            }
            self.manager.record(
                transaction, f"shipment/{identifier}", "VerificationAttached", evidence, expected
            )
            return {"queued": True, "simulated": True}

    def install_rules(self, scope: str, rules: dict, actor: Actor) -> dict:
        authorize(actor, scope)
        validate_rules(rules)
        with self.store.transaction(scope) as transaction:
            self.unlocked(transaction)
            current = transaction.get("rules")
            require(
                current.get("rules", {}).get("id") != rules["id"],
                "RULES_CONTRACT",
                "Use a new ruleset identity.",
            )
            self.manager.record(transaction, "rules", "RulesInstalled", rules)
            return {"queued": True}

    def clarify(self, scope: str, identifier: str, actor: Actor, expected: int) -> dict:
        authorize(actor, scope)
        expected_revision(expected)
        with self.store.transaction(scope) as transaction:
            item = transaction.get(f"shipment/{identifier}")
            require(item.get("shipment"), "NOT_FOUND", "Shipment not found.", 404)
            request = {
                "adapter": "MOCK_SUPPLIER_REQUEST_NO_MESSAGE_SENT",
                "sourceHash": (item.get("document") or {}).get("digest"),
                "actor": actor.id,
                "reason": (item.get("exception") or {}).get("message")
                or "Request eligible installation/period verifier evidence.",
                "at": now(),
            }
            transaction.append(f"shipment/{identifier}", "SupplierClarificationRequested", request, expected)
            return request

    def prepare(self, scope: str, actor: Actor) -> dict:
        authorize(actor, scope)
        with self.store.transaction(scope) as transaction:
            self.unlocked(transaction)
            shipments, rules = transaction.list("shipment/"), transaction.get("rules").get("rules")
            require(
                shipments
                and all(
                    item["status"] == "Ready"
                    and (item.get("reconciliation") or {}).get("status") == "Matched"
                    for item in shipments
                ),
                "NOT_READY",
                "Every annual import must be calculated and reconciled; no unresolved line may be omitted.",
            )
            total_mass = sum(mass_tonnes(item["shipment"]) for item in shipments)
            exempt = total_mass <= decimal(rules["thresholdTonnes"])
            contract = {
                "importer": importer_of(scope),
                "year": 2026,
                "qualification": rules["status"],
                "dependencies": dependencies(shipments, rules),
                "ruleset": rules["id"],
                "totalMassTonnes": text(total_mass),
                "exempt": exempt,
                "certificateQuantity": "0.000000"
                if exempt
                else text(sum(decimal(item["calculation"]["certificates"]) for item in shipments)),
                "lines": [
                    {
                        "id": item["shipment"]["id"],
                        "sourceHash": item["document"]["digest"],
                        "inputRevision": item["inputRevision"],
                        "result": item["calculation"],
                    }
                    for item in shipments
                ],
                "financeProposal": {
                    "kind": "SYNTHETIC_FUNDING_PROPOSAL_NOT_PURCHASE",
                    "fundingEUR": "0.00"
                    if exempt
                    else text(sum(decimal(item["calculation"]["exposureEUR"]) for item in shipments), 2),
                    "priceBasis": "Existing obligation uses its import-quarter price; no purchase-day repricing.",
                    "purchaseWindow": "2027-02-01 through 2027-09-30",
                    "holdings": "Not connected; quantities are before any existing holdings.",
                    "recommendation": "Improve eligible evidence coverage, review funding and holdings. "
                    "Do not buy certificates in 2026.",
                    "executablePurchase": False,
                },
                "adapter": "MOCK_REGISTRY_NOT_REAL_FILING",
            }
            artifact = {**contract, "digest": digest(contract), "preparedAt": now()}
            previous = transaction.get("declaration/2026")
            require(
                previous.get("status") != "FiledSimulated"
                or previous.get("artifact", {}).get("digest") != artifact["digest"],
                "ALREADY_FILED",
                "This exact annual artifact already has a mock receipt. Its terminal state and approvals are retained.",
                409,
            )
            transaction.append("declaration/2026", "DeclarationPrepared", artifact)
            return artifact

    def approval(self, scope: str, role: str, actor: Actor, artifact_digest: str, expected: int) -> dict:
        require(role in ("finance", "declarant"), "APPROVAL_ROLE", "Unknown approval role.")
        authorize(actor, scope, role)
        expected_revision(expected)
        with self.store.transaction(scope) as transaction:
            declaration = transaction.get("declaration/2026")
            require(
                declaration.get("status") in ("Draft", "Approved")
                and declaration["artifact"]["digest"] == artifact_digest,
                "ARTIFACT_REVISION",
                "Approve the exact current draft.",
                409,
            )
            shipments, rules = transaction.list("shipment/"), transaction.get("rules")["rules"]
            require(
                all(item["status"] == "Ready" for item in shipments),
                "NOT_READY",
                "Pending recalculation cannot be approved.",
            )
            require(
                declaration["artifact"]["dependencies"] == dependencies(shipments, rules),
                "STALE_APPROVAL",
                "Inputs or rules changed; prepare and review a new artifact.",
                409,
            )
            if role == "declarant":
                require(
                    (declaration.get("finance") or {}).get("digest") == artifact_digest,
                    "FINANCE_REQUIRED",
                    "Finance review and declarant sign-off are separate.",
                )
            transaction.append(
                "declaration/2026",
                "FinanceApproved" if role == "finance" else "DeclarationApproved",
                {
                    "digest": artifact_digest,
                    "actor": actor.id,
                    "role": role,
                    "at": now(),
                    "auth": actor.kind,
                    "simulatedBusinessArtifact": True,
                },
                expected,
            )
            return {
                "approved": True,
                "digest": artifact_digest,
                "role": role,
                "simulatedBusinessArtifact": True,
            }

    def file(self, scope: str, actor: Actor, artifact_digest: str, expected: int) -> dict:
        authorize(actor, scope, "declarant")
        expected_revision(expected)
        with self.store.transaction(scope) as transaction:
            declaration, shipments = transaction.get("declaration/2026"), transaction.list("shipment/")
            rules = transaction.get("rules").get("rules")
            require(
                shipments and all(item["status"] == "Ready" for item in shipments),
                "NOT_READY",
                "Pending recalculation cannot be dispatched.",
            )
            require(
                declaration.get("status") == "Approved"
                and (declaration.get("approval") or {}).get("digest") == artifact_digest
                and (declaration.get("finance") or {}).get("digest") == artifact_digest
                and declaration["artifact"]["digest"] == artifact_digest,
                "SIGNOFF_REQUIRED",
                "Exact-revision Finance and Declarant approvals are mandatory.",
            )
            require(
                declaration["artifact"]["dependencies"] == dependencies(shipments, rules),
                "STALE_APPROVAL",
                "An authoritative dependency changed before dispatch.",
                409,
            )
            self.manager.record(
                transaction,
                "declaration/2026",
                "DispatchClaimed",
                {"digest": artifact_digest, "idempotencyKey": f"{scope}-{artifact_digest}", "at": now()},
                expected,
            )
            return {"queued": True, "adapter": "MOCK_REGISTRY_NOT_REAL_FILING"}

    def arm_fault(self, scope: str, actor: Actor, fault: str) -> dict:
        authorize(actor, scope)
        if fault in (*DEMO_FAULTS, "clear"):
            with self.store.transaction(scope) as transaction:
                if fault == "clear":
                    transaction.append("demo/faults", "DemoFaultsCleared", {"actor": actor.id, "at": now()})
                else:
                    transaction.append(
                        "demo/faults", "DemoFaultArmed", {"fault": fault, "actor": actor.id, "at": now()}
                    )
            return {"armed": fault, "simulated": True, "faults": self.store.demo_faults(scope)}
        require(fault in ("before-effect", "after-effect"), "INVALID_FAULT", "Unknown synthetic fault.")
        with self.store.transaction(scope) as transaction:
            require(
                transaction.get("declaration/2026")["revision"], "NOT_FOUND", "Prepare a draft first.", 404
            )
            transaction.append("declaration/2026", "FaultArmed", {"fault": fault})
        return {"armed": fault, "simulated": True}

    def process(self, message: dict) -> dict:
        require(
            isinstance(message, dict)
            and isinstance(message.get("id"), str)
            and 0 < len(message["id"]) <= 160
            and valid_partition(message.get("scope"))
            and isinstance(message.get("body"), dict),
            "BUS_SCHEMA",
            "Invalid business message envelope.",
        )
        scope, body = message["scope"], message["body"]
        kind = body.get("kind")
        fields = {"kind", "instanceId", "resultHash"} if kind == "durable-result" else {"kind", "digest"}
        require(
            kind in ("durable-result", "filing", "filing-reconcile")
            and set(body) == fields
            and all(isinstance(body[key], str) for key in fields),
            "BUS_SCHEMA",
            "A complete allowlisted business command is required.",
        )
        require(
            re.fullmatch(r"[a-f0-9]{64}", body.get("resultHash", body.get("digest", ""))),
            "BUS_SCHEMA",
            "A SHA-256 business artifact digest is required.",
        )
        if kind == "durable-result":
            require(
                re.fullmatch(r"ch-[a-f0-9]{48}", body["instanceId"]), "BUS_SCHEMA", "Invalid execution ID."
            )
        if body["kind"] == "durable-result":

            def accept(transaction: Transaction) -> dict:
                rows = transaction.query(
                    "SELECT body,status FROM operations WHERE scope=? AND id=?",
                    (scope, f"result/{body['instanceId']}"),
                )
                require(
                    rows and rows[0]["status"] == "Completed",
                    "RESULT_MISSING",
                    "Durable result is not retained.",
                    409,
                )
                import json

                result = json.loads(rows[0]["body"])
                require(
                    digest(result) == body["resultHash"],
                    "RESULT_CORRUPT",
                    "Durable result digest does not match.",
                )
                return self.manager.accept(transaction, body["instanceId"], result, body["resultHash"])

            return self.store.write(scope, accept, ("business", message["id"]))
        require(
            body["kind"] in ("filing", "filing-reconcile"), "UNKNOWN_MESSAGE", "Unknown business command."
        )
        declaration = self.store.read(scope, "declaration/2026")
        require(
            declaration
            and declaration.get("status") in ("Dispatching", "OutcomeUnknown", "FiledSimulated")
            and declaration["artifact"]["digest"] == body["digest"],
            "STALE_DISPATCH",
            "Dispatch is not authorized for this artifact.",
            409,
        )
        if declaration["status"] == "FiledSimulated":
            return self.store.write(
                scope, lambda transaction: {"duplicate": True}, ("business", message["id"])
            )
        with self.store.transaction(scope) as transaction:
            fault = transaction.get("declaration/2026").get("fault")
            if fault:
                transaction.append("declaration/2026", "FaultConsumed", {"fault": fault})
        if fault == "before-effect":
            from .domain import DomainError

            raise DomainError(
                "MOCK_TIMEOUT_BEFORE_EFFECT", "Injected pre-effect timeout; retry the same dispatch key.", 504
            )
        receipt = self.store.effect(scope, f"{scope}-{body['digest']}", body["digest"])

        def complete(transaction: Transaction) -> dict:
            if transaction.get("declaration/2026").get("status") == "FiledSimulated":
                return {"duplicate": True}
            if fault == "after-effect" and body["kind"] == "filing":
                transaction.append(
                    "declaration/2026",
                    "OutcomeUnknown",
                    {
                        "digest": body["digest"],
                        "recovery": "Reconcile the durable mock registry by the same effect key.",
                        "at": now(),
                    },
                )
                transaction.enqueue(
                    "business",
                    {"kind": "filing-reconcile", "digest": body["digest"]},
                    f"reconcile-{scope}-{body['digest']}",
                )
                return {"status": "OutcomeUnknown"}
            transaction.append("declaration/2026", "FilingAcknowledged", receipt)
            return {"receipt": receipt}

        return self.store.write(scope, complete, ("business", message["id"]))

    def redrive(self, scope: str, value: dict, actor: Actor) -> dict:
        authorize(actor, scope)
        require(
            isinstance(value.get("id"), str)
            and 0 < len(value["id"]) <= 160
            and isinstance(value.get("reason"), str)
            and 0 < len(value["reason"].strip()) <= 500,
            "REDRIVE_REVIEW",
            "Identify the dead delivery and record the reviewed repair reason.",
        )
        return self.store.redrive(scope, value["id"], actor.id, value["reason"])

    def snapshot(self, scope: str, actor: Actor, cutoff: str | None = None) -> dict:
        authorize_any(actor, scope, ("operator", "compliance_reader", "growth_reader"))
        if cutoff is not None:
            require(
                isinstance(cutoff, str) and 0 < len(cutoff) <= 40,
                "INVALID_CUTOFF",
                "Supply a bounded ISO snapshot cutoff.",
            )
            try:
                parsed = datetime.fromisoformat(cutoff.replace("Z", "+00:00"))
                require(parsed.tzinfo is not None, "INVALID_CUTOFF", "A timezone is required.")
                cutoff = parsed.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")
            except ValueError as error:
                from .domain import DomainError

                raise DomainError("INVALID_CUTOFF", "Supply an ISO snapshot cutoff.") from error
        with self.store.transaction(scope) as transaction:
            if cutoff:
                states, _ = transaction.historical(cutoff)
                shipments = [
                    {**state, "id": key} for key, state in states.items() if key.startswith("shipment/")
                ]
                rules = states.get("rules", {}).get("rules")
                declaration = states.get("declaration/2026")
            else:
                shipments, rules = transaction.list("shipment/"), transaction.get("rules").get("rules")
                state = transaction.get("declaration/2026")
                declaration = state if state["revision"] else None
        cutoff = cutoff or now()
        return {
            "importer": importer_of(scope),
            "snapshotCutoff": cutoff,
            "qualification": PILOT_RULES["status"],
            "shipments": shipments,
            "declaration": declaration,
            "ruleset": rules["id"] if rules else None,
            "insights": build_insights(shipments, rules, cutoff) if rules else None,
        }
