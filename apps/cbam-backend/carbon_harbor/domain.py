"""Deterministic synthetic CBAM rules; no network, model calls or persistence."""

from __future__ import annotations

import hashlib
import json
import re
from copy import deepcopy
from datetime import UTC, date, datetime
from typing import Any

SCALE = 1_000_000
IMPORTERS = ("importer-a", "importer-b")
SYSTEM_SCOPE = "system"
PARTITION = re.compile(r"(importer-[ab])(?:-e([1-9]\d{0,5}))?")


class DomainError(Exception):
    def __init__(
        self, code: str, message: str, status: int = 422, *, retry_after_seconds: float | None = None
    ):
        super().__init__(message)
        self.code, self.status = code, status
        self.retry_after_seconds = retry_after_seconds


def require(condition: Any, code: str, message: str, status: int = 422) -> None:
    if not condition:
        raise DomainError(code, message, status)


def now() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def valid_partition(scope: Any) -> bool:
    """A data partition is an importer's epoch: epoch 0 keeps the bare importer name for existing data."""
    return isinstance(scope, str) and PARTITION.fullmatch(scope) is not None


def importer_of(scope: str) -> str:
    match = PARTITION.fullmatch(scope) if isinstance(scope, str) else None
    require(match, "IMPORTER_SCOPE", "Unknown importer scope.", 403)
    return match[1]


def partition_name(importer: str, epoch: int) -> str:
    require(
        importer in IMPORTERS and type(epoch) is int and 0 <= epoch <= 999_999,
        "IMPORTER_SCOPE",
        "Unknown importer epoch.",
        403,
    )
    return importer if epoch == 0 else f"{importer}-e{epoch}"


def canonical(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False)


def digest(value: Any) -> str:
    content = (
        value
        if isinstance(value, bytes)
        else (value if isinstance(value, str) else canonical(value)).encode()
    )
    return hashlib.sha256(content).hexdigest()


def decimal(value: Any) -> int:
    require(
        isinstance(value, str) and re.fullmatch(r"\d{1,12}(?:\.\d{1,6})?", value),
        "INVALID_DECIMAL",
        "Supply a non-negative decimal string with at most six places.",
    )
    whole, _, fraction = value.partition(".")
    return int(whole) * SCALE + int(fraction.ljust(6, "0"))


def divide(value: int, divisor: int) -> int:
    require(value >= 0 and divisor > 0, "ARITHMETIC", "Half-up division requires non-negative inputs.")
    return (value + divisor // 2) // divisor


def multiply(first: int, second: int) -> int:
    return divide(first * second, SCALE)


def text(value: int, places: int = 6) -> str:
    sign = "-" if value < 0 else ""
    value = divide(abs(value), 10 ** (6 - places)) * 10 ** (6 - places)
    whole, fraction = divmod(value, SCALE)
    return f"{sign}{whole}" + (f".{fraction:06d}"[: places + 1] if places else "")


PILOT_RULES = {
    "id": "synthetic-2026.1",
    "effectiveFrom": "2026-01-01",
    "knownAt": "2026-04-01T00:00:00.000Z",
    "status": "SYNTHETIC_PILOT_NOT_LEGAL_CERTIFICATION",
    "thresholdTonnes": "50",
    "cbamFactor": "0.975",
    "cscf": "1",
    "rounding": "Six-place fixed point; money half-up to two places. Synthetic pilot policy.",
    "products": {
        "2523100090": {
            "cn": "25231000",
            "name": "Grey clinker",
            "directBenchmark": "0.666",
            "defaultBenchmark": "0.666",
            "markup": "0.10",
            "functionalUnit": "t clinker",
        },
        "2523100010": {
            "cn": "25231000",
            "name": "White clinker",
            "directBenchmark": "0.859",
            "defaultBenchmark": "0.859",
            "markup": "0.10",
            "functionalUnit": "t clinker",
        },
        "3102101900": {
            "cn": "31021019",
            "name": "Urea >45% nitrogen",
            "directBenchmark": "0.053",
            "defaultBenchmark": "0.902",
            "markup": "0.01",
            "functionalUnit": "declared supplementary unit",
        },
    },
    "defaultFactors": {
        "EG/2523100090": "0.95",
        "MA/2523100090": "1.05",
        "EG/2523100010": "1.4",
        "TR/3102101900": "2.4",
        "UA/3102101900": "2.6",
        "OTHER/2523100090": "1.1",
        "OTHER/3102101900": "2.8",
    },
    "prices": {"2026-Q1": "75", "2026-Q2": "80", "2026-Q3": "85", "2026-Q4": "90"},
    "sources": {
        "methodology": "https://eur-lex.europa.eu/eli/reg_impl/2025/2547/oj/eng",
        "benchmark": "https://eur-lex.europa.eu/eli/reg_impl/2025/2620/oj/eng",
        "prices": "https://eur-lex.europa.eu/eli/reg_impl/2025/2548/oj/eng",
        "synthetic": "Defaults, prices, installation and verifier facts are invented. Not legal certification.",
    },
}


def valid_date(value: Any) -> bool:
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        return False
    try:
        return date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False


def validate_rules(rules: Any) -> None:
    require(
        isinstance(rules, dict) and set(rules) == set(PILOT_RULES),
        "RULES_CONTRACT",
        "Supply the complete supported synthetic annual rules contract.",
    )
    require(
        rules["status"] == PILOT_RULES["status"]
        and isinstance(rules["id"], str)
        and 0 < len(rules["id"]) <= 100,
        "RULES_CONTRACT",
        "A versioned synthetic ruleset is required.",
    )
    require(
        rules["effectiveFrom"] == "2026-01-01",
        "RULES_EFFECTIVE_DATE",
        "This pilot supports full-year 2026 rules only, not future or mid-year rules.",
    )
    require(isinstance(rules["knownAt"], str), "RULES_CONTRACT", "A rules knowledge timestamp is required.")
    try:
        known = datetime.fromisoformat(rules["knownAt"].replace("Z", "+00:00"))
        require(
            known.tzinfo is not None and known <= datetime.now(UTC),
            "RULES_CONTRACT",
            "Rules knowledge time must be timezone-qualified and not in the future.",
        )
    except ValueError as error:
        raise DomainError("RULES_CONTRACT", "Invalid rules knowledge timestamp.") from error
    for key in ("products", "defaultFactors", "prices", "sources"):
        require(
            isinstance(rules[key], dict) and set(rules[key]) == set(PILOT_RULES[key]),
            "RULES_CONTRACT",
            f"Unsupported or incomplete {key}.",
        )
    for key in ("thresholdTonnes", "cbamFactor", "cscf"):
        decimal(rules[key])
    require(
        decimal(rules["cbamFactor"]) <= SCALE and decimal(rules["cscf"]) <= SCALE,
        "RULES_CONTRACT",
        "Multiplicative adjustment factors cannot exceed one.",
    )
    for product_id, product in rules["products"].items():
        expected = PILOT_RULES["products"][product_id]
        require(
            isinstance(product, dict) and set(product) == set(expected),
            "RULES_CONTRACT",
            "A supported complete product schema is required.",
        )
        require(
            product["cn"] == expected["cn"] and product["functionalUnit"] == expected["functionalUnit"],
            "RULES_CONTRACT",
            "Changing product classifications or quantity units is unsupported.",
        )
        require(
            isinstance(product["name"], str) and 0 < len(product["name"]) <= 160,
            "RULES_CONTRACT",
            "Product names must be bounded.",
        )
        for key in ("directBenchmark", "defaultBenchmark", "markup"):
            decimal(product[key])
        require(decimal(product["markup"]) <= SCALE, "RULES_CONTRACT", "Markup cannot exceed one.")
    for value in (*rules["defaultFactors"].values(), *rules["prices"].values()):
        decimal(value)
    require(
        isinstance(rules["rounding"], str) and rules["rounding"] == PILOT_RULES["rounding"],
        "RULES_CONTRACT",
        "The fixed-point rounding policy cannot be changed by a rules payload.",
    )
    require(
        all(isinstance(value, str) and 0 < len(value) <= 1000 for value in rules["sources"].values()),
        "RULES_CONTRACT",
        "Source provenance must be explicit and bounded.",
    )


def validate_shipment(shipment: Any) -> dict:
    require(isinstance(shipment, dict), "MISSING_SHIPMENT", "A shipment is required.")
    for key in (
        "id",
        "importer",
        "eori",
        "supplier",
        "installation",
        "cn",
        "taric",
        "origin",
        "importDate",
        "mass",
        "massUnit",
    ):
        require(
            isinstance(shipment.get(key), str) and 0 < len(shipment[key].strip()) <= 160,
            "MISSING_FIELD",
            f"Missing or invalid {key}.",
        )
    require(valid_date(shipment["importDate"]), "INVALID_DATE", "Invalid import date.")
    require(
        shipment["importDate"].startswith("2026-"), "UNSUPPORTED_PERIOD", "Only synthetic 2026 is supported."
    )
    require(
        shipment.get("destination") in ("PT", "ES"), "UNSUPPORTED_COUNTRY", "Destination must be PT or ES."
    )
    require(re.fullmatch(r"SHP-\d{3,6}", shipment["id"]), "INVALID_ID", "Use a bounded SHP identifier.")
    scope = shipment["importer"]
    require(
        scope in ("importer-a", "importer-b")
        and shipment["eori"] == ("PTDEMO000001" if scope == "importer-a" else "PTDEMO000002"),
        "EORI_SCOPE",
        "The synthetic legal importer identity is fixed across operating countries.",
    )
    require(decimal(shipment["mass"]) > 0, "INVALID_MASS", "Mass must be positive.")
    require(shipment["massUnit"] in ("t", "kg"), "INVALID_UNIT", "Product mass must be t or kg.")
    require(
        re.fullmatch(r"\d{8}", shipment["cn"]) and re.fullmatch(r"\d{10}", shipment["taric"]),
        "CLASSIFICATION",
        "Explicit CN and TARIC codes are required.",
    )
    require(re.fullmatch(r"[A-Z]{2}", shipment["origin"]), "ORIGIN", "Use an explicit ISO country code.")
    costs = shipment.get("costs", {})
    require(
        isinstance(costs, dict) and set(costs) <= {"goodsEUR", "freightEUR", "otherEUR"},
        "COST_FACTS",
        "Costs must be an explicit supported component object.",
    )
    for value in costs.values():
        if value is not None:
            decimal(value)
    return shipment


def mass_tonnes(shipment: dict) -> int:
    return (
        divide(decimal(shipment["mass"]), 1000) if shipment["massUnit"] == "kg" else decimal(shipment["mass"])
    )


def calculate(
    shipment: dict, evidence: dict | None, rules: dict | None = None, route: str = "default"
) -> dict:
    rules = rules or PILOT_RULES
    validate_shipment(shipment)
    product = rules["products"].get(shipment["taric"])
    require(
        product and product["cn"] == shipment["cn"],
        "UNSUPPORTED_PRODUCT",
        "No approved synthetic method for this classification.",
    )
    require(route in ("actual", "default"), "UNSUPPORTED_METHOD", "Choose actual or default explicitly.")
    mass, trace = mass_tonnes(shipment), []
    if route == "actual":
        verification = (evidence or {}).get("verification") or {}
        facts = (evidence or {}).get("facts") or {}
        require(
            verification.get("kind") == "SYNTHETIC_VERIFIER_FIXTURE"
            and verification.get("installation") == shipment["installation"]
            and verification.get("period") == "2026"
            and verification.get("artifactHash") == digest(facts),
            "VERIFICATION_REQUIRED",
            "Exact synthetic verification is required; AI confidence is not verification.",
        )
        require(
            facts.get("installation") == shipment["installation"]
            and facts.get("cn") == shipment["cn"]
            and facts.get("period") == "2026",
            "EVIDENCE_SCOPE",
            "Evidence scope must match.",
        )
        require(
            facts.get("functionalUnit") == product["functionalUnit"],
            "FUNCTIONAL_UNIT",
            "Functional units cannot be silently converted.",
        )
        specific = decimal(facts.get("direct")) + decimal(facts.get("indirect"))
        benchmark = decimal(product["directBenchmark"])
        precursors = facts.get("precursors")
        require(
            isinstance(precursors, list), "PRECURSOR_SCOPE", "An explicit precursor inventory is required."
        )
        if shipment["cn"] == "31021019":
            require(
                len(precursors) == 1 and precursors[0].get("cn") == "28141000",
                "PRECURSOR_SCOPE",
                "Urea requires exactly one separately attributed ammonia precursor.",
            )
        else:
            require(not precursors, "PRECURSOR_SCOPE", "The clinker pilot does not support added precursors.")
        for precursor in precursors:
            require(
                precursor.get("sameProcess") is False,
                "DOUBLE_COUNT",
                "Do not count same-process emissions twice.",
            )
            contribution = multiply(
                decimal(precursor.get("ratio")),
                decimal(precursor.get("direct")) + decimal(precursor.get("indirect")),
            )
            specific += contribution
            benchmark += multiply(decimal(precursor.get("ratio")), decimal(precursor.get("benchmark")))
            trace.append(
                {
                    "step": "precursor",
                    "cn": precursor["cn"],
                    "ratio": precursor["ratio"],
                    "contribution": text(contribution),
                }
            )
        trace.append(
            {
                "step": "actual-components",
                "direct": facts["direct"],
                "indirect": facts["indirect"],
                "functionalUnit": facts["functionalUnit"],
            }
        )
    else:
        row = f"{shipment['origin']}/{shipment['taric']}"
        selected = row if row in rules["defaultFactors"] else f"OTHER/{shipment['taric']}"
        require(
            selected in rules["defaultFactors"],
            "MISSING_FACTOR",
            "No prescribed synthetic fallback row exists.",
        )
        specific = multiply(decimal(rules["defaultFactors"][selected]), SCALE + decimal(product["markup"]))
        benchmark = decimal(product["defaultBenchmark"])
        trace.append(
            {
                "step": "synthetic-default",
                "row": selected,
                "totalFactor": rules["defaultFactors"][selected],
                "markup": product["markup"],
                "prescribedPilotFallback": selected.startswith("OTHER/"),
            }
        )
    quarter = f"{shipment['importDate'][:4]}-Q{(int(shipment['importDate'][5:7]) - 1) // 3 + 1}"
    require(quarter in rules["prices"], "MISSING_PRICE", "Import-quarter price is missing.")
    require(
        shipment.get("carbonPriceDeduction") in (None, "0"),
        "UNSUPPORTED_DEDUCTION",
        "Unreviewed third-country deductions are unsupported.",
    )
    gross = multiply(mass, specific)
    free = multiply(mass, multiply(benchmark, multiply(decimal(rules["cbamFactor"]), decimal(rules["cscf"]))))
    certificates = max(0, gross - free)
    trace.extend(
        [
            {
                "step": "synthetic-free-allocation",
                "benchmark": text(benchmark),
                "cbamFactor": rules["cbamFactor"],
                "cscf": rules["cscf"],
                "quantity": text(free),
            },
            {"step": "import-quarter-price", "quarter": quarter, "price": rules["prices"][quarter]},
        ]
    )
    return {
        "route": route,
        "ruleset": rules["id"],
        "qualification": rules["status"],
        "massTonnes": text(mass),
        "specificEmissions": text(specific),
        "grossEmissions": text(gross),
        "freeAllocation": text(free),
        "certificates": text(certificates),
        "exposureEUR": text(multiply(certificates, decimal(rules["prices"][quarter])), 2),
        "pricePeriod": quarter,
        "priceEUR": rules["prices"][quarter],
        "trace": trace,
        "sourceVersions": rules["sources"],
        "inputHash": digest(
            {"shipment": shipment, "evidence": evidence if route == "actual" else None, "rules": rules}
        ),
    }


def reconcile(shipment: dict, customs: Any) -> dict:
    require(isinstance(customs, dict), "CUSTOMS_MISSING", "Supply a customs record.")
    fields = ("id", "importer", "eori", "cn", "origin", "importDate")
    require(
        all(isinstance(customs.get(key), str) and 0 < len(customs[key]) <= 160 for key in fields),
        "CUSTOMS_SCHEMA",
        "Customs identity fields must be explicit bounded strings.",
    )
    require(
        type(customs.get("revision")) is int and 0 < customs["revision"] <= 1_000_000_000,
        "CUSTOMS_SCHEMA",
        "A positive bounded customs revision is required.",
    )
    require(customs.get("massUnit") in ("t", "kg"), "INVALID_UNIT", "Customs mass must be t or kg.")
    require(decimal(customs.get("mass")) > 0, "INVALID_MASS", "Customs mass must be positive.")
    mismatches = [key for key in fields if shipment.get(key) != customs.get(key)]
    if customs.get("massUnit") not in ("t", "kg") or mass_tonnes(shipment) != mass_tonnes(customs):
        mismatches.append("mass")
    require(
        isinstance(customs.get("lineId"), str) and 0 < len(customs["lineId"]) <= 160,
        "CUSTOMS_LINE",
        "A bounded customs line identity is required.",
    )
    return {
        "status": "Exception" if mismatches else "Matched",
        "mismatches": mismatches,
        "sourceRevision": customs.get("revision"),
    }


def calculation_result(shipment: dict, evidence: dict, rules: dict) -> dict:
    """The complete deterministic calculation outcome: default baseline, verified actual and customs match."""
    baseline = calculate(shipment, evidence, rules, "default")
    actual = calculate(shipment, evidence, rules, "actual") if (evidence or {}).get("verification") else None
    return {
        "calculation": actual or baseline,
        "comparison": {"default": baseline, "actual": actual} if actual else None,
        "reconciliation": reconcile(shipment, shipment["customs"]),
    }


def fold(state: dict | None, event: dict) -> dict:
    state, data, kind = deepcopy(state or {}), deepcopy(event["data"]), event["type"]
    if kind == "ShipmentRegistered":
        return {
            "shipment": data,
            "registrationHash": digest(data),
            "inputRevision": 1,
            "status": "AwaitingEvidence",
        }
    if kind == "SourceRetained":
        return {
            **state,
            "document": data,
            "inputRevision": state["inputRevision"] + 1,
            "evidence": None,
            "calculation": None,
            "comparison": None,
            "reconciliation": None,
            "status": "EvidenceQueued",
        }
    if kind == "EvidenceExtracted":
        return {
            **state,
            "evidence": data,
            "exception": None,
            "calculation": None,
            "comparison": None,
            "status": "CalculationQueued",
        }
    if kind == "VerificationAttached":
        return {
            **state,
            "evidence": data,
            "inputRevision": state["inputRevision"] + 1,
            "calculation": None,
            "comparison": None,
            "exception": None,
            "status": "CalculationQueued",
        }
    if kind == "CustomsCorrected":
        return {
            **state,
            "shipment": {**state["shipment"], "customs": data},
            "inputRevision": state["inputRevision"] + 1,
            "calculation": None,
            "comparison": None,
            "reconciliation": None,
            "status": "CalculationQueued",
        }
    if kind == "RecalculationRequested":
        return {
            **state,
            "calculation": None,
            "comparison": None,
            "reconciliation": None,
            "status": "CalculationQueued",
        }
    if kind == "SupplierClarificationRequested":
        return {**state, "clarification": data}
    if kind == "EvidenceRejected":
        return {**state, "exception": data, "status": "NeedsReview"}
    if kind == "CalculationCompleted":
        return {
            **state,
            **data,
            "exception": None,
            "status": "Ready" if data["reconciliation"]["status"] == "Matched" else "NeedsReview",
        }
    if kind == "RulesInstalled":
        return {"rules": data}
    if kind == "DeclarationPrepared":
        return {"artifact": data, "status": "Draft", "finance": None, "approval": None, "receipt": None}
    if kind == "FinanceApproved":
        return {**state, "finance": data}
    if kind == "DeclarationApproved":
        return {**state, "approval": data, "status": "Approved"}
    if kind == "DispatchClaimed":
        return {**state, "status": "Dispatching", "dispatch": data}
    if kind in ("FaultArmed", "FaultConsumed"):
        return {**state, "fault": data.get("fault") if kind == "FaultArmed" else None}
    if kind == "OutcomeUnknown":
        return {**state, "status": "OutcomeUnknown", "dispatch": data}
    if kind == "FilingAcknowledged":
        return {**state, "status": "FiledSimulated", "receipt": data}
    if kind in ("ExecutionRequested", "ExecutionFinished", "ExecutionCancelled", "ExecutionResultIgnored"):
        return {**state, **data}
    if kind == "OutboxRedriven":
        return {"redrives": state.get("redrives", 0) + 1, "last": data}
    if kind == "CommercialCatalogSaved":
        return {**state, **data}
    if kind == "CommercialStarted":
        return data
    if kind in ("CommercialProgressed", "CommercialStopped", "CommercialConcluded"):
        return {**state, **data}
    if kind in ("CommercialReviewRequested", "CommercialHumanApproved"):
        return {**state, "reviewRequested" if kind == "CommercialReviewRequested" else "humanApproval": data}
    if kind in ("GrowthStarted", "GrowthOfferPrepared"):
        return data
    if kind in (
        "GrowthCatalogSaved",
        "GrowthConcluded",
        "GrowthStopped",
        "GrowthOfferSubmitted",
        "GrowthOfferApproved",
    ):
        return {**state, **data}
    if kind == "DemoEpochStarted":
        return data
    if kind == "DemoFaultArmed":
        return {"faults": sorted({*state.get("faults", []), data["fault"]}), "last": data}
    if kind == "DemoFaultConsumed":
        return {
            "faults": [value for value in state.get("faults", []) if value != data["fault"]],
            "last": data,
        }
    if kind == "DemoFaultsCleared":
        return {"faults": [], "last": data}
    raise DomainError("UNKNOWN_EVENT", f"Cannot replay unknown event {kind}.")
